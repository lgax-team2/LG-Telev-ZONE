"""실시간 칸 고르기: 고른 칸 사이 15분 미만 틈(영상이 못 들어가는 빈 시간)에 감점 (여행 ZONE 만, 12/15 시험)."""

from datetime import datetime, timedelta
from itertools import pairwise
from types import SimpleNamespace

from app.zone import config, planner
from app.zone.reader import Cand
from app.zone.themes import BY_KEY

DAY = datetime(2026, 12, 1)


def slot(pid, start_min, mins, score):
    s = DAY + timedelta(minutes=start_min)
    p = SimpleNamespace(
        id=pid, title=pid, series_key=pid, start=s, end=s + timedelta(minutes=mins), channel_id="KBS1"
    )
    return planner.Slot(Cand(p, score, 9), score, ["travel"])


def ids(chosen):
    return [x.program.id for x in chosen]


def test_penalty_prefers_one_long_slot_over_two_with_a_short_gap():
    a, b, c = slot("a", 540, 60, 0.5), slot("b", 608, 60, 0.5), slot("c", 540, 128, 0.3)  # a~b 사이 8분 틈
    assert ids(planner._best([a, b, c])) == ["a", "b"]  # 벌점 없으면 예전 그대로
    assert ids(planner._best([a, b, c], 20.0)) == ["c"]


def test_no_penalty_for_contiguous_or_long_gaps():
    a, b, c = slot("a", 540, 60, 0.5), slot("b", 600, 60, 0.5), slot("c", 540, 120, 0.3)  # 틈 0
    assert ids(planner._best([a, b, c], 20.0)) == ["a", "b"]
    a, b, c = slot("a", 540, 60, 0.5), slot("b", 620, 60, 0.5), slot("c", 540, 140, 0.1)  # 틈 20분 (≥ 15)
    assert ids(planner._best([a, b, c], 20.0)) == ["a", "b"]


def test_zero_penalty_is_identical_to_old_choice():
    slots = [slot(f"s{i}", 360 + i * 37, 25 + (i % 4) * 20, 0.2 + (i % 5) * 0.1) for i in range(30)]
    old = ids(planner._best(slots))
    assert ids(planner._best(slots, 0.0)) == old
    assert ids(planner._best(slots, 1e-9)) is not None  # 아주 작은 벌점도 오류 없이 돎


def test_penalty_never_breaks_overlap_rule():
    slots = [slot(f"s{i}", 360 + i * 37, 25 + (i % 4) * 20, 0.2 + (i % 5) * 0.1) for i in range(30)]
    got = planner._best(slots, 20.0)
    assert all(x.program.end <= y.program.start for x, y in pairwise(got))


def test_only_travel_zone_has_a_penalty():
    assert planner.short_gap_penalty([BY_KEY["travel"]]) == config.SHORT_GAP_PENALTY_BY_ZONE["travel"] > 0
    assert planner.short_gap_penalty([BY_KEY["food"]]) == 0.0
    assert planner.short_gap_penalty([BY_KEY["travel"], BY_KEY["food"]]) == 0.0  # 조합 ZONE 은 그대로
