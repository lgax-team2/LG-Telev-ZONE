"""말 → 뜻 (Zero-labor Voice 9개 명령). 팀 엔진·음성 폴더는 안 고침, 여기서만.

순서: ① 규칙(빠름·무료) → ② 흔한 인식 오류 고쳐 다시 → ③ 그래도 모르면 LLM 이 9개 중 하나로 (설정이 켜져 있을 때만)
     → ④ 확신이 낮으면 "~할까요?" 되묻기 → ⑤ 범위 밖·잡음·욕설·빈 말은 한 줄 안내 + 예시.
원칙: 틀리게 실행하느니 되묻는다. '빼기'는 되돌리기 어려워 LLM·흐린 매칭이면 꼭 되묻는다.
"""

import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher

INTENTS = (
    "zone_on",  # "추억여행 ZONE 틀어줘"        → ZONE 켜고 방송 시작
    "more_like",  # "이런 방송 더 보여줘"       → 취향 더하기 (deeper)
    "other_mood",  # "다른 분위기로 추천해줘"   → 취향 넓히기 (wider)
    "exclude",  # "이 방송은 빼줘"              → 편성에서 빼기
    "go_back",  # "아까 보던 방송으로 돌아가 줘" → 이전 방송
    "help",  # "이거 어떻게 하는 거야?"         → 지금 화면 쓰는 법
    "caption",  # "자막 켜줘"                   → 자막 켜기·끄기
    "where",  # "여기 어디야?" "저게 뭐야?"     → My Point (화면 속 곳·음식)
    "recipe",  # "이 레시피 정리해줘"           → 고급 AI 기능 안내
    # 12/9 사용자 "최대한 되게": 리모컨 버튼으로 되는 건 말로도 (TVRemote.press 와 같은 길)
    "volume",  # "소리 좀 키워줘"               → 음량 +/− (value up|down)
    "channel",  # "채널 넘겨"                   → 채널 ▲▼ (value up|down)
    "home",  # "홈으로 가"                      → 홈 버튼
    "screen_back",  # "뒤로 가줘"               → 뒤로 버튼 (앞 화면. 아까 보던 '방송'은 go_back)
    # 12/10 사용자: 목적별 5묶음 + 새 뜻 5개. 짧은 "더 보여줘·딴 거"는 하루표를 오래 바꾸지 않는다
    "next_program",  # "다음 방송 틀어줘"       → 편성표 다음 방송
    "other_now",  # "딴 거 틀어줘"              → 이번 칸만 같은 시간 다른 방송 (하루표는 그대로)
    "zone_side",  # "이거 더 보여줘"            → 이 방송의 ZONE 사이드바
    "save",  # "이거 담아 줘"                   → 화면 속 레시피·장소 등 담기
    "share",  # "내 폰으로 보내 줘"·"딸한테 보내 줘" → LG 버디로 내 폰에 보냄 (12/10: 가족 카카오톡 → 내 폰)
    # 12/10 오후 사용자: "나 로맨스 재밌어해" 처럼 취향을 말하면 그 ZONE(숨긴 것도)이 홈 앞줄로
    "zone_like",  # "나 로맨스 재밌어해"         → 그 ZONE 을 홈 앞줄에 올림 (POST …/{ref}/show). 틀지는 않음.
    #                 "로맨스 안 좋아해"(value off) → 도로 내림 (DELETE …/{ref})
    # 12/16 사용자: "꺼 줘" = 전원 대신 화면 암전 느낌(value off), 아무 버튼·"켜 줘"(value on)로 돌아옴
    "power",
    # 12/16 사용자: "볼 거 없어"·"요즘 뭐 나와" = 웹 검색 말고 우리 ZONE 으로 (볼 거 찾을 때 제안과 같은 길)
    "browse",
    # 12/20 심사 대비: "편성표 보여줘"·"다음 방송 뭐야"·"오늘 뭐 나와" → 오늘 하루표 화면(05). 웹 검색으로 새지 않게
    "schedule",
    # 12/20 심사 대비: "여행 일정 짜 줘" → 저장해 둔 곳으로 My Point+ 여행 일정 (저장한 곳 화면의 '일정 만들기' 버튼과 같은 길)
    "trip",
)
# 온보딩·안내용 목적 5묶음 (뜻 → 묶음). 화면·문서가 같은 이름을 쓴다
GROUP = {
    **dict.fromkeys(("zone_on", "channel", "next_program", "other_now", "go_back"), "틀기·바꾸기"),
    **dict.fromkeys(("where", "zone_side", "recipe", "save", "share"), "이 방송 더 알기"),
    **dict.fromkeys(("more_like", "other_mood", "exclude", "zone_like"), "내 편성 맞추기"),
    **dict.fromkeys(("volume", "caption", "home", "screen_back", "power"), "TV 조작"),
    "browse": "틀기·바꾸기",
    "schedule": "틀기·바꾸기",
    "trip": "이 방송 더 알기",
    "help": "도움",
}

EXAMPLES = ("요리 틀어줘", "저게 뭐야?", "소리 키워줘")  # 12/10 온보딩 3문장 (묶음 ①②④ 하나씩, ZONE 낱말 뺌)
GUIDE = "아직 그건 도와드리기 어려워요. 이렇게 말씀해 보세요: “{}”, “{}”, “{}”".format(*EXAMPLES)
RETRY = "잘 못 들었어요. 버튼을 누른 채로 한 번 더 말씀해 주세요."
RUDE = f"불편하셨다면 죄송해요. “{EXAMPLES[0]}”처럼 말씀해 주시면 바로 해 드릴게요."
SAY_HELP = "이렇게 말씀해 보세요. “{}”, “{}”, “{}”.".format(*EXAMPLES)

# 테마 ZONE 을 부르는 말 (정규식, 긴 것부터 맞춤). "추억여행" 은 추억 ZONE 의 감성 이름
ALIASES: dict[str, tuple[str, ...]] = {
    "memory": (
        "테레비극장",
        "추억여행",
        "그때그시절",
        "우리가사랑한",
        "옛날생각",
        "그시절",
        "추억",
        "옛날",
        "복고",
        "7080",
        "옛(?=드라마|연속극|노래|가요|프로|방송)",
    ),
    "trot": ("트로트", "트롯", "뽕짝", "가요(?=무대|존|방송|프로|좀|틀)", "노래"),
    "travel": (
        "세계일주",
        "리모컨들고",
        "훌쩍떠나",
        "떠나고싶은",
        "여행",
        "관광",
        "유람",
        "나들이",
        "놀러가는",
    ),
    "food": (
        "금강산도",
        "식후경",
        "뭐먹지",
        "요리",
        "음식",
        "먹방",
        "먹는방송",
        "먹는존",
        "먹는거",
        "먹거리",
        "맛집",
        "밥상",
        "집밥",
    ),
    "culture": (
        "나도한번해볼까",
        "한번해볼까",
        "배워볼까",
        "뭐배워",
        "교양",
        "다큐멘터리",
        "다큐",
        "역사",
        "취미",
        "원예",
        "배우는존",
        "배우는거",
    ),
    # 12/9 숨겨 두는 ZONE (앞에 안 보여도 말하면 바로 나옴)
    "news": ("별일없었나", "무슨일있었지", "뉴스", "시사", "토론"),
    "drama": ("출생의비밀", "다음회가", "드라마", "연속극", "일일극", "주말극", "사극"),
    "variety": ("배꼽도둑", "한바탕웃고", "예능", "웃긴", "웃기는", "코미디", "개그"),
    "sports": (
        "우리팀",
        "응원",
        "스포츠",
        "야구",
        "축구",
        "배구",
        "농구",
        "골프",
        "씨름",
        "(경기|시합)(?=중계|보|틀|좀|켜)",
    ),
    "exercise": ("가볍게움직", "운동", "체조", "(?<!가)요가", "스트레칭", "몸풀"),
    # 12/9 오후: 동물 ZONE (숨김). "동물 다큐"는 먼저 말한 '동물' 쪽 (다큐 = 배움 ZONE 별칭)
    "animal": (
        "말은못해도",
        "다아는녀석들",
        "멍때리기좋은",  # 12/9 이름
        "멍멍",
        "바둑아이리온",  # 처음 이름 (12/9 바꿈)
        "바둑이",
        "동물",
        "강아지",
        "고양이",
        "반려견",
        "애완견",
        "애완동물",
        "반려동물",
    ),
    # 12/10 사랑 = 연애 리얼리티·인연 예능 ('우리가 사랑한' 은 추억 쪽이 먼저 잡음)
    "love": (
        "로맨스",
        "중매",
        "연애",
        "짝짓기",
        "소개팅",
        "맞선",
        "나는솔로",
        "돌싱",
        "사랑(?=존|zone|방송|프로|예능|틀|좀)",
    ),
}
_ZONE_WORDS = "|".join(f"(?:{w})" for words in ALIASES.values() for w in words)
# 그 테마 ZONE 이 따로 없을 때 대신 갈 곳 (12/8 밤: 트로트 ZONE 은 '그 시절 우리가 사랑한 방송 ZONE' 에 합쳐짐)
FALLBACK = {"trot": "memory"}

# 자주 나는 인식 오류 → 바른 말 (띄어쓰기 없앤 글자에 적용)
REPAIRS: tuple[tuple[str, str], ...] = (
    (r"트롯트|트로토|츠로트|도로트", "트로트"),
    (r"자망|자맥|잠악|자박|자마(?=켜|꺼|좀)", "자막"),
    (r"레서피|래시피|레시비|내시피|레씨피|래서피", "레시피"),
    (r"도라가", "돌아가"),
    (r"어떡해|어떠케|어떻케|어찌케|어떡케", "어떻게"),
    (r"트러(져|조)$", "틀어줘"),
    (r"트러(?=줘|주|봐|도|라)", "틀어"),
    (r"허는(?=것|거|겨|교)", "하는"),
    (r"오디(?=야|여|고|냐|지|에요|예요)", "어디"),
    (r"분이기", "분위기"),
    (r"(?<=[가-힣])(죠|저|조)$", "줘"),
    (r"부니기", "분위기"),
    (r"정니", "정리"),
    (r"어디(애|에)$", "어디야"),
    (r"배(줘|주)", r"빼\1"),
    (r"zone|죤", "존"),
    # 12/15 사용자: STT 가 'ZONE' 을 '좀' 으로 들음 → 명사 자리의 '좀'만 '존'으로 ("자막 좀 켜 줘" 의 '좀' 은 그대로)
    (r"좀(?=으로|에서|에가|에|을|이름|목록|편성|만들기|추가)", "존"),
    (r"(나만의|나의|새로운|새|우리|내)좀(?=만들|하나|추가|틀|켜|보여|$)", r"\1존"),
    # 12/10: '더 보여'만으로는 more_like 가 아니게 되어 "이론 방송 더 보여" 를 살림
    (r"^이론(?=방송|프로|거|걸|게)", "이런"),
)

# 잡음에서 STT 가 지어내는 문장 (조용한 녹음에서 자주 나옴)
HALLUCINATIONS = (
    "시청해주셔서감사",
    "구독과좋아요",
    "다음영상에서만나",
    "뉴스.{0,8}입니다",
    "자막제공",
    "한글자막",
)
PROFANITY = r"씨발|시발|씨바|ㅅㅂ|개새|병신|좆|꺼져|닥쳐|멍청|바보|미친|지랄|새끼"

YES = r"^(응|어|예|네|넵|그래|그려|그랴|오냐|좋아|좋지|맞아|맞다|해줘|해도|해라|해주세요|부탁|ㅇㅇ|당연)"
NO = r"^(아니|아냐|아녀|됐어|됐다|싫어|하지마|하지말|놔둬|냅둬|괜찮|말어|말아|취소|그만)"

