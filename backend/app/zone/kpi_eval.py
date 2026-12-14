"""KPI 오프라인 비교 (12/14): '장르 인기순' 기준선 vs 지금 하루표(팀 v2). **가상 어르신 오프라인 값**이지 실측이 아니다.

- 가상 어르신·편성·7일 시청 기록은 eval.py 와 같은 것을 쓴다 (숨긴 '진짜 취향'으로 기록을 만듦, 엔진은 기록만 봄).
- 8일째 하루표: 지금 = 팀 v2 build_plan (load_inputs 그대로) / 기준선 A = 같은 시각 칸마다, 그때 방송 중인 것 중
  모든 가상 어르신이 많이 본 장르(인기순) 1위. 칸 시각·개수는 같게 맞춤 (칸 고르기만 비교).
- 받아들일 확률(가정, 두 쪽에 똑같이 적용): p = 0.1 + 0.85 × 그 방송 주제 취향 비중 × (즐겨 보는 프로그램 1.0 · 아니면 0.5)
  → 모형 값이므로 숫자 크기보다 두 쪽 차이만 본다. 모형 없는 값으로 '진짜 취향 주제 칸 비율'도 같이 낸다.
- 지표: 첫 편성 수용률(07시 뒤 첫 칸) · 편성 유지율(07~22시 칸 평균) · 첫 1시간 거절 예상 수(≈ 직접 채널 돌린 횟수 하한)

실행: cd backend && uv run python -m app.zone.kpi_eval [--n 2] [--seed 0] [--epg 스냅샷.json]
"""

import argparse
from collections import defaultdict
from datetime import datetime, time, timedelta
from statistics import mean

from sqlalchemy import select

from ..engine_v2.planner import build_plan
from ..engine_v2.service import load_inputs
from ..models.db import Program, WatchLog
from . import eval as ev
from .themes import themes_of

HISTORY_DAYS = 7
ON, OFF = time(7), time(22)


def accept_p(person: ev.Person, p, n: int) -> float:
    ks = themes_of(p) or ["etc"]
    taste = person.taste(n)
    w = max(taste.get(k, 0.0) for k in ks)
    liked = any(getattr(p, "series_key", None) in person.fav.get(k, ()) for k in ks)
    return min(0.95, 0.1 + 0.85 * w * (1.0 if liked else 0.5))


def in_taste(person: ev.Person, p, n: int) -> bool:
    return bool(set(themes_of(p) or ["etc"]) & person.tops(n))


def genre_popularity(s) -> dict[str, float]:
    pop: dict[str, float] = defaultdict(float)
    for lg in s.scalars(select(WatchLog)):
        pop[lg.genre] += lg.watched_min
    return pop


def baseline_pick(programs: list[Program], t: datetime, pop: dict[str, float]) -> Program | None:
    on = [p for p in programs if p.start <= t < p.end]
    return max(on, key=lambda p: (pop.get(p.genre, 0.0), p.channel_id), default=None)


def arm_metrics(
    person: ev.Person, slots: list[tuple[datetime, datetime, object]], n: int, on: datetime
) -> dict[str, float]:
    """slots = (칸 시작, 칸 끝, 그 칸에 튼 방송). 칸 시각은 두 쪽이 같다."""
    ps = [accept_p(person, p, n) for _, _, p in slots]
    hour = sum(1 - q for (st, _, _), q in zip(slots, ps, strict=True) if st < on + timedelta(hours=1))
    mins = [max(1.0, (en - st).total_seconds() / 60) for st, en, _ in slots]
    taste = sum(m for (_, _, p), m in zip(slots, mins, strict=True) if in_taste(person, p, n)) / sum(mins)
    return {"first": ps[0], "keep": mean(ps), "hour_rejects": hour, "taste_share": taste}


def run(epg: str | None = None, n: int = 2, seed: int = 0) -> dict[str, dict[str, float]]:
    day_n = HISTORY_DAYS + 1
    s = ev.build_db(epg, day_n)
    people = ev.make_people(s, n, seed)
    for k in range(1, HISTORY_DAYS + 1):
        for person in people:
            ev.simulate_day(s, person, k)
    s.commit()
    pop = genre_popularity(s)
    day = ev.DAY1 + timedelta(days=day_n - 1)
    on, off = datetime.combine(day, ON), datetime.combine(day, OFF)
    rows: dict[str, list[dict[str, float]]] = {"A 장르 인기순": [], "지금 하루표(v2)": []}
    for person in people:
        x = load_inputs(s, person.sid, day)
        entries = build_plan(x.programs, x.lg, x.senior, x.profile, x.rules, day, x.extra)
        entries = [e for e in entries if on <= e.start < off or (e.start < on < e.end)]
        if not entries:
            continue
        ours, base = [], []
        for e in entries:
            b = baseline_pick(x.programs, max(e.start, on), pop)
            if b is None:
                continue
            ours.append((max(e.start, on), e.end, e.source))
            base.append((max(e.start, on), e.end, b))
        if not ours:
            continue
        rows["지금 하루표(v2)"].append(arm_metrics(person, ours, day_n, on))
        rows["A 장르 인기순"].append(arm_metrics(person, base, day_n, on))
    s.close()
    return {
        arm: {k: round(mean(r[k] for r in rs), 3) for k in rs[0]} | {"people": len(rs)}
        for arm, rs in rows.items()
        if rs
    }


def report(res: dict[str, dict[str, float]]) -> str:
    lines = [
        "※ 가상 어르신 오프라인 값 (받아들일 확률은 가정 모형). 실측 아님",
        "| 묶음 | 사람 | 첫 편성 수용률 | 편성 유지율 | 첫 1시간 거절 예상 | 진짜 취향 주제 칸 비율 |",
        "|---|---|---|---|---|---|",
    ]
    for arm, m in res.items():
        lines.append(
            f"| {arm} | {m['people']} | {m['first']:.0%} | {m['keep']:.0%} | {m['hour_rejects']:.2f}회 | {m['taste_share']:.0%} |"
        )
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--epg")
    ap.add_argument("--n", type=int, default=2)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    print(report(run(a.epg, a.n, a.seed)))


if __name__ == "__main__":
    main()
