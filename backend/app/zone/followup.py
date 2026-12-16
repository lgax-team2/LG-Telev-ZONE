"""이어 묻기 (12/15 사용자 '티키타카'): 최근 2~3턴을 화면이 같이 보내면 '거기·그 사람·그거'를 앞에서 찾은 대상으로 바꿈.

"저기 어디야?" → (화면 답) 전남 고흥 → "거기 뭐 먹어?" → "전남 고흥에서 뭐 먹어?" 로 알아들음.
대상이 없거나 가리키는 말이 없으면 그대로. 일반 질문 AI(smalltalk.chat)에는 최근 턴을 대화로 붙여 "왜?" "더 알려 줘"도 이어짐.
'저기·저거'는 지금 화면을 가리키는 말이라 바꾸지 않음 (화면 보고 답하기 길).
"""

from __future__ import annotations

import re

from pydantic import BaseModel, Field


class Turn(BaseModel):
    q: str = Field(default="", max_length=200, description="어르신이 한 말")
    a: str = Field(default="", max_length=400, description="TV 대답")
    subject: str = Field(
        default="", max_length=60, description="그 대답의 대상 (찾은 곳·사람·음식 이름, 없으면 빈 글자)"
    )
    kind: str = Field(
        default="", max_length=20, description="대상 종류: place · who · food · animal · song …"
    )


# (가리키는 말, 맞는 대상 종류(빈 = 아무거나), 바꿀 꼴)
_PLACE = r"(?:거기|그곳|그 곳|그 동네|그 지역|그 마을)"
RULES: list[tuple[re.Pattern, tuple[str, ...], str]] = [
    (re.compile(_PLACE + r"(?:에서|서)"), ("place",), "{s}에서"),
    (re.compile(_PLACE + r"(?:에선|선)"), ("place",), "{s}에선"),
    (re.compile(r"(?:거긴|" + _PLACE + r"(?:는|은))"), ("place",), "{s}{eun}"),
    (re.compile(_PLACE + r"(?:에|엔)"), ("place",), "{s}에"),
    (re.compile(_PLACE), ("place",), "{s}"),
    (re.compile(r"(?:그 사람|그사람|그분|그 분|그 가수|그 배우)"), ("who",), "{s}"),
    (re.compile(r"그 노래"), ("song",), "‘{s}’ 노래"),
    (re.compile(r"(?:그 음식|그 요리)"), ("food",), "{s}"),
    (re.compile(r"(?:그 동물|그 녀석|걔)"), ("animal",), "{s}"),
    (re.compile(r"(?:그거|그건|그게)"), (), "{s}"),
]


def _eun(word: str) -> str:
    c = word[-1:]
    return "은" if c and "가" <= c <= "힣" and (ord(c) - 0xAC00) % 28 else "는"


def subject(recent: list[Turn]) -> Turn | None:
    return next((t for t in reversed(recent[-3:]) if t.subject), None)


def resolve(text: str, recent: list[Turn]) -> str:
    """가리키는 말을 앞 대상으로 (한 번만, 처음 맞는 것). 못 바꾸면 그대로."""
    t = subject(recent)
    if t is None or not text:
        return text
    for pat, kinds, form in RULES:
        if kinds and t.kind and t.kind not in kinds:
            continue
        m = pat.search(text)
        if m:
            got = form.format(s=t.subject, eun=_eun(t.subject))
            return text[: m.start()] + got + text[m.end() :]
    return text


def history(recent: list[Turn]) -> list[tuple[str, str]]:
    """일반 질문 AI 에 붙일 앞 대화 (user·assistant 번갈아). 빈 턴은 뺌."""
    out = []
    for t in recent[-3:]:
        if t.q and t.a:
            out += [("user", t.q), ("assistant", t.a)]
    return out
