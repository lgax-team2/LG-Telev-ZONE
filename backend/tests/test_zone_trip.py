import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.zone import trip


@pytest.fixture(autouse=True)
def _clean_book(monkeypatch, tmp_path):
    monkeypatch.setattr(trip, "LIVE", tmp_path / "book.json")
    monkeypatch.setattr(trip, "BOOK", tmp_path / "none.json")
    for d in (trip._LIVE_BOOK, trip._REPO, trip._memo):
        d.clear()
    yield
    for d in (trip._LIVE_BOOK, trip._REPO, trip._memo):
        d.clear()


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
    assert j["image"].endswith("positano.jpg")  # 12/21: 오른쪽 사진 칸 (그 곳 사진)


def test_trip_any_place_has_photo():
    """12/21 사용자: 아무 곳이나 저장해 계획을 짜도 사진 칸이 비지 않음 → 지역 대표 사진 + 출처 표시."""
    j = (
        TestClient(app)
        .post("/api/zones/demo1/features/trip", json={"place": "임자도", "region": "전남 신안"})
        .json()
    )
    assert j["image"].startswith("/api/zones/photos/") and j["image_credit"].startswith("지역 대표 사진")


def test_trip_ai_bad_shape_falls_back(monkeypatch):
    class Bad(trip.ClaudeAI):
        def __init__(self):
            self.name = "bad"
            self.llm = None  # 검색 없음 → 실패해도 기본 일정

        def _json(self, prompt, schema):
            st = {
                "kind": "sight",
                "name": "너무너무너무너무 긴",
                "title": "너무너무너무너무 긴 제목입니다요",
                "desc": "a",
            }
            return {"area": True, "days": [{"title": "x", "stops": [st] * 3}] * 2}

    monkeypatch.setattr(trip, "make_ai", Bad)
    j = trip.plan(trip.TripRequest(place="제주"))
    assert j.source == "basic" and len(j.days) == 2


def _two(title, day):
    """DAY 2 는 다른 곳 (같은 곳 두 번은 검사에서 빠짐)."""
    again = [{**x, "name": x["name"] + "2", "title": x["title"] + "2"} for x in day]
    return [{"title": title, "stops": day}, {"title": title, "stops": again}]


def _stop(kind, name, title, desc="바다를 따라 걷는 힐링 코스"):
    return {"kind": kind, "name": name, "title": title, "desc": desc}


def test_trip_ai_good(monkeypatch):
    class Good(trip.ClaudeAI):
        def __init__(self):
            self.name = "good"

        def _json(self, prompt, schema):
            assert "이름은 절대 쓰지" in prompt and "이름 없는 칸은 절대 안 됨" in prompt
            day = [_stop("sight", "포지타노 해변", "포지타노 해변"), _stop("meal", "레몬 파스타", "레몬 파스타 점심"),
                   _stop("sight", "아말피 대성당", "아말피 대성당")]  # fmt: skip
            return {"area": True, "days": _two("바다를\n걷는 날", day)}

    monkeypatch.setattr(trip, "make_ai", Good)
    j = trip.plan(trip.TripRequest(place="아말피"))
    assert j.source == "ai" and j.days[0].stops[0].desc == "바다를 따라\n걷는 힐링 코스"
    assert j.days[1].stops[0].time == "오전 9:30" and len(j.days[0].stops) == 3


class _Res:
    def __init__(self, text):
        self.text, self.sources, self.supports = text, ["https://x"], [(text, "https://x")]


def test_trip_generic_stops_go_to_web_then_named_only(monkeypatch):
    """12/15 사용자: '호수 산책'·'현지 해산물 점심' 같은 이름 없는 칸 X → 웹 검색 자료에 나온 이름만으로 다시, 그래도 이름 없는 칸은 뺌."""
    calls = []

    class Llm:
        def search(self, q):
            calls.append(q)
            return _Res("교토에는 기요미즈데라와 금각사가 유명하다. 향토 음식으로 유도후가 있다.")

    class Vague(trip.ClaudeAI):
        def __init__(self):
            self.name = "vague"
            self.llm = Llm()

        def _json(self, prompt, schema):
            if "자료:" not in prompt:
                day = [_stop("sight", "호수", "호수 산책"), _stop("meal", "교토 해산물", "교토 해산물 점심"),
                       _stop("sight", "해변", "해변 걷기")]  # fmt: skip
            else:
                day = [
                    _stop("sight", "기요미즈데라", "기요미즈데라"),
                    _stop("meal", "유도후", "유도후 점심"),
                    _stop("sight", "가짜절", "가짜절 관람"),
                ]  # fmt: skip  (자료에 없는 이름 → 뺌)
            return {"area": True, "days": _two("절과\n골목", day)}

    monkeypatch.setattr(trip, "make_ai", Vague)
    j = trip.plan(trip.TripRequest(place="교토", region="일본"))
    titles = [s.title for d in j.days for s in d.stops]
    assert calls and j.source == "ai" and "가짜절 관람" not in titles
    assert titles[:2] == ["기요미즈데라", "유도후 점심"]


