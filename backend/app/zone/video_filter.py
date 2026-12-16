"""영상 목록(video_pool.json) 거름 규칙 — 낱말 목록과 사람이 보고 뺀 영상을 여기 한 곳에 둔다.

쓰는 곳: scripts/build_video_pool.py. 규칙을 고치면 그 스크립트를 다시 돌려 목록을 만든다.
- BAD · KIDS · SALESY · SENSATIONAL: 모든 테마에서 제외 (제목)
- STAGE_OR_STAR: 경연·무대·예능·연예인 중심 — 추억에서만 허용
- POOL_EXCLUDE_IDS: 풀 확대 뒤 사람이 영상을 보고 뺀 것. [live] 로 시작하는 제목은 전부 제외
- DROP: 제목 일부로 뺌 · DROP_IDS: 영상 ID 로 뺌 (낱말로 하면 다른 것까지 걸리는 것) · KEEP_IDS: 목록에 먼저 담음
- 프로그램 이름에 흔한 낱말('비밀' 등)은 규칙에 넣지 않는다
- OFF_TOPIC: ZONE 아래 줄에 안 맞는 주제 (자동 제외). TOPIC_WORDS: 그 ZONE 낱말이 제목에 없는 영상 (여행·배움은 자동 제외, 음식·추억은 검토 목록에 표시만)
"""

import re

from . import config

# 낱말 일부만 맞아 걸리던 것(칼국수·마약김밥·한의원·결정력·호박죽은)은 WHOLE: 앞에 글자가 없고 뒤가 조사나 끝일 때만
_END = r"(?=(?:을|를|이|가|은|는|에|의|로|으로|과|와|도|만)?(?![가-힣]))"
WHOLE = (
    r"(?<![가-힣])(?:칼|사고|의원|고문|복수|버려|정당|참사|노출|키스|사형|정치|정력|범인|시신|마약|대군)"
    + _END
)
DEATH = r"(?<![가-힣])죽(?:음|여|인|였|어|는|이려)"
BAD = re.compile(
    r"살인|살해|범죄|유괴|납치|폭행|불륜|바람난|19금|섹시|베드신|대통령|탄핵|선거|국회|북한|계엄|독재|전쟁|학살|사망|자살|귀신|괴담|이혼|폭로|논란|암살"
    r"|피로 쓴|키즈|어린이|동요|뽀로로|아이돌|예고|선공개|티저|#?[Ss]horts|쇼츠|ASMR|LIVE|Live Streaming|생중계|라이브|광고|협찬|미방분|재벌|감옥|체포"
    r"|총격|시한부|응급|화재|지진|학대|갑질|뇌졸중|암으로|암치료|파도파도|위기탈출|멤버십|전설의 고향|등골|배째|보이그룹|14세|반란|지옥|취미는 ?과학"
    r"|힙합|고래 사냥|첫 남편|결혼 공개|강아지|짝짓기|양자역학|노벨 화학상" + "|" + WHOLE + "|" + DEATH
)
DROP = (  # 눈으로 보고 주제에 안 맞아 뺀 것 (제목 일부)
    "골탕", "플란다스", "최불암, 그와", "국민 배우", "전한 온기", "백인종", "꼬마 디자이너", "12살", "10살", "전교생", "취재파일",
    "닭가슴살", "코로나", "먹방계", "SNS", "수학계", "청년정책", "18살", "목욕 트럭", "산호", "알레르기", "부장님한테", "섬유 공방",
    "와인투어", "알아두면 좋은", "아이들이 직접 농사", "운동맛집",
)  # fmt: skip


# 어린이 · 광고성 · 자극적 제목
KIDS = re.compile(
    r"어린이|키즈|유치원|초등|꼬마|신동|국악소녀|(?<![0-9,])([1-9]|1[0-4])살|(?<![0-9,])([1-9]|1[0-4])세(?!기)"
)
SALESY = re.compile(r"협찬|할인|특가|출시|이벤트|광고|PPL|판매|월정액|구매|가성비|줄 ?서는|맛집 ?추천")
SENSATIONAL = re.compile(
    r"충격|경악|대참사|지옥|폭망|난리|결정적 실수|쓰러|위험한|경고하|최악|역대급|난생|무서운|(?<![가-힣])정체(?![성되])|남자친구가|아빠였|"
    + DEATH
)
# 추억에서만 허용: 경연·무대 · 예능·연예인 중심
STAGE_OR_STAR = re.compile(
    config.STAGE_PATTERN
    + r"|먹방|편스토랑|곽튜브|곽준빈|추성훈|황신혜|같이 ?삽시다|연예인|아이돌|게스트|깜짝 카메라|몰카|MC들|챌린지|밥값은 ?해야|결혼 공개|맛피아|류승룡"
)

