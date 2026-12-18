"""학습 순위 모델 만들기·재기 (12/18). 서버에는 필요 없음: uv run --group ml python -m app.engine_v2.ml_train --db <편성표.db>

실제 여러 집 시청 기록이 아직 없어서 '가상 시청자'로 학습한다. 숫자는 전부 이 가상 세계 안에서의 값이다.
1) 편성표 14일(12/1~14) 위에 가상 어르신을 만든다. 각자 숨긴 취향 = 장르 취향 · 즐겨 보는 시리즈 · 즐겨 보는 채널 · 보는 시간대
   (--plain 이면 '즐겨 보는 채널'과 채널 인기 요인을 빼서, 엔진이 다 아는 요인만 있는 세계)
2) 날마다 TV 앞에 앉는 때마다 그 시각 방송 중 하나를 고르고 얼마간 본다 → 시청 기록
3) 고른 순간마다: 전날까지 기록으로 v2 취향표·엔진 점수를 만들고, 그 시각 후보 중 실제 고른 방송이 몇 등인지 잰다
4) 학습 = 앞쪽 어르신의 4~10일째 선택, 시험 = 학습에 한 번도 안 쓴 어르신의 11~14일째 (새 집에 설치한 상황)
5) 비교 = 엔진 점수 / 모델 점수 / 서버와 똑같이 섞은 점수(ml.apply) · 하루표에 실제 고른 방송이 든 비율

결과: ml_model.json (서버가 읽음) + 표 출력. 같은 seed → 같은 결과.
"""

from __future__ import annotations

import argparse
import json
import math
import multiprocessing as mp
import sys
import time
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from datetime import time as dtime

import numpy as np

from ..engine.genres import genres_of
from ..engine.rules import RuleSet
from ..models.db import Channel, Program, Senior, WatchLog, make_engine, make_session_factory
from . import config, ml
from .extra import load_extra
from .planner import build_plan
from .profile import build_profile
from .scoring import score_all

FIRST = date(2026, 12, 1)
DAYS = 14
TRAIN_DAYS = range(4, 11)  # 4~10일째 (1~3일째는 기록 쌓기)
TEST_DAYS = range(11, 15)
MIN_LEFT = 5
NEG = 40
WINDOWS = [((6, 9), 0.7), ((11, 14), 0.6), ((18, 22), 0.95)]  # (시각, 그날 앉을 확률) — 하루 약 3시간 (가정)


@dataclass
class Persona:
    sid: str
    genre: dict[str, float]
    series: set[str]
    channels: set[str]
    seed: int
    logs: list[WatchLog] = field(default_factory=list)
    picks: dict[int, list[tuple[datetime, str, list[str]]]] = field(
        default_factory=dict
    )  # 날 → (시각, 고른 id, 후보)


# ───────── 편성표 ─────────

_S = None
_DAYS: dict[int, dict] = {}


def _session(db: str):
    global _S
    if _S is None:
        _S = make_session_factory(make_engine(db))()
    return _S


