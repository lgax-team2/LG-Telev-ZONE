"""폰 리모컨 예비 중계 (app/zone/relay.py): 같은 방끼리만 그대로 전달, 모양이 이상한 건 버림."""

import json
import re

from fastapi.testclient import TestClient

from app.main import app
from app.zone import relay

URL = "/api/zones/relay"


def _peers(ws):
    """방 인원 알림(relay.peers)을 받는다."""
    m = json.loads(ws.receive_text())
    assert m["type"] == "relay.peers"
    return m["data"]


def test_forwards_to_same_room_only():
    with TestClient(app) as c, c.websocket_connect(f"{URL}?room=a&role=tv") as tv:
        assert _peers(tv) == {"tv": 1, "remote": 0}
        with c.websocket_connect(f"{URL}?room=b&role=tv") as other:
            assert _peers(other) == {"tv": 1, "remote": 0}
            with c.websocket_connect(f"{URL}?room=a&role=remote") as phone:
                assert _peers(phone) == {"tv": 1, "remote": 1}
                assert _peers(tv) == {"tv": 1, "remote": 1}  # TV 도 폰이 붙은 걸 앎

                phone.send_text(json.dumps({"tvRemote": "up"}))
                assert json.loads(tv.receive_text()) == {"tvRemote": "up"}

                # 팀원 리모컨 앱 모양도 그대로 넘김
                press = {"type": "remote.press", "data": {"button": "ok"}}
                phone.send_text(json.dumps(press))
                assert json.loads(tv.receive_text()) == press

                # 다른 방(other)에서 보낸 건 a 방에 안 옴, 보낸 쪽에도 되돌아오지 않음
                other.send_text(json.dumps({"tvRemote": "down"}))
                tv.send_text(json.dumps({"from": "tv"}))
                assert json.loads(phone.receive_text()) == {"from": "tv"}
            # 폰이 나가면: TV 가 다음에 받는 건 인원 알림 (other 의 down 이 새지 않았다는 뜻)
            assert _peers(tv) == {"tv": 1, "remote": 0}


def test_ping_answers_sender_only():
    """폰·TV 가 살았는지 묻는 relay.ping 은 보낸 쪽에만 pong, 같은 방 다른 쪽엔 안 넘김."""
    with TestClient(app) as c, c.websocket_connect(f"{URL}?room=p&role=tv") as tv:
        _peers(tv)
        with c.websocket_connect(f"{URL}?room=p&role=remote") as phone:
            _peers(phone)
            _peers(tv)
            phone.send_text(json.dumps({"type": "relay.ping"}))
            assert json.loads(phone.receive_text()) == {"type": "relay.pong"}
            phone.send_text(json.dumps({"tvRemote": "up"}))
            assert json.loads(tv.receive_text()) == {"tvRemote": "up"}  # ping 은 TV 에 안 옴


def test_drops_bad_messages():
    with (
        TestClient(app) as c,
        c.websocket_connect(f"{URL}?room=x&role=tv") as tv,
        c.websocket_connect(f"{URL}?room=x") as phone,
    ):
        _peers(tv)
        _peers(tv)
        _peers(phone)
        phone.send_text("JSON 아님")
        phone.send_text(json.dumps([1, 2]))  # 객체가 아님
        phone.send_text(json.dumps({"tvSay": "가" * relay.MAX_BYTES}))  # 너무 큼
        phone.send_text(json.dumps({"tvSay": "홈 화면 보여줘"}))
        assert json.loads(tv.receive_text()) == {"tvSay": "홈 화면 보여줘"}  # 앞의 셋은 버려짐


def test_room_name_is_cleaned():
    assert relay.clean_room(None) == relay.DEFAULT_ROOM
    assert relay.clean_room("") == relay.DEFAULT_ROOM
    assert relay.clean_room("거실 TV!") == "거실TV"
    assert len(relay.clean_room("a" * 200)) == 32


def test_remote_page_served():
    with TestClient(app) as c:
        r = c.get("/api/zones/demo1/voice/remote")
        assert r.status_code == 200
        assert "/api/zones/relay" in r.text
        assert (
            "/api/zones/relay" in c.get("/api/zones/demo1/voice/tv-old").text
        )  # 옛 TV 화면도 같은 중계에 붙음


