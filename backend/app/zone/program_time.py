"""프로그램 이름으로 묻고 틀기 (12/21 레드팀: 편성표에 있는 방송인데 "시간 모른다"·"지금 시각"으로 답하던 것).

"동물농장 몇 시야" · "가요무대 언제 해" · "인간극장 틀어줘" → 편성표(오늘부터 7일)에서 그 방송을 찾아
- 지금 하고 있으면: 틀어 달라면 그 채널로, 물으면 채널·끝나는 시각
- 나중에 하면: 가장 가까운 방송 시각·채널 (틀어 달라도 지어내서 틀지 않고 시각을 알려 줌)
편성표 사실만 씀 (AI 없음). 제목을 못 찾으면 None → 원래 음성 처리로.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.db import Channel

from .features import _programs

R_ASK = r"언제|몇시|몇 시|시간|시작|끝나|끝내|하냐|하니|하나요?|해요?\??$|방송해|나와|나오"
R_PLAY = r"틀어|틀자|보여|켜\s*줘|켜봐|보자|볼래|보고\s*싶|돌려"
R_NOT = r"빼|지워|싫|말고|그만"  # "인간극장 빼 줘" 같은 편성 바꾸기는 원래 처리로
PARTICLE = r"(은|는|이|가|을|를|도|좀|그거|그|이거|프로|프로그램|방송)+$"
MIN_LEN = 3  # "뉴스"처럼 짧은 말은 제목으로 안 봄
WD = "월화수목금토일"


def _core(title: str) -> str:
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)|<[^>]*>", "", title or "")
    return re.sub(r"[^0-9a-z가-힣]", "", t.lower())


def _variants(title: str) -> set[str]:
    c = _core(title)
    out = {c}
    for head in ("tv", "kbs", "mbc", "sbs", "ebs", "jtbc", "mbn", "tvn"):
        if c.startswith(head) and len(c) - len(head) >= MIN_LEN:
            out.add(c[len(head) :])
    out.add(re.sub(r"(시즌|제)?\d+(부|회|화)?$", "", c))
    return {v for v in out if len(v) >= MIN_LEN}


@dataclass
class Found:
    say: str
    number: int | None = None  # 지금 하고 있고 틀어 달라고 했을 때만


def _hm(t: datetime) -> str:
    h, m = t.hour, t.minute
    half = "낮" if h == 12 else "오전" if h < 12 else "오후"
    return f"{half} {h % 12 or 12}시" + (f" {m}분" if m else "")


def _when(t: datetime, now: datetime) -> str:
    hm = _hm(t)
    d = (t.date() - now.date()).days
    day = "오늘" if d == 0 else "내일" if d == 1 else f"{t.month}월 {t.day}일 {WD[t.weekday()]}요일"
    return f"{day} {hm}"


def _eun(word: str) -> str:
    c = (word or " ")[-1]
    return "은" if "가" <= c <= "힣" and (ord(c) - 0xAC00) % 28 else "는"


def find(session: Session, text: str, now: datetime, program: str | None = None) -> Found | None:
    flat = re.sub(r"\s+", "", (text or "").lower())
    ask, play = re.search(R_ASK, text or ""), re.search(R_PLAY, text or "")
    if not (ask or play) or re.search(R_NOT, flat):
        return None
    # 물은 말에서 방송 이름 부분 (동사·조사 앞)
    m = re.search(R_ASK + "|" + R_PLAY, text)
    query = re.sub(PARTICLE, "", _core(text[: m.start()] if m else text))
    if len(query) < MIN_LEN and program and re.search(r"끝나|끝내|언제까지|몇시까지|몇 시까지", text):
        query = _core(program)  # "이 프로 몇 시에 끝나" = 지금 보는 방송
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)
    progs = [p for p in _programs(session, day0, day0 + timedelta(days=7)) if p.end > now]
    hits = []
    for p in progs:
        vs = _variants(p.title)
        if not vs:
            continue
        # 제목을 통째로 말했을 때만 (일부만 겹치면 "트로트 틀어줘"가 '트로트 가요제'로 감 → ZONE 처리로 둠)
        if query in vs or any(v in flat for v in vs):
            hits.append((p.start, p))
    if not hits:
        return None
    hits.sort(key=lambda h: h[0])
    p = hits[0][1]
    ch = session.scalar(select(Channel).where(Channel.id == p.channel_id))
    where = f"{ch.number}번 {ch.name}" if ch else str(p.channel_id)
    title = re.sub(r"^\s*(\[[^\]]*\]\s*)+", "", p.title).strip()
    if p.start <= now < p.end:
        end = _hm(p.end)
        if play and ch:
            return Found(f"‘{title}’, 지금 {where}에서 하고 있어요. 틀어 드릴게요.", ch.number)
        return Found(f"‘{title}’{_eun(title)} 지금 {where}에서 하고 있어요. {end}에 끝나요.")
    tail = " 그때 다시 말씀해 주세요." if play else ""
    return Found(f"‘{title}’{_eun(title)} {_when(p.start, now)}에 {where}에서 해요.{tail}")
