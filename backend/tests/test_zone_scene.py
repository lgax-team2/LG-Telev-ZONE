"""화면 보고 답하기 (12/14, scene.py · ask.look · POST …/features/look). 네트워크 없음 (가짜 눈)."""

import base64

import pytest
from fastapi.testclient import TestClient

from app.api.schedules import get_session, open_session
from app.main import app
from app.zone import ask, features, scene

KIHAENG = "EBS1-20261201-1100"  # 한국 기행 (팀 샘플 편성표)
JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64
VID = "zzzzzzzzzz0"  # 영상 정보 카드(video_meta.json)에 없는 id → 화면·썸네일 길만 봄


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "s.db"
    next(open_session(path)).close()
    features.reset_caches()
    return path


@pytest.fixture
def client(db):
    app.dependency_overrides[get_session] = lambda: (yield from open_session(db))
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


def look(client, **body):
    return client.post("/api/zones/s1/features/look", json={"program_id": KIHAENG, **body})


def test_frame_prefers_screen_then_thumbnail():
    b64 = base64.b64encode(JPEG).decode()
    assert scene.frame_of(b64, VID, 10, 100).source == "screen"
    assert scene.frame_of("data:image/jpeg;base64," + b64, None, None, None).data == JPEG
    f = scene.frame_of("not-an-image", VID, 50, 100)
    assert f.source == "thumbnail" and f.url.endswith(f"/vi/{VID}/hq2.jpg")
    assert scene.frame_of(None, "../../etc", 1, 2) is None  # 영상 id 꼴이 아니면 안 씀
    assert scene.frame_of(None, None, None, None) is None


def test_thumb_picks_nearest_quarter():
    assert scene.thumb_url(VID, 5, 100).endswith("hq1.jpg")
    assert scene.thumb_url(VID, 90, 100).endswith("hq3.jpg")
    assert scene.thumb_url(VID, None, None).endswith("hqdefault.jpg")


def test_too_big_image_is_422(client):
    big = base64.b64encode(b"\xff\xd8\xff" + b"0" * (scene.MAX_IMAGE_BYTES + 1)).decode()
    assert look(client, q="저 동물 뭐야", image=big).status_code == 422


def test_screen_answer_is_marked_sample_with_fake_eye(client):
    r = look(client, q="저 동물 뭐야", image=base64.b64encode(JPEG).decode()).json()
    assert (r["status"], r["seen_from"], r["sample"], r["kind"]) == ("seen", "screen", True, "animal")
    assert not r["say"].startswith("이 영상 장면으로")


def test_thumbnail_answer_says_it_is_a_video_scene(client):
    r = look(client, q="저기 어디야", video_id=VID, t=100, duration=400).json()
    assert (
        r["status"] == "seen"
        and r["seen_from"] == "thumbnail"
        and r["say"].startswith("이 영상 장면으로 보면")
    )


def test_when_question_uses_schedule_not_eyes(client):
    r = look(client, q="이거 언제 끝나", video_id=VID).json()
    assert r["status"] == "schedule" and r["seen_from"] is None


def test_no_frame_falls_back_to_ask(client):
    r = look(client, q="저 동물 뭐야").json()
    assert r["status"] != "seen"


class Blind:
    name = "blind"

    def look(self, frame, question, title, video_title=""):
        return scene.Seen("no", "", "", "blind")


class Liar:
    name = "liar"

    def look(self, frame, question, title, video_title=""):
        return scene.Seen("yes", "This is a cat.", "cat", "liar")


@pytest.mark.parametrize("eye", [Blind(), Liar()])
def test_unsure_or_odd_answer_falls_back(db, eye):
    s = next(open_session(db))
    try:
        p = features._program(s, KIHAENG)
        r = ask.look(s, p, "저 동물 뭐야", scene.Frame("screen", data=JPEG), eye=eye)
    finally:
        s.close()
    assert r.status != "seen"  # 모르면 지어내지 않고 원래 길 (편성표·회차 정보)


def test_place_from_video_title_when_eyes_miss(client):
    """12/14 사용자: 화면으로 못 맞혀도 영상 제목의 지명(후쿠오카)으로 답하고 저장·계획 가능하게."""
    title = "바람 불기 시작하면 생각나는 뜨끈한 국물~후쿠오카에 어묵먹으러 갈까? #kbs트래블"
    r = look(client, q="저기가 어디", video_title=title).json()  # 화면 없음 → 원래는 못 찾음
    assert r["status"] == "found" and "‘후쿠오카’예요" in r["say"]
    assert r["episode"]["places"][0]["name"] == "후쿠오카"
    r = look(client, q="저기가 어디", video_id=VID, video_title=title).json()
    # 12/15: 이 영상은 영상 정보 카드(video_meta.json)가 있어 카드 답(found)이 화면 답보다 먼저. 어느 쪽이든 곳은 붙음
    assert r["status"] in ("seen", "found") and r["episode"]["places"][0]["name"] == "후쿠오카"


@pytest.mark.parametrize(
    ("q", "title", "word"),
    [
        ("저기가 어디", "전남 고흥 한 바퀴", "전남 고흥"),
        ("저 동물 뭐야", "아기 판다의 하루", "판다"),
        ("저 음식 뭐야", "부산 돼지국밥 맛집", "돼지국밥"),
    ],
)
def test_fast_title_answer_for_every_kind(client, q, title, word):
    """12/14 사용자: 장소·동물·음식 다 같은 방식, 기다림 없이 (fast = 화면 안 보고 제목 낱말만)."""
    r = look(client, q=q, video_title=title, fast=True).json()
    assert r["status"] == "found" and f"‘{word}’" in r["say"] and r["names"] == [word]