def test_tv_photos_served():
    """확인 화면 사진(img/*.webp)은 TV 페이지 옆 주소로 나가고, 이상한 이름은 404."""
    with TestClient(app) as c:
        r = c.get("/api/zones/demo1/voice/img/palace.webp")
        assert r.status_code == 200 and r.headers["content-type"] == "image/webp" and len(r.content) > 10_000
        assert c.get("/api/zones/demo1/voice/img/fig-amalfi.webp").status_code == 200  # 글자에서 뺀 사진
        assert c.get("/api/zones/demo1/voice/img/nope.webp").status_code == 404
        assert c.get("/api/zones/demo1/voice/img/..%2Fflows.js").status_code == 404
        assert c.get("/api/zones/demo1/voice/img/Palace.WEBP").status_code == 404


def test_tv_page_has_no_inline_photos():
    """TV 화면은 사진을 글자(base64)로 품지 않음 → 한 장이 1MB 를 넘지 않음 (tools/extract_images.py)."""
    with TestClient(app) as c:
        page = c.get("/api/zones/demo1/voice/tv-old").text
        blobs = re.findall(r";base64,([A-Za-z0-9+/=]+)", page)
        assert max(map(len, blobs), default=0) < 20_000  # 작은 아이콘(로고·프로필)만 남음
        assert len(page.encode()) < 1_000_000


def test_tv_page_serves_react_build(tmp_path, monkeypatch):
    """React 판 빌드본(frontend/dist)이 있으면 /voice/tv 는 그것, 옆 파일은 /voice/assets/. 없으면 옛 화면."""
    from app.zone import voice_api

    monkeypatch.setattr(voice_api, "_ZONE_TV", tmp_path / "없음")
    with TestClient(app) as c:
        old = c.get("/api/zones/demo1/voice/tv").text
        assert old == c.get("/api/zones/demo1/voice/tv-old").text  # 빌드본 없으면 옛 화면 그대로

    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text('<div id="root"></div><script src="./assets/main-ab12.js"></script>')
    (tmp_path / "assets" / "main-ab12.js").write_text("console.log(1)")
    monkeypatch.setattr(voice_api, "_ZONE_TV", tmp_path)
    with TestClient(app) as c:
        assert '<div id="root">' in c.get("/api/zones/demo1/voice/tv").text
        js = c.get("/api/zones/demo1/voice/assets/main-ab12.js")
        assert js.status_code == 200 and js.headers["content-type"].startswith("text/javascript")
        assert c.get("/api/zones/demo1/voice/assets/nope.js").status_code == 404
        assert c.get("/api/zones/demo1/voice/assets/..%2Findex.html").status_code == 404
        assert c.get("/api/zones/demo1/voice/tv-old").text == old  # 옛 화면은 계속 따로 열림
        assert c.get("/api/zones/demo1/voice/favicon.svg").status_code == 200


def test_phone_page_serves_remote_build(tmp_path, monkeypatch):
    """폰 리모컨(/voice/phone) = frontend 빌드본 dist/remote.html + 이 서버 중계에 붙는 줄. 옆 파일은 /voice/assets/."""
    from app.zone import voice_api

    monkeypatch.setattr(voice_api, "_ZONE_TV", tmp_path / "없음")
    with TestClient(app) as c:
        assert c.get("/api/zones/demo1/voice/phone").status_code == 404  # 빌드 안 했으면 안내

    (tmp_path / "assets").mkdir()
    (tmp_path / "remote.html").write_text(
        '<html><head><script src="./assets/remote-ab.js"></script></head></html>'
    )
    (tmp_path / "assets" / "remote-ab.js").write_text("console.log(1)")
    monkeypatch.setattr(voice_api, "_ZONE_TV", tmp_path)
    with TestClient(app) as c:
        phone = c.get("/api/zones/demo1/voice/phone")
        assert phone.status_code == 200 and "/api/zones/relay" in phone.text  # ?server= 를 이 서버 중계로
        assert phone.text.index("/api/zones/relay") < phone.text.index(
            "./assets/remote-ab.js"
        )  # 리모컨 코드보다 먼저
        assert c.get("/api/zones/demo1/voice/assets/remote-ab.js").status_code == 200
