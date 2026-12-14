"""TV 에게 한 말인가 (Clef 2 응답 판단, 12/14).

리모컨 버튼을 누른 채 들어온 말이라도 혼잣말·남 얘기·계획 얘기면 TV 가 멋대로 실행하거나 읽지 않는다.
  "여행 존 틀어줘" · "지금 몇 시야" · "배경에 깔리는 음악이 궁금해"   → 대답함
  "내일은 여행 존이나 틀어 볼까 생각 중이야" · "우리 엄마가 자막 켜 달라고 하더라고" → 가만히 (status=ignore)

판단은 Cloudflare Workers AI 의 결정 모델 `@cf/cloudflare/clef-2` (noul = 예/아니오 확률).
  POST https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/cloudflare/clef-2
  {"model": "clef-2", "state": …, "questions": {"respond": {"type": "noul", "instructions": …}}}
  → result.answers.respond.noul (0~1, TV 에게 한 말일 확률)

backend/.env: CLOUDFLARE_ACCOUNT_ID · CLOUDFLARE_API_TOKEN (둘 다 있어야 켬). ZONE_CLEF_MIN(기본 0.35) 아래면 무시.
키가 없거나 · test 프로필 · 늦음(ZONE_CLEF_TIMEOUT_S, 기본 1.5초) · 오류 · 이상한 답 → None
→ 호출한 쪽은 원래 흐름 그대로 (대신 아래 `musing` 규칙만 씀). 토큰은 로그·응답에 절대 넣지 않음.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import httpx
from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from ..settings import settings
from . import voice

MODEL = "@cf/cloudflare/clef-2"
URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/" + MODEL

INSTRUCTIONS = (
    "The state is one Korean utterance an elderly viewer said while holding the voice button of a TV remote. "
    "Should the TV respond to it now? Answer yes if it is a request or question addressed to the TV "
    "(play/switch something, change volume/captions/channel, ask the time, ask about what is on screen or the "
    "music playing). Answer no if it is thinking aloud, a plan for later, reporting what someone else said, "
    "or a remark that asks for nothing."
)
CRITERIA = {
    "true": "A direct request or question to the TV that it should act on or answer right now.",
    "false": "Musing, a future plan, quoted speech of another person, or a statement that needs no reply.",
}

# Clef 를 못 쓸 때의 최소 규칙: 누가 봐도 TV 에게 한 말이 아닌 꼴만 (명령 판단은 원래 흐름 그대로)
R_MUSING = (
    r"(볼까|틀까|할까|켤까|들을까|갈까)생각(중|이야|이에요|해)|생각중이|"
    r"(달라고|해달라|켜달라|틀어달라|꺼달라|라고)(하더라|하던데|했었|그러더|그러던)|"
    r"(봤었어|봤었지|봤었다|봤던거야)$"
)


class ClefEnv(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", populate_by_name=True)

    account_id: str = Field(default="", validation_alias=AliasChoices("CLOUDFLARE_ACCOUNT_ID"))
    api_token: SecretStr = Field(default=SecretStr(""), validation_alias=AliasChoices("CLOUDFLARE_API_TOKEN"))
    min_p: float = Field(default=0.35, validation_alias=AliasChoices("ZONE_CLEF_MIN"))
    timeout_s: float = Field(default=1.5, validation_alias=AliasChoices("ZONE_CLEF_TIMEOUT_S"))

    def on(self) -> bool:
        return settings.profile != "test" and bool(self.account_id and self.api_token.get_secret_value())


@dataclass(frozen=True)
class Verdict:
    respond: bool
    p: float | None  # Clef 확률 (규칙으로 정했으면 None)
    via: str  # "clef" | "rule"
    ms: int = 0


def musing(text: str) -> bool:
    return voice._has(R_MUSING, voice.compact(text))


def _state(text: str, screen: str | None, program: str | None) -> dict:
    s = {"utterance": text[:200]}
    if program:
        s["now_playing"] = program[:80]
    if screen:
        s["screen"] = screen
    return s


def body(text: str, screen: str | None = None, program: str | None = None) -> dict:
    return {
        "model": "clef-2",
        "state": _state(text, screen, program),
        "questions": {"respond": {"type": "noul", "instructions": INSTRUCTIONS, "criteria": CRITERIA}},
    }


def read_p(data: object) -> float | None:
    """REST 응답 → respond 확률. 겉봉투(result)가 있든 없든. 모양이 이상하면 None."""
    if not isinstance(data, dict):
        return None
    if data.get("success") is False:
        return None
    res = data.get("result", data)
    try:
        ans = res["answers"]["respond"]
        p = ans["noul"] if isinstance(ans, dict) else ans
    except (KeyError, TypeError):
        return None
    if isinstance(p, bool) or not isinstance(p, int | float) or not 0.0 <= float(p) <= 1.0:
        return None
    return float(p)


async def ask(
    text: str,
    *,
    screen: str | None = None,
    program: str | None = None,
    env: ClefEnv | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Verdict | None:
    """Clef 2 에 물음. 못 물었으면 None (키 없음·test·늦음·오류·이상한 답)."""
    env = env or ClefEnv()
    if transport is None and not env.on():
        return None
    t0 = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=env.timeout_s, transport=transport) as c:
            r = await c.post(
                URL.format(account=env.account_id or "x"),
                json=body(text, screen, program),
                headers={"Authorization": f"Bearer {env.api_token.get_secret_value()}"},
            )
        if r.status_code != 200:
            return None
        p = read_p(r.json())
    except (httpx.HTTPError, ValueError):
        return None
    if p is None:
        return None
    return Verdict(p >= env.min_p, p, "clef", int((time.perf_counter() - t0) * 1000))


def fallback(text: str) -> Verdict:
    return Verdict(not musing(text), None, "rule")
