"""영상·방송 제목에서 지명 뽑기 (12/14 사용자: 특정 곳만 맞추지 말고 제목에 지명이 있으면 어디든).

여행 영상은 보통 제목에 지명이 있다 ("…후쿠오카에 어묵 먹으러 갈까?", "전남 고흥 한 바퀴").
순서: 이미지/글 AI(Claude Haiku, 키·유료 스위치 있을 때) → 글자 규칙. 곳 사전(pointbook)은 부르는 쪽이 먼저 봄.
지키는 것: 제목에 쓰인 글자만 (AI 답도 제목에 그대로 있는 이름만 받음), 지어내지 않음.
"""

from __future__ import annotations

import json
import logging
import re
from functools import lru_cache

from .env import env

log = logging.getLogger(__name__)

MAX_NAMES = 2
# 광역 지자체 (줄임·전체 이름). "전남 고흥", "강원도 정선" 처럼 앞에 붙는 경우
PROVINCES = (
    "서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|"
    "경기도|강원특별자치도|강원도|충청북도|충청남도|전북특별자치도|전라북도|전라남도|경상북도|경상남도|제주특별자치도|제주도|"
    "서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주"
)
# 끝말로 곳인 게 드러나는 낱말 (한 글자 '도'·'사'·'성' 은 보통 낱말과 헷갈려 뺌)
SUFFIX = (
    "특별시|광역시|시|군|섬|산|봉|항|포구|해변|해수욕장|해안|마을|계곡|폭포|호수|공원|궁|사찰|"
    "성당|역|시장|온천|숲|고개|반도|읍"
)
# 지명 뒤에 자주 오는 말: "X에 …러 가", "X 여행", "X에서", "X로 떠나"
AFTER = (
    r"(?:에서|에|으로|로)\s?(?:[가-힣]{0,8}(?:으러|러)\s?)?(?:가|갈|떠나|놀러|왔|간|여행)"
    r"|(?:에서\s?|\s)(?:여행|기행|투어|한\s?달\s?살기|한\s?바퀴|나들이|브이로그|일주|산책|골목|마을|축제|맛집|먹방|\d+박\s?\d*일?)"
)
PARTICLE = re.compile(r"(?:에서|에|으로|로|의|은|는|을|를|과|와)$")
# 지명이 아닌데 위 모양에 걸리기 쉬운 낱말
STOP = {
    "국내", "해외", "세계", "우리", "가족", "혼자", "부부", "엄마", "아빠", "아들", "딸", "친구", "겨울", "여름", "봄",
    "가을", "오늘", "주말", "당일", "기차", "자동차", "캠핑", "먹방", "맛집", "시장", "거리", "골목", "공원", "도시",
    "시골", "바다", "산", "강", "섬", "마을", "온천", "동네", "이번", "다음", "처음", "마지막", "최고", "인생", "힐링",
    "미식", "식도락", "열차", "버스", "배", "시니어", "어르신", "방송", "영상", "특집", "스페셜", "본방", "다시",
    "같이", "함께", "여기", "저기", "거기", "어디", "구독", "좋아요", "자전거", "등산", "낚시", "골프", "크루즈", "배낭",
    "신혼", "효도", "패키지", "자유", "기차역", "역시", "당시", "동시", "잠시", "그때", "요즘", "추억", "한국",
}  # fmt: skip
TAG = re.compile(r"#\S+|\[[^\]]*\]|【[^】]*】|\([^)]*\)|[|ㅣ·~!?.,:;'\"“”‘’<>《》「」]")


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", TAG.sub(" ", text or "")).strip()


def _ok(name: str) -> bool:
    n = PARTICLE.sub("", name.strip())
    return 2 <= len(n) <= 12 and n not in STOP and not re.fullmatch(r"[0-9]+", n)


def by_rules(text: str) -> list[str]:
    """글자 규칙으로 지명 후보 (제목에 나온 순서). 키 없는 서버(AWS 시연)에서도 돌아가는 길."""
    t = _clean(text)
    found: list[tuple[int, str]] = []
    for m in re.finditer(
        rf"(?<![가-힣0-9])({PROVINCES})\s?([가-힣]{{1,5}}?(?:{SUFFIX})?)(?=[^가-힣]|$|{AFTER})", t
    ):
        head, tail = m.group(1), m.group(2)
        name = f"{head} {tail}" if tail and tail not in STOP and len(tail) >= 2 else head
        found.append((m.start(), name))
    for m in re.finditer(rf"(?<![가-힣0-9])([가-힣]{{2,7}}(?:{SUFFIX}))(?![가-힣])", t):
        found.append((m.start(), m.group(1)))
    for m in re.finditer(rf"(?<![가-힣0-9])([가-힣]{{2,8}}?)(?={AFTER})", t):
        found.append((m.start(), m.group(1)))
    out: list[str] = []
    for _, n in sorted(found):
        n = PARTICLE.sub("", n)
        if _ok(n) and not any(n in o or o in n for o in out):
            out.append(n)
    return out[:MAX_NAMES]


SCHEMA = {
    "type": "object",
    "properties": {"places": {"type": "array", "items": {"type": "string"}}},
    "required": ["places"],
    "additionalProperties": False,
}
PROMPT = (
    "다음은 TV·유튜브 영상 제목이에요. 제목 글자에 그대로 쓰여 있는 지명(나라·도시·지역·섬·산·관광지)만 "
    "나온 순서대로 최대 2개 뽑아 주세요. 제목에 없는 곳을 짐작해 넣지 말고, 없으면 빈 목록. "
    "사람 이름·음식·프로그램 이름은 빼요.\n제목: {title}"
)


def by_ai(text: str) -> list[str] | None:
    """Claude(기본 Haiku)로 지명 뽑기. 키·유료 스위치가 없거나 실패하면 None (→ 규칙)."""
    from ..settings import settings

    if not (env.real("ai") and settings.anthropic_api_key):
        return None
    try:
        from ..data.enrich.llm import ClaudeAdapter
        from .adapters import ZoneGate

        llm = ClaudeAdapter(ZoneGate(env.search_cap_usd), judge_model=env.ai_model)
        d = json.loads(llm.ask_json(PROMPT.format(title=text[:300]), SCHEMA))
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 규칙으로 넘어감 (화면이 멈추면 안 됨)
        log.warning("제목 지명 AI 실패: %s", e)
        return None
    names = [str(x).strip() for x in d.get("places", []) if isinstance(x, str)]
    return [n for n in names if n and n in text and _ok(n)][:MAX_NAMES]  # 제목에 그대로 있는 이름만


@lru_cache(maxsize=512)
def from_title(text: str) -> tuple[str, ...]:
    """제목 → 지명 (최대 2개). AI 가 답했으면 그 답(빈 목록 포함), 아니면 규칙."""
    if not text or not text.strip():
        return ()
    got = by_ai(text)
    return tuple(got if got is not None else by_rules(text))