# 낱말 일부·프로그램 이름 때문에 잘못 걸렸던 것 (2026-12-11 되살림) — 목록을 만들 때 먼저 담는다
KEEP_IDS = frozenset(
    {
        "zG54C67Bd3g",  # 담양 죽순, 나주 곰탕, 흑산도 홍어 등 맛과 멋이 어우러진
        "mf9aYle16U4",  # [내레이션✨고두심] 밥상을 살리는 한 꼬집! 겨울 소금. 지리
        "xj28t0mNxXI",  # [Lake Music Festival X 가요톱10] 박미경_
        "VneWbKhnNGg",  # 2021 노벨상 후보! 세계 최초 유행성 출혈열 백신 개발,
        "k8MARmmkqxA",  # [3주 프로젝트] 밥보다 간식을 찾던 이들의 반전, 식습관과
        "shDNCb5MfsQ",  # [톡톡! 생로병사의 비밀] 비만 치료제의 모든 것, 비만은 질
        "vicufo9MJBQ",  # [4주 프로젝트] 만성 두통과 작별하는 법! 4주간의 '두통
        "z6oNoXp6tNE",  # [#박철영교수] 노년 비만의 진단은 체중이 아니다 | 생로병사
        "rC4DCcn6FIs",  # 예민한 나, 병일까?! 인간관계 스트레스, 이 '세 가지'를
        "tbTqtTvcPrk",  # 세계 시장 점유율 1위 기업의 위력🌟 [넥스트 챔피언의 비밀병
        "zBml18fW7Yk",  # 19년 동안 할머니 손에 자란 손녀. 다 자란 손녀는 이젠 할
        "vicgKXprwAg",  # [#영웅시대] 1~2회 몰아보기 | 영웅 서사의 시작, 궂은
        "qA8A1IywjJc",  # 어머니들이 공동수돗물을 길어 나르며 아이들을 키웠던 고단한 삶
    }
)

# 사람이 보고 빼 달라고 한 영상 (2026-12-11 검토)
DROP_IDS = frozenset(
    {
        "Q7VltHngGAI",  # 자극적: 마트보다 싸고 싱싱해 새벽부터 줄 서는 할머니 비밀 골목부터
        "m5NMlmpv5RE",  # 자극적: [드라마시티] 20살 첫사랑 누나의 남자친구가 50살
        "tyLL7Bwn4-M",  # 자극적: [#서울의달/Moon of the Seoul] 34~36회 몰
        "WuKLnuryDkU",  # 자극적: 하루 중 단 한 번, 오후 4시 해가 기울면 나타나는 바위 속
        "wXMrcf9w2eo",  # 자극적: '그냥 좀 시끄럽다고 생각했는데' 뇌까지 영향을 미치며 진짜
        "vzJxLDu7Clw",  # 자극적: “위험한 순간 계속 왔었는데” 정상인과 같아진 혈당│당뇨 환자
        "SoyfNMVlCtY",  # 자극적: [4주 프로젝트] 의사들이 '첫 운동은 무조건 최고 강도의 6
        "ykb25en0X-o",  # 자극적: '전반적인 식습관을 바꿔야 합니다'│한국인이 점점 많이 걸리고
        "DxKTGBIU4e4",  # 자극적: 최악! 소나기에도 독도 연주를 강행해야만 했던 이유 | 202
        "btvPsZFGYJM",  # 자극적: 하늘을 나는 새에게 여권이 있다? 국립매병원과 세계 최초 매
        "UQBs7cUpCyc",  # 자극적: 아픈데 강이 얼면 집에서 죽는 방법밖에 없다는 마을 주민, 너
        "_xhy55HeLGY",  # 자극적: 역대급 규모에 제작진 긴급 소집?! 마을회관 도배를 부탁해!
        "pUuZiyUEm20",  # 광고성: 전 세계에서 오직 3명만 레시피를 알고 있다… 100년 넘게
        "1PWsLObC4Go",  # 광고성: 가성비에 엄격한 기사님들의 단골 식당. 15가지 반찬에 돼지불
        "EJCcpwSGwFs",  # 광고성: “남대문 48년 맛집” 은 새벽 1시가 첫 주문? 낮에 가는
        "bhIfhBOFyaY",  # 광고성: 서울에서도 못 먹어본 사람이 태반. 한강에서 1년 내내 잡히는
        "CpnJYki8is4",  # 광고성: 아일랜드 맛집 추천 [걸어서 세계속으로 914회] KBS 25
        # 2026-12-11 '다른 테마 낱말' 목록에서 뺌
        "gvv_B9edBXk",  # 21 갯벌은 갯마을 사람들에게
        "k255N_vZMsk",  # 22 청도의 봄 미나리 밥상
        "kXztxNIb6jA",  # 26 서해 갯벌 부안
        "xgXlLg_inXA",  # 28 LP 노포 피자집
        "T1AIlCpY0PE",  # 38 트롯키친 철가방 요리사
        "DktIfcs_I2U",  # 41 한국기행 꽃 피는 봄
        "mEr5Cq5Bz8c",  # 43 아궁이 귀촌 생활
        "y8h5-8jAN6c",  # 44 설산 기행
        "280kkdBjQPU",  # 45 45년 빈대떡 광명시장
        "ejiFqxLtLQ8",  # 52 여름 보양식 건강 밥상
    }
)

