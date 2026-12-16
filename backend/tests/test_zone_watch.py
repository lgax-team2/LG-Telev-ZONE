"""직접 튼 방송 보호 · 채널 연달아 넘김 제안 · 직접 본 방송 기록 · KPI · 고른 이유 한 줄 (12/14)."""

from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.api.schedules import get_session, open_session
from app.main import app
from app.models.db import WatchLog
from app.zone import watch
from app.zone.why import senior_why

SID = "s1"


def T(hm: str) -> str:
    return f"2026-12-01T{hm}:00"


@pytest.fixture
def db(tmp_path):
    return tmp_path / "w.db"


@pytest.fixture
def client(db):
    app.dependency_overrides[get_session] = lambda: (yield from open_session(db))
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


def ev(client, kind, at, **kw):
    r = client.post(f"/api/zones/{SID}/watch/event", json={"kind": kind, "at": T(at), **kw})
    assert r.status_code == 200, r.text
    return r.json()


def state(client, at):
    return client.get(f"/api/zones/{SID}/watch/state", params={"at": T(at)}).json()


def test_plan_mode_by_default(client):
    s = state(client, "09:00")
    assert s["mode"] == "plan" and s["auto_ok"] is True and s["suggest"] is None


def test_manual_channel_blocks_auto_until_program_ends(client):
    s = ev(client, "channel", "09:40", channel_number=9)  # KBS1 '건강 백세' 09:30~10:30
    assert s["mode"] == "manual" and s["auto_ok"] is False
    assert s["watching"] == "건강 백세" and s["hold_until"].startswith("2026-12-01T10:30")
    assert state(client, "10:20")["auto_ok"] is False and state(client, "10:20")["suggest"] is None


def test_offer_once_near_end_then_back_to_plan(client):
    ev(client, "channel", "09:40", channel_id="KBS1")
    s = state(client, "10:29")
    assert s["suggest"]["kind"] == "after_manual" and s["suggest"]["text"].startswith("이어서")
    sid = s["suggest"]["id"]
    ev(client, "suggest_shown", "10:29", ref=sid)
    assert state(client, "10:29")["suggest"] is None  # 한 번만
    after = state(client, "10:31")
    assert after["mode"] == "plan" and after["auto_ok"] is True and after["suggest"] is None


def test_no_keeps_watching_until_next_program_ends(client):
    ev(client, "channel", "09:40", channel_id="KBS1")
    sid = state(client, "10:29")["suggest"]["id"]
    ev(client, "suggest_shown", "10:29", ref=sid)
    s = ev(client, "answer", "10:30", ref=sid, value="no")  # 끝난 뒤 늦게 온 답도 받음
    assert s["mode"] == "manual" and s["hold_until"].startswith("2026-12-01T11:30")  # 고향 한 바퀴 끝
    assert state(client, "11:00")["suggest"] is None
    assert state(client, "11:29")["suggest"]["kind"] == "after_manual"  # 다음 방송 끝날 때 다시 한 번


def test_browsing_five_hops_in_a_minute(client):
    """12/15 사용자: 3번은 너무 적음 → 1분에 5번."""
    for ch in ("KBS1", "MBC", "SBS", "EBS1"):
        s = ev(client, "channel", "09:00", channel_id=ch)
    assert s["suggest"] is None  # 4번은 아직
    s = ev(client, "channel", "09:00", channel_id="KBS2")
    assert s["suggest"] and s["suggest"]["kind"] == "browsing"
    assert s["auto_ok"] is False  # 제안만, 멋대로 안 바꿈
    ev(client, "suggest_shown", "09:00", ref=s["suggest"]["id"])
    s2 = ev(client, "channel", "09:01", channel_id="MBC")
    assert s2["suggest"] is None  # 5분 안엔 다시 안 함


def test_slow_zapping_is_not_browsing(client):
    for hm, ch in (("09:00", "KBS1"), ("09:02", "MBC"), ("09:04", "SBS")):
        s = ev(client, "channel", hm, channel_id=ch)
    assert s["suggest"] is None


def test_browse_suggestion_names_saved_plan_slot(client):
    assert (
        client.get(f"/api/schedules/{SID}", params={"date": "2026-12-01"}).status_code == 200
    )  # plan_items 저장
    for ch in ("KBS1", "MBC", "SBS", "EBS1", "KBS2"):
        s = ev(client, "channel", "09:00", channel_id=ch)
    slot = s["suggest"]["slot"]
    assert slot and slot["title"] in s["suggest"]["text"]


def _team_rows(db):
    s = next(open_session(db))
    rows = [
        (lg.channel_id, lg.watched_min, lg.how_started)
        for lg in s.scalars(
            select(WatchLog).where(WatchLog.senior_id == SID, WatchLog.started_at >= datetime(2026, 12, 1))
        )
    ]
    s.close()
    return rows


def test_manual_watch_written_to_team_watch_logs(client, db):
    ev(client, "channel", "09:40", channel_id="KBS1")  # 건강 백세 09:30~10:30
    assert _team_rows(db) == []  # 보는 중엔 아직 안 씀
    ev(client, "auto_play", "10:31", channel_id="MBC")  # 보호 끝난 뒤 첫 이벤트에서 구간이 닫힘
    assert _team_rows(db) == [("KBS1", 50.0, "chosen")]
    ev(client, "channel", "10:40", channel_id="SBS")
    ev(client, "channel", "10:42", channel_id="KBS1")  # 2분 본 SBS 도 남김 (5분 미만은 팀 엔진이 거름)
    assert ("SBS", 2.0, "chosen") in _team_rows(db)