def test_trip_saved_spot_always_in(monkeypatch):
    """한 장소(area=false)인데 AI 가 그곳을 안 넣으면 DAY 1 첫 칸을 그곳으로."""

    class Skip(trip.ClaudeAI):
        def __init__(self):
            self.name = "skip"

        def _json(self, prompt, schema):
            day = [_stop("sight", "성산일출봉", "성산일출봉"), _stop("meal", "흑돼지", "흑돼지 점심"),
                   _stop("sight", "만장굴", "만장굴 탐방")]  # fmt: skip
            return {"area": False, "days": _two("동쪽\n바다", day)}

    monkeypatch.setattr(trip, "make_ai", Skip)
    j = trip.plan(trip.TripRequest(place="섭지코지", region="제주"))
    assert j.days[0].stops[0].title == "섭지코지" and j.days[0].stops[0].time == "오전 10:00"
    assert len(j.days[0].stops) == 3


def test_trip_empty_place():
    assert TestClient(app).post("/api/zones/demo1/features/trip", json={"place": " "}).status_code == 422


def test_trip_book_first_and_saved(monkeypatch, tmp_path):
    """사전에 있으면 AI 안 부르고 바로, 사전 밖 곳은 한 번 짜면 사전에 들어감."""
    calls = []

    class Good(trip.ClaudeAI):
        def __init__(self):
            self.name = "good"

        def _json(self, prompt, schema):
            calls.append(prompt)
            day = [_stop("sight", "성산일출봉", "성산일출봉"), _stop("meal", "흑돼지", "흑돼지 점심"),
                   _stop("sight", "만장굴", "만장굴 탐방")]  # fmt: skip
            return {"area": True, "days": _two("동쪽\n바다", day)}

    monkeypatch.setattr(trip, "make_ai", Good)
    a = trip.plan(trip.TripRequest(place="제주"))
    assert a.source == "ai" and len(calls) == 1 and "제주" in trip.dump()["places"]
    trip._memo.clear()
    b = trip.plan(trip.TripRequest(place="제주", region="제주도"))
    assert b == a and len(calls) == 1
    trip._LIVE_BOOK.clear()
    assert trip.book_get("제주") == a  # 파일에서 다시 읽음


def test_book_not_made_by_paid_api_by_default(monkeypatch):
    """12/16 사용자: 여행 사전은 저장소 파일로 채움 → 서버는 유료 API로 뒤에서 만들지 않음."""
    from app.zone import vidmeta

    monkeypatch.setattr(vidmeta, "can_make", lambda: True)
    trip.STATUS.update(todo=0, running=False)
    trip.ensure_book(["어딘가섬"])
    assert trip.STATUS["todo"] == 0 and not trip.STATUS["running"]


def _book_with(monkeypatch, tmp_path, place, titles):
    stops = [{"time": t, "title": n, "desc": "가\n나"} for t, n in zip(trip.TIMES[0], titles, strict=True)]
    entry = {"v": 2, "place": place, "title": "t", "note": "n", "source": "book",
             "days": [{"label": "DAY 1", "title": "a\nb", "stops": stops}, {"label": "DAY 2", "title": "c\nd", "stops": stops}]}  # fmt: skip
    f = tmp_path / "repo.json"
    f.write_text(__import__("json").dumps({"places": {place: entry}}, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(trip, "BOOK", f)


def test_out_of_book_place_uses_nearby_book_region(monkeypatch, tmp_path):
    """12/16 사용자: 사전 밖 곳이 AI 로 못 짜이면 이름 없는 기본 일정 대신 가까운 사전 지역 일정 + 그 곳은 첫 칸."""
    _book_with(monkeypatch, tmp_path, "포천", ["산정호수", "이동갈비 점심", "국립수목원"])
    out = trip.plan(trip.TripRequest(place="포천 비둘기낭폭포", region="경기 포천시"))
    assert out.source == "near" and out.days[0].stops[0].title.startswith("포천 비둘기")
    assert [s.title for s in out.days[0].stops[1:]] == ["이동갈비 점심", "국립수목원"]


def test_slow_live_ai_gives_nearby_then_keeps_ai(monkeypatch, tmp_path):
    """그 자리 AI 가 늦으면 기다리지 않고 가까운 사전 일정, AI 는 뒤에서 끝내 사전에 넣음."""
    import threading

    _book_with(monkeypatch, tmp_path, "포천", ["산정호수", "이동갈비 점심", "국립수목원"])
    gate = threading.Event()

    class Slow(trip.ClaudeAI):
        def __init__(self):
            self.name = "slow"

        def _json(self, prompt, schema):
            gate.wait(5)
            day = [_stop("sight", "비둘기낭폭포", "비둘기낭폭포"), _stop("meal", "이동갈비", "이동갈비 점심"),
                   _stop("sight", "허브아일랜드", "허브아일랜드")]  # fmt: skip
            day2 = [_stop("sight", "산정호수", "산정호수"), _stop("meal", "이동막걸리", "이동막걸리 점심"),
                    _stop("sight", "포천아트밸리", "포천아트밸리")]  # fmt: skip
            return {
                "area": False,
                "days": [{"title": "a\nb", "stops": day}, {"title": "c\nd", "stops": day2}],
            }

    monkeypatch.setattr(trip, "make_ai", Slow)
    monkeypatch.setattr(trip.env, "trip_live_wait_s", 0.05)
    out = trip.plan(trip.TripRequest(place="비둘기낭폭포", region="경기 포천시"))
    assert out.source == "near"
    gate.set()
    for _ in range(100):
        if trip._LIVE_BOOK.get("비둘기낭폭포"):
            break
        threading.Event().wait(0.05)
    assert trip.plan(trip.TripRequest(place="비둘기낭폭포")).source == "ai"