def day_data(db: str, d: int) -> dict:
    if d in _DAYS:
        return _DAYS[d]
    s = _session(db)
    start = datetime.combine(FIRST + timedelta(days=d - 1), dtime.min)
    progs = list(
        s.query(Program)
        .filter(Program.start >= start, Program.start < start + timedelta(days=1))
        .order_by(Program.start, Program.id)
    )
    progs = [p for p in progs if (p.end - p.start).total_seconds() >= 600]
    for p in progs:
        s.expunge(p)
    slots: list[list[Program]] = [[] for _ in range(24 * 12)]  # 5분 칸 → 그때 방송 중인 것
    for p in progs:
        a = max(0, int((p.start - start).total_seconds() // 300))
        b = min(len(slots), math.ceil((p.end - start).total_seconds() / 300))
        for i in range(a, b):
            slots[i].append(p)
    _DAYS[d] = {"programs": progs, "extra": load_extra(s, start), "start": start, "slots": slots}
    return _DAYS[d]


def tiers(db: str) -> dict[str, float]:
    s = _session(db)
    out = {}
    for c in s.query(Channel):
        n = c.number or 999
        out[c.id] = 1.0 if n <= 20 else (0.5 if n <= 40 else 0.0)
    return out


# ───────── 가상 어르신 ─────────


def make_personas(db: str, n: int, seed: int) -> list[Persona]:
    rng = np.random.default_rng(seed)
    progs = [p for d in range(1, DAYS + 1) for p in day_data(db, d)["programs"]]
    by_genre: dict[str, list[Program]] = defaultdict(list)
    ch_count: dict[str, int] = defaultdict(int)
    for p in progs:
        by_genre[genres_of(p)[0]].append(p)
        ch_count[p.channel_id] += 1
    genres = [g for g, ps in sorted(by_genre.items(), key=lambda kv: -len(kv[1])) if g != "영화"][:11]
    t = tiers(db)
    chans = sorted(ch_count, key=lambda c: (-t.get(c, 0.0), -ch_count[c], c))[:40]
    out = []
    for i in range(n):
        w = rng.dirichlet([0.4] * len(genres))
        g = {k: float(v / w.max()) for k, v in zip(genres, w, strict=True)}
        liked = [k for k, _ in sorted(g.items(), key=lambda kv: -kv[1])[:2]]
        pool = sorted({p.series_key for k in liked for p in by_genre[k]})
        series = set(rng.choice(pool, size=min(4, len(pool)), replace=False).tolist()) if pool else set()
        pw = np.array([1.0 + 2.0 * t.get(c, 0.0) for c in chans])
        fav = set(rng.choice(chans, size=3, replace=False, p=pw / pw.sum()).tolist())
        out.append(Persona(f"v{i:04d}", g, series, fav, seed * 100003 + i))
    return out


def utility(ps: Persona, p: Program, t: dict[str, float], plain: bool) -> float:
    u = 2.0 * ps.genre.get(genres_of(p)[0], 0.0) + 2.0 * (p.series_key in ps.series)
    u += 0.4 * bool(p.is_new or p.is_live)
    if not plain:
        u += 1.2 * (p.channel_id in ps.channels) + 0.5 * t.get(p.channel_id, 0.0)
    return u


def live(db: str, ps: Persona, t: dict[str, float], plain: bool) -> None:
    """14일을 산다: 날마다 앉는 때마다 고르고 본다. 고른 순간과 후보를 picks 에 남김."""
    rng = np.random.default_rng(ps.seed)
    lid = 0
    for d in range(1, DAYS + 1):
        dd = day_data(db, d)
        ps.picks[d] = []
        for (a, b), prob in WINDOWS:
            if rng.random() > prob:
                continue
            now = dd["start"] + timedelta(hours=a, minutes=int(rng.integers(0, 60)))
            end = dd["start"] + timedelta(hours=b)
            while now < end:
                i = int((now - dd["start"]).total_seconds() // 300)
                if i >= len(dd["slots"]):
                    break
                cand = [
                    p
                    for p in dd["slots"][i]
                    if p.start <= now and (p.end - now).total_seconds() >= MIN_LEFT * 60
                ]
                if not cand:
                    now += timedelta(minutes=10)
                    continue
                u = np.array([utility(ps, p, t, plain) for p in cand]) + rng.gumbel(0, 0.6, len(cand))
                pick = cand[int(u.argmax())]
                left = (pick.end - now).total_seconds() / 60
                watched = float(min(left, max(5.0, rng.exponential(35.0))))
                ps.picks[d].append((now, pick.id, [p.id for p in cand]))
                lid += 1
                ps.logs.append(
                    WatchLog(
                        id=lid,
                        senior_id=ps.sid,
                        channel_id=pick.channel_id,
                        series_key=pick.series_key,
                        genre=pick.genre,
                        genres=list(pick.genres or [pick.genre]),
                        cast=list(pick.cast or []),
                        started_at=now,
                        watched_min=watched,
                        feedback="none",
                        how_started="chosen",
                        cancelled=False,
                    )
                )
                now += timedelta(minutes=watched + float(rng.integers(0, 4)))


# ───────── 특징 ─────────


def _senior(ps: Persona) -> Senior:
    return Senior(
        id=ps.sid, name=ps.sid, age=70, wake_time="06:00", sleep_time="23:00", pref_source="age_default",
        seed_prefs={}, family_picks=[],
    )  # fmt: skip


def persona_day(db: str, ps: Persona, d: int):
    """그날 전까지 기록 → (취향표, 엔진 점수 dict, 방송 dict)."""
    dd = day_data(db, d)
    before = [lg for lg in ps.logs if lg.started_at < dd["start"]]
    prof = build_profile(before, _senior(ps), dd["start"].date(), dd["extra"].channels, dd["extra"].links)
    mode = config.ML_MODE
    config.ML_MODE = "off"
    try:
        sc = score_all(dd["programs"], prof, [], dd["extra"])
    finally:
        config.ML_MODE = mode
    return prof, sc, {p.id: p for p in dd["programs"]}


_PERSONAS: list[Persona] = []


def rows_for(args) -> list[tuple]:
    """(어르신 번호, 날들) → [(그룹 id, 후보 id, 특징, 정답 여부, 엔진 점수)] . 학습 땐 오답을 NEG 개만 뽑음."""
    db, idx, days, sample = args
    ps = _PERSONAS[idx]
    rng = np.random.default_rng(ps.seed + 7)
    out = []
    for d in days:
        prof, sc, progs = persona_day(db, ps, d)
        for k, (_now, chosen, cand) in enumerate(ps.picks.get(d, [])):
            cand = [c for c in cand if c in sc]
            if chosen not in cand or len(cand) < 2:
                continue
            others = [c for c in cand if c != chosen]
            if sample and len(others) > NEG:
                others = rng.choice(others, NEG, replace=False).tolist()
            gid = f"{ps.sid}:{d}:{k}"
            for c in [chosen, *others]:
                out.append((gid, c, ml.features(progs[c], sc[c], prof), c == chosen, sc[c].score))
    return out


# ───────── 재기 ─────────


def rank_of(scores: list[float], label: list[bool]) -> float:
    """정답의 등수 (동점은 공평하게 반씩)."""
    i = label.index(True)
    s = scores[i]
    higher = sum(1 for j, v in enumerate(scores) if v > s and j != i)
    ties = sum(1 for j, v in enumerate(scores) if v == s and j != i)
    return 1 + higher + ties / 2


def top1(groups: dict[str, list], key) -> float:
    hits = 0.0
    for rows in groups.values():
        r = rank_of([key(x) for x in rows], [x[3] for x in rows])
        hits += 1.0 if r == 1 else (0.5 if r == 1.5 else 0.0)
    return hits / max(1, len(groups))


def served(groups: dict[str, list], db: str, personas: dict[str, Persona]) -> float:
    """서버와 똑같이: 그날 엔진 점수 전체에 ml.apply 를 건 뒤, 그 시각 후보 중 1등 비율."""
    hits = 0.0
    cache: dict[tuple[str, int], dict] = {}
    for gid, rows in groups.items():
        sid, d, _k = gid.split(":")
        key = (sid, int(d))
        if key not in cache:
            ps = personas[sid]
            prof, sc, _ = persona_day(db, ps, int(d))
            cache[key] = ml.apply(day_data(db, int(d))["programs"], prof, sc)
        s = cache[key]
        r = rank_of([s[x[1]].score for x in rows], [x[3] for x in rows])
        hits += 1.0 if r == 1 else (0.5 if r == 1.5 else 0.0)
    return hits / max(1, len(groups))


def plan_hit(db: str, ps: Persona, d: int) -> float:
    """그날 하루표에 실제 고른 방송이 든 비율."""
    dd = day_data(db, d)
    before = [lg for lg in ps.logs if lg.started_at < dd["start"]]
    prof = build_profile(before, _senior(ps), dd["start"].date(), dd["extra"].channels, dd["extra"].links)
    plan = build_plan(
        dd["programs"],
        [],
        _senior(ps),
        prof,
        RuleSet([], dd["start"].date()),
        dd["start"].date(),
        dd["extra"],
    )
    ids = {e.program_id for e in plan}
    chosen = [c for _n, c, _ in ps.picks.get(d, [])]
    return sum(c in ids for c in chosen) / max(1, len(chosen))


def main(argv: list[str] | None = None) -> None:
    import lightgbm as lgb

    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--n", type=int, default=240, help="가상 어르신 수 (2/3 학습, 1/3 시험)")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--plain", action="store_true", help="채널 요인 없는 세계")
    ap.add_argument("--plan", type=int, default=40, help="하루표 적중을 잴 시험 어르신 수 (0 이면 안 잼)")
    ap.add_argument("--save", action="store_true", help="ml_model.json 저장")
    a = ap.parse_args(argv)
    t0 = time.time()
    for d in range(1, DAYS + 1):
        day_data(a.db, d)
    t = tiers(a.db)
    personas = make_personas(a.db, a.n, a.seed)
    for ps in personas:
        live(a.db, ps, t, a.plain)
    n_tr = a.n * 2 // 3
    test = personas[n_tr:]
    _PERSONAS[:] = personas
    print(
        f"세계 준비 {time.time() - t0:.0f}초 · 어르신 {a.n} · 선택 {sum(len(v) for ps in personas for v in ps.picks.values())}",
        file=sys.stderr,
    )

    with mp.get_context("fork").Pool(4) as pool:
        tr = [
            r for rows in pool.map(rows_for, [(a.db, i, TRAIN_DAYS, True) for i in range(n_tr)]) for r in rows
        ]
        te = [
            r
            for rows in pool.map(rows_for, [(a.db, i, TEST_DAYS, False) for i in range(n_tr, a.n)])
            for r in rows
        ]
    print(f"특징 {time.time() - t0:.0f}초 · 학습 줄 {len(tr)} · 시험 줄 {len(te)}", file=sys.stderr)

    def arrays(rows):
        rng = np.random.default_rng(1)
        groups: dict[str, list] = defaultdict(list)
        for r in rows:
            groups[r[0]].append(r)
        keys = sorted(groups)
        x, y, g = [], [], []
        for k in keys:
            rs = list(groups[k])
            rng.shuffle(rs)  # 정답이 늘 첫 줄이면 동점 때 점수가 부풀려짐 (D95 함정)
            x += [r[2] for r in rs]
            y += [int(r[3]) for r in rs]
            g.append(len(rs))
        return np.array(x), np.array(y), g, groups

    xtr, ytr, gtr, _ = arrays(tr)
    _, _, _, gte = arrays(te)
    params = {
        "objective": "lambdarank", "learning_rate": 0.08, "num_leaves": 15, "min_data_in_leaf": 40,
        "bagging_fraction": 0.8, "bagging_freq": 1, "feature_fraction": 0.9, "seed": a.seed, "verbose": -1,
        "num_threads": 4, "deterministic": True,
    }  # fmt: skip
    booster = lgb.train(params, lgb.Dataset(xtr, ytr, group=gtr), num_boost_round=120)
    dump = booster.dump_model()
    dump["feature_names_kr"] = list(ml.FEATURES)
    dump["meta"] = {
        "made": datetime.now().isoformat(timespec="seconds"),
        "world": "plain" if a.plain else "channel",
        "personas": a.n,
        "seed": a.seed,
        "note": "가상 시청자로 학습 (실제 시청 기록 아님)",
    }
    pred = {
        (r[0], r[1]): float(v) for r, v in zip(te, booster.predict(np.array([r[2] for r in te])), strict=True)
    }
    res = {
        "엔진 1등 적중": top1(gte, lambda r: r[4]),
        "모델 1등 적중": top1(gte, lambda r: pred[(r[0], r[1])]),
    }
    # 서버 경로(ml.apply)로 재기: 방금 만든 모델을 임시로 꽂음
    tmp = ml.MODEL_FILE.with_suffix(".eval.json")
    tmp.write_text(json.dumps(dump), encoding="utf-8")
    old_file = ml.MODEL_FILE
    ml.MODEL_FILE = tmp
    ml.model.cache_clear()
    try:
        by_sid = {ps.sid: ps for ps in personas}
        mode = config.ML_MODE
        config.ML_MODE = "on"  # 기본은 꺼짐이라, 잴 때만 켬
        try:
            res["서버 경로(섞음) 1등 적중"] = served(gte, a.db, by_sid)
        finally:
            config.ML_MODE = mode
        if a.plan:
            sub = test[: a.plan]
            mode = config.ML_MODE
            config.ML_MODE = "off"
            off = [plan_hit(a.db, ps, d) for ps in sub for d in TEST_DAYS]
            config.ML_MODE = "on"
            on = [plan_hit(a.db, ps, d) for ps in sub for d in TEST_DAYS]
            config.ML_MODE = mode
            res["하루표 적중(엔진)"] = sum(off) / len(off)
            res["하루표 적중(엔진+모델)"] = sum(on) / len(on)
    finally:
        ml.MODEL_FILE = old_file
        ml.model.cache_clear()
        tmp.unlink(missing_ok=True)
    gain = booster.feature_importance("gain")
    top = sorted(zip(ml.FEATURES, gain, strict=True), key=lambda kv: -kv[1])[:6]
    dump["meta"]["eval"] = {k: round(v, 4) for k, v in res.items()}
    print(
        json.dumps(
            {"세계": dump["meta"]["world"], **{k: f"{v:.1%}" for k, v in res.items()}}, ensure_ascii=False
        )
    )
    print("중요 특징:", ", ".join(f"{k} {v / max(1e-9, gain.sum()):.0%}" for k, v in top))
    print(f"걸린 시간 {time.time() - t0:.0f}초", file=sys.stderr)
    if a.save:
        ml.MODEL_FILE.write_text(json.dumps(dump, ensure_ascii=False), encoding="utf-8")
        print(f"저장: {ml.MODEL_FILE}", file=sys.stderr)


if __name__ == "__main__":
    main()
