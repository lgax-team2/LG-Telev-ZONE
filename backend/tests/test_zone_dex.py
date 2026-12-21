"""동식물 도감 (12/21, dex.py · POST …/features/dex). 네트워크 없음 (가짜 이름표)."""

import base64

from fastapi.testclient import TestClient

from app.main import app
from app.zone import dex, scene

JPEG = b"\xff\xd8\xff\xe0" + b"1" * 64


class Sure:
    name = "stub"
    calls = 0

    def name_it(self, frame):
        Sure.calls += 1
        return dex.Named("maybe", "진달래", "flower", "봄에 잎보다 꽃이 먼저 피어요.", self.name)


def test_dex_fake_never_invents_name_and_rejects_non_image_1221():
    c = TestClient(app)
    r = c.post(
        "/api/zones/s1/features/dex",
        json={"image": "data:image/jpeg;base64," + base64.b64encode(JPEG).decode()},
    )
    assert (
        r.status_code == 200
        and r.json()["sure"] == "no"
        and r.json()["name"] == ""
        and r.json()["via"] == "fake"
    )
    bad = c.post(
        "/api/zones/s1/features/dex", json={"image": base64.b64encode(b"hello world, not a pic").decode()}
    )
    assert bad.status_code == 422


def test_dex_names_once_per_photo_and_tidies_1221():
    dex._memo.clear()
    b64 = base64.b64encode(JPEG).decode()
    a = dex.name_photo(b64, Sure())
    b = dex.name_photo(b64, Sure())
    assert (a.name, a.kind, a.sure) == ("진달래", "flower", "maybe") and Sure.calls == 1 and b is a
    # 모르면 이름을 비움 · 이름만 있고 한 줄이 없으면 짧은 안내
    assert dex.tidy({"sure": "no", "name": "장미", "kind": "flower", "line": "x"}, "t").name == ""
    assert (
        dex.tidy({"sure": "yes", "name": "‘참새’", "kind": "animal", "line": ""}, "t").line
        == "참새가 도감에 담겼어요."
    )
    assert scene.frame_of(b64, None, None, None) is not None
