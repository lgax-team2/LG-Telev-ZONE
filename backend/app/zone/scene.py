"""화면을 보고 답하기 — "저 장소 어디야?" "저 동물 뭐야?" 처럼 편성표에 없는 걸 물을 때 (12/14 사용자).

통신사 셋톱 AI 처럼 '지금 화면' 한 장을 이미지 AI(Claude, 기본 Haiku)에 보여 주고 답한다.
화면 한 장은 둘 중 하나 (좋은 것부터):
  1. screen    화면이 찍어 보낸 지금 장면 (JPEG base64). 실제 TV 라면 TV 가 자기 출력 화면을 찍는 자리.
               시연 브라우저는 유튜브 iframe 을 직접 못 찍어서(다른 출처) '이 탭 화면 공유'로 찍음 (?eye=tab)
  2. thumbnail 시연용 유튜브 영상의 공식 장면 그림 (i.ytimg.com 의 hq1·hq2·hq3 = 영상 1/4·2/4·3/4 지점 자동 장면).
               지금 장면과 다를 수 있어 "이 영상 장면으로 보면" 이라고 붙임
지키는 것: 보이는 것만, 확실하지 않으면 "~처럼 보여요", 모르면 모른다(→ 원래 편성표 답으로).
사람 얼굴로 누구인지 맞히지 않음 (화면 자막에 이름이 쓰여 있을 때만 그 자막으로).
실시간 셋톱 방송 칸은 화면이 없으니 이 길을 안 탐 (기존 ask.py 편성표 답).
ZONE_AI=claude + ANTHROPIC_API_KEY + ALLOW_PAID_LLM=true 일 때만 진짜, 아니면 FakeEye(표시 붙은 샘플). test 프로필은 늘 가짜.
"""

from __future__ import annotations

import base64
import json
import logging
import re
from dataclasses import dataclass
from typing import Literal, Protocol

from .env import env

log = logging.getLogger(__name__)

VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
MAX_IMAGE_BYTES = 1_500_000  # 화면이 보내는 JPEG (960px 면 100~200KB)
# 화면을 보고 답할 질문 종류 (ask.kind_of). 언제·채널은 편성표가 정답이라 안 봄
LOOK_KINDS = {"animal", "place", "food", "who", "other", "story", "song"}


@dataclass
class Frame:
    source: Literal["screen", "thumbnail"]
    data: bytes | None = None  # screen: JPEG
    url: str | None = None  # thumbnail: 공개 그림 주소 (Claude 가 직접 받음)
    media_type: str = "image/jpeg"


@dataclass
class Seen:
    sure: Literal["yes", "maybe", "no"]
    answer: str
    what: str = ""
    model: str = ""


def thumb_url(video_id: str, t: float | None, duration: float | None) -> str:
    """지금 재생 위치에 가장 가까운 유튜브 자동 장면 그림 (hq1·hq2·hq3 ≈ 1/4·2/4·3/4 지점)."""
    if not t or not duration or duration <= 0:
        return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    n = min((1, 2, 3), key=lambda k: abs(t / duration - k / 4))
    return f"https://i.ytimg.com/vi/{video_id}/hq{n}.jpg"


def frame_of(
    image_b64: str | None, video_id: str | None, t: float | None, duration: float | None
) -> Frame | None:
    """화면이 보낸 것 → 화면 한 장. 둘 다 없거나 이상하면 None (ValueError 는 너무 큰 그림)."""
    if image_b64:
        raw = image_b64.split(",", 1)[1] if image_b64.startswith("data:") else image_b64
        try:
            data = base64.b64decode(raw, validate=True)
        except ValueError:
            data = b""
        if len(data) > MAX_IMAGE_BYTES:
            raise ValueError("화면 그림이 너무 커요 (1.5MB 까지)")
        if data[:3] == b"\xff\xd8\xff":
            return Frame("screen", data=data)
        if data[:8] == b"\x89PNG\r\n\x1a\n":
            return Frame("screen", data=data, media_type="image/png")
    if video_id and VIDEO_ID.match(video_id):
        return Frame("thumbnail", url=thumb_url(video_id, t, duration))
    return None


