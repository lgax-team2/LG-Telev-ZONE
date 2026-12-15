"""B3: 이미 본 회차의 재방 제외 (네트워크 없음, 손으로 만든 방송·SQLite)."""

from datetime import date, datetime, timedelta

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.engine.rules import RuleSet
from app.engine_v2 import config
from app.engine_v2.extra import Extra, ProgramExtra, load_seen_episodes
from app.engine_v2.planner import judge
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


def senior():
    return Senior(
        id="t", name="시험", age=75, wake_time="06:00", sleep_time="22:00", seed_prefs={}, family_picks=[]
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


def judged(programs, extra, seen, logs=None, rules=None):
    s = senior()
    profile = build_profile(logs or [watch()], s, DAY)
    profile.seen_episodes = set(seen)
    out, _ = judge(programs, s, profile, rules or RuleSet([], DAY), DAY, extra)
    return {j.program.id: j.why_out for j in out}


def extras(**eps):  # {pid: (episode, is_rerun)}
    return Extra(programs={pid: ProgramExtra(episode=e, is_rerun=r) for pid, (e, r) in eps.items()})


def test_seen_episode_rerun_is_excluded():
    ps = [prog("re", 9)]
    assert judged(ps, extras(re=("7", True)), {(KEY, "7")})["re"] == "이미 본 회차 재방"


def test_unseen_episode_rerun_and_seen_episode_first_run_are_kept():
    ps = [prog("re8", 9), prog("new7", 12, series="title:other")]
    ex = extras(re8=("8", True), new7=("7", False))
    got = judged(ps, ex, {(KEY, "7"), ("title:other", "7")}, logs=[watch(), watch(series="title:other")])
    assert got["re8"] != "이미 본 회차 재방"  # 안 본 회차의 재방은 그대로
    assert got["new7"] != "이미 본 회차 재방"  # 본방은 제외 대상이 아님


def test_unknown_episode_or_rerun_flag_changes_nothing():
    ps = [prog("a", 9), prog("b", 12, series="title:b"), prog("c", 15, series="title:c")]
    ex = Extra(
        programs={
            "a": ProgramExtra(episode=None, is_rerun=True),  # 회차를 모름
            "b": ProgramExtra(episode="7", is_rerun=None),  # 재방 여부를 모름
        }
    )
    got = judged(ps, ex, {(KEY, "7"), ("title:b", "7")})
    assert all(v != "이미 본 회차 재방" for v in got.values())
    empty = judged(ps, Extra(), set())  # 보강 칸이 아예 없을 때
    assert all(v != "이미 본 회차 재방" for v in empty.values())


def test_pinned_rule_keeps_seen_rerun():
    from app.models.db import UserRule

    rule = UserRule(senior_id="t", kind="pin", target_type="series", target=KEY, active=True)
    ps = [prog("re", 9)]
    got = judged(ps, extras(re=("7", True)), {(KEY, "7")}, rules=RuleSet([rule], DAY))
    assert got["re"] != "이미 본 회차 재방"


def test_switch_off_restores_old_behavior(monkeypatch):
    monkeypatch.setattr(config, "SKIP_SEEN_RERUN", False)
    ps = [prog("re", 9)]
    assert judged(ps, extras(re=("7", True)), {(KEY, "7")})["re"] != "이미 본 회차 재방"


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
