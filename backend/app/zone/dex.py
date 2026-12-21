"""동식물 도감 사진 판별 (12/21 사용자: 심사위원이 아무거나 찍어도 맞게 → 실제 인식 B).

POST …/features/dex {image}  폰 사진(작게 줄인 JPEG) → 도감 칸 하나
- 도감에 있는 종이면 그 칸(key), 없는 동물·꽃이면 새 이름(status=new), 동물·꽃이 아니면 status=none
- 키 없음·test·시간 초과·오류 = status=unknown → 화면이 예전처럼 정답 순서로 채움 (화면에 오류를 안 보임)
- 배포 CloudFront 는 요청 본문 8KB 넘으면 막음 → 화면이 192px 안팎 JPEG 로 줄여 보냄
"""

from __future__ import annotations

import base64
import json
import logging
from typing import Literal, Protocol

from pydantic import BaseModel, Field

from .env import env

log = logging.getLogger(__name__)

# 화면 data/dex.ts 의 칸과 같은 key (이름·종류만. 한 줄 설명은 화면이 가짐)
DEX: dict[str, tuple[str, str]] = {
    "samoyed": ("사모예드", "animal"),
    "jindo": ("진돗개", "animal"),
    "azalea": ("진달래", "flower"),
    "cat": ("고양이", "animal"),
    "forsythia": ("개나리", "flower"),
    "hen": ("닭", "animal"),
    "cherry": ("벚꽃", "flower"),
    "cow": ("소", "animal"),
    "rose": ("장미", "flower"),
    "horse": ("제주 말", "animal"),
    "hydrangea": ("수국", "flower"),
    "deer": ("고라니", "animal"),
    "cosmos": ("코스모스", "flower"),
    "turtle": ("거북이", "animal"),
    "mum": ("국화", "flower"),
    "portulaca": ("채송화", "flower"),
}
MAX_BYTES = 200_000
TIMEOUT_S = 9.0  # 화면은 10초 기다림 (12/21: 배포 직후 첫 판별 6초대가 4.5초에 끊겨 샘플 정답으로 채워지던 것). 그 안에 못 오면 정답 순서로


class DexRequest(BaseModel):
    image: str = Field(
        min_length=1, max_length=300_000, description="폰 사진 JPEG base64 (data: 앞머리 있어도 됨)"
    )


class DexResult(BaseModel):
    status: Literal["match", "new", "none", "unknown"] = Field(
        description="match=도감 칸 / new=도감에 없는 동물·꽃 / none=동물·꽃 아님 / unknown=판별 못 함(화면이 정답 순서로)"
    )
    key: str | None = None
    name: str = ""
    kind: Literal["animal", "flower", "plant", "other"] = "other"
    line: str = Field(default="", description="새 종일 때만: 널리 알려진 사실 한 문장")
    by: str = ""


SYSTEM = """사진 한 장을 보고 동물이나 꽃·식물의 이름을 정합니다. 사진은 그림·인쇄물·화면을 찍은 것일 수도 있습니다. 그래도 그 안에 동물·꽃이 뚜렷하게 보이면 그것을 판별합니다.
도감 목록(key: 이름): {menu}
1. 사진의 주인공이 목록의 종이면 is=match, key=그 key. 사슴처럼 보이는 작은 사슴과 동물은 고라니(deer), 개는 견종까지 보고 고릅니다. 흰 개라도 사모예드와 진돗개를 구분합니다.
2. 목록에 없는 동물·꽃·나무·풀이면 is=new, name=한국어 이름(어르신이 아는 쉬운 이름), kind=animal|flower|plant, line=그 종에 대해 널리 알려진 사실 한 문장(해요체, 40자 안).
3. 동물·꽃·식물이 주인공이 아니면(음식·물건·사람·풍경·글자 등) is=none.
4. 사람 얼굴로 누구인지 말하지 않습니다. 확실하지 않으면 가장 그럴듯한 것을 고르되 동물·꽃이 아예 안 보이면 none."""
SCHEMA = {
    "type": "object",
    "properties": {
        "is": {"type": "string", "enum": ["match", "new", "none"]},
        "key": {"type": "string"},
        "name": {"type": "string"},
        "kind": {"type": "string", "enum": ["animal", "flower", "plant", "other"]},
        "line": {"type": "string"},
    },
    "required": ["is", "key", "name", "kind", "line"],
    "additionalProperties": False,
}