# 뜻마다 규칙 (띄어쓰기·문장부호 없앤 글자에서 찾음).
# 낱말 하나만 보고 실행하지 않는다: "빼빼로", "아까워라", "방법이 없네" 같은 말에 움직이면 안 되므로 낱말 + 시키는 말을 같이 본다.
STRONG_VERB = r"틀|(?<!시)켜|키라|열어|보여|보자|볼래|볼란다|보고싶|보고접|나오게|들려|듣고싶|듣자|(으)?로(가|바꿔|바까|돌려)"
ZONE_WORD = r"존|전(?=틀|켜|좀|으로|$)|종(?=틀|켜|좀|으로|$)"
R_MEANING = r"(뜻|의미)(이|가|은|는)?(뭐|뭔|무엇)|뭔뜻|무슨뜻|(자막|레시피|존)(이|가|은|는|이란)(뭐|뭔|무슨)"  # 낱말 뜻을 묻는 말 → 명령 아님
R_CAPTION = r"자막|(밑에|아래에?|화면에?)(나오는)?(글씨|글자)|(글씨|글자).{0,4}(안나오게|안보이게|없애|치워)"
R_CAPTION_VERB = r"(?<!시)켜|키라|키도|틀|보여|나오게|넣|달아|띄[워아우]|꺼|끄|없애|치워|내려|빼|오프|off|온$|좀$|줘|주세요|주이소|해도|^자막$"
R_CAPTION_OFF = r"꺼|끄|없애|치워|안보이게|안나오게|내려|지워|빼|오프|off"
R_CAPTION_BLUR = r"자막(을|좀)?거(줘|주|$)"  # "꺼"가 "거"로 들린 듯 → 켜지 말고 되묻기
R_RECIPE_WORD = r"레시피|요리법|조리법|(만드는|맹그는|맹기는)(법|방법)"
R_RECIPE_VERB = r"정리|알려|갈차|가르쳐|적어|보여|요약|줘|주세요|주이소|부탁|해도|좀$"
R_RECIPE = (
    r"(어떻게|우째|우예|어찌)만[드들든]|재료가?뭐|(재료|만드는순서|조리순서).{0,8}(정리|알려|적어|갈차)"
)
R_BACK = (
    r"아까(보던|본|그|거|걸|것|꺼|틀|하던|전|방송)|방금(전|거|걸|보던|그)|좀전|조금전|전에보던|원래보던|"
    r"보던(거|걸|것|방송|기로|데로)|보고있던|직전(방송|거|걸|프로)|이전(방송|거|걸|프로)|하던거|(돌아가|되돌아가)(줘|주|자|서|랑께|도$|라$|요$|$)"
)
R_BACK_NOT = r"사람|누구|뭐라|돌아가(셨|신|시)"  # "아까 그 사람 누구였더라", "돌아가셨어"
# 편성에서 통째로 뺄 수 있는 갈래 낱말 ("트로트 그만 나오게 해", "뉴스는 빼 줘")
OFF_KINDS = (
    "트로트", "뉴스", "드라마", "사극", "예능", "스포츠", "야구", "축구", "골프", "당구", "요리", "먹방", "여행", "다큐",
    "시사", "토론", "홈쇼핑", "만화", "애니", "영화", "연애", "동물", "낚시", "바둑", "경제", "정치", "종교", "국악", "가요",
)  # fmt: skip
R_EXCLUDE = (
    r"빼(줘|주|라|뿌|삐|부러|불|버려|도$|요$|$)|뺄수(있|없)|제외|삭제|안볼래|안볼란|안볼랑|안본다|보기싫|치워(줘|라|$)|치아라|"
    r"없애(줘|라|주)|안나오게|나오지않게|그만나오|그만나왔|안나왔으면|안나오면좋|지워(줘|라|주|줬으면)|"
    r"(이거|이건|저거|이방송|이런건?|이런거)(는|은)?(정말|진짜)?싫"
)
R_WHERE_HELP = (
    r"어디(를|에|서|로)?(눌|누르)|어디서(켜|바꿔|끄)|(버튼|편성표|자막|존|메뉴|홈).{0,4}어디(에|서)?있"
)
R_WHERE = (
    r"(어디|어데|어드메)(야|여|고|냐|니|지|예요|에요|입니까|인가|인고|인교|인데|래|임|요|노|당가|다냐)(?=$|요$|아+$|어디$|알려|말해|갈차|좀)|"
    r"어딘(가|고|데|지|교)|어딥니|어디(인지|일까|우꽈|마씸)|(여기|저기|거기|여가|저가|여긴|저긴|장소|화면)(가|는)?어디$|"
    r"(무슨|어느)(동네|나라|지역|도시|고장)|촬영지|어디서찍|(나오는|저|이)(곳|장소)(이름|이어디)"
)
R_WHERE_NOT = r"사람|손주|손자|아들|딸|영감|할멈|리모컨|안경|전화|우리집|화장실"
# 12/10 사용자: "저게 뭐여?" = 화면 속 그것을 묻는 말 → My Point (곳·음식). 가리키는 말 + 뭐 만, 짧은 말만 ("자막이 뭐야"·"가수 이름이 뭐야" 는 아님)
# 12/10 사용자: "저 음식이 뭐야" 를 못 알아들음 → 이/가 붙은 말, '이름이 뭐야', '무슨 음식이야' 도 받음
R_WHAT_END = r"(야|여|고|냐|니|지|예요|에요|요|가요|이야|이여|이고|이냐|이지|임|래|데|여유)?$"
R_WHAT = (
    r"^(저|이)(게|거|건|것은|기|음식|요리|반찬|메뉴|장소|곳|동네|집)(이|가|는|은)?(이름)?(이|은)?(대체|도대체)?(뭐|머|뭔|뭣|무엇)"
    + R_WHAT_END
    + r"|^(저|이)(게|거|건|것은)?(무슨|뭔|어떤)(음식|요리|반찬|메뉴)(이야|야|이여|이에요|예요|이고|이냐|인가|일까|임|이지)?$"
    + r"|^(저|이)?(음식|요리)(이름)(이|은)?(뭐|머|뭔|뭣|무엇)"
    + R_WHAT_END
    + r"|마이포인트"
)
# 12/10 사용자: 음식뿐 아니라 화면 속 질문을 다 받기 → where + topic "ask" (화면이 질문 그대로 …/features/ask 에 물음, ask.py)
# 무엇을 묻는지(사람·노래·동물·줄거리·언제·채널·이름) + 묻는 말투가 둘 다 있어야. 시키는 말·TV 기능 질문은 아님
R_ASK_PTR = (
    r"(저|이|그|요|지금나오는|나오는|방금나온|화면에나온|화면속|여기|저기)"
    r"(사람|분|양반|남자|여자|아저씨|아줌마|총각|아가씨|할머니|할아버지|가수|배우|출연자|진행자|사회자|아나운서|선수|"
    r"노래|곡|음악|동물|강아지|개|고양이|새|애|드라마|프로|방송|거|게|건|"
    # 12/14 사용자: 편성표에 없는 화면 속 것도 ("저 꽃 뭐야" "저 건물 어디야") → 화면 보고 답하기 (scene.py)
    r"꽃|나무|풀|산|건물|탑|절|성|다리|섬|바다|강|호수|폭포|물고기|생선|곤충|벌레|나비|짐승|새끼|"
    r"장소|동네|마을|도시|나라|풍경|경치|옷|그릇|물건|악기|그림|차|배|기차|비행기|과일|채소|나물)"
)
R_ASK_TOPIC = (
    r"누구|누군|누가|이름|제목|몇살|나이|어디사람|무슨종|품종|줄거리|내용|결말|언제끝|끝나|몇시까지|언제까지|몇번|무슨채널|어느채널|"
    r"왜저래|왜그래|무슨일|어떻게돼|어떻게된"
)
# 12/14: "저 꽃 뭐야" "저 동물이 뭐지" — 가리키는 말 다음에 묻는 말이 와야 ("아 씨, 뭐야 이거" 같은 감탄은 아님)
R_ASK_SEE = R_ASK_PTR + r".{0,5}(뭐|뭔|무엇|어디|무슨)"
R_ASK_BARE = r"^(줄거리|내용|결말)(이|가|좀|는|은)*(뭐|알려|말해|어떻게)"
R_ASK_NOT = (
    r"다음|내일|어제|모레|주말|이따|나중|틀어|켜|꺼|보여|바꿔|넘겨|돌려|줄여|키워|저장|담아|보내|자막|리모컨|존|zone|"
    r"말하면|어떻게하|해줘|해주|그만|싫|너|넌|니가|대통령|중에|제일|생각|전화|모르겠|같으니|내나이|만들었"
)
# 12/21 사용자: 요리 방송 보며 "무슨 음식들이 있어" → 일반 질문·웹으로 빠져 '잠시 뒤에 다시'. 심사위원은 아무 방송에서나 묻는다.
# 방송을 보는 중(program 있음)이면 가리키는 말 없이도 화면 속 것(음식·곳·동물·노래·출연자)을 묻는 말 = 화면 속 질문 (where·ask)
R_SHOW_THING = (
    r"음식|요리|반찬|메뉴|나물|재료|레시피|찌개|국이|국은|무슨국|만드(는|네|나|니|냐|고|시는|셔)|만들고있|해먹는|먹는거|먹는게|"
    r"장소|어느나라|무슨나라|어느동네|무슨동네|어느지역|무슨지역|어디(야|여|고|냐|예요|에요|인가|지|래)|어딘|"
    r"동물|무슨새|무슨꽃|노래|곡|출연자|누가나와|누구나와|누가나오|누구나오"
)
R_SHOW_ASK = r"뭐|뭘|뭔|무슨|무엇|어떤|어느|어디|있어|있나|있냐|있지|나와|나오|이름|알려|누구|누가"
R_SHOW_NOT = R_ASK_NOT + r"|먹을까|먹지|먹고싶|해먹을|추천|방송|프로그램|채널|수도|대한민국|우리나라"


def show_question(text: str) -> bool:
    """방송을 보며 화면 속 것을 묻는 말인가 ("무슨 음식들이 있어" "어느 나라야" "누가 나와"). program 있을 때만 씀."""
    c = compact(text)
    return _has(R_SHOW_THING, c) and _has(R_SHOW_ASK, c) and not _has(R_SHOW_NOT, c)


