"""B3: 이미 본 회차의 재방 감점 (네트워크 없음, 손으로 만든 방송·SQLite)."""

from datetime import date, datetime, timedelta

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.engine.rules import RuleSet
from app.engine_v2 import config
from app.engine_v2.extra import Extra, ProgramExtra, load_seen_episodes
from app.engine_v2.planner import build_plan, judge
from app.engine_v2.profile import build_profile
from app.models.db import Program, Senior, WatchLog

DAY = date(2026, 12, 4)
KEY = "title:drama"


def prog(pid, hour, series=KEY, ch="KBS1", minutes=60, day=4):
    start = datetime(2026, 12, day, hour)
    return Program(
        id=pid,
        channel_id=ch,
        title=f"방송 {pid}",
        series_key=series,
        genre="드라마",
        genres=["드라마"],
        start=start,
        end=start + timedelta(minutes=minutes),
        cast=[],
        is_new=False,
        is_live=False,
    )


def senior(**seed):
    return Senior(
        id="t", name="시험", age=75, wake_time="06:00", sleep_time="22:00", seed_prefs=seed, family_picks=[]
    )


def watch(series=KEY, ch="KBS1", day=3, hour=9, minutes=40):
    return WatchLog(
        senior_id="t",
        channel_id=ch,
        series_key=series,
        genre="드라마",
        genres=["드라마"],
        cast=[],
        started_at=datetime(2026, 12, day, hour),
        watched_min=minutes,
        how_started="chosen",
        cancelled=False,
    )


def run_judge(programs, extra, seen, logs=None, rules=None):
    s = senior()
    profile = build_profile(logs or [watch()], s, DAY)
    profile.seen_episodes = set(seen)
    out, _ = judge(programs, s, profile, rules or RuleSet([], DAY), DAY, extra)
    return {j.program.id: j for j in out}, profile


def judged(programs, extra, seen, logs=None, rules=None):
    return {k: j.why_out for k, j in run_judge(programs, extra, seen, logs, rules)[0].items()}


def scores(programs, extra, seen, logs=None):
    return {k: j.score for k, j in run_judge(programs, extra, seen, logs)[0].items()}


def extras(**eps):  # {pid: (episode, is_rerun)}
    return Extra(programs={pid: ProgramExtra(episode=e, is_rerun=r) for pid, (e, r) in eps.items()})


def test_default_is_a_penalty_not_an_exclusion():
    assert config.SEEN_RERUN_PENALTY == 0.30
    ps = [prog("re", 9)]
    got = judged(ps, extras(re=("7", True)), {(KEY, "7")})
    assert got["re"] is None  # 후보에 그대로 남음


def test_seen_episode_rerun_loses_the_penalty():
    ps = [prog("re", 9)]
    ex = extras(re=("7", True))
    seen = scores(ps, ex, {(KEY, "7")})["re"]
    fresh = scores(ps, ex, set())["re"]
    assert round(fresh - seen, 6) == config.SEEN_RERUN_PENALTY


def test_penalty_only_for_seen_episode_reruns():
    ps = [prog("re8", 9), prog("new7", 12, series="title:other"), prog("unk", 15, series="title:unk")]
    ex = extras(re8=("8", True), new7=("7", False), unk=("7", None))
    seen = {(KEY, "7"), ("title:other", "7"), ("title:unk", "7")}
    logs = [watch(), watch(series="title:other"), watch(series="title:unk")]
    assert scores(ps, ex, seen, logs) == scores(
        ps, ex, set(), logs
    )  # 안 본 회차의 재방·본방·재방 여부 모름은 그대로


def test_unknown_episode_or_rerun_flag_changes_nothing():
    ps = [prog("a", 9), prog("b", 12, series="title:b")]
    ex = Extra(
        programs={
            "a": ProgramExtra(episode=None, is_rerun=True),  # 회차를 모름
            "b": ProgramExtra(episode="7", is_rerun=None),  # 재방 여부를 모름
        }
    )
    seen = {(KEY, "7"), ("title:b", "7")}
    assert scores(ps, ex, seen) == scores(ps, ex, set())
    assert scores(ps, Extra(), seen) == scores(ps, Extra(), set())  # 보강 칸이 아예 없을 때


def test_remains_when_no_other_candidate_but_loses_to_a_fresh_one():
    # 겹치는 두 방송: 새 회차가 있으면 그쪽이 뽑히고, 없으면 본 회차 재방이 그대로 뽑힌다
    s = senior()
    profile = build_profile([watch(), watch(series="title:b")], s, DAY)
    profile.seen_episodes = {(KEY, "7")}
    rules = RuleSet([], DAY)
    both = [prog("re", 9), prog("fresh", 9, series="title:b")]
    plan = build_plan(both, [], s, profile, rules, DAY, extras(re=("7", True), fresh=("3", False)))
    assert [e.program_id for e in plan if e.kind == "pick"] == ["fresh"]
    plan = build_plan([prog("re", 9)], [], s, profile, rules, DAY, extras(re=("7", True)))
    assert [e.program_id for e in plan if e.kind == "pick"] == ["re"]