def jpeg_of(image_b64: str) -> tuple[bytes, str] | None:
    raw = image_b64.split(",", 1)[1] if image_b64.startswith("data:") else image_b64
    try:
        data = base64.b64decode(raw, validate=True)
    except ValueError:
        return None
    if not data or len(data) > MAX_BYTES:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return data, "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return data, "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return data, "image/webp"
    return None


def tidy(d: dict, by: str) -> DexResult:
    """모델 답 → 도감 칸. 이상하면 unknown (화면이 정답 순서로)."""
    kind = d.get("kind") if d.get("kind") in ("animal", "flower", "plant") else "other"
    key, name = str(d.get("key") or "").strip(), str(d.get("name") or "").strip()[:20]
    if d.get("is") == "match" and key in DEX:
        n, k = DEX[key]
        return DexResult(status="match", key=key, name=n, kind=k, by=by)  # type: ignore[arg-type]
    if d.get("is") == "new" and name and kind != "other":
        hit = next((k for k, (n, _) in DEX.items() if n == name), None)  # 이름이 목록과 같으면 그 칸
        if hit:
            return DexResult(status="match", key=hit, name=DEX[hit][0], kind=DEX[hit][1], by=by)  # type: ignore[arg-type]
        line = str(d.get("line") or "").strip()
        line = line if 0 < len(line) <= 60 else ""
        return DexResult(status="new", name=name, kind=kind, line=line, by=by)
    if d.get("is") == "none":
        return DexResult(status="none", by=by)
    return DexResult(status="unknown", by=by)


class DexEye(Protocol):
    name: str

    def judge(self, data: bytes, media_type: str) -> DexResult: ...


class FakeDex:
    """test·키 없음: 판별 안 함 → 화면이 정답 순서로 채움."""

    name = "fake"

    def judge(self, data: bytes, media_type: str) -> DexResult:
        return DexResult(status="unknown", by=self.name)


class ClaudeDex:
    def __init__(self) -> None:
        from ..data.enrich.llm import ClaudeAdapter
        from .adapters import ZoneGate

        self.llm = ClaudeAdapter(ZoneGate(env.search_cap_usd), judge_model=env.ai_model)
        self.name = f"claude:{env.ai_model}"

    def judge(self, data: bytes, media_type: str) -> DexResult:
        import anthropic

        system = SYSTEM.format(menu=", ".join(f"{k}: {n}" for k, (n, _) in DEX.items()))
        src = {"type": "base64", "media_type": media_type, "data": base64.b64encode(data).decode()}
        resp = self.llm._create(  # 문지기(유료 스위치·상한·금액)는 화면 보고 답하기와 같음
            "vision",
            env.ai_model,
            0,
            len(system) + 2000,
            system=system,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "source": src},
                        {"type": "text", "text": "이 사진의 동물·꽃은?"},
                    ],
                }
            ],
            output_config={
                "effort": "low",
                "format": {"type": "json_schema", "schema": anthropic.transform_schema(SCHEMA)},
            },
            timeout=TIMEOUT_S,
        )
        if resp.stop_reason in ("max_tokens", "refusal"):
            return DexResult(status="unknown", by=self.name)
        try:
            return tidy(json.loads(self.llm._text(resp)), self.name)
        except (json.JSONDecodeError, AttributeError):
            return DexResult(status="unknown", by=self.name)


def make_dex() -> DexEye:
    from ..settings import settings

    if env.real("ai") and settings.anthropic_api_key:
        return ClaudeDex()
    return FakeDex()


def identify(req: DexRequest, eye: DexEye | None = None) -> DexResult:
    """어떤 오류도 밖으로 안 냄 → unknown."""
    got = jpeg_of(req.image)
    if got is None:
        return DexResult(status="unknown", by="bad-image")
    try:
        return (eye or make_dex()).judge(*got)
    except Exception as e:  # noqa: BLE001 - 시연 화면에 오류를 절대 안 보임 (정답 순서로 대신 채움)
        log.warning("도감 판별 실패 → 정답 순서로: %s", type(e).__name__)
        return DexResult(status="unknown", by="error")
