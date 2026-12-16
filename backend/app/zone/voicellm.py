"""음성 뜻 판단·일반 질문용 Claude (짧은 답 전용). 12/16.

왜 따로 두나: 팀 어댑터(app/llm/claude.py)는 max_tokens=300 에 effort·thinking 을 안 정한다.
Claude Haiku 5.5 는 생각(adaptive thinking)이 기본으로 켜져 있고 effort 기본 medium 이라,
이름표 한 줄을 묻는 데도 생각에 토큰을 쓰다 300 에서 잘리면 글자가 하나도 안 남는다(빈 답 → 되묻기).
12/15 배포 서버에서 꼬아 말한 문장이 전부 "~할까요?" 되묻기로만 나온 것이 이 모양이었다.

- 생각 끔(disabled, Haiku 5.5 는 effort high 이하에서 허용) + effort low + 답 길이 상한.
  서버가 이 조합을 거절(400)하면 생각 설정 없이 effort low 로 한 번 더 (그 뒤엔 그 방식만 씀)
- 연결은 한 번 만들어 재사용 (요청마다 새로 만들면 연결 맺는 시간이 매번 듦)
- 실패 이유(오류 종류·상태 코드·stop_reason)를 마지막 몇 개 기억 → GET /api/zones/voice/llm 로 확인. 키·문장은 안 남김
"""

from __future__ import annotations

import time
from collections import deque

from ..llm.base import Message
from ..settings import settings

MAX_TOKENS = 200  # 이름표 한 줄·대답 두세 문장이면 충분


class VoiceLLM:
    def __init__(self, api_key: str, model: str, client=None) -> None:
        if client is None:
            from anthropic import AsyncAnthropic

            client = AsyncAnthropic(api_key=api_key, max_retries=0)  # 재시도는 3초 제한과 충돌
        self._client = client
        self.model = model
        self.plain = False  # True = 생각 설정을 안 보냄 (서버가 disabled 를 거절했을 때)
        self.calls = self.fails = 0
        self.recent: deque[dict] = deque(maxlen=8)

    def _note(self, ok: bool, ms: float, why: str = "") -> None:
        self.calls += 1
        self.fails += 0 if ok else 1
        self.recent.append({"ok": ok, "ms": round(ms), "why": why, "at": time.strftime("%H:%M:%S")})

    async def _create(self, system: str, messages: list[dict]):
        kw = {"model": self.model, "max_tokens": MAX_TOKENS, "system": system, "messages": messages}
        if self.plain:
            return await self._client.messages.create(**kw, output_config={"effort": "low"})
        try:
            return await self._client.messages.create(
                **kw, thinking={"type": "disabled"}, output_config={"effort": "low"}
            )
        except Exception as e:
            if getattr(e, "status_code", None) != 400:
                raise
            self.plain = True  # 이 모델은 생각 끄기를 못 받음 → 앞으로는 effort 만
            return await self._client.messages.create(**kw, output_config={"effort": "low"})

    async def reply(self, system: str, messages: list[Message]) -> str:
        t0 = time.perf_counter()
        try:
            resp = await self._create(system, _alternate(messages))
        except BaseException as e:  # 늦음(취소)도 기록
            why = type(e).__name__
            code = getattr(e, "status_code", None)
            self._note(False, (time.perf_counter() - t0) * 1000, f"{why} {code}" if code else why)
            raise
        text = "".join(b.text for b in resp.content if b.type == "text").strip()
        ms = (time.perf_counter() - t0) * 1000
        self._note(bool(text), ms, "" if text else f"빈 답 (stop_reason={resp.stop_reason})")
        return text


def _alternate(messages: list[Message]) -> list[dict]:
    """user/assistant 가 번갈아 와야 하고 user 로 시작해야 함 → 같은 역할이 연달으면 합친다."""
    out: list[dict] = []
    for m in messages:
        if out and out[-1]["role"] == m.role:
            out[-1]["content"] += "\n" + m.text
        else:
            out.append({"role": m.role, "content": m.text})
    while out and out[0]["role"] != "user":
        out.pop(0)
    return out


_ONE: VoiceLLM | None = None


def get():
    """음성 API 가 쓸 LLM. test 프로필·fake 면 None (규칙만). claude 는 이 모듈 것, 그 밖(openai)은 팀 어댑터."""
    global _ONE
    if settings.profile == "test" or settings.llm_provider == "fake":
        return None
    if settings.llm_provider != "claude":
        from ..llm import make_llm

        return make_llm(settings)
    if _ONE is None:
        if not settings.anthropic_api_key:
            raise ValueError("ANTHROPIC_API_KEY 가 비어 있어요. backend/.env 에 넣어주세요.")
        _ONE = VoiceLLM(settings.anthropic_api_key, settings.claude_realtime_model)
    return _ONE


def status() -> dict:
    """확인용 (키·문장 없음): 몇 번 불렀고 몇 번 실패했는지, 최근 결과."""
    if _ONE is None:
        return {"provider": settings.llm_provider, "model": settings.claude_realtime_model, "calls": 0}
    return {
        "provider": settings.llm_provider,
        "model": _ONE.model,
        "thinking": "기본(서버가 disabled 거절)" if _ONE.plain else "disabled",
        "calls": _ONE.calls,
        "fails": _ONE.fails,
        "recent": list(_ONE.recent),
    }