# ── ZONE 별 '안 맞는 주제' (2026-12-14): 사람이 제목으로 걸러 낸 topic_off.json 의 기준을 낱말 규칙으로. 자동 제외는 이 목록만 쓴다 ──
# 이름: (정규식, 이 규칙을 안 쓰는 ZONE, 있으면 이 규칙을 안 쓰는 예외 낱말). 같은 데이터로 만든 규칙이라 새 영상은 검토 목록으로 다시 확인한다
OFF_TOPIC: dict[str, tuple[str, tuple[str, ...], str]] = {
    "동물 이야기": (r"고양이|강아지|반려(?:견|묘|동물)", (), ""),
    "집·건축·건설": (r"건축탐구|구들|이동식 ?주택|집 ?구경|시골집|대저택|인테리어|건설 ?과정", (), ""),
    "사람·가족 사연": (r"인간극장|다문화|고부열전|며느리|시어머니|웨딩드레스", (), ""),
    "추모·인물 소개": (r"추모|별세|영면|타계|기억합니다", (), ""),
    "역사·전쟁 다큐": (r"역사스페셜|함포|조공|디렉터스 ?컷", ("culture",), ""),
    "수리·직업": (r"덴트|소파 ?수리|수리 ?맡", ("memory",), ""),
    "미술·전시": (r"K ?아트|컬렉션|순회전|전시회", (), ""),
    "기업·경제": (r"시장 ?점유율|기업의 위력|1위 기업", (), ""),
    "사회 보도": (r"휠체어|운동 ?기구", (), ""),
    "온천·사우나": (r"온천|사우나|해수찜", ("travel", "memory", "culture"), ""),
    "소품 만들기": (r"부채 ?만들|부채 ?만드는", (), ""),
    "음식 방송(음식 ZONE 밖)": (r"한국인의 ?밥상|밥상지기", ("food",), ""),
    "청년·아이돌 시리즈(여행 ZONE)": (r"(?i)공노비|자전걸|나를 ?따르릉|목슐랭|고향극장|무진장|어서와|트리플에스|triples|몬스타엑스|민혁|아이칠린|투바투|투어스", ("food", "memory", "culture"), ""),  # 12/14 사용자 결정: 시니어 취향에 어긋나는 청년·아이돌 시리즈·출연자 낱말
    "직장인 브이로그(배움 ZONE)": (r"쩐당로그|직장인 ?브이로그", ("food", "travel", "memory"), ""),  # 12/14 사용자 결정: 예술의전당 직장인 브이로그 시리즈
    "음식·가게 이야기(배움 ZONE)": (r"국수|토스트|맛집|식당|가게|요리", ("food", "travel", "memory"), r"건강|명의|생로병사|식단|영양|혈당|혈압|당뇨|다이어트"),
    "건강검진 말뿐(배움 ZONE)": (r"건강검진|건강에 적신호", ("food", "travel", "memory"), r"명의|생로병사|귀하신"),
}  # fmt: skip
_OFF = {k: (re.compile(p), skip, re.compile(u) if u else None) for k, (p, skip, u) in OFF_TOPIC.items()}

