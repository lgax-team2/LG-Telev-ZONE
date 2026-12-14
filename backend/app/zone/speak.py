"""TV 대답을 내 목소리로 (12/14, VoiceStudio 로컬 합성).

TV 탭이 대답을 읽을 때 POST /api/zones/{id}/voice/speak {text} → WAV. 못 하면 204 → TV 는 브라우저 TTS 로.
VoiceStudio(debpalash/VoiceStudio, AGPL-3.0) 는 같은 PC 에서 따로 켬 (OpenAI 꼴 /v1/audio/speech).
  backend/.env  ZONE_TTS=voicestudio · ZONE_VOICESTUDIO_URL(기본 http://127.0.0.1:3900)
                ZONE_VOICESTUDIO_VOICE(저장한 목소리 프로필 이름) · ZONE_TTS_TIMEOUT_S(기본 6)
클라우드에 올린 백엔드는 회사 PC 의 localhost 에 닿지 않음 → 그때는 꺼 두고 브라우저 TTS (로컬 시연 전용).
한 번 만든 문장은 메모리에 둬서 다시 말할 땐 바로.
CPU 합성은 한 문장에 1~2분이라 실시간은 못 씀 → 확정 대사는 미리 만든 WAV 를 씀:
  ZONE_TTS_WAV_DIR = 폴더 (manifest.json {"여행 존을 틀어드릴게요.": "zone-travel.wav", …}). 띄어쓰기·문장부호는 무시하고 맞춤.
  목록에 없는 문장만 VoiceStudio 에 물음 (켜져 있으면), 아니면 204.
녹음 원본·복제 목소리·WAV 는 저장소에 넣지 않는다 (폴더는 저장소 밖).
"""

from __future__ import annotations

import json
import re
from collections import OrderedDict
from pathlib import Path

import httpx
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from ..settings import settings

MAX_CHARS = 160
_CACHE: OrderedDict[tuple[str, str], bytes] = OrderedDict()
_CACHE_MAX = 64


class SpeakEnv(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", populate_by_name=True)

    tts: str = Field(default="browser", validation_alias=AliasChoices("ZONE_TTS"))
    url: str = Field(default="http://127.0.0.1:3900", validation_alias=AliasChoices("ZONE_VOICESTUDIO_URL"))
    voice: str = Field(default="", validation_alias=AliasChoices("ZONE_VOICESTUDIO_VOICE"))
    timeout_s: float = Field(default=6.0, validation_alias=AliasChoices("ZONE_TTS_TIMEOUT_S"))
    wav_dir: str = Field(default="", validation_alias=AliasChoices("ZONE_TTS_WAV_DIR"))

    def on(self) -> bool:
        return settings.profile != "test" and self.tts == "voicestudio" and bool(self.voice)

    def ready(self) -> bool:
        return settings.profile != "test" and self.tts == "voicestudio" and bool(self.wav_dir)


def _key(text: str) -> str:
    return re.sub(r"[\s.,!?~'\"‘’“”]", "", text)


def ready_made(text: str, folder: str) -> bytes | None:
    """미리 만든 WAV (manifest.json 에 있는 문장). 없으면 None."""
    base = Path(folder)
    try:
        table = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    want = _key(text)
    name = next((f for t, f in table.items() if _key(t) == want), None)
    if not name or Path(name).name != name:  # 폴더 밖 파일은 안 읽음
        return None
    try:
        data = (base / name).read_bytes()
    except OSError:
        return None
    return data if data.startswith(b"RIFF") else None


async def wav(
    text: str, env: SpeakEnv | None = None, transport: httpx.AsyncBaseTransport | None = None
) -> bytes | None:
    """문장 → WAV 바이트. 꺼져 있거나·늦거나·오류면 None (TV 는 브라우저 TTS)."""
    env = env or SpeakEnv()
    text = " ".join(text.split())[:MAX_CHARS]
    if not text:
        return None
    if env.ready() or (transport is not None and env.wav_dir):
        data = ready_made(text, env.wav_dir)
        if data:
            return data
    if transport is None and not env.on():
        return None
    key = (env.voice, text)
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    try:
        async with httpx.AsyncClient(timeout=env.timeout_s, transport=transport) as c:
            r = await c.post(
                env.url.rstrip("/") + "/v1/audio/speech",
                json={"model": "omnivoice", "input": text, "voice": env.voice, "response_format": "wav"},
            )
    except httpx.HTTPError:
        return None
    if r.status_code != 200 or not r.content.startswith(b"RIFF"):
        return None
    _CACHE[key] = r.content
    while len(_CACHE) > _CACHE_MAX:
        _CACHE.popitem(last=False)
    return r.content
