"""My Point 로 저장한 '가고 싶은 곳' → 다음 편성에 아주 약한 취향 신호 (12/18)."""

from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.api.schedules import open_session
from app.zone import config, planner, service
from app.zone.models import ZonePlace
from app.zone.planner import Signal
from app.zone.reader import Cand, DayView
from app.zone.saved_taste import facet_of, saved_signals
from app.zone.themes import BY_KEY

DAY = date(2026, 12, 1)


@pytest.fixture
def session_fixture(tmp_path):
    s = next(open_session(tmp_path / "t.db"))
    yield s
    s.close()


def add(session, name, lat, lng, kind="", days_ago=0, active=True):
    session.add(
        ZonePlace(
            senior_id="s1", name=name, kind=kind, lat=lat, lng=lng, active=active,
            saved_at=datetime(2026, 12, 1, 9) - timedelta(days=days_ago),
        )
    )  # fmt: skip
    session.commit()


def test_facet_of_is_domestic_foreign_market_or_nothing():
    assert facet_of("마을", 35.8, 129.2) == "국내여행"
    assert facet_of("마을", 40.6, 14.5) == "해외여행"
    assert facet_of("시장", None, None) == "시장"
    assert facet_of("마을", None, None) is None  # 좌표 없으면 지어내지 않음


def test_one_signal_per_facet_even_with_many_saves(session_fixture):
    s = session_fixture
    add(s, "경주", 35.8, 129.2, days_ago=3)
    add(s, "안동", 36.5, 128.7, days_ago=1)
    add(s, "로마", 41.9, 12.5)
    got = {x.facet: x for x in saved_signals(s, "s1", DAY)}
    assert set(got) == {"국내여행", "해외여행"}
    assert got["국내여행"].day == DAY - timedelta(days=1)
    assert all(x.direction == "saved" for x in got.values())


def test_removed_and_old_saves_do_not_count(session_fixture):
    s = session_fixture
    add(s, "경주", 35.8, 129.2, active=False)
    add(s, "안동", 36.5, 128.7, days_ago=config.SIGNAL_DAYS)
    assert saved_signals(s, "s1", DAY) == []


def test_service_signals_include_saved(session_fixture):
    s = session_fixture
    add(s, "경주", 35.8, 129.2)
    assert [x.direction for x in service.signals(s, "s1", "theme:travel", DAY)] == ["saved"]


def test_saved_boost_is_weak_and_never_pulls_in_other_programs():
    assert config.SAVED_BOOST < config.SIGNAL_BOOST["wider"] < config.SIGNAL_BOOST["deeper"]

    def cand(pid, genres, score=0.5):
        p = SimpleNamespace(
            id=pid, title=pid, series_key=pid, genre=genres[0], genres=list(genres),
            start=datetime(2026, 12, 1, 10), end=datetime(2026, 12, 1, 11), channel_id="KBS1",
        )  # fmt: skip
        return Cand(p, score, 9)

    sig = [Signal("국내여행", "saved", DAY)]
    v = DayView(SimpleNamespace(id="s1"), DAY, datetime(2026, 12, 1, 6), datetime(2026, 12, 1, 22),
                [cand("trip", ["여행"]), cand("drama", ["드라마"])], [])  # fmt: skip
    travel = [BY_KEY["travel"]]
    plain = {s.program.id: s.score for s in planner.rank(v, travel, ())}
    boosted = {s.program.id: s.score for s in planner.rank(v, travel, sig)}
    assert "drama" not in boosted  # 여행 ZONE 에 드라마를 끌어오지 않음
    if "trip" in boosted:
        assert 0 <= boosted["trip"] - plain["trip"] <= config.SAVED_BOOST + 1e-9