# 이름 없는 영상(믿는 채널 아님)의 ZONE 낱말. 없으면 '(B) 미통과' 표시만 (자동 제외 아님). 너무 흔한 낱말 단독('세계·도시·취미·장인')은 안 셈
TOPIC_WORDS = {
    "food": r"밥상|요리|레시피|맛|식당|백반|반찬|김치|국수|장터|시장|제철|향토|별미|먹|한식|보양|음식|밥|국밥|찌개",
    "travel": r"기행|여행|트레킹|마을|풍경|둘레길|한 ?바퀴|비경|절경|명소|캠핑|오지|탐방|걸어서|테마기행|섬|세계 ?일주|세계 ?여행|유럽|일본|동남아|산골|해안|올레|종주|자연|순례|유산|고분|유적|궁|사찰|바다|산",
    "culture": r"건강|명의|생로병사|혈압|당뇨|치매|관절|수면|근육|식단|걷기|정원|꽃|원예|텃밭|공예|서예|그림|미술|취미|배우기|클래식|교향|협주|심포니|오케스트라|국악|연주|합창|판소리",  # 클래식 낱말은 build_video_pool.facets_of 와 같게
}  # fmt: skip
_WORDS = {k: re.compile(v) for k, v in TOPIC_WORDS.items()}


def off_topic(theme: str, title: str) -> str:
    """ZONE 아래 줄에 안 맞는 주제면 그 이름, 아니면 빈 글자 (자동 제외에 쓰는 규칙)."""
    for name, (pat, skip, unless) in _OFF.items():
        if theme in skip or not pat.search(title):
            continue
        if unless is not None and unless.search(title):
            continue
        return name
    return ""


def lacks_topic_words(theme: str, title: str, program: str = "", trusted: bool = False) -> bool:
    """(B) 이름 없는 영상(믿는 채널 아님)의 제목에 그 ZONE 낱말이 하나도 없는가. 자동 제외에는 쓰지 않는다."""
    if program or trusted or theme not in _WORDS:
        return False
    return _WORDS[theme].search(title) is None


