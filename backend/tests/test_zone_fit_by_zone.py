"""ZONE별 실시간 적합 기준선(FIT_MIN_SCORE_BY_ZONE)과 영상 전환 벌점 기본값 — 가짜 방송만 쓴다."""

from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.zone import config, fill, planner
from app.zone.reader import Cand, DayView
from app.zone.themes import BY_KEY

GENRE = {"food": "요리", "travel": "여행", "memory": "트로트", "culture": "건강"}
DAY = date(2026, 12, 1)


def t(h, m=0):
    return datetime(2026, 12, 1, h, m)


def cand(i, zone, score, hour=12, mins=60):
    p = SimpleNamespace(
        id=f"p{i}", title=f"가상 방송 {i}", series_key=f"p{i}", genre=GENRE[zone], genres=[GENRE[zone]],
        start=t(hour), end=t(hour) + timedelta(minutes=mins), channel_id="KBS1",
    )  # fmt: skip
    return Cand(p, score, 9)


def view(*cands):
    return DayView(SimpleNamespace(id="s1"), DAY, t(6), t(22), list(cands), [])


def ids(v, parts):
    return {x.program.id for x in planner.build(v, parts, fit=True)}


# ── 기본값 ──


def test_defaults():
    assert config.FIT_MIN_SCORE == 0.24
    assert config.FIT_MIN_SCORE_BY_ZONE == {"travel": 0.22}  # 따로 정한 ZONE 은 여행뿐
    assert config.SWITCH_PENALTY == 4.0


def test_fit_min_score_only_for_a_single_travel_zone():
    assert planner.fit_min_score([BY_KEY["travel"]]) == 0.22
    for zone in ("food", "memory", "culture", "news", "drama", "variety", "sports", "exercise", "animal"):
        assert planner.fit_min_score([BY_KEY[zone]]) == config.FIT_MIN_SCORE, zone
    # 조합 ZONE 은 여행이 들어 있어도 기본값
    assert planner.fit_min_score([BY_KEY["travel"], BY_KEY["food"]]) == config.FIT_MIN_SCORE
    assert planner.fit_min_score([BY_KEY["food"], BY_KEY["memory"], BY_KEY["travel"]]) == config.FIT_MIN_SCORE
    assert planner.fit_min_score([]) == config.FIT_MIN_SCORE


# ── 편성에서의 동작 ──


def test_travel_alone_takes_a_slightly_lower_score():
    v = view(cand(1, "travel", 0.23), cand(2, "travel", 0.22, hour=15), cand(3, "travel", 0.219, hour=18))
    assert ids(v, [BY_KEY["travel"]]) == {"p1", "p2"}  # 0.22 이상은 들어오고 그 아래는 아님 (경계 포함)


def test_other_zones_and_mixes_keep_the_default_floor():
    for zone in ("food", "memory", "culture"):
        v = view(cand(1, zone, 0.23), cand(2, zone, 0.24, hour=15))
        assert ids(v, [BY_KEY[zone]]) == {"p2"}, zone  # 0.23 은 아직 못 들어옴
    v = view(cand(1, "travel", 0.23), cand(2, "travel", 0.24, hour=15))
    assert ids(v, [BY_KEY["travel"], BY_KEY["food"]]) == {"p2"}  # 조합 ZONE 은 기본값


def test_floor_does_not_apply_without_fit():
    v = view(cand(1, "travel", 0.10))
    assert {x.program.id for x in planner.build(v, [BY_KEY["travel"]])} == {
        "p1"
    }  # 조합 제안 쪽(fit=False)은 그대로


def test_zone_floor_follows_config(monkeypatch):
    monkeypatch.setattr(config, "FIT_MIN_SCORE_BY_ZONE", {"culture": 0.20})
    v = view(cand(1, "culture", 0.21), cand(2, "travel", 0.23, hour=15))
    assert ids(v, [BY_KEY["culture"]]) == {"p1"}
    assert ids(v, [BY_KEY["travel"]]) == set()  # 여행 값을 지웠으니 기본 0.24
    monkeypatch.setattr(config, "FIT_MIN_SCORE_BY_ZONE", {})
    assert planner.fit_min_score([BY_KEY["travel"]]) == config.FIT_MIN_SCORE


def test_fits_still_uses_the_default_when_no_floor_is_given():
    slot = planner.Slot(cand(1, "travel", 0.23), 0.23, ["travel"])
    assert not planner.fits(slot) and planner.fits(slot, 0.22)


# ── 영상 전환 벌점 ──


def _video(i, minutes):
    return fill.Video(f"v{i}", "youtube", f"가상 영상 {i}", f"ch{i}", "", (), ("food",), float(minutes))


def test_default_switch_penalty_adds_a_short_extra_video_that_6_would_skip(monkeypatch):
    """70분 구간에 긴 영상(60분) 하나 + 짧은 영상(6분): 이득 5.4 는 벌점 4 보다 크고 6 보다 작다 (6 이어도 마무리 채움이 붙임)."""
    pool = [_video(1, 60), _video(2, 6)]
    scores = {v.id: (0.5, "") for v in pool}
    both = {"v1", "v2"}
    assert {v.id for v in fill.best_combo(pool, scores, 70, 0)} == both  # 기본 4
    monkeypatch.setattr(config, "SWITCH_PENALTY", 6.0)
    # 조합 벌점 6 이면 긴 것 하나만 고르지만, 마무리 채움이 남는 시간(9분)에 짧은 영상을 규칙 안에서 붙임
    assert {v.id for v in fill.best_combo(pool, scores, 70, 0)} == both


@pytest.mark.parametrize("zone", list(GENRE))
def test_floor_values_are_numbers_between_zero_and_one(zone):
    assert 0 < planner.fit_min_score([BY_KEY[zone]]) <= config.FIT_MIN_SCORE
