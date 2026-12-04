"""시나리오 실행 → 지표 → 결과 저장 / 기준판과 비교.

시나리오 = 시청자 5명 × 평가일 3일 × 정보 단계 5 × 출연진(있음/지움) = 150번
- 정보 단계: 없음(설정·기록 없음) / 설정만(says) / 1일·2일·3일(설정 + 평가일 바로 앞 N일 시뮬레이션 기록)
- 출연진 지움: 표는 그대로, 실행할 때만 방송을 읽어 올 때 cast 를 비우고 시청 기록에도 cast 를 안 넣음
- 엔진은 app.engine.service.make_schedule 을 그대로 부른다 (점수 코드 안 고침).
  가상 시청자·기록은 a_dev 안 트랜잭션에 넣고, 하루표를 만든 뒤 전부 되돌린다 → a_dev 는 늘 복사본 그대로
"""

import json
import subprocess
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta
from pathlib import Path
from statistics import mean
from typing import Any

from sqlalchemy import Engine, event, text
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app.engine.preference import build_profile
from app.engine.service import make_schedule
from app.models.db import Program, Senior, WatchLog

from . import db
from .sim import Persona, Prog, simulate_day, will_watch

HERE = Path(__file__).parent
RESULTS = HERE / "results"
EVAL_DAYS = [date(2026, 12, 4), date(2026, 12, 6), date(2026, 12, 8)]
STAGES = ["없음", "설정만", "1일", "2일", "3일"]
CAST_MODES = ["있음", "지움"]
HISTORY_DAYS = {"없음": 0, "설정만": 0, "1일": 1, "2일": 2, "3일": 3}

# ── 출연진 지움 (실행 중에만): 방송을 읽어 올 때 cast 를 비운다. set_committed_value 라 DB 에는 안 써짐 ──
_hide_cast = False


@event.listens_for(Program, "load")
def _maybe_hide_cast(target: Program, _ctx: Any) -> None:
    if _hide_cast:
        set_committed_value(target, "cast", [])


def load_personas() -> list[Persona]:
    raw = json.loads((HERE / "personas.json").read_text(encoding="utf-8"))
    return [Persona(**p) for p in raw["personas"]]


def load_programs(engine: Engine) -> dict[date, list[Prog]]:
    """시뮬레이터용 편성 (search_path = 개인 스키마). 시작 날짜별로."""
    out: dict[date, list[Prog]] = defaultdict(list)
    q = 'select id, channel_id, title, series_key, genre, genres, start, "end", "cast" from programs'
    with engine.connect() as c:
        for r in c.execute(text(q)):
            p = Prog(r[0], r[1], r[2], r[3], r[4], tuple(r[5] or []), r[6], r[7], tuple(r[8] or []))
            out[p.start.date()].append(p)
    return out


def reason_kind(reason: str) -> str:
    for key, kind in [
        ("님이 나와요", "인물"),
        ("자주 보시는 프로그램", "시리즈"),
        ("좋아하시는", "장르"),
        ("이 시간에", "시간대"),
        ("생방송", "새 회차·생방송"),
        ("새로 하는", "새 회차·생방송"),
        ("가족이", "가족 추천"),
        ("채널을 그대로", "채널 유지"),
        ("빈 시간에", "LG 빈 시간"),
        ("매일 챙겨", "챙김 규칙"),
        ("오늘 볼 만한", "기본"),
    ]:
        if key in reason:
            return kind
    return "기타"


def _minutes(a: datetime, b: datetime) -> float:
    return max(0.0, (b - a).total_seconds() / 60)