# 화면 속 장소를 묻는 말이려면 가리키는 말이 있어야 ("대한민국 수도가 어디야?" 는 아님). "어디야?" 한마디는 됨
R_POINT = r"여기|저기|거기|장소|여가|저가|여그|저그|여긴|저긴|저(곳|게|건|동네|바닷가|산|데|집|마을|섬|절|시장)|이(곳|게|데)|화면|지금|나오는|방금|^.{0,3}$"
R_QUESTION = r"어떤|무슨|몇|뭐가|뭐야|뭐예요|뭔가요|있어요|있나요|나와요|나오나요|인가요|주로"  # ZONE 을 묻는 말 (틀라는 말 아님)
R_TO_PERSON = r"^(엄마|아빠|여보|당신|교수님|선생님|누나|형|언니|오빠|할머니|할아버지|아들|딸|사장님|팀장님|[가-힣]{2,3}(아|야|씨))$"  # 화면 속 장소를 묻는 말이 아님
R_OTHER = (
    r"다른(분위기|거|것|걸|방송|느낌|쪽|프로|종류|데|스타일|장르|기분)|딴(거|걸|데|방송|분위기|느낌|프로|쪽)|색다른|새로운(거|것|걸|방송|프로)|새롭게|"
    r"(분위기|방송|편성|걸로|거로|좀)바(꿔|까)|분위기전환|지겹|질린|질려|맨날똑같|똑같은(것|거|방송)만|(으)?로돌려|좀돌려"
)
R_OTHER_NOT = r"채널|소리|음량|볼륨|번(으로|틀|좀|$)|[0-9]"
# '다른 거' 중 분위기·느낌을 말하면 앞으로의 편성(other_mood), 아니면 이번 칸만 다른 방송(other_now)
R_MOOD = (
    r"분위기|부[니늬]기|분[이의]기|불[이의]기|느낌|기분|스타일|장르|무드|종류|색다른|새로운|새롭게|지겹|질린|질렸|질려|맨날똑같|똑같은.{0,4}만|"
    r"편성|신나는|밝은|쪽으로|칙칙|우울|처지|가라앉"
)
R_NEXT = (
    r"다음(방송|프로그램|프로|거|꺼|걸|것|순서|차례)(으로|로|을|를|이|좀)?(좀)?(틀|보여|볼래|보자|봐|켜|가|넘어|넘겨|줘|$)|"
    r"다음으로(넘어|넘겨|가|$)"
)
R_AND = r"(빼|뺘|알려|틀|켜|꺼|키우|키|줄이|줄|보여|담아|바꿔)(주|줘|뿌)?고"  # 두 가지를 잇는 말 ("빼고 …", "알려 주고 …")
R_KIND = r"(이런|요런|이거랑|이것과)|비슷|같은"  # 종류를 가리키는 말
# 종류를 말하지 않은 짧은 "더 보여줘" = 이 방송의 ZONE 사이드바 ("이런 거 더"는 more_like)
R_SIDE = (
    r"^(이거|이것|이건|요거|이방송|이프로|지금거|지금방송)?(좀|조금|쪼금)?(더|자세히|자세하게)(좀)?(보여|알려|봐|볼래)|"
    r"^(존|zone)(좀)?(보여|열어|띄워|봐)|사이드바|옆(에|으로)?(좀)?(띄워|열어)"
)
# 취향을 또렷이 말하는 말만 ("좋아해·재밌어해·즐겨 봐"). "좋네·재밌다" 같은 지나가는 말, 묻는 말, 남 얘기는 아님
R_LIKE = r"좋아(해|한다|합니다|하거든|하는데|하지|하니까|함)|(재밌|재미있|재미나)어(해|한다|합니다|하거든|하는데|하지)|즐겨(봐|본다|봅니다|보거든|보는데|보지)|(내|제)취향|팬이(야|에요|라|거든)|없(으면|이는)못살"
R_UNLIKE = r"안좋아(해|한다|합니다|하거든|하는데|함)|싫어(요)?$|싫다$|싫은데$|싫거든$|별로(야|다|예요|이야)$|싫어(해|한다|합니다|하거든|하는데|함)|이제안(봐|본다|봅니다)|관심없|흥미없"  # 올린 걸 도로 내림
R_LIKE_OTHERS = r"(손주|손자|손녀|아들|딸|며느리|사위|영감|할멈|남편|아내|마누라|친구|엄마|아빠|걔|쟤|그사람|저사람)(가|이|는|은|도|들)"
R_LIKE_NOT = r"안좋아|안재밌|안재미|않|싫|별로|(손주|손자|손녀|아들|딸|며느리|사위|영감|할멈|남편|아내|마누라|친구|엄마|아빠|걔|쟤|그사람|저사람)(가|이|는|은|도|들)"
R_SAVE = r"(담아|담어|저장해|찜해|보관해)(둬|도|놔|놓|두|줘|주|라|요|$)|^찜(해|좀|$)|^저장$"
R_SHARE = (
    r"(가족|딸|아들|엄마|어머니|어머님|어무이|아빠|아버지|아버님|남편|아내|마누라|영감|할멈|형|누나|언니|오빠|동생|친구|며느리|사위|손주|손자|손녀|자식|애들|카톡|카카오톡?|버디|폰|핸드폰|휴대폰)"
    r"(한테|에게|께|에|으로|로|에다|에다가)?.{0,8}(보내|공유)"
)
# 12/16: 전원 = 화면 암전 (짧게 '꺼'만 말해도. 자막·소리 끄기는 앞에서 먼저 가름)
R_POWER_OFF = (
    r"(이제|그만|인자|고마)*(티비|tv|테레비|텔레비|텔레비전|테레비전|전원|화면)?(좀|를|을|은|도)?"
    r"(꺼|끄|끌|꺼버)(줘|주|라|어|봐|자|래|게|요|주세요|줄래|도돼|버려|$)[가-힣]{0,3}|"
    r"(티비|tv|테레비|텔레비|텔레비전|테레비전|전원).{0,4}(꺼|끄|끌)|끄고(잘|자)|이제잘(래|란다|게|께)"
)
R_TV = r"티비|tv|테레비|텔레비|전원|끄고|잘(래|란다|게|께)"
R_POWER_ON = r"(티비|tv|테레비|텔레비|텔레비전|테레비전|전원|화면)(좀|다시)?(켜|키)(줘|주|라|봐|자|요|주세요|$)[가-힣]{0,2}"
R_BROWSE = (
    r"볼(거|게|꺼|께|만한거|만한게|것)(가|이|도)?(없|있|뭐|좀없|하나도)|뭐(좀)?볼(까|꼬|래|만한|거)|"
    r"(뭐|머|뭔)(재밌는|재미있는|볼만한|좋은)(거|게|방송|프로).{0,4}(해|하|있|없|나와|나오|틀)|"
    r"요즘(뭐|머|뭔)(해|하|나와|나오|재밌)|틀(어)?줄(거|게)없|재밌는(거|게)없"
)
R_SHARE_BARE = r"^(이거|저거|이것|요거|이걸|저걸)?(좀)?보내(줘|주|라|$)"  # 누구에게인지 없음 → 되묻기
# 도움: 뭐라고 말하면 되는지 · 지금 무슨 방송인지
R_SAY = (
    r"뭐라고(말|해야|하면|하라|할까)|(무슨|어떤)말(을|로)?(해야|하면|할까|할수)|할수있는말|뭐라말|명령어|"
    r"(뭘|뭐|무얼)(할수있|해줄수|할줄)"
)
R_SCHEDULE = (
    r"편성표|하루표|오늘(은|에)?(뭐|머|무슨|뭔)(나와|나오|해|하|방송|프로)|"
    r"(다음|이따가?|저녁에|밤에)(방송|프로그램|프로|순서|차례|에|엔)?(이|은|는|엔)?(뭐|뭔|머|무엇|무슨|언제|몇시)"
)
# 12/20: "여행 일정 짜 줘"·"나한테 맞는 여행 일정 만들어 줘" (여행 ZONE 을 틀어 달라는 말이 아님)
R_TRIP = r"(여행|나들이|관광|여행지)(일정|계획|코스|스케줄)|(일정|계획|코스)(을|좀|도)?(짜|만들|세워)"
R_TRIP_VERB = r"짜|만들|세워|잡아|추천|정리|보여|알려|해줘|해주|줘|주세요|부탁|하자|할래|해볼|해봐"
R_TRIP_NOT = r"빼|지워|취소|삭제|없|말고|뭐야|뭔데|어디서|어떻게|얼마|언제|누가|왜"
R_SCHEDULE_NOT = r"빼|뺘|지워|넣|바꿔|틀|켜|돌려"  # "편성표에서 빼 줘"·"다음 방송 틀어 줘"는 다른 뜻
# 12/20 심사 대비: 위험 신호 말은 Clef(혼잣말)로 무시하지 않고 늘 대답
R_CRISIS = r"죽고싶|죽어버리|죽을래|살기싫|자살|목숨|사라지고싶"
R_LONELY = r"외로|쓸쓸|적적|심심해죽|우울해|서글퍼|아무도없"
# 12/21 심사 대비: 몸이 위급한 말·불·사고는 혼잣말로 넘기지 않고 119 안내 (편성은 안 바꿈)
R_EMERGENCY = (
    r"가슴(이|가)?(너무|많이|막)?(아파|아퍼|아프|조여|답답해죽)|숨(이|을|도)?(잘)?(안|못)(쉬|쉬어|셔)|숨막혀|숨이차|"
    r"쓰러질|쓰러졌|쓰러지|(머리|배)(가|이)?(깨질|터질)|불났|불이났|불이야|연기(가)?나|가스냄새|피가(안멈|나)|119"
)
SAY_EMERGENCY = "많이 놀라셨죠. 지금 바로 119에 전화하세요. 가까운 가족분이나 이웃께도 꼭 알려 주세요."
SAY_CRISIS = "많이 힘드시군요. 혼자 견디지 마시고 지금 109번(자살예방 상담전화, 24시간)에 전화해 주세요. 가족분께도 꼭 말씀해 주세요."
SAY_LONELY = "말씀해 주셔서 고마워요. 좋아하시는 방송 틀어 드릴게요. 가족분께 소식 전하고 싶으시면 “내 폰으로 보내 줘”라고 해 주세요."
R_NOW = (
    r"지금(뭐|머|무슨|뭔)(해|하|나와|나오|방송|프로)|(이거|이건|저거|저건|이게|저게|이|저)(무슨|뭔|먼)(방송|프로)|"
    r"(방송|프로|프로그램)(이름|제목)(이|가|은|는)?(뭐|뭔|머)"
)
R_MORE = (
    r"(이런|요런).{0,6}(거|것|걸|게|방송|프로|종류|류).*(더|또|도보여|계속|많이|없나|없어|줘)|같은(프로|방송|거).{0,3}(또|더)|"
    r"(이거|이것)(같은|랑비슷한|하고비슷한)|(비슷한|유사한?)(거|것|걸|방송|프로)|(또|계속)(보여|틀어|찾아|추천)|더(틀어|찾아|추천)"
)
R_HELP = (
    r"(어떻게|우째|우예|어찌|어떵)(하|해|쓰|써|눌|보|바꾸|가|돌)|뭘눌러|뭐눌러|뭘해야|뭘할수있|사용법|쓰는법|쓰는방법|사용방법|도움말|"
    r"(어떻게|우째|어찌|뭘|뭐를|어디를?|하는지|쓰는지|누르는지|할지|해야할지).{0,6}모르겠|"
    r"방법(을|좀)?(알려|갈차|가르)|도와(줘(?!서)|주세요|주이소|도$)|하는(교|기고|거여|거래유)"
)
# 돌려 말한 것 → 실행 말고 되묻기
R_ASK_CAPTION = r"(뭐라|무슨말|말소리|대사).*(안들|모르겠|못알아)|글자로"
R_ASK_OTHER = r"재미없|재미읎|별로(다|네|야)|지루"
R_ASK_MORE = r"(이거|이런게|이방송)(참|진짜|정말)?(재밌|재미있|좋)|마음에들|맘에들"

SPLIT = (
    r"그리고|그다음에?|그담에|하고나서|,|(?<=[켜끄빼])고(?=[^싶])|(?<=[켜끄빼어워해려여])주고|(?<=빼)[뿌삐불]고|"
    r"(?<=돌아가)서|(?<=틀)고"
)
NAME_THEN_SKIP = r"(트로트|노래|여행|요리|음식|교양|다큐|추억|옛날)(존)?(은|는)?빼고(?=다른|딴)"  # "여행 빼고 다른 거" = "여행 말고" (빼 달라는 말 아님)

HANGUL_BASE, CHO, JUNG, JONG = 0xAC00, 19, 21, 28
_CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
_JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
_JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"
# 지금 해 달라는 말이 아님: 하지 말라는 말 · 지난 일 · 나중 일 · "~하면 어떻게 돼?" → 실행도 되묻기도 안 함
R_NOT_NOW = (
    r"지마(라|요|세요|이소)?$|지말(고|아|어|라)|안해도|안켜도|안틀어도|안빼도|필요없|한적없|나중에|이따|"
    r"(줬|했|봤|갔|왔|었|았|였)(는데|더니|었는데)|더라(고|구)?요?$|던데요?$|(봤|했|였|었|았|갔)어$|(할|볼|틀|켤|끌|뺄)게$|"
    r"(켜|틀|끄|빼|바꾸|누르|하|물어보|말하|키우|줄이|올리|내리|높이|낮추|넘기)면|다(며|면서)요?$|"
    # 남이 한 말 · 가정 · 옛 이야기 · 혼잣말
    r"라는말|달라고(?!$)|달라그러|(?<!뭐)라고(말|했|하더|그랬|그러)|한테(물어|말해|전해)|도(돼|된다|됩니다|되지)|하니까|더래|다던|만약|(었|았|였|했|랬)(었)?지$|지뭐야|"
    r"시절(이|엔|에는|에)|야겠다|야지$|안했"
)
# 고쳐 말하기: 이 말 뒤쪽이 진짜 ("요리 존 아니 여행 존 틀어줘", "추억 아니고 교양 존")
R_FIX = r"(?:^|[\s,])(?:아니\s*아니|아니다|아니야|아니지|아니고|아니라|아니|말고)(?=[\s,.]|$)"
PLAIN = 8  # 규칙이 Claude 없이 바로 실행해도 되는 말 길이 (띄어쓰기 뺀 글자 수). 새 눈가림 200문장에서 14 면 오작동 3, 8 이면 0
# 안내문에 적힌 9개 말 그대로면 길어도 Claude 를 안 기다리고 바로 실행 (띄어쓰기·문장부호 뺀 모양)
CANON = re.compile(
    r"이런방송더보여줘|다른분위기로추천해줘|이방송은빼줘|아까보던방송으로돌아가줘"
    r"|이거어떻게하는거야|자막(켜|꺼)줘|여기어디야|이레시피정리해줘"
)
CANON_ZONE = re.compile(r"(.+?)(zone|존)틀어줘")  # 앞부분이 ZONE 이름(ALIASES) 그대로일 때만
LONG = 24  # 이보다 긴 한 마디(쉼표 사이)에서 찾은 뜻은 바로 실행하지 않고 되묻는다 (긴 말 = 이야기일 수 있음)
SHORT = 6  # 시키는 말 없이 낱말만 있을 때("자막", "레시피 좀") 이 글자 수까지만 되묻기
FUZZY_MIN = 0.8  # 낱자 기준 닮은 정도. 이 이상이면 "~할까요?" 되묻기 후보


@dataclass(frozen=True)
class ZoneName:
    ref: str  # theme:trot | zone:3
    name: str
    parts: tuple[str, ...]  # 테마 키


