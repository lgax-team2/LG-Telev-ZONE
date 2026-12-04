"""엔진 v2: 네트워크 없이, 손으로 만든 방송과 공통 샘플로."""

from datetime import date, datetime, timedelta
from itertools import pairwise

import pytest
from fastapi.testclient import TestClient

from app.api.schedules import get_session, open_session
from app.engine.rules import RuleSet
from app.engine_v2 import config
from app.engine_v2.content import FOREIGN, KIDS_EDU, unfit_kind
from app.engine_v2.planner import build_plan, judge
from app.engine_v2.profile import build_profile
from app.main import app
from app.models.db import Program, Senior, WatchLog
from app.settings import settings

DAY = date(2026, 12, 4)


def prog(pid, hour, minutes=60, title=None, series=None, ch="KBS1", genre="드라마", cast=None, minute=0):
    start = datetime(2026, 12, 4, hour, minute)
    return Program(
        id=pid,
        channel_id=ch,
        title=title or f"방송 {pid}",
        series_key=series or f"title:{pid}",
        genre=genre,
        genres=[genre],
        start=start,
        end=start + timedelta(minutes=minutes),
        cast=cast or [],
        is_new=False,
        is_live=False,
    )


def senior(**seed):
    return Senior(
        id="t", name="시험", age=75, wake_time="06:00", sleep_time="22:00", seed_prefs=seed, family_picks=[]
    )


def log(series, ch="KBS1", minutes=40, title_key=None):
    return WatchLog(
        senior_id="t",
        channel_id=ch,
        series_key=title_key or series,
        genre="교양",
        genres=["교양"],
        cast=[],
        started_at=datetime(2026, 12, 3, 9),
        watched_min=minutes,
        how_started="chosen",
        cancelled=False,
    )


def why(programs, s, logs=()):
    judged, _ = judge(programs, s, build_profile(list(logs), s, DAY), RuleSet([], DAY), DAY)
    return {j.program.id: j.why_out for j in judged}


def test_unfit_kinds():
    assert unfit_kind("Peppa Pig", "EBS1") == FOREIGN
    assert unfit_kind("[수능 빌드업] 통합과학", "EBS1") == KIDS_EDU
    assert unfit_kind("왕초보 영어", "EBS English") == KIDS_EDU
    assert unfit_kind("성인가요 콘서트", "가요TV") is None


def test_unfit_dropped_without_signal_kept_with_signal():
    ps = [prog("bbc", 9, title="BBC News", ch="BBC News"), prog("drama", 10)]
    assert why(ps, senior(genres=["드라마"]))["bbc"] == "취향 밖 외국어"
    # 외국어 방송을 실제로 본 기록이 있으면 신호가 있는 것
    assert why(ps, senior(genres=["드라마"]), [log("title:bbcnews", ch="BBC News")])["bbc"] in (
        None,
        "기준점 미만",
    )
    # 그 시리즈를 좋아한다고 말했으면 신호
    assert why(ps, senior(series=["title:bbc"]))["bbc"] is None


def test_sleep_overrun_limit():
    ps = [
        prog("ok", 21, minutes=60 + config.SLEEP_OVERRUN_MAX_MIN),
        prog("late", 21, minutes=61 + config.SLEEP_OVERRUN_MAX_MIN),
    ]
    w = why(ps, senior(genres=["드라마"]))
    assert w["ok"] != "취침을 크게 넘김" and w["late"] == "취침을 크게 넘김"


def test_one_airing_per_series_keeps_best():
    ps = [prog("a1", 9, series="title:same"), prog("a2", 15, series="title:same"), prog("b", 12)]
    w = why(ps, senior(series=["title:same"], genres=["드라마"]))
    kept = [k for k in ("a1", "a2") if w[k] is None]
    assert len(kept) == 1 and w[{"a1": "a2", "a2": "a1"}[kept[0]]] == "같은 시리즈 다른 시간"


def test_plan_has_no_overlap_and_no_repeated_series():
    ps = [prog(f"p{h}", h, series=f"title:s{h % 3}") for h in range(6, 22)]
    s = senior(genres=["드라마"])
    plan = build_plan(ps, [], s, build_profile([], s, DAY), RuleSet([], DAY), DAY)
    picks = [e for e in plan if e.kind == "pick"]
    assert all(a.end <= b.start for a, b in pairwise(picks))
    series = [e.source.series_key for e in picks]
    assert len(series) == len(set(series))


@pytest.fixture
def v2_client(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "engine_version", "v2")

    def session_on_tmp_db():
        yield from open_session(tmp_path / "t.db")

    app.dependency_overrides[get_session] = session_on_tmp_db
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


@pytest.mark.parametrize("senior_id", ["s1", "s2", "s3"])
def test_api_shape_same_with_v2(v2_client, senior_id):
    r = v2_client.get(f"/api/schedules/{senior_id}", params={"date": "2026-12-01"})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"senior_id", "date", "items"}
    for item in body["items"]:
        assert set(item) == {
            "program_id",
            "channel_id",
            "channel_number",
            "title",
            "start",
            "end",
            "score",
            "reason",
            "kind",
        }


def test_view_page_uses_v2(v2_client):
    r = v2_client.get("/api/schedules/s1/view", params={"date": "2026-12-01"})
    assert r.status_code == 200
    assert '"engine": "v2"' in r.text