def test_watch_logs_off_keeps_team_table_and_feeds_zone_only(client, db, monkeypatch):
    from app.zone.env import env

    monkeypatch.setattr(env, "watch_logs", False)
    ev(client, "channel", "09:40", channel_id="KBS1")
    ev(client, "auto_play", "10:31", channel_id="MBC")
    assert _team_rows(db) == []
    s = next(open_session(db))
    logs = watch.manual_logs(s, SID, datetime(2026, 12, 2))
    assert [(lg.watched_min, lg.how_started) for lg in logs] == [(50.0, "chosen")]
    s.close()


def test_unknown_viewer_never_writes_team_table(client, db):
    for kind, at in (("channel", "09:40"), ("auto_play", "10:31")):
        r = client.post(
            "/api/zones/viewer-x/watch/event", json={"kind": kind, "at": T(at), "channel_id": "KBS1"}
        )
        assert r.status_code == 200
    s = next(open_session(db))
    assert s.scalar(select(func.count()).select_from(WatchLog).where(WatchLog.senior_id == "viewer-x")) == 0
    s.close()


def test_kpi(client):
    ev(client, "auto_play", "08:00", channel_id="KBS1")  # 켬 + 첫 편성
    ev(client, "auto_play", "09:30", channel_id="KBS1")
    ev(client, "channel", "09:32", channel_id="MBC")  # 2분 만에 돌림
    k = client.get(f"/api/zones/{SID}/watch/kpi", params={"date": "2026-12-01"}).json()
    assert k["first_accept"] is True and k["keep_rate"] == 0.5 and k["changes_first_hour"] == 0
    a = client.get("/api/zones/all/watch/kpi", params={"date": "2026-12-01"}).json()
    assert a["households"] == 1 and a["first_accept_rate"] == 1.0


def test_kpi_life_and_paid(client):
    """③ 관심 활용: My Point 저장·폰 전송 건수, My Point+ 이용 방식 중 유료(1회 구매·구독) 비율 (12/16)."""
    ev(client, "save", "07:50")  # 켜기 전 기록이 '켠 시각'을 앞당기지 않아야 함
    ev(client, "auto_play", "08:00", channel_id="KBS1")
    ev(client, "channel", "08:20", channel_id="MBC")
    ev(client, "send", "08:30")
    ev(client, "plus_pick", "08:40", value="ad")
    ev(client, "plus_pick", "08:50", value="sub")
    ev(client, "plus_pick", "09:00", value="once")
    k = client.get(f"/api/zones/{SID}/watch/kpi", params={"date": "2026-12-01"}).json()
    assert k["life_actions"] == 2 and k["paid_rate"] == 0.667 and k["changes_first_hour"] == 1
    assert k["first_accept"] is True  # 저장·전송·선택은 직접 채널 전환이 아님
    a = client.get("/api/zones/all/watch/kpi", params={"date": "2026-12-01"}).json()
    assert a["life_actions"] == 2.0 and a["paid_rate"] == 0.667


def test_kpi_paid_rate_none_without_picks(client):
    ev(client, "auto_play", "08:00", channel_id="KBS1")
    k = client.get(f"/api/zones/{SID}/watch/kpi", params={"date": "2026-12-01"}).json()
    assert k["life_actions"] == 0 and k["paid_rate"] is None


def _entry(kind="pick", parts=None, evidence=None, **kw):
    scored = SimpleNamespace(
        parts=parts or {}, evidence=evidence or {}, top_cast=kw.get("cast"), top_genre=kw.get("genre")
    )
    return SimpleNamespace(kind=kind, pinned=False, scored=scored if evidence is not None else None)


def test_why_only_from_real_evidence():
    assert senior_why(_entry(parts={"genre": 0.3}, evidence={"genre": "seed"}, genre="여행")) == (
        "여행 좋아하신다고 하셔서 골랐어요",
        "setup",
    )
    assert (
        senior_why(_entry(parts={"series": 0.5, "genre": 0.1}, evidence={"series": "log", "genre": "log"}))[1]
        == "history"
    )
    assert senior_why(_entry(parts={"fresh": 0.4}, evidence={"fresh": "fact"})) == (
        "",
        "",
    )  # 생방송 가산은 취향 근거 아님
    assert senior_why(_entry(parts={"genre": 0.3}, evidence={})) == ("", "")  # 채운 평균값 = 근거 없음
    assert senior_why(_entry(kind="lg")) == ("", "")


def test_kpi_offline_eval_runs_on_sample():
    from app.zone import kpi_eval

    res = kpi_eval.run(None, n=1, seed=0)
    assert set(res) == {"A 장르 인기순", "지금 하루표(v2)"}
    for m in res.values():
        assert 0 <= m["first"] <= 1 and 0 <= m["keep"] <= 1 and m["people"] > 0
    assert "실측 아님" in kpi_eval.report(res)