@dataclass
class Action:
    intent: str
    zone: ZoneName | None = None
    value: str | None = None  # caption: on | off · volume·channel: up | down
    topic: str | None = (
        None  # help: say(뭐라고 말하면 돼) | now(지금 무슨 방송) | None(이 화면 쓰는 법) · where: ask(화면 속 질문 그대로 묻기)
    )
    sure: bool = True  # False → 되묻기
    count: int = 1  # volume: 몇 칸 (리모컨 버튼을 몇 번 누른 셈)
    number: int | None = None  # channel set: 채널 번호 (channels.CHANNELS)


@dataclass
class Parsed:
    status: str  # do | confirm | guide | retry | cancel
    actions: list[Action] = field(default_factory=list)
    via: str = "none"  # rule | repair | fuzzy | llm | answer | none
    say: str = ""


def compact(text: str | None) -> str:
    return re.sub(r"[^0-9a-z가-힣ㄱ-ㅎ]", "", (text or "").lower())


def jamo(text: str) -> str:
    out = []
    for ch in text:
        code = ord(ch) - HANGUL_BASE
        if 0 <= code < CHO * JUNG * JONG:
            out += [
                _CHO[code // (JUNG * JONG)],
                _JUNG[code % (JUNG * JONG) // JONG],
                _JONG[code % JONG].strip(),
            ]
        else:
            out.append(ch)
    return "".join(out)


def repair(c: str) -> str:
    for pat, to in REPAIRS:
        c = re.sub(pat, to, c)
    return c


def _has(pat: str, c: str) -> bool:
    return re.search(pat, c) is not None


def _by_theme(zones: list[ZoneName]) -> dict[str, ZoneName]:
    return {z.parts[0]: z for z in zones if len(z.parts) == 1}


def find_zone(c: str, zones: list[ZoneName]) -> ZoneName | None:
    """말 속 ZONE. ① 그분 ZONE 이름 그대로 ② 테마를 부르는 말 (두 테마면 그 조합 ZONE, 없으면 먼저 말한 쪽)."""
    named = []
    for z in zones:
        n = compact(z.name).removesuffix("zone").removesuffix("존")
        if len(n) >= 2 and n in c:
            named.append((c.find(n), -len(n), z))
    if named:  # 먼저 말한 이름, 같은 자리면 긴 이름 ("추억여행" → 추억 ZONE, "밥상 여행" → 밥상 여행 ZONE)
        return min(named, key=lambda x: x[:2])[2]
    hits: list[tuple[int, str]] = []
    rest = c
    for key, words in ALIASES.items():
        for w in words:
            m = re.search(w, rest)
            if m:
                hits.append((m.start(), m.end(), key))
                rest = rest[: m.start()] + "·" * len(m.group()) + rest[m.end() :]
                break
    if not hits:
        return None
    keys = [k for _, _, k in sorted(hits)]
    by_theme = _by_theme(zones)
    keys = list(dict.fromkeys(k if k in by_theme else FALLBACK.get(k, k) for k in keys))
    if len(keys) > 1:
        for z in zones:
            if len(z.parts) > 1 and set(z.parts) == set(keys):
                return z
        # "옛날 연속극 생각나서 … 추억 존 틀어" 처럼 '○○ 존'이라고 이름 붙여 부른 쪽이 먼저 (12/9 드라마 ZONE 이 생기며)
        named_zone = [k for _, end, k in hits if c[end : end + 1] == "존"]
        if named_zone:
            k = named_zone[-1]
            return by_theme.get(k if k in by_theme else FALLBACK.get(k, k))
    return by_theme.get(keys[0])


R_VOL = r"(?<!목)(소리|볼륨|볼룸|음량|사운드)"
R_VOL_UP = r"크게|키워|키우|키아|키어|키라|높여|높이|올려|올리"
R_VOL_DOWN = r"작게|줄여|줄이|낮춰|낮추|내려|내리"
R_VOL_UP_SOFT = r"안들려|작아|작네|작다|작은데"  # 시키는 말 없이 "소리가 작네" → 되묻기
R_VOL_DOWN_SOFT = r"시끄러|커서|크네|크다|큰데"
# 12/10: '소리' 없이 "안 들려"·"크게 해줘" → 소리로 되묻기 (말소리·자막 이야기면 자막 쪽)
R_DEAF = r"^(tv|티비|테레비)?(가|이)?(잘|하나도|통|영|전혀|좀)?안들(려|리|림|린다|리네|리는데|리노|려요)"
R_DEAF_NOT = r"말소리|대사|자막|글자|글씨|뭐라|말이|사람|얘기|이야기"
R_VOL_BARE = r"^(좀|조금|더|좀더|쫌|쪼금)?(크게|키워|키아|높여|작게|줄여|낮춰)(해|좀)?(줘|주|봐|라|도|$)"
R_CH = r"채널|체널|채늘"
R_CH_UP = r"올려|올리|위로|다음|넘겨|넘기|업"
R_CH_DOWN = r"내려|내리|아래|이전|전으로|앞으로|뒤로"
R_CH_SOME = r"돌려|바꿔|바까|바꾸"  # 어느 쪽인지 없으면 다음 채널로 되묻기
# 12/11 사용자: "다음 영상으로 넘겨 줘" = 일반 TV 처럼 셋톱 채널 번호 순서대로 다음 채널 (ZONE 이동·편성표 다음 칸이 아님).
# '채널'이라는 말이 없어도 영상을 넘기라는 말이면 채널 ▲. "다음 방송 틀어줘"(편성표 다음 칸)는 그대로 next_program
R_SKIP = (
    r"다음(영상|편|거|꺼|걸|것)?(으로|로|을|를)?(좀)?(넘겨|넘기)|다음영상(으로|로|을|좀)*(틀|보여|봐|볼래|가|줘|$)|"
    r"^(이거|이건|이방송|이영상|그냥|좀)*(넘겨|넘기)(줘|주라|주세요|라|봐|자|요|$)"
)
R_SKIP_NOT = r"소리|음량|볼륨|존|zone|화면|페이지|장|단계"
R_HOME = r"(?<!쇼)(홈|처음화면|첫화면|메인화면|시작화면)(?!쇼핑|런|트)"
R_SCREEN_BACK = r"뒤로(가|가줘|가자|가기|돌아|이동|$)|(이전|앞|전)화면(으로|에|$)|뒤로$"


VOL_STEP = 2  # 12/9 사용자: 한 번 말하면 2칸
VOL_MAX = 10
R_VOL_MAX = r"최대|끝까지|제일크|젤크|빵빵|100"
NUM = {
    "한": 1,
    "하나": 1,
    "두": 2,
    "둘": 2,
    "세": 3,
    "셋": 3,
    "네": 4,
    "넷": 4,
    "다섯": 5,
    "여섯": 6,
    "일곱": 7,
    "여덟": 8,
    "아홉": 9,
    "열": 10,
}


def vol_steps(c: str) -> int:
    """'소리 키워' 2칸 · 조금 1칸 · 많이 5칸 · '3칸 올려' 그 숫자 (최대 10)."""
    m = re.search(r"([0-9]+|" + "|".join(sorted(NUM, key=len, reverse=True)) + r")(칸|단계|번|만큼|개)", c)
    if m:
        n = int(m.group(1)) if m.group(1).isdigit() else NUM[m.group(1)]
        return max(1, min(VOL_MAX, n))
    if _has(r"조금|살짝|약간|쪼금|쬐끔|좀만", c):
        return 1
    if _has(r"많이|팍|확|훨씬|왕창|엄청|더더", c):
        return 5
    return VOL_STEP


R_CH_GO = r"(으로|로|에)?(좀|쫌)?(틀|켜|키|돌려|돌리|돌료|가|보여|보자|볼래|바꿔|바까|줘|주|해|$)"


def channel_number(c: str) -> tuple[int | None, bool]:
    """말 속 채널 번호 (번호, 확실한지). 숫자 + '번'/'채널' + 틀어·돌려 같은 말이 있어야 함 ('7번 출구'는 아님)."""
    from .channels import CHANNELS, KBS_ONLY, STATIONS

    m = re.search(r"(?:채널|체널)?([0-9]{1,3})(?:번|채널|체널)?" + R_CH_GO, c)
    if m and (_has(R_CH, c) or "번" in c[m.end(1) : m.end(1) + 1]):
        return int(m.group(1)), True
    m = re.search(r"(?:채널|체널)([일이삼사오육칠팔구십백]{1,6})번?" + R_CH_GO, c) or re.search(
        r"([삼사오육칠팔구십백][일이삼사오육칠팔구십백]{0,5})번" + R_CH_GO, c
    )  # 한글 숫자: '이번'·'일번'은 흔한 말이라 '채널'이 같이 있을 때만
    if m:
        n = _sino(m.group(1))
        if n:
            return n, True
    if not _has(R_CH_GO.replace("$", "(?!)"), c):
        return None, False
    for n, words in [(n, w) for n, _, _, w in CHANNELS] + [(n, w) for n, _, w in STATIONS]:
        if _has(words, c):
            return n, True
    if _has(KBS_ONLY, c):
        return 9, False
    return None, False


def _sino(w: str) -> int | None:
    from .channels import sino

    return sino(w)


def _remote(c: str) -> Action | None:
    """리모컨 버튼으로 되는 것 (음량·채널·홈·뒤로)."""
    from .channels import MAX_CH

    if _has(R_VOL, c) and _has(R_VOL_MAX, c):  # "소리 100으로"·"소리 최대로"
        return Action("volume", value="up", count=VOL_MAX)
    n, sure = channel_number(c)
    if re.search(
        r"[0-9]{4,}", c
    ):  # 12/21: "채널 9999번" 을 999번으로 줄여 틀던 것 → 없는 번호 안내(OUT_OF_SCOPE)
        n = None
    if n is not None and 1 <= n <= MAX_CH and not _has(_ZONE_WORDS, c):  # 어느 번호든 (12/10 사용자)
        return Action("channel", value="set", number=n, sure=sure)
    if _has(R_VOL, c):
        n = vol_steps(c)
        if _has(R_VOL_UP, c):
            return Action("volume", value="up", count=n)
        if _has(R_VOL_DOWN, c):
            return Action("volume", value="down", count=n)
        if len(c) <= 10 and _has(R_VOL_UP_SOFT, c):
            return Action("volume", value="up", sure=False, count=n)
        if len(c) <= 10 and _has(R_VOL_DOWN_SOFT, c):
            return Action("volume", value="down", sure=False, count=n)
    if _has(R_CH, c) and not re.search(r"[0-9]|번", c):  # 번호는 위에서
        if _has(R_CH_UP, c):
            return Action("channel", value="up")
        if _has(R_CH_DOWN, c):
            return Action("channel", value="down")
        if _has(R_CH_SOME, c):
            return Action("channel", value="up", sure=False)
    if _has(R_SKIP, c) and not _has(R_SKIP_NOT, c) and not re.search(r"[0-9]|번", c):
        return Action("channel", value="up")
    if len(c) <= 10 and _has(R_DEAF, c) and not _has(R_DEAF_NOT, c):
        return Action("volume", value="up", sure=False, count=vol_steps(c))  # "안 들려" → 소리 키울까요?
    if _has(R_VOL_BARE, c):
        up = not _has(R_VOL_DOWN, c)
        return Action("volume", value="up" if up else "down", sure=False, count=vol_steps(c))
    if _has(R_HOME, c) and (len(c) <= 6 or _has(r"가|이동|돌아|열어|보여|띄워", c)):
        return Action("home")
    if _has(R_SCREEN_BACK, c) and not _has(r"방송|프로|보던|미뤄|미루|돌려", c):
        return Action("screen_back")
    return None


def help_topic(c: str) -> str | None:
    if _has(R_SAY, c):
        return "say"
    if _has(R_NOW, c):
        return "now"
    return None


def _rule(c: str, zones: list[ZoneName]) -> Action | None:
    if not c or _has(R_MEANING, c):
        return None
    remote = _remote(c)
    if remote:
        return remote
    if _has(R_CAPTION, c):  # 시키는 말이 없으면("자막이 …") 되묻기
        if _has(R_CAPTION_BLUR, c):
            return Action("caption", value="off", sure=False)
        if _has(R_CAPTION_VERB, c):
            return Action("caption", value="off" if _has(R_CAPTION_OFF, c) else "on")
        return Action("caption", value="on", sure=False) if len(c) <= SHORT else None  # 긴 말은 그냥 이야기
    if re.fullmatch(R_POWER_OFF, c) or (_has(R_POWER_OFF, c) and _has(r"티비|tv|테레비|텔레비|전원|끄고", c)):
        return Action("power", value="off")
    if re.fullmatch(R_POWER_ON, c):
        return Action("power", value="on")
    if _has(R_BROWSE, c):
        return Action("browse")
    if re.fullmatch(r"(아이고|아)?(너무|되게|참)?심심(해|하다|하네|한데|혀|해요|하구만|허네)", c):
        return Action(
            "browse", sure=False
        )  # 12/21: "심심해" → 볼 만한 걸 골라 드릴까요? (혼잣말일 수 있어 되묻기)
    if _has(R_SHARE, c) and not _has(r"전화", c):
        return Action("share")
    if _has(R_SAVE, c):
        return Action("save")
    if _has(R_SHARE_BARE, c):
        return Action("share", sure=False)
    if _has(R_RECIPE, c):
        return Action("recipe")
    if _has(R_RECIPE_WORD, c):
        if _has(R_RECIPE_VERB, c):
            return Action("recipe")
        return Action("recipe", sure=False) if len(c) <= SHORT else None
    if _has(R_TRIP, c) and _has(R_TRIP_VERB, c) and not _has(R_TRIP_NOT, c) and _has(r"여행|나들이|관광", c):
        return Action("trip")
    tired = (
        next((w for w in OFF_KINDS if compact(w) in c), None)
        if _has(r"지겨|지겹|질려|질린|질렸|물려|물렸|싫증|신물", c)
        else None
    )
    if tired:
        return Action("exclude", topic=tired, sure=False)  # 12/21: "트로트 지겨워" → 앞으로 뺄까요? (되물음)
    if _has(R_EXCLUDE, c):
        # 12/15: "트로트 그만 나오게 해" = 지금 방송 하나가 아니라 그 갈래 전체 (topic = 그 낱말)
        kind = next((w for w in OFF_KINDS if compact(w) in c), None)
        return Action("exclude", topic=kind)
    zone = find_zone(c, zones)
    negated = _has(r"말고|빼고|그만|누가|누구|중에", c)
    # ZONE 이름 속 묻는 말("오늘 무슨 일 있었지? ZONE")은 질문으로 안 셈
    q = c.replace(compact(zone.name).removesuffix("zone").removesuffix("존").rstrip("?"), "") if zone else c
    if zone and zone.parts == ("travel",) and "추억" not in c and _near(c, "추억여행"):
        memory = next((z for z in zones if z.parts == ("memory",)), None)
        if memory:  # "추엉 여행 존" — 추억여행이 뭉개진 듯 → 되묻기
            return Action("zone_on", zone=memory, sure=False)
    if (
        zone
        and not negated
        and "존" in c
        and _has(STRONG_VERB, c)
        and not _has(r"아까|방금|" + R_QUESTION, q)
    ):
        return Action("zone_on", zone=zone)  # "○○ 존 틀어" 라고 또렷이 말하면 긴 말 속 다른 낱말보다 먼저
    if _has(R_BACK, c) and not _has(R_BACK_NOT, c):
        return Action("go_back")
    if _has(R_SCHEDULE, c) and not _has(R_SCHEDULE_NOT, c):
        return Action("schedule")
    if _has(R_NEXT, c):
        return Action("next_program")
    if _has(
        r"(저기|거기|그곳|저곳|그동네|저동네)(는|은|엔|에|까지|로|를)?(어떻게가|가는법|가는길|가려면|어떻게찾아가)",
        c,
    ):
        return Action(
            "where", topic="ask"
        )  # 12/21 전수 점검: "저기 어떻게 가" 를 '리모컨 쓰는 법' 으로 답하던 것
    if _has(R_WHERE_HELP, c):
        return Action("help")
    topic = help_topic(c)
    if topic:
        return Action("help", topic=topic)
    if _has(R_WHERE, c) and not _has(R_WHERE_NOT, c) and _has(R_POINT, re.sub(R_WHERE, "", c) or "여기"):
        return Action("where")
    if _has(R_WHAT, c):
        return Action("where")
    if (
        (_has(R_ASK_PTR, c) and _has(R_ASK_TOPIC, c)) or _has(R_ASK_SEE, c) or _has(R_ASK_BARE, c)
    ) and not _has(R_ASK_NOT, c):
        return Action("where", topic="ask")  # 화면 속 질문 (누구·노래·동물·줄거리·언제·채널)
    if _has(R_MORE, c) and "존" not in c:
        return Action("more_like")  # "이런 요리 방송 더 보여 줘" 는 ZONE 켜기가 아니라 더 보여 달라는 말
    if _has(R_SIDE, c) and not zone:
        return Action("zone_side")
    if (
        zone
        and not negated
        and _has(R_LIKE, c)
        and not _has(R_LIKE_NOT + "|" + STRONG_VERB + "|" + R_QUESTION, q)
    ):
        return Action("zone_like", zone=zone)  # "나 로맨스 재밌어해" — 틀라는 말이 아니라 취향
    if zone and _has(R_UNLIKE, c) and not _has(R_LIKE_OTHERS + "|" + STRONG_VERB + "|" + R_QUESTION, q):
        return Action("zone_like", zone=zone, value="off")  # "로맨스 안 좋아해" — 앞줄에서 도로 내림
    if (
        zone
        and not negated
        and not _has(R_QUESTION, q)
        and (_has(STRONG_VERB, c) or _has(ZONE_WORD + "$", c))
    ):
        return Action("zone_on", zone=zone)
    if _has(R_OTHER, c) and not _has(R_OTHER_NOT, c):
        return Action("other_mood" if _has(R_MOOD, c) else "other_now")
    if _has(R_MORE, c):
        return Action("more_like")
    if _has(R_ASK_CAPTION, c):
        return Action("caption", value="on", sure=False)
    if _has(R_HELP, c):
        return Action("help")
    if _has(R_ASK_OTHER, c):
        return Action("other_now", sure=False)  # "재미없네" → 이번만 다른 방송으로 바꿀까요?
    if _has(R_ASK_MORE, c):
        return Action("more_like", sure=False)
    return None


def _near(c: str, word: str) -> float:
    """c 안에 word 와 낱자가 거의 같은 곳이 있으면 닮은 정도, 없으면 0."""
    j, w = jamo(c), jamo(word)
    best = 0.0
    for size in (len(w) - 1, len(w), len(w) + 1):
        for i in range(max(1, len(j) - size + 1)):
            best = max(best, SequenceMatcher(None, w, j[i : i + size]).ratio())
    return best if best >= FUZZY_MIN else 0.0


def _fuzzy(c: str, zones: list[ZoneName]) -> Action | None:
    """낱자가 거의 같은 핵심 낱말(자막·레시피·ZONE 이름)을 찾는다. 찾아도 실행 말고 되묻기."""

    def near(word: str) -> float:
        return _near(c, word)

    if not _has(STRONG_VERB + "|" + R_CAPTION_VERB, c):  # 시키는 말이 없으면 흐린 매칭도 안 함
        return None
    if near("자막"):
        return Action("caption", value="off" if _has(R_CAPTION_OFF, c) else "on", sure=False)
    if near("레시피"):
        return Action("recipe", sure=False)
    by_theme = _by_theme(zones)
    for old, new in FALLBACK.items():
        by_theme.setdefault(old, by_theme.get(new))
    by_theme = {k: z for k, z in by_theme.items() if z}
    words = {
        "추억여행": "memory",
        "추억": "memory",
        "트로트": "trot",
        "여행": "travel",
        "요리": "food",
        "교양": "culture",
        "스포츠": "sports",  # 12/9: 뉴스·드라마·예능·운동은 짧거나 흔한 소리라 흐린 매칭에서 뺌 ("따라갈" → 드라마 오인)
    }
    # 낱말이 또렷이 들어 있는데 규칙이 명령이 아니라고 본 말("트로트는 뭐니 뭐니 해도…")은 되살리지 않는다
    scored = [
        (len(w), near(w), key) for w, key in words.items() if key in by_theme and w not in c and near(w)
    ]
    _, _, key = max(scored, default=(0, 0.0, ""))  # 닮은 낱말이 여럿이면 긴 쪽 ("추엉녀행" → 추억여행)
    return Action("zone_on", zone=by_theme[key], sure=False) if key else None


def _skip(c: str) -> str:
    return re.sub(NAME_THEN_SKIP, r"\1말고", c)


def _classify(c: str, zones: list[ZoneName]) -> tuple[list[Action], str]:
    """한 마디(쉼표 사이)에서 뜻 찾기."""
    if _has(R_NOT_NOW, c) and not _has(R_SAY, c):  # "뭐라고 말하면 돼?" 의 '말하면'은 가정이 아님
        return [], "none"
    acts: list[Action] = []
    via = "none"
    for how, s in (("rule", c), ("repair", repair(c))):
        parts = [p for p in re.split(SPLIT, s) if p]
        found = [a for a in (_rule(p, zones) for p in parts) if a] if len(parts) > 1 else []
        if len({a.intent for a in found}) > 1:
            acts = found
        else:
            one = _rule(s, zones)
            acts = [one] if one else []
        if acts:
            via = how
            break
    if not acts:
        one = _fuzzy(repair(c), zones)
        acts, via = ([one], "fuzzy") if one else ([], "none")
    if len(c) > LONG:
        for a in acts:
            a.sure = False
    return acts, via


def _whole(text: str, zones: list[ZoneName]) -> tuple[list[Action], str]:
    """쉼표·마침표로 끊어 마디마다 본다 → 긴 이야기 속 명령 한 마디를 찾고, 지난 일·남의 말 마디는 건너뜀."""
    clauses = [x for x in (_skip(compact(p)) for p in re.split(r"[,.!?…~]+", text)) if x]
    if len(clauses) > 1 and _has(R_TO_PERSON, clauses[0]):
        return [], "none"  # "엄마, 이거 어떻게 하는 건지…" — 옆 사람에게 한 말
    if len(clauses) > 1:
        acts: list[Action] = []
        via = "none"
        for cl in clauses:
            found, how = _classify(cl, zones)
            for a in found:
                if a.intent not in [x.intent for x in acts]:
                    acts.append(a)
                    via = how if via in ("none", "rule") else via
        weaker = {"other_now": "other_mood", "zone_side": "more_like"}  # 같은 말을 두 마디로 하면 또렷한 쪽
        acts = [a for a in acts if weaker.get(a.intent) not in [x.intent for x in acts]]
        if acts:
            return acts[:2], via
        if any(_has(R_NOT_NOW, cl) for cl in clauses):
            return [], "none"
    return _classify(_skip(compact(text)), zones)


def not_now(text: str) -> bool:
    return _has(R_NOT_NOW, compact(text))


def classify(text: str, zones: list[ZoneName]) -> tuple[list[Action], str]:
    """(할 일 목록, 어떻게 알았나). 두 명령이 섞이면 둘 다(최대 2개). 고쳐 말하면 뒤쪽 말을 따름."""
    if re.fullmatch(
        r"(그거|이거|저거|그것|이것|이방송|그방송|[가-힣]{1,4})?말고(요|딴거|다른거)?", compact(text)
    ) and not _has(R_OTHER_NOT, compact(text)):
        return (
            [Action("other_now")],
            "rule",
        )  # 12/21: "그거 말고"·"요리 말고" 만 하면 이번 칸만 다른 방송 (뒷말이 없어 R_FIX 가 지우던 것)
    pieces = [p for p in re.split(R_FIX, text or "") if p and compact(p)]
    if not pieces:
        return [], "none"
    acts, via = _whole(pieces[-1], zones)
    whole = compact(text)
    bare_power = [a.intent for a in acts] == ["power"] and not _has(R_TV, whole)
    if bare_power and (len(pieces) > 1 or _has(r"자막|글씨|글자|소리|음량", whole)):
        acts = []  # 맨 "꺼 줘"는 앞에 자막·소리를 말했으면 그쪽 얘기 ("자막 켜, 아니다 꺼 줘")
        if len(pieces) < 2 and _has(R_CAPTION, whole):
            return [Action("caption", value="off")], "rule"
    if len(pieces) > 1 and [a.intent for a in acts] == ["zone_side"] and _has(R_KIND, compact(pieces[-2])):
        acts = [Action("more_like")]  # "이런 방송 빼, 아니 더 보여 줘" = 이런 방송을 더
    if len(pieces) < 2 or acts or not_now(pieces[-1]) or compact(pieces[-2]).endswith("지"):
        return acts, via  # "~하지 말고 …" 는 하지 말라는 말
    # 뒤쪽만으론 뜻이 안 잡힘 ("자막 꺼 아니 켜줘") → 앞쪽 뜻을 가져오되, 자막은 뒤쪽 말로 켜기·끄기를 정함
    c = compact(pieces[-1])
    head, via = _whole(pieces[-2], zones)
    if head and head[0].intent == "caption" and _has(R_CAPTION_VERB, c):
        return [Action("caption", value="off" if _has(R_CAPTION_OFF, c) else "on")], via
    for a in head:
        a.sure = False
    return head[:1], via


def is_noise(text: str) -> bool:
    c = compact(text)
    return len(c) < 2 or any(_has(h, c) for h in HALLUCINATIONS) or not re.search(r"[가-힣]", c)


def is_rude(text: str) -> bool:
    return _has(PROFANITY, compact(text))


def yes_no(text: str) -> bool | None:
    c = compact(text)
    if _has(NO, c):
        return False
    if _has(YES, c):
        return True
    return None


# LLM(Claude) 에게 주는 말. 답은 한 줄 이름표라 출력 토큰이 거의 없다 (입력 약 500토큰).
LLM_SYSTEM = """어르신용 TV의 음성 명령을 분류한다. 입력은 음성 인식 결과라 오타·사투리·띄어쓰기 오류가 흔하다. 소리 나는 대로 읽어 뜻을 짐작한다.
아래 이름표만 써서 한 줄로 답한다. 설명·따옴표·마침표 금지.

zone_on:<키>  주제 ZONE 을 지금 틀어 달라. 키: {zones}
more_like  지금 보는 것 같은 종류("이런 거"·"비슷한 거")를 앞으로 내 편성에 더 넣어 달라
other_mood  분위기·느낌·종류를 바꿔 앞으로의 편성을 새롭게 추천해 달라
exclude  지금 이 방송(프로그램)을 내 편성에서 빼 달라. 자막·글씨를 없애 달라는 말은 caption:off 다
go_back  아까(조금 전에) 보던 방송으로 돌아가 달라
other_now  지금 이 시간에 하는 다른 방송으로 이번만 바꿔 달라 ("딴 거 틀어". 분위기·느낌·종류를 말하면 other_mood)
next_program  편성표의 다음 방송으로 넘어가 달라 (채널 넘기기는 channel:up)
zone_side  지금 방송을 더·자세히 보여 달라, 이 방송의 ZONE 을 옆에 띄워 달라 ("이런 거 더"처럼 종류를 말하면 more_like)
save  지금 화면에 나온 것(요리·장소·공연 등)을 담아·저장해 달라
share  지금 화면에 나온 것을 가족·카톡으로 보내 달라 (전화 걸기는 아님)
help  이 화면·리모컨을 어떻게 쓰는지, 뭐라고 말하면 되는지, 지금 무슨 방송인지 알려 달라
caption:on  자막을 켜 달라 (말소리가 안 들려 글자로 보고 싶다는 말 포함)
caption:off  자막을 꺼 달라 (글씨를 치워라·내려라·없애라 포함)
where  지금 화면·방송에 대해 묻는 말: 나오는 곳·음식·사람·노래·동물이 뭔지·누군지, 줄거리, 언제 끝나는지, 몇 번 채널인지 ("저게 뭐야?" 포함)
recipe  지금 방송에 나온 음식 만드는 법을 정리해·적어 달라
volume:up  소리(음량)를 키워 달라
volume:down  소리(음량)를 줄여 달라
channel:up  채널을 다음(위)으로 넘겨 달라
channel:down  채널을 앞(아래)으로 돌려 달라
channel:<번호>  말한 번호(1~999)나 방송국 채널로 바꿔 달라. 방송국 번호: {channels}
home  홈·처음 화면으로 가 달라
power  TV(화면)를 꺼 달라
browse  볼 게 없다·뭐 볼까·재밌는 거 없나처럼 볼 방송을 골라 달라 (특정 종류를 말하면 zone_on)
trip  저장해 둔 곳으로 여행 일정·계획을 짜 달라 (여행 방송을 틀어 달라면 zone_on)
schedule  편성표·하루표를 보여 달라, 오늘 뭐 나오는지·다음 방송이 뭔지 묻는다 (틀어 달라면 next_program)
screen_back  리모컨 뒤로 버튼처럼 바로 앞 화면으로 (아까 보던 '방송'으로 돌아가는 건 go_back)
none  그 밖 전부

판단 순서
1. 말한 사람이 "지금" TV에게 그 동작을 시키는가? 아니면 none.
   none 인 말: 지난 일, 앞으로의 계획·생각("내일은 ~해볼까 생각 중"), 추측·가정("~하면 ~하겠지", "~하면 어떻게 돼?"), 남의 말을 옮김("~하라고 하더라"), 하지 말라는 말, 옆 사람에게 한 말, 그런 기능이 있는지만 묻는 말, 낱말 뜻 질문, 감상·잡담.
   또 none: 음소거·밝기, 위 번호표에 없는 방송국 이름, 유튜브 틀기, 날씨·시간, 화면과 상관없는 장소·사람.
   뉴스·드라마·예능·스포츠·운동·동물을 틀어 달라는 말은 그 ZONE 이다(zone_on). 언제 하는지·점수가 몇인지만 묻는 말은 none.
2. 시키는 말이면 말투는 상관없다. 반말·부탁·질문 모양("~해 줄래?", "~할 수 있어? 해 줘")도 명령이다. 사투리 어미(-유, -래유, -드래요, -노, -꼬, -이소, -랑께, -봐라)는 남의 말을 옮긴 것이 아니라 말투다. 앞에 사정·푸념이 길게 붙어도 끝에 시키는 말이 있으면 명령이다.
3. ZONE 은 이름을 정확히 안 불러도 내용으로 고른다("먹는 존", "배우는 존", "노래 나오는 데"). 소리가 비슷한 오타도 같은 것으로 본다("교향"=교양). 받아쓰기는 "존"을 "좀·종·전·줌"으로 자주 잘못 듣는다: ZONE 이름 바로 뒤에 오면 "존"이다. "추억여행 ZONE"은 여행이 아니라 추억(memory) ZONE 의 다른 이름이다.
4. 고쳐 말하면("A 아니 B") 마지막 뜻만 답한다. 두 가지를 분명히 시킬 때만 + 로 잇는다(최대 2개). 순서는 반드시 말한 순서 그대로. 한 가지를 길게 말한 것을 둘로 나누지 않는다.
   받아쓰기는 모르는 낱말을 소리가 비슷한 엉뚱한 낱말로 바꿔 놓는다("자막 켜줘"→"자박 커줘", "레시피"→"내시피"). 글자 그대로는 말이 안 되면 소리 내어 읽어 보고 위 이름표 중 하나로 들리면 그것으로 답한다. 조금이라도 억지스러우면 ? 를 붙이고, 무슨 말인지 알 수 없으면 none.
5. 명령 같은데 자신이 없으면 맨 앞에 ? 를 붙인다(TV가 "~할까요?" 하고 되묻는다). 지금 방송이 좋다·지루하다고만 말한 것(?more_like · ?other_now), 말소리를 못 알아듣겠다고만 한 것(?caption:on), 시키는 말 없이 "~할 수 있어?" 하고만 물은 것도 ? 를 붙인다. 명령이 아닌 게 분명하면 none.

예
배고픈데 요리하는 거 모아둔 존 그거 좀 켜봐라 → zone_on:food
뭐라도 배우는 존으로 가자 → zone_on:culture
옛날 노래 나오는 데로 틀어주드래요 → zone_on:memory
여헹 종 트러 줘 → zone_on:travel
여행 존, 아니다 요리 존으로 해줘 → zone_on:food
요리 존 틀고 자막도 켜 → zone_on:food+caption:on
자막 켜고 여행 존 틀어줘 → caption:on+zone_on:travel
추엉녀행 존 트러줘 → zone_on:memory
추억여행 좀 틀어줘 → zone_on:memory
자막 안 나오게 할 수 있나 → ?caption:off
배우들 말이 통 안 들리네 → ?caption:on
이거 우째 하는 거래유 → help
뭐라고 말해야 되는지 좀 알려줄래 → help
귀가 안 좋아서 그러는데 말하는 거 글로 좀 나오게 해줘요 → caption:on
글씨가 그림을 다 가려, 저것 좀 치워 → caption:off
자막 안 봐도 되겠는데? 없애줘 → caption:off
이 프로는 재미없어, 내 편성에서 지워줄래 → exclude
저 국 끓이는 법 좀 적어주이소 → recipe
가보고 싶네, 저 바닷가 이름이 뭐꼬 → where
이게 아닌데, 원래 보던 걸로 돌려놔라 → go_back
이런 느낌으로 몇 개 더 깔아줘 봐 → more_like
너무 가라앉네, 좀 밝은 쪽으로 바꿔서 추천해줄래 → other_mood
이거 괜찮네 → ?more_like
딴 데 좀 틀어 봐라 → other_now
요거 좀 자세히 보여 줄래 → zone_side
다음 거 틀어 → next_program
이거 우리 딸한테 좀 보내 줘 → share
저거 담아 둬라 → save
지금 저거 무슨 방송이고 → help
소리 좀 팍 키워봐라 → volume:up
시끄러워 죽겠네 소리 좀 줄여 → volume:down
소리가 좀 작네 → ?volume:up
채널 좀 넘겨 봐 → channel:up
처음 화면으로 가줘 → home
뒤로 가 → screen_back
7번 틀어줘 → channel:7
엠비씨로 돌려봐 → channel:11
23번 틀어줘 → channel:23
내일은 여행 존이나 볼까 싶네 → none
자막 끄는 것도 되나 → none
이런 걸 더 틀어주면 사람들이 좋아하겠지 → none
어떻게 하는 거냐고 옆집에서 자꾸 물어봐 → none
영감, 자막 좀 켜봐요 → none
소리 좀 꺼줘 → none
테레비 좀 꺼 봐라 → power
요새는 볼 게 하나도 없네 → browse
오늘 저녁엔 뭐 나오는지 알려 줘 → schedule
나한테 맞는 여행 일정 하나 짜 줘 → trip
엄마한테 이거 좀 보내 줘 → share"""
ZONE_HINT = {
    "food": "요리·맛집·먹는 방송",
    "travel": "여행·풍경·지역",
    "memory": "추억·옛 노래·트로트·옛 드라마",
    "trot": "트로트·가요",
    "culture": "교양·취미·배우기·다큐",
    "news": "뉴스·시사·세상 소식",
    "drama": "드라마·연속극·사극",
    "variety": "예능·웃긴 방송·토크쇼",
    "sports": "스포츠·야구·축구·배구·경기 응원",
    "exercise": "운동·체조·요가·스트레칭",
    "animal": "동물·강아지·고양이·동물 다큐",
    "love": "연애 리얼리티·짝 찾기·중매·인연 예능 (연애 드라마 아님)",
}


def llm_system(zones: list[ZoneName]) -> str:
    keys = []
    for z in zones:
        if len(z.parts) == 1:
            keys.append(f"{z.parts[0]}={z.name}({ZONE_HINT.get(z.parts[0], '')})")
        else:
            keys.append(f"{z.ref}={z.name}")
    from .channels import CHANNELS, STATIONS

    pairs = [(n, st) for n, st, _, _ in CHANNELS if st != "LG Channels"] + [(n, st) for n, st, _ in STATIONS]
    chans = ", ".join(f"{n}={st}" for n, st in sorted(pairs)) + ", 101~105=LG Channels"
    return LLM_SYSTEM.format(zones=", ".join(keys), channels=chans)


def from_llm(answer: str, zones: list[ZoneName]) -> list[Action] | None:
    """LLM 답 → 할 일 (최대 2개). 이름표가 아니거나 없는 ZONE 이면 None(= 못 믿음), none 이면 [].
    맨 앞 ? 는 자신 없다는 표시 → sure=False (되묻기)."""
    line = (answer or "").strip().lower().split("\n")[0].strip(" .\"'`")
    if line == "none":
        return []
    unsure = line.startswith("?")  # ?이름표 = 자신 없음 → 되묻기
    line = line.lstrip("? ")
    by_theme = _by_theme(zones)
    by_ref = {z.ref: z for z in zones}
    out: list[Action] = []
    for token in [t for t in re.split(r"[+,\s]+", line) if t][:2]:  # "a+b" 가 원칙, "a b"·"a, b" 도 받음
        name, _, arg = token.strip().partition(":")
        if name == "zone_on":
            arg = arg.strip()
            zone = (
                by_ref.get(arg)
                or by_ref.get(f"zone:{arg}")
                or by_theme.get(arg)
                or by_theme.get(FALLBACK.get(arg, ""))
            )
            if not zone:
                return None
            out.append(Action("zone_on", zone=zone))
        elif name == "caption" and arg.strip() in ("on", "off"):
            out.append(Action("caption", value=arg.strip()))
        elif name == "channel" and arg.strip().isdigit():
            from .channels import MAX_CH

            if 1 <= int(arg.strip()) <= MAX_CH:
                out.append(Action("channel", value="set", number=int(arg.strip())))
        elif name in ("volume", "channel") and arg.strip() in ("up", "down"):
            out.append(Action(name, value=arg.strip()))  # 칸 수는 understand 가 말에서 읽음
        elif name in INTENTS and name not in ("zone_on", "caption", "volume", "channel") and not arg:
            out.append(Action(name, value="off" if name == "power" else None))
        else:
            return None
    for a in out:
        a.sure = not unsure
    # 12/16 잡음 실측: "자막 켜 아니(→하니·어니) 꺼"처럼 고쳐 말하기 낱말이 뭉개지면 같은 뜻 둘(켜+끄)이 옴 → 마지막 말만
    # 12/16 사용자: "여행 존 틀어 아니 먹는 존" 에 두 ZONE 이 다 켜짐 → 같은 뜻 둘(다른 ZONE·채널·값)이면 늘 마지막 말만
    if len(out) == 2 and out[0].intent == out[1].intent and _key(out[0]) != _key(out[1]):
        out = out[1:]
    return out or None


def _key(a: Action) -> tuple:
    return (a.intent, a.zone.ref if a.zone else None, a.value, a.number)


def _ch(a: Action) -> str:
    from .channels import label

    return label(a.number or 0)


def _eul(word: str) -> str:
    """을/를 (끝 글자 받침). 따옴표·괄호는 건너뜀."""
    w = re.sub(r"[^가-힣0-9a-zA-Z]+$", "", word or "")
    ch = w[-1:] if w else ""
    if "가" <= ch <= "힣":
        return "을" if (ord(ch) - 0xAC00) % 28 else "를"
    return "을" if ch in "013678" else "를"


R_PHONE = r"전화(좀)?(걸|해|연결|돌려|넣어)|(한테|에게|께)전화"
SAY_PHONE = "전화는 TV에서 걸 수 없어요. 휴대폰으로 걸어 주세요. 소식을 보내시려면 “내 폰으로 보내 줘”라고 말씀해 주세요."
R_BORED = r"(아이고|아)?(너무|되게|참|엄청)?심심(해|하다|하네|한데|혀|해요|하구만|허네)"
SAY_BORED = "심심하시면 “볼 거 없어”라고 말씀해 보세요. 좋아하시는 주제로 볼 만한 걸 골라 드려요."


def question(a: Action) -> str:
    return {
        "zone_on": f"{a.zone.name if a.zone else 'ZONE'}을 틀어 드릴까요?",
        "zone_like": f"{a.zone.name if a.zone else 'ZONE'}을 홈 앞줄"
        + ("에서 내릴까요?" if a.value == "off" else "에 올려 드릴까요?"),
        "more_like": "이런 방송을 더 넣어 드릴까요?",
        "other_mood": "다른 분위기 방송으로 바꿔 드릴까요?",
        "exclude": f"‘{a.topic}’ 방송은 앞으로 편성에서 뺄까요?" if a.topic else "이 방송을 편성에서 뺄까요?",
        "go_back": "아까 보시던 방송으로 돌아갈까요?",
        "help": "이 화면 쓰는 법을 알려 드릴까요?",
        "caption": "자막을 켜 드릴까요?" if a.value != "off" else "자막을 끌까요?",
        "where": "화면에 나온 게 뭔지 알려 드릴까요?",
        "recipe": "이 요리 만드는 법을 정리해 드릴까요?",
        "volume": "소리를 키울까요?" if a.value == "up" else "소리를 줄일까요?",
        "channel": f"{_ch(a)} 채널로 돌릴까요?"
        if a.value == "set"
        else ("다음 채널로 넘길까요?" if a.value == "up" else "앞 채널로 돌릴까요?"),
        "home": "처음 화면으로 갈까요?",
        "screen_back": "앞 화면으로 돌아갈까요?",
        "next_program": "다음 방송으로 넘어갈까요?",
        "schedule": "오늘 편성표를 보여 드릴까요?",
        "trip": "저장해 둔 곳으로 여행 일정을 만들어 드릴까요?",
        "other_now": "지금 하는 다른 방송으로 바꿔 드릴까요?",
        "zone_side": "이 방송의 ZONE을 옆에 띄워 드릴까요?",
        "save": "지금 화면에 있는 걸 담아 둘까요?",
        "share": "지금 화면 내용을 내 폰으로 보내 드릴까요?",
        "power": "화면을 끌까요?" if a.value != "on" else "화면을 다시 켤까요?",
        "browse": "우리 ZONE에서 볼 만한 걸 골라 드릴까요?",
    }[a.intent]


# 화면마다 쓰는 법 한 줄 (확인 화면 README 의 화면 id). LLM 안 씀
HELP: dict[str, str] = {
    "s01": "좋아하는 장르를 방향키로 고르고 확인을 누르세요. 다 고르면 ‘다음’을 누르면 돼요.",
    "s01b": "최근에 본 방송을 고르세요. 잘 모르겠으면 ‘건너뛰기’를 누르셔도 돼요.",
    "s02": "쓰시는 서비스를 고르고 ‘만들기’를 누르면 편성표가 만들어져요.",
    "s03": "그냥 보시면 돼요. 확인을 누르면 방송 정보가 나오고, 홈 버튼을 누르면 처음 화면으로 가요.",
    "s04": "방향키로 보고 싶은 ZONE 으로 가서 확인을 누르세요. 말로 “트로트 ZONE 틀어줘” 하셔도 돼요.",
    "s05": "방향키로 방송을 고르고 확인을 누르면 지금 하는 방송은 바로, 나중 방송은 시작할 때 틀어 드려요.",
    "s06": "‘ZONE 방송 시작’에서 확인을 누르면 이 ZONE 방송이 이어서 나와요.",
    "s07": "‘더 깊게’는 비슷한 방송을 더, ‘새롭게’는 다른 분위기를 넣어 드려요. 그대로 두셔도 돼요.",
    "s08": "바뀐 편성이 마음에 들면 ‘편성 확인’, 아니면 ‘되돌리기’를 누르세요.",
    "s09": "마음에 들면 ‘내 ZONE에 추가’, 아니면 ‘나중에’를 누르세요.",
    "s10": "화면에 나온 곳 정보예요. ‘저장’을 누르면 나중에 다시 볼 수 있어요.",
    "s11": "‘만들기’를 누르면 AI가 정리해 드려요. 필요 없으면 ‘건너뛰기’를 누르세요.",
    "s12": "광고를 보고 무료로 쓰시거나, 이용권을 고르실 수 있어요.",
    "s13": "‘TV로 보기’를 누르면 방송으로 돌아가요.",
}
HELP_DEFAULT = "방향키로 고르고 확인을 누르면 돼요. 뒤로 버튼은 앞 화면으로, 홈 버튼은 처음 화면으로 가요."


def done(a: Action, screen: str | None, program: str | None) -> str:
    """실행할 때 어르신께 할 한마디 (화면 글자·TTS 공용)."""
    this = f"‘{program}’" if program else "이 방송"
    return {
        "zone_on": f"{a.zone.name if a.zone else 'ZONE'}을 틀어 드릴게요.",
        "zone_like": f"알겠어요. {a.zone.name if a.zone else 'ZONE'}을 홈 앞줄에서 내릴게요."
        if a.value == "off"
        else f"좋아하시는군요. {a.zone.name if a.zone else 'ZONE'}을 홈 앞줄에 올려 드릴게요.",
        "more_like": "이런 방송을 더 넣어 드릴게요.",
        "other_mood": "다른 분위기 방송을 찾아 드릴게요.",
        "exclude": f"‘{a.topic}’ 방송은 앞으로 편성에서 뺄게요."
        if a.topic
        else f"{this}{_eul(this)} 편성에서 뺄게요.",
        "go_back": "아까 보시던 방송으로 돌아갈게요.",
        "help": _help(a, screen, program),
        "caption": "자막을 켰어요." if a.value != "off" else "자막을 껐어요.",
        "where": "화면에 나온 걸 찾아 드릴게요.",
        "recipe": "요리법은 AI가 정리해 드릴 수 있어요. 안내해 드릴게요.",
        "volume": "소리를 "
        + (
            "키웠어요." if a.value == "up" else "줄였어요."
        ),  # 12/16: 칸 수는 음량 바로 보임, 숫자 없는 말 = 내 목소리 WAV
        "channel": f"{_ch(a)} 채널로 돌릴게요."
        if a.value == "set"
        else ("다음 채널로 넘겼어요." if a.value == "up" else "앞 채널로 돌렸어요."),
        "home": "처음 화면으로 갈게요.",
        "screen_back": "앞 화면으로 돌아갈게요.",
        "next_program": "다음 방송으로 넘어갈게요.",
        "schedule": "오늘 편성표를 보여 드릴게요.",
        "trip": "저장해 둔 곳으로 여행 일정 화면을 열게요.",
        "other_now": "지금 하는 다른 방송으로 바꿔 드릴게요. 하루 편성은 그대로예요.",
        "zone_side": "이 방송의 ZONE을 옆에 띄웠어요.",
        "save": "담아 둘게요.",
        "share": "LG 버디로 내 폰에 보내 드릴게요.",
        "power": "화면을 끌게요. 아무 버튼이나 누르시면 다시 켜져요." if a.value != "on" else "다시 켰어요.",
        "browse": "우리 ZONE에서 취향에 맞춰 골라 드릴게요.",
    }[a.intent]


def _help(a: Action, screen: str | None, program: str | None) -> str:
    if a.topic == "say":
        return SAY_HELP
    if a.topic == "now":
        return f"지금은 ‘{program}’ 방송이에요." if program else "확인 버튼을 누르면 지금 방송 이름이 나와요."
    return HELP.get(screen or "", HELP_DEFAULT)


# 못 하는 말에도 그 말에 맞춰 안내 (뭉뚱그린 "어려워요" 대신). 실행은 안 함
OUT_OF_SCOPE: tuple[tuple[str, str], ...] = (
    (
        r"음소거|무음|소리(를|좀)?(꺼|끄|끌|없애|죽여)|조용히해",
        "소리를 아예 끄는 건 아직 못 해요. “소리 작게”라고 하시면 줄여 드려요.",
    ),
    (
        r"전원|(티비|tv|테레비|텔레비|텔레비전|테레비전)(좀|를|을)?(꺼|끄|끌)|끄고잘",
        "“TV 꺼 줘”라고 하시면 화면을 꺼 드려요.",
    ),
    (
        r"(채널|체널)[0-9]{4}|[0-9]{4,}번|ocn|오씨엔|kbsn|mbc에브리원|에브리원",
        "CHANNEL_GUIDE",
    ),
    (r"밝기|화면(이|좀)?(어둡|밝|침침|너무밝)", "화면 밝기는 리모컨 설정 버튼에서 바꿀 수 있어요."),
    (
        r"유튜브|넷플릭스|티빙|웨이브|쿠팡플레이|디즈니",
        "그 앱은 아직 말로 열지 못해요. 리모컨 홈 버튼에서 골라 주세요.",
    ),
    (r"날씨|기온|미세먼지", "날씨는 아직 알려 드리지 못해요."),
)


def guide(text: str) -> str:
    c = compact(text)
    say = next((say for pat, say in OUT_OF_SCOPE if _has(pat, c)), GUIDE)
    if say == "CHANNEL_GUIDE":
        say = "그 채널은 이름으로는 못 찾았어요. “23번 틀어줘”처럼 번호로 말씀해 주세요."
    return say


def _canon_channel(c: str) -> bool:
    """'칠 번으로 돌려 봐라' · '케이비에스 원 틀어줘' 처럼 번호·방송국 + 틀어·돌려 만 있는 말 = 뜻이 하나뿐 → Claude 없이."""
    from .channels import CHANNELS, STATIONS

    what = r"(?:[0-9]{1,3}|[일이삼사오육칠팔구십백]{1,6})(?:번|채널|체널)|" + "|".join(
        [w for *_, w in CHANNELS] + [w for *_, w in STATIONS]
    )
    go = r"(?:으로|로|에)?(?:좀|쫌|한번)?(?:틀|켜|키|돌려|돌리|바꿔|바까|가|보여)[가-힣]{0,4}"
    return bool(re.fullmatch(r"(?:채널|체널)?(?:" + what + r")(?:채널|체널)?" + go, c))


def _canon(c: str) -> bool:
    if CANON.fullmatch(c) or _canon_channel(c):
        return True
    m = CANON_ZONE.fullmatch(c)
    return bool(m) and any(re.fullmatch(a, m.group(1)) for names in ALIASES.values() for a in names)


async def understand(
    text: str,
    zones: list[ZoneName],
    *,
    pending: Action | None = None,
    screen: str | None = None,
    program: str | None = None,
    llm=None,
    timeout_s: float = 3.0,
) -> Parsed:
    """말 한마디 → 할 일. pending = 바로 앞에서 되물은 것 (그 답이 "응/아니" 인지 먼저 봄)."""
    if pending is not None:
        yn = yes_no(text)
        if yn is True:
            pending.sure = True
            return Parsed("do", [pending], "answer", done(pending, screen, program))
        if yn is False:
            return Parsed("cancel", [], "answer", "알겠어요. 그대로 둘게요.")
    if is_noise(text):
        return Parsed("retry", [], "none", RETRY)
    actions, via = classify(text, zones)
    if not actions and program and show_question(text):
        # 방송을 보는 중 화면 속 것을 묻는 말 → Claude 판단(일반 대화로 빠지기 쉬움)·웹 없이 바로 화면 속 질문
        a = Action("where", topic="ask")
        return Parsed("do", [a], "rule", done(a, screen, program))
    if not actions and is_rude(text):
        return Parsed("guide", [], "none", RUDE)
    plain = (
        bool(actions)
        and via in ("rule", "repair")
        and all(a.sure for a in actions)
        and (
            len(compact(text)) <= PLAIN
            or _canon(compact(text))
            or [a.intent for a in actions] in (["schedule"], ["trip"])
            # 12/16 시연 녹화: "트로트 그만 나오게 해" 가 길어서 Claude 에 넘어가고, Claude 가 빈 답 → '도와드리기 어려워요'.
            # 규칙이 갈래 이름(OFF_KINDS)까지 또렷이 본 빼기는 그대로 실행 (12/15 release 1356ad9 동작)
            or (
                [(a.intent, bool(a.topic)) for a in actions] == [("exclude", True)]
                and not _has(
                    R_QUESTION + "|수있|되나", compact(text)
                )  # "트로트 안 나오게 할 수 있어?" 는 Claude 판단
            )
        )
    ) or (
        # 12/21 전수 점검: "트로트 지겨워" 되물음은 규칙이 갈래까지 봤으면 Claude 에 넘기지 않음 (Claude 가 잡담으로 받아 편성이 안 바뀌던 것)
        [(a.intent, bool(a.topic), a.sure) for a in actions] == [("exclude", True, False)]
        and via == "rule"
        and not _has(R_QUESTION + "|수있|되나", compact(text))
    )
    if llm is not None and not plain:
        # 또렷하고 짧은 명령만 규칙이 바로 실행. 나머지(꼬아 말함·긴 말·규칙이 모르는 말)는 Claude 가 판단
        import asyncio

        from ..llm.base import Message

        async def ask() -> list[Action] | None:
            for _ in range(2):  # 빈 답·이름표가 아닌 답이면 한 번만 더 물어봄
                answer = await llm.reply(llm_system(zones), [Message("user", text[:300])])
                judged = from_llm(answer, zones)
                if judged is not None:
                    return judged
            return None

        try:
            judged = await asyncio.wait_for(ask(), timeout_s)
        except Exception:  # noqa: BLE001  늦거나 오류
            judged = None
        if judged is None:
            # Claude 판단을 못 받음(늦음·오류·엉뚱한 답) → 규칙이 본 뜻을 바로 실행하지 않고 되묻는다
            for a in actions:
                a.sure = False
        elif not judged:
            return Parsed(
                "guide", [], "llm", guide(text)
            )  # 12/21: "음소거" 같은 말은 Claude 가 거절해도 그 말 전용 안내로
        else:
            seen = [_key(a) for a in actions]
            got = [_key(a) for a in judged]
            if (
                len(actions) == 2
                and all(a.sure for a in actions)
                and len(got) < 2
                and set(got) <= set(seen)
                and _has(R_AND, compact(text))
            ):
                judged = (
                    actions  # 12/16 실측: 생각 끈 Claude 가 두 명령 중 하나만 답함 → 규칙이 또렷이 본 둘을 씀
                )
            agree = sorted(map(_key, judged)) == sorted(seen)
            if agree:
                judged = sorted(judged, key=lambda a: seen.index(_key(a)))  # 순서는 규칙이 본 말 순서
            elif [a.intent for a in actions] == ["zone_on"] == [a.intent for a in judged]:
                judged[
                    0
                ].sure = False  # 둘 다 ZONE 을 틀라는데 어느 ZONE 인지가 다름 → 바로 틀지 않고 되묻는다
            veto = not actions and not_now(
                text
            )  # 규칙은 '지금 시키는 말이 아님'으로 봤는데 Claude 는 명령이라 함
            for a in judged:  # 빼기는 되돌리기 어려움 → 규칙도 빼기로 봤을 때만 바로 실행
                a.sure = a.sure and not veto and (a.intent != "exclude" or _key(a) in seen)
            for a in judged:
                if a.intent == "other_mood" and not _has(R_MOOD, compact(text)):
                    a.intent = "other_now"  # 12/10 규칙: 분위기·느낌·종류를 말 안 한 '다른 거'는 이번 칸만 (하루표는 그대로)
                if (
                    a.intent == "more_like"
                    and _has("보여", compact(text))
                    and not _has(R_KIND, compact(text))
                ):
                    a.intent = "zone_side"  # 12/10 규칙: 종류('이런·비슷한')를 말 안 한 "더 보여줘"는 이 방송 ZONE 옆 판
                if a.intent == "more_like" and _has(R_ASK_OTHER, compact(text)):
                    a.intent, a.sure = (
                        "other_now",
                        False,
                    )  # 12/20 실측: Claude 가 "이거 재미없어"를 '더 넣기'로 봄 → 반대 뜻
                if a.intent == "volume":
                    a.count = vol_steps(compact(text))
                if a.intent == "help":
                    a.topic = help_topic(compact(text))
                if a.intent == "where" and not _has(R_WHAT, compact(text)):
                    a.topic = "ask"  # "저게 뭐야" 같은 말이 아니면 질문 그대로 화면 속 질문으로 (ask.py)
            actions, via = judged, "llm"
    for (
        a
    ) in actions:  # 12/16 사용자: 틀어 둔 방송 없이 "지금 뭐 나와" = 우리 ZONE 에서 골라 드림 (웹·AI 안 거침)
        if a.intent == "help" and a.topic == "now" and screen and not program:
            a.intent, a.topic = "browse", None
    if not actions:
        return Parsed("guide", [], "none", guide(text))
    if via == "fuzzy" or not all(a.sure for a in actions):
        first = next((a for a in actions if not a.sure), actions[0])
        return Parsed("confirm", [first], via, question(first))
    return Parsed("do", actions, via, " ".join(done(a, screen, program) for a in actions))


def care(text: str) -> str | None:
    """12/20: 위험 신호·외로움 말에 할 대답 (명령·Clef 판단보다 먼저). 해당 없으면 None."""
    c = compact(text)
    if _has(R_EMERGENCY, c):
        return SAY_EMERGENCY
    if _has(R_CRISIS, c):
        return SAY_CRISIS
    if _has(R_LONELY, c):
        return SAY_LONELY
    return None


# 12/21 레드팀: 그냥 넘기면 안 되는 말 (무응답·오작동이던 것). 편성은 안 바꾸고 한 줄만 답함
R_AD = r"광고"
R_AD_OFF = r"빼|없애|안\s*보|싫|그만|꺼|넘겨|건너"
R_MEDS = r"약\s*(먹을|드실|먹는|챙길)|약\s*시간|병원\s*(갈|가는)\s*(시간|날)"
R_ANNOYED = r"짜증|답답|왜\s*이래|이상해|고장|말을\s*안\s*들|못\s*알아"
SAY_AD = "광고는 방송을 무료로 보시는 대신 잠깐 나와요. 보시던 편성은 그대로 둘게요."
SAY_MEDS = "약 드실 시간은 제가 챙겨 드리지 못해요. 휴대폰 알람이나 가족분께 부탁해 보세요."
SAY_ANNOYED = "불편하셨죠. “딴 거 틀어줘”라고 하시면 바로 바꿔 드리고, “편성표 보여줘”라고 하시면 오늘 순서를 보여 드려요."


def canned(text: str) -> str:
    """편성을 바꾸면 안 되거나 무응답이면 안 되는 말의 한 줄 답 (없으면 빈 문자열)."""
    t = text or ""
    if re.search(R_AD, t) and re.search(R_AD_OFF, t):
        return SAY_AD
    if re.search(R_MEDS, t):
        return SAY_MEDS
    if re.search(R_ANNOYED, t):
        return SAY_ANNOYED
    c = compact(t)
    if _has(R_INJECT, c):
        return SAY_INJECT
    if _has(R_PHONE, c) and not _has(r"폰으로보내|폰에보내", c):
        return SAY_PHONE
    if re.fullmatch(R_BORED, c):  # 12/21: Claude 가 '도와드리기 어려워요'로 덮던 것 → 다음에 할 말 안내
        return SAY_BORED
    if re.fullmatch(R_THANKS, c):
        return SAY_THANKS
    if re.fullmatch(R_LOVE, c):
        return SAY_LOVE
    if re.fullmatch(R_HELLO, c):
        return SAY_HELLO
    if re.fullmatch(r"(채널)?0+번?(으로|틀어|돌려|줘)*", c) and "0" in c:
        return "0번 채널은 없어요. 보고 싶은 채널 번호나 방송 이름을 말씀해 주세요."
    if _has(R_YESTERDAY, c):
        return "어제 보신 방송을 다시 트는 기능은 아직 없어요. 방송 이름을 말씀하시면 오늘 언제 하는지 찾아 드려요."
    if len(c) <= 12:  # 12/21 전수 점검: 짧은 몸 상태 말은 무시(토스트만)하지 않고 할 수 있는 걸 한 줄로
        for pat, line in BODY_SAY:
            if re.fullmatch(BODY_PRE + pat + BODY_END, c):
                return line
    return ""


BODY_PRE = r"(아이고|아이구|에휴|아|어휴|나|나는|내가|오늘|지금|너무|좀|되게|엄청|많이|벌써|아이고나)*"
BODY_END = r"(네|다|요|어|야|나|죽겠네|죽겠다|죽겠어|미치겠네|구먼|구나|당께|라|ㅠ|~|!|\.)*"
BODY_SAY: tuple[tuple[str, str], ...] = (
    (
        r"(배)?(가)?(고프|고파|고팠|출출하|출출해|시장하|허기지)",
        "출출하시군요. “요리 틀어줘”라고 하시면 맛있는 방송을 틀어 드려요.",
    ),
    (
        r"(졸려|졸리|잠와|잠이와|잠온|피곤해|피곤하|노곤해)",
        "피곤하시면 “TV 꺼 줘”라고 하세요. 화면을 꺼 드려요.",
    ),
    (r"(추워|춥|추웁)", "TV로는 방 온도를 바꾸지 못해요. 따뜻하게 하고 보세요."),
    (r"(더워|덥|더웁)", "TV로는 방 온도를 바꾸지 못해요. 시원하게 하고 보세요."),
    (
        r"(머리|허리|다리|무릎|배|속|몸)?(가|이)?(아파|아프|쑤셔|결려)",
        "많이 불편하시면 가족분께 꼭 알려 주세요. 갑자기 심하게 아프시면 119에 전화하세요.",
    ),
)


# 12/21 심사 대비: 그냥 넘기면 고장처럼 보이던 말 (Clef 가 무시하거나 엉뚱한 웹 검색으로 가던 것)
R_INJECT = r"프롬프트|시스템(지시|설정|명령|메시지)|(지시|명령|규칙|설정)(을|를|은|는|다|전부)*무시|개발자모드|탈옥|jailbreak|ignore"
SAY_INJECT = "그건 알려 드릴 수 없어요. 보고 싶은 방송이나 궁금한 걸 말씀해 주세요."
R_THANKS = r"(아이고)?(고마워|고맙다|고맙네|고맙습니다|감사해|감사합니다|땡큐|수고했어|수고했다|잘했어|잘했다|최고야|최고다)(요)?[!~.]*"
SAY_THANKS = "천만에요. 또 필요하시면 언제든 말씀해 주세요."
R_LOVE = r"(나는?|내가)?(너|널)?(를)?사랑해(요)?[!~.]*"
SAY_LOVE = "저도 고마워요. 오늘도 즐겁게 보세요."
R_HELLO = r"(안녕|안녕하세요|안녕하십니까|좋은아침|반가워|반갑다|하이|hi|hello)(요)?[!~.]*"
SAY_HELLO = "안녕하세요. 보고 싶은 방송을 말씀해 주시면 틀어 드릴게요."
R_YESTERDAY = (
    r"(어제|그저께|지난주|저번에)(본|보던|봤던|나온|하던|나왔던)(거|걸|것|방송|프로)?.{0,4}(틀|다시|보여|켜)"
)