# 2026-12-14 풀 확대 뒤 사람이 영상을 보고 뺀 것 (bench/out/pool_review/review_exclude_ids.csv 73개 + 2차 round2.csv 21개 + 3차 7개 + 4차 2개): 풀을 다시 만들어도 안 들어옴.
# tier 1 = 확실히 안 맞음(47), tier 2 = 애매해서 뺌(26) — 후보가 모자라면 tier 2 부터 되살릴 수 있게 주석에 적어 둠. 이유는 짧게만 (제목은 안 적음)
POOL_EXCLUDE_IDS = frozenset(
    {
        # tier 1 · travel
        "0I3-283SSSc",  # 역사·환경·도시·신도시·농사 시사 다큐(여행 아님)
        "1XRE8tIBJSA",  # 급식실 로봇·AI 수학·커피·산업 로봇(여행 아님)
        "1qov5-eYAdc",  # 급식실 로봇·AI 수학·커피·산업 로봇(여행 아님)
        "2Dxhd39ieRQ",  # 학술대회·기자회견·간담회·행사·홍보 영상
        "32lTTx-oZRY",  # [live] 행사 중계
        "401wMgok-PE",  # 역사·환경·도시·신도시·농사 시사 다큐(여행 아님)
        "4NvETkkC2Kk",  # 역사·환경·도시·신도시·농사 시사 다큐(여행 아님)
        "4f40YCIY7do",  # 낚시·요리 영상(여행 아님, 음식·취미)
        "4fAngvh9_qU",  # 역사·환경·도시·신도시·농사 시사 다큐(여행 아님)
        "7y8LiT3sK6g",  # 반려견 이야기(여행 아님)
        "8inwM5OtHqQ",  # 역사·환경·도시·신도시·농사 시사 다큐(여행 아님)
        "AdFStqFbvzQ",  # 해외 손주 일상(여행 아님)
        "CVMq-4TlsLk",  # 역사·환경·도시·신도시·농사 시사 다큐(여행 아님)
        "Eg_1qkGM9mo",  # 낚시·요리 영상(여행 아님, 음식·취미)
        "HjTdsh9n_1I",  # 반려견 이야기(여행 아님)
        "Hvn3UEQCjFw",  # 해외 손주 일상(여행 아님)
        "Jj-T7PS65Zk",  # 낚시·요리 영상(여행 아님, 음식·취미)
        "KBdn-oVQa1I",  # [live] 행사 중계
        "L-VuUwCinjM",  # 학술대회·기자회견·간담회·행사·홍보 영상
        "MpSVpPmZwMc",  # 낚시·요리 영상(여행 아님, 음식·취미)
        "O5J6brSoZF0",  # 학술대회·기자회견·간담회·행사·홍보 영상
        "e5Rfzv4GJ9w",  # 급식실 로봇·AI 수학·커피·산업 로봇(여행 아님)
        "gFlU_4hHLgk",  # 학술대회·기자회견·간담회·행사·홍보 영상
        "hAic2ft_Q2w",  # 급식실 로봇·AI 수학·커피·산업 로봇(여행 아님)
        "j7HeYQxMdsg",  # 학술대회·기자회견·간담회·행사·홍보 영상
        "jHreQvf4p9w",  # [live] 행사 중계
        "jsjTokPfe-U",  # 학술대회·기자회견·간담회·행사·홍보 영상
        # tier 1 · culture
        "-Tyql_DR6Z4",  # 꽃게라면·문어 요리 영상(음식)
        "L8RBTii3FpU",  # 밥상 영상(음식)
        "cZuuD16kI_g",  # 꽃게라면·문어 요리 영상(음식)
        "eLt6OSJWyEw",  # 밥상 영상(음식)
        "gG2yo2fxAz8",  # 민박 반찬·밤농사·섬마을 소녀(배움 아님)
        "j5LTjE9oGGc",  # 꽃게라면·문어 요리 영상(음식)
        "knE3ewejL94",  # 네팔 사위 편지(배움 아님)
        "pl1OAxZhpwY",  # 민박 반찬·밤농사·섬마을 소녀(배움 아님)
        "s15NaG_SXDs",  # 민박 반찬·밤농사·섬마을 소녀(배움 아님)
        # tier 1 · food
        "31qKVQUBe8A",  # 농업·축산 영상(음식 ZONE과 안 맞음)
        "4pItwvI_e7U",  # 음식 아님(낚시·원양어선·여행/가게 이야기)
        "6pGl_XmcCUk",  # 농업·축산 영상(음식 ZONE과 안 맞음)
        "6pRAI9stlW8",  # 음식 아님(낚시·원양어선·여행/가게 이야기)
        "AjrJSJRSPJA",  # 음식 아님(낚시·원양어선·여행/가게 이야기)
        "Hk1O49iKhm4",  # 농업·축산 영상(음식 ZONE과 안 맞음)
        "_dsqklHNGzg",  # 음식 아님(낚시·원양어선·여행/가게 이야기)
        "eGAe-24ILD8",  # 음식 아님(낚시·원양어선·여행/가게 이야기)
        # tier 1 · memory
        "Jnvl4Ltls7U",  # 관광통역 교육·삼바 공연·내부 인터뷰(추억 아님)
        "jYgTdgRP4PE",  # 관광통역 교육·삼바 공연·내부 인터뷰(추억 아님)
        "ni7G4uxZGXA",  # 관광통역 교육·삼바 공연·내부 인터뷰(추억 아님)
        # tier 2 · travel
        "-MGiDIUYUKw",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "0nr2oiRsO2Y",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "2nP5PNX8Adg",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "6xmyiJamjYE",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "8_XHUPolk9s",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "F9kj0TfrJYM",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "UeDVkUngGjw",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "UzCDKShnypc",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "YbR_U-QjkT8",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "eIDDA-ttJ20",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "p89nUrScyXk",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "qBKdlp4mXko",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "q_PNqUJ6X4U",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        "w2EigClfMvY",  # 청년 아이돌 콘텐츠
        "x3et002T_-E",  # 한국관광공사TV 청년·아이돌·연예인 중심 브이로그(시니어 취향 어긋남)
        # tier 2 · culture
        "6Ok-_GLHww0",  # 예술의전당 청년 홍보 영상(MBTI·가방·브이로그)
        "6jl5nODIPwc",  # 예술의전당 청년 홍보 영상(MBTI·가방·브이로그)
        "IqUAy45h2G8",  # 동남아 불교미술 강좌 100분 이상 장편(길이·주제)
        "TBvUsLhguyE",  # 국악 디지털 음원 공모전·게임 사운드(시니어 취향 어긋남)
        "asiqmeGxU1Q",  # 동남아 불교미술 강좌 100분 이상 장편(길이·주제)
        "bS5wkI6YfDc",  # 국악 디지털 음원 공모전·게임 사운드(시니어 취향 어긋남)
        "ejh8FaDspII",  # 예술의전당 청년 홍보 영상(MBTI·가방·브이로그)
        "gzFLWaM1ZYk",  # 동남아 불교미술 강좌 100분 이상 장편(길이·주제)
        "yPgLlyAQ3yE",  # 국악 디지털 음원 공모전·게임 사운드(시니어 취향 어긋남)
        "ytnTK-QZkkQ",  # 국악 디지털 음원 공모전·게임 사운드(시니어 취향 어긋남)
        "zBykBT1RKVo",  # 동남아 불교미술 강좌 100분 이상 장편(길이·주제)
        # ── 2차 검토 (12/14, review_exclude_ids_round2.csv, 21개: tier 1 14 + tier 2 7) ──
        # tier 1 · travel
        "7_LsdOIZmOk",  # EBS 요리 영상(여행 ZONE 에 부적합)
        "FG6wwFG2_OU",  # 국가유산청 학생·기자단·행사·협약·제도 설명 영상
        "K3QcKmrDl04",  # 신도시·이차전지 시사 영상(여행 아님)
        "OxKfPckfXZ4",  # 신도시·이차전지 시사 영상(여행 아님)
        "PLDQPQnWEbA",  # EBS 요리 영상(여행 ZONE 에 부적합)
        "PXaVhEkaVA8",  # 국가유산청 학생·기자단·행사·협약·제도 설명 영상
        "QHmk5PaDkhc",  # EBS 요리 영상(여행 ZONE 에 부적합)
        "QfJXRtwGtIo",  # 국가유산청 학생·기자단·행사·협약·제도 설명 영상
        "TQUr0mNFoTQ",  # 음식 중심 짧은 영상(여행 ZONE 부적합)
        "WnPZUdj9L6E",  # 국가유산청 학생·기자단·행사·협약·제도 설명 영상
        "hq7I96dPUFA",  # 국가유산청 학생·기자단·행사·협약·제도 설명 영상
        "wxdP0LE0pVY",  # 국가유산청 학생·기자단·행사·협약·제도 설명 영상
        # tier 1 · food
        "ZzigpY5KMFE",  # 농업 기계 영상(음식 아님)
        "tMiFDqHzdRk",  # 음식 ZONE 에 여행 영상(걸어서 세계속으로 강화 여행)
        # tier 2 · travel
        "-dwuf_DTS4I",  # 한국관광공사TV 청년·아이돌 연예인 중심 영상
        "ZrK5tLSmhm0",  # 한국관광공사TV 청년·아이돌 연예인 중심 영상
        "Zuwwz-Wkx9I",  # 한국관광공사TV 청년·아이돌 연예인 중심 영상
        # tier 2 · culture
        "8EnSZ5jnb4g",  # 예술의전당 청년·홍보·브이로그 영상
        "FPE_6JrYkpw",  # 예술의전당 청년·홍보·브이로그 영상
        "i_rxr70OTP8",  # 예술의전당 청년·홍보·브이로그 영상
        "wpfN2NOSLGs",  # 동남아 불교미술 강좌 100분 이상(이전 제외분의 다른 복사본)
        # ── 3차 검토 (12/14, 7개): 한국관광공사TV·예술의전당 청년·연예인 중심 ──
        "0jR6c525eH4",  # 청년·연예인 중심
        "5UlAbzh_Ssk",  # 청년·연예인 중심
        "I_VF6nx2qF0",  # 청년·연예인 중심
        "Iej19AE7fMs",  # 청년·연예인 중심
        "KMb2iT8KRNI",  # 청년·연예인 중심
        "OBX6XMqw9rU",  # 청년·연예인 중심
        "JVgzJqh_Pdk",  # 청년·연예인 중심
        # ── 4차 마무리 (12/14, 2개) ──
        "rWWpTSIj8-s",  # 예술의전당 직장인 브이로그 시리즈
        "--fEr6qqpi8",  # 드라마 하이라이트라 여행 ZONE 부적합
    }
)

