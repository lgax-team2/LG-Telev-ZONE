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
  목록에 없던 문장은 같은 폴더 queue.jsonl 에 쌓임 → scripts/voice_bake.py 가 뒤에서 합성해 manifest 에 넣음
  (다음부터 내 목소리. 숫자가 든 말 = 시각·채널 번호처럼 매번 바뀌는 말은 안 쌓음).
녹음 원본·복제 목소리·WAV 는 저장소에 넣지 않는다 (폴더는 저장소 밖).
"""

from __future__ import annotations

import io
import json
import re
import wave
from collections import OrderedDict
from pathlib import Path

import httpx
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from ..settings import settings

MAX_CHARS = 160
QUEUE_MAX = 500  # 대기열이 이보다 길면 더 안 쌓음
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


def sentences(text: str) -> list[str]:
    """문장 나누기. 따옴표 안·ZONE 이름 끝의 ?! ("밤새 별일 없었나? ZONE을…") 에서는 안 나눔."""
    out, cur, quote = [], "", False
    for i, ch in enumerate(text):
        cur += ch
        if ch in '“”"':
            quote = ch != "”" and not (ch == '"' and quote)
        if (
            ch in ".!?"
            and not quote
            and text[i + 1 : i + 2] in (" ", "")
            and not text[i + 1 :].lstrip().startswith("ZONE")
        ):
            out.append(cur.strip())
            cur = ""
    if cur.strip():
        out.append(cur.strip())
    return [x for x in out if _key(x)]


def _one(base: Path, table: dict, text: str) -> bytes | None:
    want = _key(text)
    name = next((f for t, f in table.items() if _key(t) == want), None)
    if not name or Path(name).name != name:  # 폴더 밖 파일은 안 읽음
        return None
    try:
        data = (base / name).read_bytes()
    except OSError:
        return None
    return data if data.startswith(b"RIFF") else None


def _join(parts: list[bytes]) -> bytes | None:
    """같은 꼴(채널·비트·표본율) WAV 를 0.25초 쉼을 두고 이어 붙임. 꼴이 다르면 None."""
    out, fmt, frames = io.BytesIO(), None, []
    try:
        for b in parts:
            with wave.open(io.BytesIO(b)) as w:
                f = (w.getnchannels(), w.getsampwidth(), w.getframerate())
                if fmt not in (None, f):
                    return None
                fmt = f
                frames.append(w.readframes(w.getnframes()))
    except (wave.Error, EOFError):
        return None
    ch, width, rate = fmt
    gap = b"\x00" * int(rate * 0.25) * ch * width
    with wave.open(out, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(width)
        w.setframerate(rate)
        w.writeframes(gap.join(frames))
    return out.getvalue()


def ready_made(text: str, folder: str) -> bytes | None:
    """미리 만든 WAV (manifest.json 에 있는 문장). 통째로 없으면 문장마다 찾아 이어 붙임.
    한 문장이라도 없으면 None (한 대답 안에서 목소리가 바뀌지 않게 → 통째로 브라우저 목소리)."""
    base = Path(folder)
    try:
        table = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    whole = _one(base, table, text)
    if whole:
        return whole
    parts = sentences(text)
    if len(parts) < 2:
        return None
    got = [_one(base, table, p) for p in parts]
    return _join(got) if all(got) else None


def remember(text: str, folder: str) -> bool:
    """처음 나온 문장을 합성 대기열(queue.jsonl)에 넣음. 이미 있거나·숫자가 들었거나·가득 찼으면 False."""
    if re.search(r"\d", text) or len(_key(text)) < 2:
        return False
    q = Path(folder) / "queue.jsonl"
    try:
        lines = q.read_text(encoding="utf-8").splitlines() if q.exists() else []
        if len(lines) >= QUEUE_MAX or any(
            _key(json.loads(x).get("text", "")) == _key(text) for x in lines if x
        ):
            return False
        with q.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"text": text}, ensure_ascii=False) + "\n")
    except (OSError, ValueError):
        return False
    return True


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
        if env.ready():
            for part in sentences(text):  # 문장 단위로 쌓아야 다른 대답과 섞여도 다시 씀
                remember(part, env.wav_dir)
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
