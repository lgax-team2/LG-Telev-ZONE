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
    "여행", "기행", "투어", "나들이", "브이로그", "일주", "산책", "축제", "남부", "북부", "전설", "선물",
}  # fmt: skip
# 끝말로 안 드러나는 이름난 곳 (나라·해외 도시·국내 시군). '이탈리아 남부의 전설' 처럼 제목에 나라만 있어도 곳으로 읽음 (12/15)
KNOWN = (
    "이탈리아|프랑스|스페인|포르투갈|그리스|튀르키예|터키|영국|아일랜드|독일|스위스|오스트리아|네덜란드|벨기에|체코|"
    "헝가리|폴란드|크로아티아|슬로베니아|노르웨이|스웨덴|핀란드|덴마크|아이슬란드|러시아|일본|중국|대만|홍콩|마카오|"
    "베트남|태국|라오스|캄보디아|미얀마|필리핀|인도네시아|말레이시아|싱가포르|인도|네팔|부탄|스리랑카|몽골|"
    "우즈베키스탄|카자흐스탄|키르기스스탄|조지아|아르메니아|이란|이스라엘|요르단|이집트|모로코|튀니지|케냐|탄자니아|"
    "남아프리카공화국|남아공|마다가스카르|에티오피아|미국|캐나다|멕시코|쿠바|페루|볼리비아|칠레|아르헨티나|브라질|"
    "콜롬비아|에콰도르|호주|뉴질랜드|하와이|알래스카|발리|괌|사이판|몰디브|두바이|"
    "파리|로마|베네치아|베니스|피렌체|나폴리|밀라노|시칠리아|토스카나|돌로미티|아말피|포지타노|런던|에든버러|"
    "바르셀로나|마드리드|세비야|리스본|포르투|아테네|산토리니|이스탄불|카파도키아|프라하|부다페스트|"
    "잘츠부르크|인터라켄|체르마트|베를린|뮌헨|암스테르담|도쿄|오사카|교토|나라|후쿠오카|삿포로|홋카이도|"
    "오키나와|규슈|가고시마|나가사키|벳푸|유후인|하코네|닛코|베이징|상하이|시안|청두|구이린|장가계|하얼빈|"
    "타이베이|하노이|호치민|다낭|하롱베이|사파|방콕|치앙마이|푸껫|루앙프라방|앙코르와트|세부|보라카이|"
    "쿠알라룸푸르|코타키나발루|뉴욕|샌프란시스코|로스앤젤레스|라스베이거스|시카고|그랜드캐니언|밴쿠버|"
    "토론토|퀘벡|시드니|멜버른|오클랜드|퀸스타운|울란바토르|사마르칸트|카이로|마라케시|쿠스코|마추픽추|"
    "우유니|파타고니아|"
    "경주|전주|안동|통영|여수|강릉|속초|남해|거제|순천|목포|담양|단양|춘천|포항|고흥|완도|진도|신안|보성|"
    "하동|구례|남원|군산|부안|고창|영광|해남|강진|장흥|영덕|울진|울릉도|독도|삼척|동해|정선|평창|영월|"
    "태백|인제|양양|고성|철원|가평|양평|파주|강화도|강화|태안|서산|당진|보령|공주|부여|논산|청주|충주|제천|"
    "괴산|문경|봉화|청송|의성|합천|남원|거창|함양|산청|밀양|창녕|진주|사천|김해|양산|기장|서귀포|우도|마라도|"
    "흑산도|홍도|백령도|청산도|외도|지리산|설악산|한라산|내장산|덕유산|오대산|북한산|속리산|월출산"
)
KNOWN_SET = frozenset(KNOWN.split("|"))
COUNTRIES = frozenset(
    KNOWN.split("|파리|")[0].split("|")
)  # 나라는 넓어서 같은 제목에 도시가 있으면 도시 먼저
# 곳도 되고 음식·동물도 되는 낱말은 곳 답에서 뺌 ('방어'·'전어' = 생선). 대구·영덕(대게)처럼 지명이 먼저인 건 제외
FISH = (
    "방어|전어|참치|고등어|갈치|명태|꽁치|광어|우럭|도미|참돔|조기|굴비|과메기|민어|농어|숭어|삼치|가자미|"
    "아귀|대게|홍게|꽃게|새우|대하|전복|소라|홍합|멍게|해삼|낙지|주꾸미|쭈꾸미|꼬막|바지락|미역|김|매생이|톳"
)
FISH_SET = frozenset(FISH.split("|"))
TAG = re.compile(r"#\S+|\[[^\]]*\]|【[^】]*】|\([^)]*\)|[|ㅣ·~!?.,:;'\"“”‘’<>《》「」]")


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", TAG.sub(" ", text or "")).strip()