def measure(
    items: list[dict[str, Any]],
    persona: Persona,
    day: date,
    progs: dict[str, Prog],
    watch_ids: list[str],
    top_cast: list[str],
) -> dict[str, Any]:
    wake = datetime.combine(day, time.fromisoformat(persona.wake))
    sleep = datetime.combine(day, time.fromisoformat(persona.sleep))
    clip = lambda i: (max(wake, i["start"]), min(sleep, i["end"]))
    total = sum(_minutes(*clip(i)) for i in items)
    picks = [i for i in items if i["kind"] == "pick"]
    liked = sum(
        _minutes(*clip(i))
        for i in picks
        if i["program_id"] in progs and persona.likes(progs[i["program_id"]])
    )
    covered, cur = 0.0, wake
    for s, e in sorted(clip(i) for i in items):
        s = max(s, cur)
        if e > s:
            covered += _minutes(s, e)
            cur = e
    genre_min: Counter[str] = Counter()
    for i in picks:
        p = progs.get(i["program_id"])
        if p:
            genre_min[p.genre] += _minutes(*clip(i))
    series = [progs[i["program_id"]].series_key for i in picks if i["program_id"] in progs]
    pick_ids = {i["program_id"] for i in picks}
    truth_cast = persona.truth["cast"]
    return {
        "적중률": round(liked / total, 3) if total else 0.0,
        "챙김률": round(len(set(watch_ids) & pick_ids) / len(watch_ids), 3) if watch_ids else None,
        "선호인물예측": round(len(set(top_cast) & set(truth_cast)) / len(truth_cast), 3),
        "빈시간분": round(_minutes(wake, sleep) - covered),
        "장르쏠림": round(max(genre_min.values()) / sum(genre_min.values()), 3) if genre_min else 0.0,
        "쏠린장르": genre_min.most_common(1)[0][0] if genre_min else "",
        "같은프로반복": len(series) - len(set(series)),
        "이유종류": sorted({reason_kind(i["reason"]) for i in items}),
        "하루표칸": len(items),
        "볼방송수": len(watch_ids),
    }


def _logs_for(views: list, senior_id: str, hide_cast: bool) -> list[WatchLog]:
    return [
        WatchLog(
            senior_id=senior_id,
            channel_id=v.prog.channel_id,
            series_key=v.prog.series_key,
            genre=v.prog.genre,
            genres=list(v.prog.genres),
            cast=[] if hide_cast else list(v.prog.cast),
            started_at=v.started_at,
            watched_min=round(v.minutes, 1),
            feedback="none",
            how_started=v.how,
            cancelled=False,
        )
        for v in views
    ]


def run_all(engine: Engine) -> dict[str, Any]:
    global _hide_cast
    personas = load_personas()
    by_day = load_programs(engine)
    by_id = {p.id: p for ps in by_day.values() for p in ps}
    sims: dict[tuple[str, date], list] = {}

    def sim(persona: Persona, d: date) -> list:
        if (persona.id, d) not in sims:
            sims[(persona.id, d)] = simulate_day(persona, d, by_day.get(d, []))
        return sims[(persona.id, d)]

    runs = []
    for persona in personas:
        for day in EVAL_DAYS:
            watch_ids = will_watch(sim(persona, day))
            for stage in STAGES:
                hist = [day - timedelta(days=k) for k in range(HISTORY_DAYS[stage], 0, -1)]
                views = [v for d in hist for v in sim(persona, d)]
                seed = {} if stage == "없음" else dict(persona.says)
                for cast_mode in CAST_MODES:
                    hide = cast_mode == "지움"
                    sid = f"bench_{persona.id}"
                    with engine.connect() as conn:
                        outer = conn.begin()
                        try:
                            session = Session(
                                bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False
                            )
                            senior = Senior(
                                id=sid,
                                name=persona.name,
                                age=persona.age,
                                wake_time=persona.wake,
                                sleep_time=persona.sleep,
                                pref_source="self" if seed else "none",
                                seed_prefs=seed,
                                family_picks=[],
                            )
                            logs = _logs_for(views, sid, hide)
                            session.add(senior)
                            session.add_all(logs)
                            session.flush()
                            _hide_cast = hide
                            resp = make_schedule(session, sid, day)
                            profile = build_profile(logs, senior, day)
                        finally:
                            _hide_cast = False
                            outer.rollback()  # 시청자·기록·plan_items 모두 되돌림
                    # 동점은 이름 순 (파이썬 set 순서는 실행마다 달라서)
                    top = [
                        n for n, v in sorted(profile.cast.items(), key=lambda kv: (-kv[1], kv[0])) if v > 0
                    ][:10]
                    items = [
                        {
                            "program_id": i.program_id,
                            "channel_id": i.channel_id,
                            "title": i.title,
                            "start": i.start,
                            "end": i.end,
                            "kind": i.kind,
                            "reason": i.reason,
                            "score": i.score,
                        }
                        for i in resp.items
                    ]
                    m = measure(items, persona, day, by_id, watch_ids, top)
                    runs.append(
                        {
                            "key": f"{persona.id}|{day.isoformat()}|{stage}|{cast_mode}",
                            "persona": persona.id,
                            "day": day.isoformat(),
                            "stage": stage,
                            "cast": cast_mode,
                            "logs": len(views),
                            "top_cast": top,
                            "items": [
                                {**i, "start": i["start"].isoformat(), "end": i["end"].isoformat()}
                                for i in items
                            ],
                            "metrics": m,
                        }
                    )
            print(f"  {persona.id} {day} 끝", flush=True)
    return {"runs": runs, "summary": summarize(runs)}


