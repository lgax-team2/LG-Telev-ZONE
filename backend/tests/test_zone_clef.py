"""Clef 2 응답 판단 (app/zone/clef.py): TV 에게 한 말만 대답, 혼잣말·계획·남 얘기는 가만히."""

import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.schedules import get_session, open_session
from app.main import app
from app.zone import clef, smalltalk


@pytest.fixture(autouse=True)
def _test_profile(monkeypatch):
    """CI·로컬 .env 와 상관없이 test 프로필 = 진짜 Clef·VoiceStudio·WAV 폴더를 안 씀."""
    from app.settings import settings

    monkeypatch.setattr(settings, "profile", "test")


RESPOND = ["여행 존 틀어줘", "지금 몇 시야", "배경에 깔리는 음악이 궁금해"]
QUIET = [
    "내일은 여행 존이나 틀어 볼까 생각 중이야",
    "우리 엄마가 자막 켜 달라고 하더라고",
    "이 채널은 어제도 봤었어",
]


def env(**kw):
    return clef.ClefEnv(account_id="acc", api_token="tok", **kw)


def fake(p=None, status=200, raw=None, seen=None):
    def handle(req: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(req)
        if raw is not None:
            return httpx.Response(status, content=raw)
        return httpx.Response(
            status,
            json={
                "success": True,
                "result": {
                    "model": "clef-2",
                    "answers": {"respond": {"type": "noul", "noul": p}},
                    "usage": {"input_tokens": 1, "output_tokens": 0},
                },
            },
        )

    return httpx.MockTransport(handle)


def ask(text, **kw):
    return asyncio.run(clef.ask(text, env=env(), **kw))


def test_request_shape_and_yes():
    seen = []
    v = ask("여행 존 틀어줘", transport=fake(0.93, seen=seen))
    assert v.respond and v.p == 0.93 and v.via == "clef"
    req = seen[0]
    assert req.url.path.endswith("/accounts/acc/ai/run/@cf/cloudflare/clef-2")
    b = json.loads(req.content)
    assert b["model"] == "clef-2" and b["questions"]["respond"]["type"] == "noul"
    assert b["state"]["utterance"] == "여행 존 틀어줘"
    assert req.headers["authorization"] == "Bearer tok"


def test_no():
    v = ask("내일은 여행 존이나 틀어 볼까 생각 중이야", transport=fake(0.08))
    assert v is not None and not v.respond


@pytest.mark.parametrize(
    "transport",
    [fake(status=500, raw=b"oops"), fake(raw=b"not json"), fake(1.7), fake("0.9"), fake(None)],
)
def test_bad_answers_fall_back(transport):
    assert ask("여행 존 틀어줘", transport=transport) is None


def test_off_without_keys_or_in_test():
    assert not clef.ClefEnv(account_id="", api_token="").on()
    assert not env().on()  # pytest = test 프로필 → 네트워크 금지
    assert asyncio.run(clef.ask("여행 존 틀어줘", env=env())) is None


def test_read_p_without_envelope():
    assert clef.read_p({"answers": {"respond": {"type": "noul", "noul": 0.4}}}) == 0.4
    assert clef.read_p({"success": False, "errors": [{}]}) is None


def test_musing_rule():
    for t in QUIET:
        assert clef.musing(t), t
    for t in RESPOND + ["옛날 연속극 생각나서 그러는데 추억 존 틀어봐", "자막 켜줘", "소리 줄여"]:
        assert not clef.musing(t), t


def test_music_question_no_made_up_title():
    from datetime import datetime

    say = smalltalk.quick("배경에 깔리는 음악이 궁금해", datetime(2026, 12, 14, 9, 0, tzinfo=smalltalk.KST))
    assert say == smalltalk.SAY_MUSIC


@pytest.fixture
def client(tmp_path):
    def override():
        yield from open_session(tmp_path / "voice.db")

    app.dependency_overrides[get_session] = override
    yield TestClient(app)
    app.dependency_overrides.clear()


def say(client, text, **kw):
    return client.post("/api/zones/demo1/voice", json={"text": text, "clock": "09:30", **kw}).json()


def test_api_respond_and_quiet(client):
    assert say(client, "여행 존 틀어줘")["actions"][0]["zone_ref"] == "theme:travel"
    assert say(client, "지금 몇 시야")["say"] == "지금은 오전 9시 30분이에요."
    assert say(client, "배경에 깔리는 음악이 궁금해")["say"] == smalltalk.SAY_MUSIC
    for t in QUIET:
        r = say(client, t)
        assert (r["status"], r["actions"], r["say"]) == ("ignore", [], ""), (t, r)


def test_api_clef_no_but_short_remote_command_still_works(client, monkeypatch):
    async def no(text, **kw):
        return clef.Verdict(False, 0.1, "clef")

    monkeypatch.setattr(clef, "ask", no)
    assert say(client, "소리 줄여")["actions"][0]["press"] == "volDown"
    assert say(client, "내일은 여행 존이나 틀어 볼까 생각 중이야")["status"] == "ignore"


def test_api_clef_yes_overrides_rule(client, monkeypatch):
    async def yes(text, **kw):
        return clef.Verdict(True, 0.9, "clef")

    monkeypatch.setattr(clef, "ask", yes)
    assert say(client, "채널 이야기 좀 해 줄래")["status"] != "ignore"


def test_api_confirm_answer_never_gated(client, monkeypatch):
    async def no(text, **kw):
        raise AssertionError("되물음 답에는 Clef 를 부르지 않음")

    monkeypatch.setattr(clef, "ask", no)
    pending = {"intent": "channel", "value": "set", "number": 11}
    r = say(client, "응", pending=pending)
    assert r["status"] == "do"


# ── 내 목소리로 읽기 (app/zone/speak.py, VoiceStudio 로컬) ──
from app.zone import speak


def test_speak_off_is_204(client):
    assert (
        client.post("/api/zones/demo1/voice/speak", json={"text": "여행 존을 틀어드릴게요."}).status_code
        == 204
    )


def test_speak_proxies_and_caches():
    calls = []

    def handle(req):
        calls.append(json.loads(req.content))
        return httpx.Response(200, content=b"RIFF....WAVEfmt ")

    e = speak.SpeakEnv(tts="voicestudio", voice="내목소리", wav_dir="")
    t = httpx.MockTransport(handle)
    speak._CACHE.clear()
    a = asyncio.run(speak.wav("여행 존을  틀어드릴게요.", env=e, transport=t))
    b = asyncio.run(speak.wav("여행 존을 틀어드릴게요.", env=e, transport=t))
    assert a == b and a.startswith(b"RIFF") and len(calls) == 1
    assert calls[0] == {
        "model": "omnivoice",
        "input": "여행 존을 틀어드릴게요.",
        "voice": "내목소리",
        "response_format": "wav",
    }


def test_speak_bad_answer_falls_back():
    e = speak.SpeakEnv(tts="voicestudio", voice="v", wav_dir="")
    speak._CACHE.clear()
    for t in (
        httpx.MockTransport(lambda r: httpx.Response(500)),
        httpx.MockTransport(lambda r: httpx.Response(200, content=b"{}")),
    ):
        assert asyncio.run(speak.wav("안녕하세요", env=e, transport=t)) is None


def test_speak_ready_made_wav(tmp_path):
    (tmp_path / "a.wav").write_bytes(b"RIFFxxxxWAVE")
    (tmp_path / "manifest.json").write_text(
        json.dumps({"여행 존을 틀어드릴게요.": "a.wav", "밖": "../x.wav"}, ensure_ascii=False),
        encoding="utf-8",
    )
    e = speak.SpeakEnv(tts="voicestudio", wav_dir=str(tmp_path))
    t = httpx.MockTransport(lambda r: httpx.Response(500))
    assert asyncio.run(speak.wav("여행 존을 틀어 드릴게요", env=e, transport=t)) == b"RIFFxxxxWAVE"
    assert asyncio.run(speak.wav("밖", env=e, transport=t)) is None
    assert speak.ready_made("없는 말", str(tmp_path)) is None


def test_api_clef_yes_but_quoted_speech_stays_quiet(client, monkeypatch):
    """12/14 실측: Clef 2 가 "우리 엄마가 자막 켜 달라고 하더라고" 를 0.785 로 '대답' → 규칙이 막음."""

    async def yes(text, **kw):
        return clef.Verdict(True, 0.785, "clef")

    monkeypatch.setattr(clef, "ask", yes)
    assert say(client, "우리 엄마가 자막 켜 달라고 하더라고")["status"] == "ignore"
    assert say(client, "여행 존 틀어줘")["status"] == "do"


def _wav(n=100):
    import io
    import wave

    b = io.BytesIO()
    with wave.open(b, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(b"\x01\x00" * n)
    return b.getvalue()


def test_sentences_keep_zone_names_and_quotes():
    assert speak.sentences("밤새 별일 없었나? ZONE을 틀어 드릴게요. 자막을 켰어요.") == [
        "밤새 별일 없었나? ZONE을 틀어 드릴게요.",
        "자막을 켰어요.",
    ]
    assert (
        speak.sentences("이렇게 말씀해 보세요. “저게 뭐야?”, “소리 키워줘”.")[1]
        == "“저게 뭐야?”, “소리 키워줘”."
    )


def test_ready_made_joins_sentences_or_none(tmp_path):
    (tmp_path / "a.wav").write_bytes(_wav(100))
    (tmp_path / "b.wav").write_bytes(_wav(50))
    (tmp_path / "manifest.json").write_text(
        json.dumps({"자막을 켰어요.": "a.wav", "다음 채널로 넘겼어요.": "b.wav"}, ensure_ascii=False),
        encoding="utf-8",
    )
    joined = speak.ready_made("자막을 켰어요. 다음 채널로 넘겼어요.", str(tmp_path))
    import io
    import wave

    with wave.open(io.BytesIO(joined)) as w:
        assert w.getnframes() == 150 + 6000  # 0.25초 쉼
    assert (
        speak.ready_made("자막을 켰어요. 처음 듣는 말이에요.", str(tmp_path)) is None
    )  # 한 대답 안에서 목소리 안 바뀜


def test_remember_queues_new_sentences_once(tmp_path):
    assert speak.remember("처음 듣는 말이에요.", str(tmp_path))
    assert not speak.remember("처음 듣는 말이에요", str(tmp_path))  # 같은 말
    assert not speak.remember("지금은 오전 9시예요.", str(tmp_path))  # 숫자 = 매번 바뀌는 말
    lines = (tmp_path / "queue.jsonl").read_text(encoding="utf-8").splitlines()
    assert [json.loads(x)["text"] for x in lines] == ["처음 듣는 말이에요."]
