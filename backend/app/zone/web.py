"""총괄 오케스트레이터의 마지막 길: 웹 검색으로 답하기 (12/15 사용자: 예외 질문도 '지금 너처럼' 찾아서, 시연 때만).

답하는 순서 (앞에서 답이 나오면 여기까지 안 옴):
  영상 정보 카드 → 화면 인식(1.5초) → 편성표·회차 → 정해 둔 말(시간·인사) → 일반 상식(Haiku) → **웹 검색(이 파일)**
웹 검색은 3~8초 걸려서 바로 답하지 않음: 음성 답은 "찾아볼게요"(web=true) 먼저, 화면이 POST …/voice/web 로 따로 받아 그 자리를 채움.

지키는 것
- 켜기: ZONE_WEB=on (시연 때만) + ZONE_AI=claude + ALLOW_PAID_LLM. 꺼져 있으면 status=off (예전처럼 "잘 모르겠어요")
- 비용: 한 번에 웹 검색 최대 CLAUDE_SEARCH_MAX_USES 번, 하루 ZONE_WEB_CAP_USD 달러까지 (넘으면 status=cap)
- 지어내지 않음: 출처(인용)가 붙은 문장만 읽음. 출처 없는 이름·숫자는 거기서 빠지고, 남는 게 없으면 '못 찾았어요'
- 건강·약·돈·급한 일·배경 음악은 여기 오지 않음 (smalltalk 가 먼저 정해 둔 안내)
- 같은 질문(+ 보던 방송)은 하루 기억, 웹까지 간 질문은 data/zone_web_log.jsonl 에 남김 (시연 뒤 정보 카드 보강용)
"""

from __future__ import annotations

import json
import logging
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

from ..settings import settings
from .env import env
from .smalltalk import POLITE_END

log = logging.getLogger(__name__)

LOG = Path("data/zone_web_log.jsonl")
MEMO_SEC = 24 * 3600
SAY_LOOKING = "제가 한번 찾아볼게요. 잠시만요."
SAY_NONE = "찾아봤는데 확실한 답을 못 찾았어요. 다른 걸 물어봐 주세요."

PROMPT = (
    '어르신이 TV 를 보다가 물은 질문입니다: "{q}".{ctx}\n'
    "웹에서 믿을 만한 문서(공식 누리집·백과·언론)를 찾아 답하세요. "
    "답은 TV 가 소리로 읽어 줄 한국어 존댓말(~예요/~해요) 한두 문장, 80자 안, 목록·괄호·영어 없이. "
    '찾은 문서로 확인되지 않으면 "찾지 못했어요." 라고만 쓰세요.'
)


@dataclass
class WebAnswer:
    status: str  # found · none · off · cap · error
    say: str = ""
    sources: list[dict] = field(default_factory=list)
    cost_usd: float = 0.0
    cached: bool = False
    why: str = ""  # none 일 때 까닭 (no_source 출처 없음 · not_polite 읽을 문장 못 만듦) — 점검용


_memo: dict[str, tuple[float, WebAnswer]] = {}
_day: list = [date.today(), 0.0]  # 오늘 · 쓴 돈
_lock = threading.Lock()


def enabled() -> bool:
    return env.web == "on" and env.real("ai") and settings.allow_paid_llm


def _key(q: str, program: str) -> str:
    return re.sub(r"\s+", "", f"{q}|{program}").lower()


def _spent_today(add: float = 0.0) -> float:
    with _lock:
        if _day[0] != date.today():
            _day[:] = [date.today(), 0.0]
        _day[1] += add
        return _day[1]


