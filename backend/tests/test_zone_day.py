from datetime import date
from types import SimpleNamespace

from app.zone import day
from app.zone.env import ZoneEnv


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
    monkeypatch.setattr(day.env, "demo_date", "2026-12-03")  # 시험용 날짜 (실제 시연 날짜와 무관)
    assert day.known_day() == date(2026, 12, 3)


# ── ZONE_DEMO_DATE (env.demo_date): 시연 날짜 고정 장치. 아래 날짜는 시험용 임의 날짜로 실제 시연 날짜와 무관 ──


def _fake_session(name="demo-pin"):
    return SimpleNamespace(get_bind=lambda: SimpleNamespace(url=name))


def _natural(monkeypatch, counts, today=date(2026, 12, 15)):
    """비고정 경로: 프로필 test 가 아닌 것처럼 하고, DB 날짜별 방송 수와 오늘을 가짜로."""
    monkeypatch.setattr(day.settings, "profile", "dev")
    monkeypatch.setattr(day, "_counts", lambda _s: counts)
    monkeypatch.setattr(day, "today_kst", lambda: today)
    day._seen.clear()


def test_pinned_date_wins_for_demo_day_and_known_day(monkeypatch):
    _natural(monkeypatch, {date(2026, 12, 14): 900})
    monkeypatch.setattr(day.env, "demo_date", " 2026-12-03 ")  # 앞뒤 빈칸은 무시
    assert day.demo_day(_fake_session()) == date(2026, 12, 3)  # DB 에 없어도 그 날짜 그대로
    assert day.known_day() == date(2026, 12, 3)


def test_bad_format_falls_back_to_natural_choice_and_warns_once(monkeypatch, caplog):
    _natural(monkeypatch, {date(2026, 12, 13): 900, date(2026, 12, 14): 870})
    monkeypatch.setattr(day.env, "demo_date", "12/03/2026")
    day._warned.clear()
    with caplog.at_level("WARNING", logger=day.log.name):
        assert day.demo_day(_fake_session()) == date(2026, 12, 14)  # 기존 로직: 오늘 전 가장 가까운 충분한 날
        day._seen.clear()
        assert day.demo_day(_fake_session()) == date(2026, 12, 14)
    msgs = [r.getMessage() for r in caplog.records if "형식 오류" in r.getMessage()]
    assert len(msgs) == 1 and "12/03/2026" not in msgs[0]  # 경고는 한 번, 값은 안 찍음


def test_empty_keeps_existing_behavior(monkeypatch):
    _natural(monkeypatch, {date(2026, 12, 14): 900, date(2026, 12, 15): 880})
    monkeypatch.setattr(day.env, "demo_date", "")
    assert day.demo_day(_fake_session()) == date(2026, 12, 15)  # 오늘 편성이 있으면 오늘
    monkeypatch.setattr(day.settings, "profile", "test")
    assert day.demo_day(_fake_session()) == day.DEMO_DATE  # test 프로필은 시연일 고정


def test_os_environment_variable_is_read_too(monkeypatch):
    """OS 환경변수로 줘도 같은 칸(env.demo_date)에 들어온다 (서버를 켤 때 읽음). .env 파일도 같은 칸."""
    monkeypatch.setenv("ZONE_DEMO_DATE", "2026-12-04")
    assert ZoneEnv().demo_date == "2026-12-04"
