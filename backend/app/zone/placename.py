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


# 동물·음식은 지명처럼 끝말 규칙이 약해서 '종류 낱말 목록'(특정 영상용이 아니라 그 종류 전체의 흔한 이름)으로 찾음
ANIMALS = (
    "강아지|개|진돗개|고양이|토끼|햄스터|앵무새|거북이|금붕어|소|송아지|말|돼지|양|염소|닭|병아리|오리|거위|"
    "호랑이|사자|표범|치타|곰|판다|여우|늑대|사슴|노루|고라니|멧돼지|코끼리|기린|하마|코뿔소|얼룩말|낙타|캥거루|"
    "원숭이|고릴라|침팬지|오랑우탄|수달|너구리|다람쥐|청설모|두더지|박쥐|고슴도치|족제비|담비|"
    "독수리|매|부엉이|올빼미|까치|까마귀|참새|비둘기|제비|학|두루미|황새|백로|왜가리|펭귄|홍학|공작|갈매기|"
    "고래|돌고래|범고래|상어|물개|바다표범|바다사자|해달|문어|오징어|해파리|불가사리|거북|악어|뱀|도마뱀|개구리|"
    "나비|벌|꿀벌|개미|잠자리|반딧불이|사마귀|무당벌레|연어|송어|잉어|붕어|미어캣|알파카|라쿤|레서판다"
)
FOOD_TAIL = (
    "찌개|국밥|국수|칼국수|냉면|라면|우동|짬뽕|짜장면|탕|국|전골|볶음|구이|조림|찜|무침|전|부침개|비빔밥|덮밥|볶음밥|김밥|"
    "떡볶이|떡|만두|어묵|오뎅|순대|족발|보쌈|갈비|불고기|삼겹살|회|초밥|스시|라멘|돈가스|카레|스테이크|파스타|피자|"
    "햄버거|치킨|빵|케이크|김치|나물|죽|젓갈|장아찌|수제비|해장국|곰탕|설렁탕|삼계탕|추어탕|아귀찜|꼬막|굴|전복|대게|킹크랩"
)
KIND_WORD = {"place": "지명(나라·도시·지역·섬·산·관광지)", "animal": "동물 이름", "food": "음식·요리 이름"}


def animals(text: str) -> list[str]:
    t = _clean(text)
    hits = sorted(
        (m.start(), m.group(1))
        for m in re.finditer(rf"(?<![가-힣])({ANIMALS})(?=[^가-힣]|$|[이가은는을를와과의도랑들에]|\s)", t)
    )
    out: list[str] = []
    for _, n in hits:
        if n not in out and len(n) >= 1 and not any(n in o for o in out):
            out.append(n)
    return [n for n in out if len(n) >= 2 or n in ("개", "소", "말", "양", "닭", "곰", "매", "학", "굴")][
        :MAX_NAMES
    ]


def foods(text: str) -> list[str]:
    t = _clean(text)
    after = r"(?![가-힣])|(?=먹|요리|맛|한\s?그릇|이|을|은|도|과|와|만들|파는)"
    hits = [
        (m.start(), m.group(1))
        for m in re.finditer(rf"(?<![가-힣])([가-힣]{{0,6}}?(?:{FOOD_TAIL}))(?:{after})", t)
    ]
    out: list[str] = []
    one = ("굴", "회", "떡", "빵", "죽", "전")
    for _, n in sorted(hits):
        n = PARTICLE.sub("", n)
        tail = next((x for x in FOOD_TAIL.split("|") if n.endswith(x)), "")
        if len(tail) == 1 and len(n) - 1 < 2 and n not in one:  # '왕국'·'천국' 같은 한 글자 끝말 낱말 거름
            continue
        if n and n not in STOP and n not in out and not any(n in o or o in n for o in out):
            out.append(n)
    return out[:MAX_NAMES]


RULES = {"place": by_rules, "animal": animals, "food": foods}

SCHEMA = {
    "type": "object",
    "properties": {"names": {"type": "array", "items": {"type": "string"}}},
    "required": ["names"],
    "additionalProperties": False,
}
PROMPT = (
    "다음은 TV·유튜브 영상 제목이에요. 제목 글자에 그대로 쓰여 있는 {what}만 "
    "나온 순서대로 최대 2개 뽑아 주세요. 제목에 없는 것을 짐작해 넣지 말고, 없으면 빈 목록. "
    "사람 이름·프로그램 이름은 빼요.\n제목: {title}"
)


def by_ai(text: str, kind: str = "place") -> list[str] | None:
    """Claude(기본 Haiku)로 뽑기. 키·유료 스위치가 없거나 실패하면 None (→ 규칙)."""
    from ..settings import settings

    if kind not in KIND_WORD or not (env.real("ai") and settings.anthropic_api_key):
        return None
    try:
        from ..data.enrich.llm import ClaudeAdapter
        from .adapters import ZoneGate

        llm = ClaudeAdapter(ZoneGate(env.search_cap_usd), judge_model=env.ai_model)
        d = json.loads(llm.ask_json(PROMPT.format(what=KIND_WORD[kind], title=text[:300]), SCHEMA))
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 규칙으로 넘어감 (화면이 멈추면 안 됨)
        log.warning("제목 낱말 AI 실패: %s", e)
        return None
    names = [str(x).strip() for x in d.get("names", []) if isinstance(x, str)]
    return [n for n in names if n and n in text and len(n) <= 12][:MAX_NAMES]  # 제목에 그대로 있는 것만


def quick(text: str, kind: str = "place") -> tuple[str, ...]:
    """규칙만 (밀리초). 화면이 기다리지 않게 먼저 띄울 답."""
    f = RULES.get(kind)
    return tuple(f(text)) if f and text and text.strip() else ()


@lru_cache(maxsize=1024)
def from_title(text: str, kind: str = "place") -> tuple[str, ...]:
    """제목 → 그 종류 낱말 (최대 2개). AI 가 답했으면 그 답(빈 목록 포함), 아니면 규칙."""
    if not text or not text.strip():
        return ()
    got = by_ai(text, kind)
    return tuple(got) if got is not None else quick(text, kind)
