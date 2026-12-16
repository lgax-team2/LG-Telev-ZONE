from fastapi.testclient import TestClient

from app.main import app


def test_voice_tune_page():
    """12/16: 목소리 맞추기 화면 = TV 와 같은 주소, 저장 열쇠가 TV(speech.ts)와 같음."""
    r = TestClient(app).get("/api/zones/demo1/voice/tune")
    assert r.status_code == 200
    for k in ("tvVoiceName", "tvVoicePitch", "tvVoiceRate", "../voice/speak"):
        assert k in r.text