def test_pinned_rule_is_not_blocked_by_the_penalty():
    from app.models.db import UserRule

    rule = UserRule(senior_id="t", kind="pin", target_type="series", target=KEY, active=True)
    s = senior()
    profile = build_profile([watch()], s, DAY)
    profile.seen_episodes = {(KEY, "7")}
    plan = build_plan([prog("re", 9)], [], s, profile, RuleSet([rule], DAY), DAY, extras(re=("7", True)))
    assert "re" in {e.program_id for e in plan if e.kind == "pick"}


def test_guaranteed_strong_series_is_kept_even_if_all_airings_are_seen_reruns():
    # 강한 선호 시리즈의 보장은 감점과 상관없이 그날 방송이 있으면 하루 1번 (기존 규칙 그대로)
    s = senior(series=[KEY])
    profile = build_profile([], s, DAY)
    profile.seen_episodes = {(KEY, "7")}
    got, _ = run_judge_with(profile, [prog("re", 9)], extras(re=("7", True)))
    assert got["re"].guaranteed and got["re"].why_out is None


def run_judge_with(profile, programs, extra):
    out, _ = judge(programs, senior(series=[KEY]), profile, RuleSet([], DAY), DAY, extra)
    return {j.program.id: j for j in out}, _


def test_hard_exclusion_still_available_with_none(monkeypatch):
    monkeypatch.setattr(config, "SEEN_RERUN_PENALTY", None)
    ps = [prog("re", 9)]
    assert judged(ps, extras(re=("7", True)), {(KEY, "7")})["re"] == "이미 본 회차 재방"
    from app.models.db import UserRule

    rule = UserRule(senior_id="t", kind="pin", target_type="series", target=KEY, active=True)
    assert (
        judged(ps, extras(re=("7", True)), {(KEY, "7")}, rules=RuleSet([rule], DAY))["re"]
        != "이미 본 회차 재방"
    )


def test_switch_off_restores_old_behavior(monkeypatch):
    monkeypatch.setattr(config, "SKIP_SEEN_RERUN", False)
    ps = [prog("re", 9)]
    ex = extras(re=("7", True))
    assert scores(ps, ex, {(KEY, "7")}) == scores(ps, ex, set())


# ── 기록 → 본 회차 찾기 (programs 표) ──


def make_db(with_episode: bool = True) -> Session:
    engine = create_engine("sqlite://")
    cols = ", episode varchar" if with_episode else ""
    with engine.begin() as c:
        c.execute(text("create table channels (id varchar primary key)"))
        c.execute(
            text(
                "create table programs (id varchar primary key, channel_id varchar, series_key varchar, "
                f'start datetime, "end" datetime{cols})'
            )
        )
        rows = [  # 12/3 09:00 KBS1 7회 (본방), 12/3 13:00 KBS1 8회, 12/3 09:00 MBC 9회(다른 채널)
            ("p1", "KBS1", KEY, "2026-12-03 09:00:00", "2026-12-03 10:00:00", "7"),
            ("p2", "KBS1", KEY, "2026-12-03 13:00:00", "2026-12-03 14:00:00", "8"),
            ("p3", "MBC", KEY, "2026-12-03 09:00:00", "2026-12-03 10:00:00", "9"),
            ("p4", "KBS1", KEY, "2026-12-03 11:00:00", "2026-12-03 12:00:00", None),
        ]
        for pid, ch, key, s, e, ep in rows:
            if with_episode:
                c.execute(
                    text("insert into programs values (:i,:c,:k,:s,:e,:ep)"),
                    {"i": pid, "c": ch, "k": key, "s": s, "e": e, "ep": ep},
                )
            else:
                c.execute(
                    text("insert into programs values (:i,:c,:k,:s,:e)"),
                    {"i": pid, "c": ch, "k": key, "s": s, "e": e},
                )
    return Session(engine)


def test_loader_finds_episode_from_channel_and_time():
    s = make_db()
    day_start = datetime(2026, 12, 4)
    # 09:30 에 켠 KBS1 → 09:00~10:00 방송의 7회. 13:00 정각 → 8회
    logs = [watch(hour=9), watch(hour=13)]
    logs[0].started_at = datetime(2026, 12, 3, 9, 30)
    assert load_seen_episodes(s, logs, day_start, 60) == {(KEY, "7"), (KEY, "8")}


def test_loader_ignores_short_cancelled_wrong_channel_unknown_episode_and_old_logs():
    s = make_db()
    day_start = datetime(2026, 12, 4)
    short = watch(hour=9, minutes=2)
    cancelled = watch(hour=13)
    cancelled.cancelled = True
    other_channel = watch(ch="EBS", hour=9)
    no_episode = watch(hour=11)  # 편성표에 회차가 없음
    old = watch(day=3, hour=9)
    assert load_seen_episodes(s, [short, cancelled, other_channel, no_episode], day_start, 60) == set()
    assert load_seen_episodes(s, [old], datetime(2027, 3, 1), 60) == set()  # 60일보다 오래된 기록은 안 봄


def test_loader_without_episode_column_is_empty():
    s = make_db(with_episode=False)
    assert load_seen_episodes(s, [watch(hour=9)], datetime(2026, 12, 4), 60) == set()
