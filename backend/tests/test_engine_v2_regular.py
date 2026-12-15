"""B2: 매일 같은 시각 프로 고정 (네트워크 없음, 손으로 만든 방송·SQLite)."""

from datetime import date, datetime, timedelta

from app.engine.rules import RuleSet
from app.engine_v2 import config
from app.engine_v2.planner import build_plan, judge
from app.engine_v2.profile import build_profile
from app.engine_v2.reason import make_reason
from app.engine_v2.regular import RegularSlot, from_logs, from_schedule, merge
from app.models.db import Program, Senior, UserRule, WatchLog

DAY = date(2026, 12, 4)  # 금요일
KEY = "title:reg"


def prog(pid, hour, minute=0, series=None, ch="KBS1", minutes=60, genre="드라마", day=4):
    start = datetime(2026, 12, day, hour, minute)
    return Program(
        id=pid,
        channel_id=ch,
        title=f"방송 {pid}",
        series_key=series or f"title:{pid}",
        genre=genre,
        genres=[genre],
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


def watch(series=KEY, ch="KBS1", day=3, hour=19, minute=0, how="chosen", minutes=40):
    return WatchLog(
        senior_id="t",
        channel_id=ch,
        series_key=series,
        genre="드라마",
        genres=["드라마"],
        cast=[],
        started_at=datetime(2026, 12, day, hour, minute),
        watched_min=minutes,
        how_started=how,
        cancelled=False,
    )


def slot(series=KEY, ch="KBS1", hour=19, minute=0, source="log"):
    return RegularSlot(series, ch, hour * 60 + minute, source, 3)


def profile_with(slots, logs=None, **seed):
    p = build_profile(logs or [], senior(**seed), DAY)
    p.regular_slots = list(slots)
    return p


def judged(programs, slots, rules=None, logs=None, **seed):
    s = senior(**seed)
    prof = build_profile(logs or [], s, DAY)
    prof.regular_slots = list(slots)
    out, _floor = judge(programs, s, prof, rules or RuleSet([], DAY), DAY)
    return {j.program.id: j for j in out}, prof


def crowd():
    """점수 높은 시리즈를 로 많이 만들어 기준점을 올림 (정기 프로 점수가 낮아도 들어가는지 보려고)."""
    return [prog(f"x{h}", h, series=f"title:x{h}", ch="MBC", genre="뉴스") for h in range(6, 22) if h != 19]


# ── 판정: 기록 (a) ──


def test_log_rule_needs_two_days_within_tolerance():
    one = from_logs([watch(day=3)])
    two = from_logs([watch(day=2, minute=10), watch(day=3, minute=0)])
    far = from_logs([watch(day=2, hour=19), watch(day=3, hour=20)])  # 1시간 차이 → 같은 시각이 아님
    same_day = from_logs([watch(day=3, hour=19), watch(day=3, hour=19, minute=5)])  # 같은 날 두 번은 1일
    assert one == [] and far == [] and same_day == []
    assert [(s.series_key, s.channel_id, s.source, s.days) for s in two] == [(KEY, "KBS1", "log", 2)]
    assert 19 * 60 <= two[0].minute <= 19 * 60 + 10


def test_log_rule_ignores_left_on_tv_and_other_channel():
    assert from_logs([watch(day=2, how="continued"), watch(day=3, how="continued")]) == []
    assert (
        from_logs([watch(day=2, ch="KBS1"), watch(day=3, ch="MBC")]) == []
    )  # 채널이 다르면 같은 프로가 아님


def test_log_rule_makes_one_slot_per_time_cluster():
    logs = [watch(day=1, hour=9), watch(day=2, hour=9), watch(day=1, hour=19), watch(day=3, hour=19)]
    assert sorted(s.minute for s in from_logs(logs)) == [9 * 60, 19 * 60]


def test_build_profile_fills_regular_slots_from_logs():
    prof = build_profile([watch(day=2), watch(day=3)], senior(), DAY)
    assert [(s.series_key, s.source) for s in prof.regular_slots] == [(KEY, "log")]


# ── 판정: 초기 선택 + 편성표 (b) ──


def rows(series=KEY, ch="KBS1", days=(7, 8, 9, 10, 11), hour=8, minute=0):
    return [(series, ch, datetime(2026, 12, d, hour, minute + (d % 2) * 5)) for d in days]


def test_seed_rule_needs_four_weekdays_and_ignores_weekends():
    assert [s.source for s in from_schedule(rows(days=(7, 8, 9, 10)), [KEY])] == ["seed"]
    assert from_schedule(rows(days=(7, 8, 9)), [KEY]) == []
    assert from_schedule(rows(days=(7, 8, 9, 12, 13)), [KEY]) == []  # 12/12·13 은 주말
    assert from_schedule(rows(), []) == []  # 초기 선택에 없는 시리즈는 안 봄


def test_seed_rule_drops_filler_repeats_and_ambiguous_series():
    hourly = [(KEY, "KBS1", datetime(2026, 12, d, h)) for d in (7, 8, 9, 10) for h in (8, 9, 10)]  # 하루 3번
    assert from_schedule(hourly, [KEY]) == []
    many_channels = [r for ch in ("A", "B", "C", "D") for r in rows(ch=ch)]  # 채널 4곳 → 어느 것인지 모름
    assert from_schedule(many_channels, [KEY]) == []
    assert len(from_schedule([r for ch in ("A", "B") for r in rows(ch=ch)], [KEY])) == 2


def test_merge_keeps_log_slot_when_same_time_found_twice():
    a = RegularSlot(KEY, "KBS1", 19 * 60, "log", 3)
    b = RegularSlot(KEY, "KBS1", 19 * 60 + 10, "seed", 5)
    assert merge([a], [b]) == [a]


# ── 배치 ──


def test_regular_program_is_pinned_even_with_low_score():
    ps = crowd() + [prog("reg", 19, series=KEY)]
    got, _ = judged(ps, [slot()])
    assert got["reg"].regular and got["reg"].guaranteed and got["reg"].why_out is None
    s = senior()
    prof = profile_with([slot()])
    plan = build_plan(ps, [], s, prof, RuleSet([], DAY), DAY)
    assert "reg" in {e.program_id for e in plan if e.kind == "pick"}


def test_not_pinned_when_cancelled_or_time_differs_much():
    far = [prog("reg", 21, series=KEY)]  # 평소 19시인데 21시
    cancelled = [prog("other", 19, series="title:other")]  # 그날 그 프로는 편성 없음
    for ps in (crowd() + far, crowd() + cancelled):
        got, _ = judged(ps, [slot()])
        assert not any(j.regular for j in got.values())


def test_tolerance_is_15_minutes():
    ok = judged(crowd() + [prog("reg", 19, 15, series=KEY)], [slot()])[0]["reg"]
    late = judged(crowd() + [prog("reg", 19, 16, series=KEY)], [slot()])[0]["reg"]
    assert ok.regular and not late.regular


def test_closest_airing_to_usual_time_is_fixed():
    ps = crowd() + [
        prog("early", 18, 50, series=KEY, minutes=20),
        prog("exact", 19, 0, series=KEY, minutes=20),
    ]
    got, _ = judged(ps, [slot()])
    assert got["exact"].regular and not got["early"].regular


def test_at_most_four_regular_per_day_and_best_scores_win():
    keys = [f"title:r{i}" for i in range(6)]
    ps = [prog(f"r{i}", 7 + 2 * i, series=k, ch="MBC") for i, k in enumerate(keys)]
    slots = [slot(series=k, ch="MBC", hour=7 + 2 * i) for i, k in enumerate(keys)]
    got, _ = judged(ps, slots)
    assert sum(j.regular for j in got.values()) == config.REGULAR_MAX_PER_DAY == 4


def test_overlapping_regulars_keep_only_the_preferred_one():
    ps = [prog("a", 19, series="title:a", ch="A"), prog("b", 19, 10, series="title:b", ch="B")]
    slots = [slot(series="title:a", ch="A"), slot(series="title:b", ch="B", minute=10)]
    logs = [watch(series="title:b", ch="B", day=d, minute=10) for d in (1, 2, 3)]  # b 를 더 좋아함
    got, _ = judged(ps, slots, logs=logs)
    assert got["b"].regular and not got["a"].regular


def test_rule_pinned_program_wins_over_overlapping_regular():
    rule = UserRule(senior_id="t", kind="pin", target_type="series", target="title:p", active=True)
    ps = [prog("reg", 19, series=KEY), prog("p", 19, 5, series="title:p", ch="MBC")]
    got, _ = judged(ps, [slot()], rules=RuleSet([rule], DAY))
    assert not got["reg"].regular


def test_regular_beats_overlapping_strong_series_guarantee():
    # 강한 선호 시리즈(설정)의 보장 방송이 정기 프로와 겹치면 정기 프로가 먼저, 보장은 내려감
    ps = [prog("reg", 19, series=KEY), prog("fav", 19, 10, series="title:fav", ch="MBC")]
    got, prof = judged(ps, [slot()], series=["title:fav"])
    assert prof.strong_series == ["title:fav"]
    assert got["reg"].regular and got["reg"].guaranteed
    assert not got["fav"].guaranteed


def test_regular_airing_is_kept_over_better_scored_other_airing_of_same_series():
    ps = [prog("reg", 19, series=KEY), prog("other", 8, series=KEY)]
    logs = [watch(day=d, hour=8) for d in (1, 2)]  # 아침 기록이 있어 아침 방송이 점수는 더 높음
    got, _ = judged(ps, [slot()], logs=logs)
    assert got["reg"].regular and got["other"].why_out == "같은 시리즈 다른 시간"


def test_switch_off_turns_pinning_off(monkeypatch):
    monkeypatch.setattr(config, "REGULAR_PIN", False)
    got, _ = judged(crowd() + [prog("reg", 19, series=KEY)], [slot()])
    assert not any(j.regular for j in got.values())


def test_seen_rerun_is_not_pinned():
    from app.engine_v2.extra import Extra, ProgramExtra

    s = senior()
    prof = profile_with([slot()])
    prof.seen_episodes = {(KEY, "7")}
    extra = Extra(programs={"reg": ProgramExtra(episode="7", is_rerun=True)})
    out, _ = judge([prog("reg", 19, series=KEY)], s, prof, RuleSet([], DAY), DAY, extra)
    assert out[0].why_out == "이미 본 회차 재방" and not out[0].regular


# ── 이유 문구 ──


def test_reason_says_usual_time_for_log_and_seed_slots():
    s = senior()
    for source, expect in (
        ("log", "매일 이 시간에 보시던"),
        ("seed", "매일 이 시간에 하는, 좋아하신다고 한"),
    ):
        prof = profile_with([slot(source=source)])
        plan = build_plan(crowd() + [prog("reg", 19, series=KEY)], [], s, prof, RuleSet([], DAY), DAY)
        e = next(e for e in plan if e.program_id == "reg")
        assert make_reason(e, prof).startswith(expect)
    e_other = next(e for e in plan if e.program_id == "x8")
    assert "매일 이 시간" not in make_reason(e_other, prof)


def test_load_schedule_rows_reads_only_wanted_series_in_range():
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import Session

    from app.engine_v2.extra import load_schedule_rows

    engine = create_engine("sqlite://")
    with engine.begin() as c:
        c.execute(
            text(
                "create table programs (id varchar primary key, channel_id varchar, series_key varchar, start datetime)"
            )
        )
        for i, (key, start) in enumerate(
            [
                (KEY, "2026-12-03 08:00:00"),
                (KEY, "2026-12-04 08:00:00"),
                (KEY, "2026-11-20 08:00:00"),
                ("title:o", "2026-12-03 08:00:00"),
            ]
        ):
            c.execute(
                text("insert into programs values (:i, 'KBS1', :k, :s)"), {"i": f"p{i}", "k": key, "s": start}
            )
    with Session(engine) as s:
        got = load_schedule_rows(s, [KEY], datetime(2026, 11, 27), datetime(2026, 12, 5))
        assert sorted(r[2] for r in got) == [datetime(2026, 12, 3, 8), datetime(2026, 12, 4, 8)]
        assert load_schedule_rows(s, [], datetime(2026, 11, 27), datetime(2026, 12, 5)) == []
