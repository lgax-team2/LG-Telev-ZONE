from fastapi.testclient import TestClient

from app.main import app
from app.zone import trip


def test_trip_always_two_days_three_stops():
    """12/15: AI 가 꺼져 있어도 DAY 1·2 시간별 일정이 비지 않음 (가게 이름 없이)."""
    r = TestClient(app).post(
        "/api/zones/demo1/features/trip", json={"place": "포지타노", "sights": ["전망대"]}
    )
    assert r.status_code == 200
    j = r.json()
    assert j["source"] == "basic" and j["title"] == "나만의 포지타노 2일 여행 완성"
    assert [d["label"] for d in j["days"]] == ["DAY 1", "DAY 2"]
    assert all(
        len(d["stops"]) == 3 and all(s["time"] and s["title"] and s["desc"] for s in d["stops"])
        for d in j["days"]
    )
    assert j["days"][0]["stops"][2]["title"] == "전망대"


def test_trip_ai_bad_shape_falls_back(monkeypatch):
    class Bad(trip.ClaudeAI):
        def __init__(self):
            self.name = "bad"

        def _json(self, prompt, schema):
            return {
                "days": [
                    {"title": "x", "stops": [{"title": "너무너무너무너무 긴 제목입니다요", "desc": "a"}] * 3}
                ]
                * 2
            }

    monkeypatch.setattr(trip, "make_ai", Bad)
    j = trip.plan(trip.TripRequest(place="제주"))
    assert j.source == "basic" and len(j.days) == 2


def test_trip_ai_good(monkeypatch):
    class Good(trip.ClaudeAI):
        def __init__(self):
            self.name = "good"

        def _json(self, prompt, schema):
            assert "이름은 절대 쓰지" in prompt
            st = {"title": "해안 산책로", "desc": "바다를 따라 걷는 힐링 코스"}
            return {"days": [{"title": "바다를\n걷는 날", "stops": [st] * 3}] * 2}

    monkeypatch.setattr(trip, "make_ai", Good)
    j = trip.plan(trip.TripRequest(place="아말피"))
    assert j.source == "ai" and j.days[0].stops[0].desc == "바다를 따라\n걷는 힐링 코스"
    assert j.days[1].stops[0].time == "오전 9:30"


def test_trip_empty_place():
    assert TestClient(app).post("/api/zones/demo1/features/trip", json={"place": " "}).status_code == 422