def _record(q: str, program: str, out: WebAnswer, ms: int) -> None:
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a", encoding="utf-8") as f:
            f.write(
                json.dumps(
                    {
                        "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                        "q": q,
                        "program": program,
                        "status": out.status,
                        "say": out.say,
                        "sources": len(out.sources),
                        "cost_usd": round(out.cost_usd, 5),
                        "ms": ms,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )
    except OSError:
        log.warning("웹 검색 기록 못 씀")


def _ctx(program: str, history: list[tuple[str, str]]) -> str:
    out = f"\n보던 방송: {program}" if program else ""
    prev = [m for r, m in history if r == "assistant"][-1:]
    return out + (f"\n바로 앞 대답: {prev[0]}" if prev else "")


WEB_MAX = 130  # 웹 답은 일반 잡담(80자)보다 조금 길게


def _ida(w: str) -> str:
    c = w[-1] if w else ""
    return "이에요" if "가" <= c <= "힣" and (ord(c) - 0xAC00) % 28 else "예요"


def _fix_ending(t: str) -> str:
    """깨진 끝맺음 고침 (12/15 실측 '…으로이에요'): '포천으로이에요' → '포천이에요'.
    '로예요'는 '도로예요'처럼 맞는 말일 수 있어 안 건드림."""
    return re.sub(r"([가-힣]+?)으로\s?(?:이에요|예요)", lambda m: m.group(1) + _ida(m.group(1)), t)


def _speakable(text: str) -> str | None:
    """소리로 읽을 수 있게: 기호·괄호·영어 낱말 빼고, 존댓말로 끝나는 문장만 최대 두 개(130자 안)."""
    s = re.sub(r"[*_#`>\[\]\"“”]|\([^)]*\)|[A-Za-z][A-Za-z.&'-]{3,}", "", text or "")
    s = _fix_ending(re.sub(r"\s+", " ", s).strip())
    out = ""
    for p in [x.strip() for x in re.findall(r"[^.!?~]+[.!?~]*", s) if x.strip()][:2]:
        if not POLITE_END.search(p.rstrip(".!?~ ")) and not POLITE_END.search(p):
            break
        if out and len(out) + len(p) + 1 > WEB_MAX:
            break
        out = f"{out} {p}".strip()
    if not out:
        return None
    out = out[:WEB_MAX]
    return out if re.search(r"[.!?~]$", out) else out + "."


def _grounded(res) -> str:
    """출처가 붙은 문장만. 인용은 문장 조각으로 오기도 해서, 답 글을 문장으로 나눈 뒤 인용 조각이 들어 있는 문장을 고름."""
    bits = [re.sub(r"\s+", " ", t).strip() for t, _ in res.supports]
    bits = [b for b in bits if len(b) >= 4]
    if not bits:
        return ""
    text = re.sub(r"\s+", " ", res.text or "").strip()
    sents = [x.strip() for x in re.findall(r"[^.!?\n]+[.!?]*", text) if x.strip()]
    keep = [x for x in sents if any(b in x or x in b for b in bits)]
    return " ".join(keep) or " ".join(bits)


def ask(q: str, program: str = "", history: list[tuple[str, str]] = (), ai=None) -> WebAnswer:
    """질문 하나 → 웹 검색 답 (근거 있는 것만). 느림(3~8초) → 부르는 쪽이 스레드로."""

    q = " ".join((q or "").split())[:200]
    if len(q) < 2:
        return WebAnswer("none")
    if ai is None and not enabled():
        return WebAnswer("off")
    k = _key(q, program)
    with _lock:
        hit = _memo.get(k)
    if hit and time.monotonic() - hit[0] < MEMO_SEC:
        return WebAnswer(**{**hit[1].__dict__, "cached": True})
    if _spent_today() >= env.web_cap_usd:
        return WebAnswer("cap")
    t0 = time.monotonic()
    try:
        if ai is None:
            from .adapters import ClaudeAI, ZoneGate

            ai = ClaudeAI(ZoneGate(env.web_cap_usd))
        ai.gate.last = 0.0
        res = ai.llm.search(PROMPT.format(q=q, ctx=_ctx(program, history)))
    except Exception as e:  # noqa: BLE001 — 한도·오류 → 원래 안내
        log.warning("웹 검색 못 함: %s", e)
        out = WebAnswer("error", why=f"{type(e).__name__}: {str(e)[:200]}")  # 점검용 (키는 안 들어감)
        _record(q, program, out, int((time.monotonic() - t0) * 1000))
        return out
    cost = getattr(ai.gate, "last", 0.0)
    _spent_today(cost)
    # 지어내지 않기: 출처가 붙은 문장만 이어 붙여 읽음 (출처 없는 이름·숫자는 거기서 빠짐)
    miss = "찾지 못" in res.text or "못 찾" in res.text
    say = None if miss else _speakable(_grounded(res))
    if say is None and not miss and not res.supports and res.sources:
        # 12/15 배포 실측: 검색 도구가 출처 목록은 주는데 문장 인용을 안 붙이는 때가 있음 → 출처가 있는 검색 답 글만 (지시문이 '검색 결과에 근거해서만')
        say = _speakable(res.text)
    why = (
        ""
        if say
        else f"{'miss' if miss else 'no_cite' if not res.supports else 'not_polite'} q{len(res.queries)} s{len(res.sources)}"
    )
    ids = sorted({i for _, ix in res.supports for i in ix}) or list(range(len(res.sources)))
    src = [{"url": res.sources[i].uri, "title": res.sources[i].title} for i in ids if i < len(res.sources)]
    out = WebAnswer(
        "found" if say else "none",
        say=say or SAY_NONE,
        sources=src[:3] if say else [],
        cost_usd=cost,
        why=why,
    )
    with _lock:
        if len(_memo) > 500:
            _memo.clear()
        _memo[k] = (time.monotonic(), out)
    _record(q, program, out, int((time.monotonic() - t0) * 1000))
    return out