# 제목이 [live] 로 시작하는 영상은 모든 ZONE 에서 제외 (12/14 사용자 결정)
LIVE_TITLE = re.compile(r"\s*\[live\]", re.IGNORECASE)


# (B) 낱말 확인을 자동 제외로 쓰는 ZONE (12/14 사용자 결정). 음식·추억은 검토 목록 표시만
B_EXCLUDE_ZONES = ("travel", "culture")


def unfit(
    theme: str,
    title: str,
    channel: str,
    playlist: str = "",
    video_id: str = "",
    program: str = "",
    trusted: bool = True,
) -> str:
    """거름 규칙에 걸리면 그 이유, 아니면 빈 글자."""
    if video_id in DROP_IDS:
        return "검토 제외"
    if video_id in POOL_EXCLUDE_IDS:
        return "풀 검토 제외"
    if LIVE_TITLE.match(title):
        return "[live] 영상"
    if masked(title):
        return "가린 글자"
    for name, rule in (("어린이", KIDS), ("광고성", SALESY), ("자극적", SENSATIONAL)):
        if rule.search(title):
            return name
    if BAD.search(title) or BAD.search(playlist) or any(d in title for d in DROP):
        return "거름 낱말"
    if theme != "memory" and STAGE_OR_STAR.search(f"{title} {playlist} {channel}"):
        return "무대·연예인"
    if why := off_topic(theme, title):
        return f"주제 밖: {why}"
    # (B) 프로그램 이름이 없고 믿는 채널도 아닌데 제목에 ZONE 낱말이 없음. 기본값(trusted=True)이면 안 봄
    if theme in B_EXCLUDE_ZONES and lacks_topic_words(theme, title, program, trusted):
        return "ZONE 낱말 없음"
    return ""


