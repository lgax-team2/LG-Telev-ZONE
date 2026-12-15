from datetime import date

from app.zone import day


def test_today_when_present():
    c = {date(2026, 12, 14): 900, date(2026, 12, 15): 880}
    assert day.pick(c, date(2026, 12, 15)) == date(2026, 12, 15)


def test_skip_missing_day_to_previous():
    c = {date(2026, 12, 13): 900, date(2026, 12, 14): 870}
    assert day.pick(c, date(2026, 12, 15)) == date(2026, 12, 14)


def test_skip_half_collected_day():
    c = {date(2026, 12, 14): 900, date(2026, 12, 15): 40}
    assert day.pick(c, date(2026, 12, 15)) == date(2026, 12, 14)


def test_only_future_days_take_earliest():
    c = {date(2026, 12, 20): 900, date(2026, 12, 21): 900}
    assert day.pick(c, date(2026, 12, 15)) == date(2026, 12, 20)


def test_empty_and_pins(monkeypatch):
    assert day.pick({}, date(2026, 12, 15)) is None
    monkeypatch.setenv("ZONE_DEMO_DATE", "2026-12-03")
    assert day.known_day() == date(2026, 12, 3)
