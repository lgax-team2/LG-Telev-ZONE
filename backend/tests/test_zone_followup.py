"""이어 묻기 (12/15 사용자 '티키타카'): 앞에서 찾은 대상으로 '거기·그 사람·그 노래'를 바꿔 알아들음."""

import asyncio

from app.zone import followup, smalltalk
from app.zone.followup import Turn

GOHEUNG = [Turn(q="저기 어디야", a="전남 고흥이에요.", subject="전남 고흥", kind="place")]


def test_place_pronoun_becomes_subject():
    assert followup.resolve("거기 뭐 먹어?", GOHEUNG) == "전남 고흥 뭐 먹어?"
    assert followup.resolve("거기서 뭐가 유명해", GOHEUNG) == "전남 고흥에서 뭐가 유명해"
    assert followup.resolve("거긴 어떻게 가?", GOHEUNG) == "전남 고흥은 어떻게 가?"
    assert followup.resolve("그 동네 날씨 좋아?", GOHEUNG) == "전남 고흥 날씨 좋아?"


def test_kinds_and_screen_words():
    who = [Turn(q="저 사람 누구야", a="임영웅이에요.", subject="임영웅", kind="who")]
    assert followup.resolve("그 사람 몇 살이야", who) == "임영웅 몇 살이야"
    assert followup.resolve("거기 뭐 먹어?", who) == "거기 뭐 먹어?"  # 사람 대상엔 '거기'를 안 붙임
    assert followup.resolve("저기 어디야", GOHEUNG) == "저기 어디야"  # 저기 = 지금 화면
    assert followup.resolve(
        "그거 맛있어?", [Turn(q="저거 뭐야", a="방어회예요.", subject="방어회", kind="food")]
    ) == ("방어회 맛있어?")
    assert followup.resolve("거기 뭐 먹어?", []) == "거기 뭐 먹어?"
    # 대상은 최근 3턴 안에서 가장 가까운 것
    two = [*GOHEUNG, Turn(q="오늘 날씨", a="맑아요.")]
    assert followup.resolve("거기 가 볼까", two) == "전남 고흥 가 볼까"


def test_general_answer_gets_previous_turns():
    seen = {}

    class LLM:
        async def reply(self, system, msgs):
            seen["msgs"] = [(m.role, m.text) for m in msgs]
            return "고흥은 유자와 삼치가 유명해요."

    say = asyncio.run(smalltalk.chat("전남 고흥에서 뭐 먹어?", LLM(), history=followup.history(GOHEUNG)))
    assert say and seen["msgs"][:2] == [("user", "저기 어디야"), ("assistant", "전남 고흥이에요.")]
    assert seen["msgs"][-1] == ("user", "전남 고흥에서 뭐 먹어?")


def test_voice_route_resolves_before_understanding():
    from fastapi.testclient import TestClient

    from app.main import app

    r = TestClient(app).post(
        "/api/zones/demo1/voice",
        json={"text": "거기 뭐 먹어?", "recent": [t.model_dump() for t in GOHEUNG]},
    )
    assert r.status_code == 200 and r.json()["heard"] == "전남 고흥 뭐 먹어?"


def test_followed_screen_question_goes_to_general_answer(monkeypatch):
    """'거기'를 바꾼 말을 AI 가 화면 찾기(where)로 읽어도 → 그 대상을 묻는 일반 질문으로 (배포 실측 12/15)."""
    from fastapi.testclient import TestClient

    from app.main import app
    from app.zone import voice

    async def where(text, zones, **kw):
        return voice.Parsed("do", [voice.Action("where")], "llm", "화면에 나온 걸 찾아 드릴게요.")

    async def general(text, zones, **kw):
        return voice.Parsed("answer", [], "llm", f"{text[:5]} 답")

    monkeypatch.setattr(voice, "understand", where)
    monkeypatch.setattr(smalltalk, "answer", general)
    c = TestClient(app)
    r = c.post(
        "/api/zones/demo1/voice", json={"text": "거기 뭐 먹어?", "recent": [t.model_dump() for t in GOHEUNG]}
    )
    assert r.json()["status"] == "answer"
    r = c.post(
        "/api/zones/demo1/voice", json={"text": "저기 뭐 먹어?", "recent": [t.model_dump() for t in GOHEUNG]}
    )
    assert r.json()["status"] == "do"  # 저기 = 지금 화면 → 그대로 화면 찾기