def _ok(name: str) -> bool:
    n = PARTICLE.sub("", name.strip())
    return 2 <= len(n) <= 12 and n not in STOP and n not in FISH_SET and not re.fullmatch(r"[0-9]+", n)


def not_word(name: str) -> bool:
    """저장된 곳 이름이 흔한 낱말·생선·음식·동물 이름이 아님 (12/15: 예전 오답 '전설'·'방어' 저장 거르기). placey 보다 느슨."""
    n = PARTICLE.sub("", (name or "").strip())
    return _ok(n) and not animals(n) and not foods(n)


def placey(name: str) -> bool:
    """곳 이름처럼 생겼나 (AI·영상 설명에서 나온 이름 거르기). '전설'·'방어'·'겨울 바다' 같은 낱말은 X."""
    n = PARTICLE.sub("", (name or "").strip())
    if not _ok(n) or animals(n) or foods(n):
        return False
    words = n.split()
    return (
        n in KNOWN_SET
        or any(w in KNOWN_SET for w in words)
        or bool(re.match(rf"(?:{PROVINCES})(?:\s|$)", n))
        or bool(re.search(rf"(?:{SUFFIX})$", n))
        or bool(by_rules(n))
    )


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
    # 이름난 곳은 뒤에 '의·에서'·쉼표·끝·여행 말이 올 때만 ('프랑스 메츠 오케스트라'·'전주 기접놀이' 는 X)
    trip = r"여행|기행|남부|북부|동부|서부|한\s?달|\d+박|브이로그|편|특집|일주|투어"
    for m in re.finditer(
        rf"(?<![가-힣0-9])({KNOWN})(?=$|[^가-힣\s]|의|에서|에|으로|로|\s?(?:{trip})|\s[가-힣]+\s(?:{trip}))",
        t,
    ):
        found.append((m.start(), m.group(1)))
    out: list[str] = []
    for _, n in sorted(found):
        n = PARTICLE.sub("", n)
        if _ok(n) and not any(n in o or o in n for o in out):
            out.append(n)
    out.sort(key=lambda n: n in COUNTRIES)  # '포르투갈 리스본' → 리스본, 포르투갈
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
    names = [n for n in names if n and n in text and len(n) <= 12]  # 제목에 그대로 있는 것만
    return [n for n in names if valid(n, kind)][:MAX_NAMES]


def valid(name: str, kind: str) -> bool:
    """AI 가 뽑은 이름 거르기 (12/15: 한국기행 고흥 → '방어', 이탈리아 → '전설' 같은 오답 막기)."""
    if kind == "place":
        return placey(name)
    if kind == "food":
        return PARTICLE.sub("", name) not in KNOWN_SET and not re.match(rf"(?:{PROVINCES})(?:\s|$)", name)
    return True


def quick(text: str, kind: str = "place") -> tuple[str, ...]:
    """규칙만 (밀리초). 화면이 기다리지 않게 먼저 띄울 답."""
    f = RULES.get(kind)
    return tuple(f(text)) if f and text and text.strip() else ()


@lru_cache(maxsize=1024)
def from_title(text: str, kind: str = "place") -> tuple[str, ...]:
    """제목 → 그 종류 낱말 (최대 2개). 규칙이 찾으면 그것(밀리초·확실), 못 찾을 때만 AI(거른 답).

    12/15: AI 먼저였더니 '전남 고흥, … 방어' 에서 '방어'를 곳으로 답함 → 규칙 먼저 + AI 답 검사."""
    if not text or not text.strip():
        return ()
    got = quick(text, kind)
    if got:
        return got
    ai = by_ai(text, kind)
    return tuple(ai) if ai else ()