# 12/15 사용자: 편성표(실시간 방송) 쪽도 '뻑가요' 같은 거친 말·자극·정치 토크는 절대 안 나오게.
# 영상 목록 BAD 는 유튜브 제목용이라 넓음(뉴스까지 걸림) → 방송 제목엔 이 좁은 규칙만. 하루표·ZONE·추천·채널 띠 모두 reader/tvplan 에서 걸러짐
HARSH = re.compile(
    r"(?<!흠)뻑|씨발|시발|ㅅㅂ|개새|존나|졸라|지랄|병맛|빡치|빡침|꼴통|썅|미친놈|미친년|또라이|쌍욕|욕설|막말"
    r"|19금|성인 ?(?:극장|채널|영화)|에로|야한|섹시|베드신|불륜|치정|외도|조폭|깡패|살인|살해|엽기|충격 ?실화|잔혹"
    r"|썰전|강적들|외부자들|판도라|정치|토론|논객|시사 ?토크|탄핵|선거|국회"
)

# 12/16: 상표 등을 가린 제목 ('쿠⚫, 배⚫ 없는 동네…') = 화면에서 깨진 글자처럼 보여 영상 후보에서 뺌
MASKED = re.compile(r"[가-힣A-Za-z0-9][⚫●○◯◎]")


def masked(title: str | None) -> bool:
    return bool(MASKED.search(title or ""))


def harsh(title: str | None) -> bool:
    """편성 후보에서 뺄 방송 제목 (거친 말 · 성인·자극 · 정치 토크)."""
    return bool(HARSH.search(title or ""))