def summarize(runs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """시나리오(정보 단계 × 출연진)별 평균 (시청자 5명 × 평가일 3일 = 15번)."""
    out = []
    for stage in STAGES:
        for cast_mode in CAST_MODES:
            rs = [r["metrics"] for r in runs if r["stage"] == stage and r["cast"] == cast_mode]
            if not rs:
                continue

            def avg(k: str, rs: list = rs) -> float | None:
                vals = [x[k] for x in rs if x[k] is not None]
                return round(mean(vals), 3) if vals else None

            kinds = Counter(k for x in rs for k in x["이유종류"])
            out.append(
                {
                    "scenario": f"{stage} / 출연진 {cast_mode}",
                    "stage": stage,
                    "cast": cast_mode,
                    "n": len(rs),
                    "적중률": avg("적중률"),
                    "챙김률": avg("챙김률"),
                    "선호인물예측": avg("선호인물예측"),
                    "빈시간분": avg("빈시간분"),
                    "장르쏠림": avg("장르쏠림"),
                    "같은프로반복": avg("같은프로반복"),
                    "이유종류수": round(mean(len(x["이유종류"]) for x in rs), 2),
                    "이유종류": dict(kinds.most_common()),
                }
            )
    return out


def git_state() -> dict[str, Any]:
    def git(*args: str) -> str:
        return subprocess.run(
            ["git", *args], check=False, capture_output=True, text=True, cwd=HERE
        ).stdout.strip()

    return {
        "commit": git("rev-parse", "HEAD"),
        "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
        "dirty": bool(git("status", "--porcelain", "--", "../app")),  # 엔진·앱 코드에 커밋 안 된 변경이 있나
    }


def execute(engine: Engine) -> dict[str, Any]:
    print(f"시나리오 {5 * len(EVAL_DAYS) * len(STAGES) * len(CAST_MODES)}개 실행 (스키마 {db.schema_name()})")
    result = run_all(engine)
    return {
        "made_at": datetime.now().isoformat(timespec="seconds"),
        "schema": db.schema_name(),
        **git_state(),
        **result,
    }


def save(engine: Engine, name: str) -> int:
    result = execute(engine)
    RESULTS.mkdir(exist_ok=True)
    path = RESULTS / f"{name}.json"
    path.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"저장: {path} (커밋 {result['commit'][:10]}{' + 커밋 안 된 변경' if result['dirty'] else ''})")
    print_summary(result["summary"])
    return 0


def compare(engine: Engine, name: str) -> int:
    from .report import write_report

    path = RESULTS / f"{name}.json"
    if not path.exists():
        print(f"기준판이 없어요: {path} → 먼저 uv run python -m bench --save {name}")
        return 1
    before = json.loads(path.read_text(encoding="utf-8"))
    after = execute(engine)
    (RESULTS / "current.json").write_text(json.dumps(after, ensure_ascii=False, indent=1), encoding="utf-8")
    out, changed = write_report(before, after, name)
    print_summary(after["summary"])
    print(f"바뀐 하루표 칸 {changed}개 → {out}")
    return 0


def print_summary(summary: list[dict[str, Any]]) -> None:
    cols = ["적중률", "챙김률", "선호인물예측", "빈시간분", "장르쏠림", "같은프로반복", "이유종류수"]
    print("시나리오 | " + " | ".join(cols))
    for s in summary:
        print(f"{s['scenario']} | " + " | ".join(str(s[c]) for c in cols))
