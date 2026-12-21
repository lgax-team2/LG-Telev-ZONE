"""동식물 도감 — 어르신이 산책하다 폰으로 찍은 동물·꽃·나무 사진 한 장 → 이름 한 줄 (12/21 사용자).

"평소에 돌아다니시다가 찍어서 올려서 나만의 도감을 만드는 거지. 꽃이든 식물이든 동물이든."
폰 리모컨 '사진 보내기' → 중계 buddy.photo → TV 가 이 API 로 이름을 물음 → 도감 카드.
지키는 것: 그림에 보이는 것만, 확실하지 않으면 '~ 같아요'(sure=maybe), 모르면 이름을 짓지 않음(sure=no).
사람이 찍힌 사진은 사람을 알아맞히지 않음. 같은 사진은 다시 묻지 않음(기억).
ZONE_AI=claude + ANTHROPIC_API_KEY + ALLOW_PAID_LLM=true 일 때만 진짜, 아니면 FakeDex. test 프로필은 늘 가짜.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
from dataclasses import dataclass
from typing import Literal, Protocol

from . import scene
from .env import env

log = logging.getLogger(__name__)


@dataclass
class Named:
    sure: Literal["yes", "maybe", "no"]
    name: str  # 흔히 부르는 우리말 이름 (모르면 "")
    kind: Literal["animal", "flower", "plant", "other"]
    line: str  # 어르신께 드리는 한 줄 (존댓말)
    via: str


SYSTEM = """당신은 어르신 댁 TV '테레비:ZONE'의 동식물 도감 도우미입니다.
어르신이 산책하다 폰으로 찍은 사진 한 장을 받았습니다. 사진에 보이는 동물·꽃·나무·풀의 이름을 알려 드립니다.
1. 생김새로 알아볼 수 있으면 우리나라에서 흔히 부르는 이름(예: 진달래, 개나리, 참새, 진돗개)을 name 에 적습니다. 학명·영어 이름은 쓰지 않습니다.
2. 확실하면 sure=yes. 그럴듯하지만 확실하지 않으면 sure=maybe. 동물·식물이 안 보이거나 알 수 없으면 sure=no 이고 name 은 빈칸.
3. kind: 동물=animal, 꽃=flower, 나무·풀·채소=plant, 그 밖=other.
4. line: 그 동식물에 대한 널리 알려진 사실 한 문장(40자 안팎, 존댓말 ~요). 사진에 없는 장소·날짜·개인 이야기는 지어내지 않습니다. sure=no 면 "무엇인지 잘 안 보여요. 가까이서 한 장 더 찍어 보세요."
5. 사람이 찍혀 있어도 누구인지 말하지 않습니다."""
SCHEMA = {
    "type": "object",
    "properties": {
        "sure": {"type": "string", "enum": ["yes", "maybe", "no"]},
        "name": {"type": "string"},
        "kind": {"type": "string", "enum": ["animal", "flower", "plant", "other"]},
        "line": {"type": "string"},
    },
    "required": ["sure", "name", "kind", "line"],
    "additionalProperties": False,
}
UNSURE = "무엇인지 잘 안 보여요. 가까이서 한 장 더 찍어 보세요."
_memo: dict[str, Named] = {}
MEMO_MAX = 200


class Namer(Protocol):
    name: str

    def name_it(self, frame: scene.Frame) -> Named: ...


class FakeDex:
    """test·키 없음: 이름을 짓지 않음 (화면은 '이름 모를 친구'로 담음)."""

    name = "fake"

    def name_it(self, frame: scene.Frame) -> Named:
        return Named("no", "", "other", UNSURE, self.name)


class ClaudeDex:
    def __init__(self) -> None:
        from ..data.enrich.llm import ClaudeAdapter
        from .adapters import ZoneGate

        self.gate = ZoneGate(env.search_cap_usd)
        self.llm = ClaudeAdapter(self.gate, judge_model=env.ai_model)
        self.name = f"claude:{env.ai_model}"

    def name_it(self, frame: scene.Frame) -> Named:
        import anthropic

        assert frame.data is not None
        src = {
            "type": "base64",
            "media_type": frame.media_type,
            "data": base64.b64encode(frame.data).decode(),
        }
        text = "이 사진 속 동물이나 식물 이름을 알려 주세요."
        resp = self.llm._create(  # 데이터 담당 어댑터의 문지기(유료 스위치·상한·금액) 그대로
            "vision",
            env.ai_model,
            0,
            len(SYSTEM) + len(text) + scene.IMAGE_CHARS,
            system=SYSTEM,
            messages=[
                {
                    "role": "user",
                    "content": [{"type": "image", "source": src}, {"type": "text", "text": text}],
                }
            ],
            output_config={
                "effort": "low",
                "format": {"type": "json_schema", "schema": anthropic.transform_schema(SCHEMA)},
            },
        )
        if resp.stop_reason in ("max_tokens", "refusal"):
            return Named("no", "", "other", UNSURE, self.name)
        try:
            d = json.loads(self.llm._text(resp))
        except json.JSONDecodeError:
            return Named("no", "", "other", UNSURE, self.name)
        return tidy(d, self.name)


def tidy(d: dict, via: str) -> Named:
    """AI 답 정리: 이름은 짧게, 모르면 이름 비움, 한 줄은 문장 하나."""
    sure = d.get("sure") if d.get("sure") in ("yes", "maybe", "no") else "no"
    kind = d.get("kind") if d.get("kind") in ("animal", "flower", "plant", "other") else "other"
    name = str(d.get("name") or "").strip().strip("‘’'\"")[:12]
    line = " ".join(str(d.get("line") or "").split())[:80]
    if sure == "no" or not name:
        return Named("no", "", kind, UNSURE, via)
    return Named(
        sure,
        name,
        kind,
        line or f"{name}{'이' if (ord(name[-1]) - 0xAC00) % 28 else '가'} 도감에 담겼어요.",
        via,
    )


def make_namer() -> Namer:
    from ..settings import settings

    if env.real("ai") and settings.anthropic_api_key:
        return ClaudeDex()
    return FakeDex()


def name_photo(image_b64: str, namer: Namer | None = None) -> Named:
    """사진 → 이름. 그림이 아니면 ValueError (API 는 422)."""
    frame = scene.frame_of(image_b64, None, None, None)
    if frame is None or frame.data is None:
        raise ValueError("JPEG·PNG 사진만 받아요")
    key = hashlib.sha1(frame.data).hexdigest()
    if key in _memo:
        return _memo[key]
    namer = namer or make_namer()
    try:
        got = namer.name_it(frame)
    except Exception:
        log.exception("도감 이름 찾기 실패")
        got = Named("no", "", "other", UNSURE, getattr(namer, "name", "?"))
    if got.sure != "no":
        if len(_memo) >= MEMO_MAX:
            _memo.pop(next(iter(_memo)))
        _memo[key] = got
    return got
