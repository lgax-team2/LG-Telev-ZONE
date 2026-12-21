"""동식물 도감 사진 판별 (dex.py): 오류는 밖으로 안 나가고, 모델 답은 도감 칸으로 정리."""

import base64

from fastapi.testclient import TestClient

from app.main import app
from app.zone import dex

JPEG = base64.b64encode(b"\xff\xd8\xff" + b"0" * 100).decode()


class Eye:
    name = "t"

    def __init__(self, out=None, boom=False):
        self.out, self.boom = out, boom

    def judge(self, data, media_type):
        if self.boom:
            raise TimeoutError
        return dex.tidy(self.out, self.name)


def test_match_new_none():
    r = dex.identify(
        dex.DexRequest(image=JPEG),
        Eye({"is": "match", "key": "samoyed", "name": "", "kind": "animal", "line": ""}),
    )
    assert (r.status, r.key, r.name) == ("match", "samoyed", "사모예드")
    r = dex.identify(
        dex.DexRequest(image=JPEG),
        Eye(
            {"is": "new", "key": "", "name": "해바라기", "kind": "flower", "line": "해를 따라 고개를 돌려요."}
        ),
    )
    assert (r.status, r.name, r.kind) == ("new", "해바라기", "flower")
    r = dex.identify(
        dex.DexRequest(image=JPEG),
        Eye({"is": "new", "key": "", "name": "고양이", "kind": "animal", "line": ""}),
    )
    assert (r.status, r.key) == ("match", "cat")  # 이름이 도감에 있으면 그 칸
    r = dex.identify(
        dex.DexRequest(image=JPEG), Eye({"is": "none", "key": "", "name": "", "kind": "other", "line": ""})
    )
    assert r.status == "none"


def test_errors_become_unknown():
    assert dex.identify(dex.DexRequest(image=JPEG), Eye(boom=True)).status == "unknown"
    assert dex.identify(dex.DexRequest(image="bm90IGFuIGltYWdl"), Eye()).status == "unknown"
    r = dex.identify(
        dex.DexRequest(image=JPEG),
        Eye({"is": "match", "key": "dragon", "name": "", "kind": "animal", "line": ""}),
    )
    assert r.status == "unknown"


def test_api_test_profile_is_fake():
    r = TestClient(app).post("/api/zones/s1/features/dex", json={"image": JPEG})
    assert r.status_code == 200 and r.json()["status"] == "unknown"