SYSTEM = """당신은 어르신 댁 TV '테레비:ZONE'의 도우미입니다. 어르신이 방송을 보다가 화면에 나온 것을 물었습니다.
함께 준 그림은 {frame}입니다. 그림에 보이는 것만 근거로 답하세요.
1. 동물·식물·음식·풍경·건물·명소처럼 보이는 것은 생김새로 알아볼 수 있으면 이름을 말합니다. 유명한 곳이면 어디인지 말해도 됩니다.
2. 확실하면 sure=yes. 그럴듯하지만 확실하지 않으면 sure=maybe 이고 답을 "~처럼 보여요", "~인 것 같아요"로 끝냅니다. 그림으로 알 수 없으면 sure=no.
3. 사람 얼굴만 보고 누구인지 맞히지 않습니다. 화면 자막에 이름이 쓰여 있으면 "자막에 ○○ 님이라고 나와요"처럼 자막을 근거로만 말합니다.
4. 그림 위에 겹친 TV 메뉴·안내 글자(ZONE, 편성표, 리모컨 안내 등)는 방송 내용이 아니니 무시합니다.
5. 방송 제목은 참고만 하고, 그림에 없는 회차 내용·출연자·줄거리를 지어내지 않습니다.
6. answer 는 한국어 존댓말(해요체) 한두 문장, 90자 안. 목록·기호·이모지·영어 없이 말하듯이. what 은 답의 대상 이름만 짧게(모르면 빈칸)."""

FRAME_NAME = {
    "screen": "지금 TV 화면을 찍은 것",
    "thumbnail": "지금 보는 영상의 대표 장면(지금 장면과 조금 다를 수 있음)",
}
SCHEMA = {
    "type": "object",
    "properties": {
        "sure": {"type": "string", "enum": ["yes", "maybe", "no"]},
        "answer": {"type": "string"},
        "what": {"type": "string"},
    },
    "required": ["sure", "answer", "what"],
    "additionalProperties": False,
}
IMAGE_CHARS = 4000  # 그림 한 장 입력 토큰을 글자 수로 어림 (상한 검사용, 960px ≈ 700 토큰)


class SceneEye(Protocol):
    name: str

    def look(self, frame: Frame, question: str, title: str, video_title: str = "") -> Seen: ...


class FakeEye:
    """test·키 없음: 정해진 샘플 (sample=true 로 표시, 방송 내용 아님)."""

    name = "fake"

    def look(self, frame: Frame, question: str, title: str, video_title: str = "") -> Seen:
        return Seen("maybe", "시연 샘플이에요. 진짜 화면 보기는 클로드 키를 켜야 해요.", "", "fake")


class ClaudeEye:
    def __init__(self) -> None:
        from ..data.enrich.llm import ClaudeAdapter
        from .adapters import ZoneGate

        self.gate = ZoneGate(env.search_cap_usd)
        self.llm = ClaudeAdapter(self.gate, judge_model=env.ai_model)
        self.name = f"claude:{env.ai_model}"

    def look(self, frame: Frame, question: str, title: str, video_title: str = "") -> Seen:
        import anthropic

        if frame.data is not None:
            src = {
                "type": "base64",
                "media_type": frame.media_type,
                "data": base64.b64encode(frame.data).decode(),
            }
        else:
            src = {"type": "url", "url": frame.url}
        ctx = f"보던 방송: ‘{title}’" + (f"\n지금 나오는 영상 제목: ‘{video_title}’" if video_title else "")
        text = f"{ctx}\n어르신 질문: {question[:200]}"
        system = SYSTEM.format(frame=FRAME_NAME[frame.source])
        resp = self.llm._create(  # 데이터 담당 어댑터의 문지기(유료 스위치·상한·금액)를 그대로 씀
            "vision",
            env.ai_model,
            0,
            len(system) + len(text) + IMAGE_CHARS,
            system=system,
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
            return Seen("no", "", "", self.name)
        try:
            d = json.loads(self.llm._text(resp))
        except json.JSONDecodeError:
            return Seen("no", "", "", self.name)
        return Seen(
            d.get("sure", "no"), str(d.get("answer", "")).strip(), str(d.get("what", "")).strip(), self.name
        )


def make_eye() -> SceneEye:
    from ..settings import settings

    if env.real("ai") and settings.anthropic_api_key:
        return ClaudeEye()
    return FakeEye()


def tidy(answer: str) -> str:
    """한두 문장·120자 안·영어 줄 없이. 이상하면 빈 글자."""
    a = re.sub(r"\s+", " ", answer or "").strip()
    if not a or re.search(r"[A-Za-z]{4,}", a) or len(a) > 160:
        return ""
    return a
