"""ZONE 기능 (12/9 사용자 결정, 기획서 11-3). 드라마·예능·뉴스는 기능 없음.

| ZONE | 기능 | 자료 |
| 여행 | 여기 어디야(방송 속 장소) · 가고 싶은 곳 지도 저장 · 나들이 계획 짜 주기 · 내 폰으로 보내기 | 회차 정보(episode.py) · 좌표(Nominatim) |
| 요리 | 방송 음식 · 인원수별 레시피 · 장보기 목록 내 폰으로 | 회차 정보 · AI '일반 요리법' |
| 추억 | 최애 모음(자주 본 옛 방송 + 7일 방송) · 좋아하는 가수 공연 일정 내 폰으로 (예매는 추후 연동) | 시청 기록 · 편성 · KOPIS |
| 배움 | 취미 가이드 · 문화 탐방 노트(방송 속 유적·전시) | AI · 회차 정보 |
| 응원 | 팬 캘린더 (응원 팀 경기·시작 알림) | 편성 |
| 운동 | 아침·저녁 운동 방송 · 따라 본 기록 (기기 연동 없음) | 편성 · 시청 기록 |

AI 가 방송 속 음식·장소를 지어내지 않게: 회차 정보는 출처가 있는 이름만, 레시피는 늘 '일반 요리법' 표시.
보내기는 본문(share_text)만 만든다. 12/10 사용자: 'LG 버디로 보내면 내 폰에 도착' (가족 카카오톡 아님).
시연에서는 TV 화면이 중계(relay.py)로 폰 리모컨에 실제로 보낸다 (buddy.note). 실제 LG 버디 연동은 자리만.
"""

import logging
import math
import re
import threading
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date, datetime, time, timedelta
from time import monotonic as _mono
from urllib.parse import quote
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..data.sources import SourceError
from ..engine.genres import genre_of
from ..engine.service import SeniorNotFound
from ..models.db import Channel, Program, Senior, WatchLog
from . import eats, episode, placename, pointbook, taste
from .adapters import (
    GUIDES,
    SAMPLES,
    SENIOR_SINGERS,
    Concert,
    Concerts,
    DemoConcerts,
    FakeConcerts,
    Guide,
    guide_named,
    make_ai,
    make_concerts,
    make_geocoder,
    snapshot_concerts,
)
from .basic_recipe import safe_steps
from .contracts import (
    AnimalGroup,
    AnimalsResponse,
    ConcertItem,
    ConcertsResponse,
    ExerciseDay,
    ExerciseRecord,
    ExerciseResponse,
    ExerciseSlot,
    FanCalendarResponse,
    FavoriteAiring,
    FavoriteItem,
    FavoritesResponse,
    FeatureAnswer,
    FeatureDish,
    FeatureEpisode,
    FeaturePlace,
    FeaturePrefs,
    GameItem,
    HobbyGuide,
    Ingredient,
    OutingEat,
    OutingResponse,
    OutingStop,
    PlaceSaveRequest,
    PlacesResponse,
    ProgramAbout,
    RecipeRequest,
    RecipeResponse,
    SavedPlace,
    ThemeAiring,
)
from .env import env
from .models import ZonePlace, ZonePref
from .reader import logs_with_titles
from .themes import BY_KEY, in_theme, norm

log = logging.getLogger(__name__)

CULTURE_KINDS = ("유적", "전시", "공연장", "박물관", "미술관")
OSM_CREDIT = "© OpenStreetMap contributors (ODbL)"
KOPIS_CREDIT = "자료: KOPIS 공연예술통합전산망 (예술경영지원센터)"
NO_INFO = "방송 정보에 없어요."
NO_GUIDE = "이 방송에 맞는 취미 가이드는 아직 준비하지 못했어요."
NO_GUIDE_HEALTH = (
    "건강 방송은 따라 하기 가이드를 만들지 않아요. 몸 상태에 맞는 방법은 병원에서 확인해 주세요."
)
# 건강·병 이야기 제목 (배움 ZONE 에 건강 방송이 많음). 이런 제목으로는 '따라 해 보기'를 만들지 않음
HEALTH = re.compile(
    r"건강|명의|생로|피곤|질환|질병|증후군|통증|디스크|당뇨|혈압|혈관|심장|척추|관절|오십견|요실금|치매|비만|위암|전립선|발암"
    r"|파킨슨|두통|수술|치료|환자|병원|검진|백신|흡연|내장지방|뱃살|노화|체중|다이어트|허리|화병|예민"
)


def image_for(name: str) -> str:
    """음식·장소 이름 → 예시 사진 ('sample:<이름>', 확인 화면에 든 사진). 없으면 빈 글자 → 화면이 주제 그림으로.

    실제 서비스는 이 자리에 식약처 레시피 DB 완성 사진·TourAPI 사진 주소를 넣음 (방송 화면 캡처는 안 씀).
    """
    key = SAMPLES.get("images", {}).get(name.strip())
    return f"sample:{key}" if key else ""


# 12/21 사용자: 음식 사진이 다 똑같이 떠서 덜 만든 것처럼 보임 → 사전에 없는 음식은 그 음식 종류의 대표 실사진
# (frontend/public/img 위키미디어 CC 사진, SOURCES.md). 위에서부터 먼저 맞는 낱말. 그 음식 자체 사진은 아님(예시 사진 표시)
DISH_KIND_PHOTO: tuple[tuple[str, str], ...] = (
    ("김치찌개", "dish_kimchijjigae"),
    ("백숙|삼계|닭한마리|닭.*전골", "dish_samgyetang"),
    ("털털이|버무리|산병", "dish_tteok"),
    ("tagliatelle|Tagliatelle|탈리아텔레", "dish_pasta"),
    ("썹써구", "dish_jogae"),  # 순천 갯벌 조개
    ("팥적", "dish_jeon"),  # 영월 팥적 = 팥 부침
    ("부대찌개", "dish_budaejjigae"),
    ("짜글이|닭볶음탕|매운갈비찜|돼지주물럭", "dish_jjageuli"),
    ("닭갈비", "dish_dakgalbi"),
    ("떡볶이", "dish_tteokbokki"),
    ("물회|회무침|활어|홍어|회$", "dish_hoe"),
    ("초밥|스시|오세치", "dish_sushi"),
    ("김밥|주먹밥", "dish_gimbap"),
    ("국밥", "dish_gomtang"),
    ("비빔밥|덮밥|볶음밥|[가-힣]밥$", "bibimbap"),
    ("죽$", "dish_juk"),
    ("짜장|자장", "dish_jjajang"),
    ("짬뽕", "dish_jjamppong"),
    ("라면|라멘", "dish_ramyeon"),
    ("쌀국수|소이|팟타이|라이스페이퍼|몐셴", "dish_pho"),
    ("파스타|스파게티|푸타네스카|리조또|볼로네제|라구", "dish_pasta"),
    ("콩국수", "dish_kongguksu"),
    ("비빔국수|쫄면", "dish_bibimguksu"),
    ("냉면", "dish_naengmyeon"),
    ("막국수|메밀.*국수", "dish_makguksu"),
    ("국수|수제비|가수기|칼싹두기|면$", "dish_kalguksu"),
    ("만두", "dish_mandu"),
    ("피자", "dish_pizza"),
    ("빙수", "dish_bingsu"),
    ("아이스크림|젤라또", "dish_icecream"),
    ("호떡", "dish_hotteok"),
    ("케이크|수플레", "dish_cake"),
    ("어묵|오뎅", "dish_eomuk"),
    ("사슬릭|꼬치|샤슬릭|케밥|양꼬치", "dish_skewer"),  # 12/21: 고기 꼬치는 어묵 사진이 아니게
    ("빵|도넛|토스트|갈레트|타코", "dish_bread"),
    ("커피|아메리카노|라떼|카페", "dish_coffee"),
    ("막걸리|모주|[가-힣]주$|맥주", "dish_makgeolli"),
    ("차$|두유|채수", "dish_tea"),
    ("떡갈비", "dish_bulgogi"),
    ("떡$|설기|송편|인절미|시루|찹쌀|멥쌀", "dish_tteok"),
    ("게장", "dish_gejang"),
    ("육개장|개장", "dish_yukgaejang"),
    ("해장국|우거지|내장국", "dish_haejangguk"),
    ("매운탕|추어탕|어탕|우럭탕|농어탕|장어탕|복국|쫄복|추복", "dish_maeuntang"),
    ("닭고기|꿩", "dish_andong_jjimdak"),
    ("다슬기|고디", "dish_jogae"),
    ("홍갓|묵은지$", "gimjang"),
    ("도토리묵|메밀묵|미역$|죽순|미나리|해조|매생이$", "dish_namul"),
    ("보르츠|스팀보트", "dish_gomtang"),
    ("중식", "dish_tangsuyuk"),
    ("새우$", "dish_muneo"),
    ("멸치|까나리|미꾸라지", "dish_fishgui"),
    ("된장|청국장|찌개|전골|시래기", "doenjang"),
    ("곰탕|설렁탕|국밥|갈비탕|육수|사골|탕$|국$|머릿고기|소머리", "dish_gomtang"),
    ("탕수|꿔바로우|유산슬|빠스|강정|쓰촨", "dish_tangsuyuk"),
    ("치킨|닭튀김|닭발", "dish_chicken"),
    ("돈가스|튀김|덴푸라|피쉬", "dish_donkatsu"),
    ("게찜|대게|홍게|킹크랩|참게|붉은대게", "dish_crab"),
    ("전복", "dish_jeonbok"),
    ("조개|가리비|굴$|벚굴|소라|고둥|멍게|해삼|키조개", "dish_jogae"),
    ("부침|전병|반대기|[가-힣]전$|메밀가루|파전", "dish_jeon"),
    ("장어", "dish_eel"),
    ("김치|김장|장아찌|짠지|겉절이|깍두기|젓|절임|식해", "gimjang"),
    ("숙회|문어|낙지|주꾸미|오징어|해물", "dish_muneo"),
    ("달걀|계란|유정란|오믈렛|프라이", "dish_gyeranmari"),
    ("족발", "dish_jokbal"),
    ("수육|보쌈|삼합", "dish_bossam"),
    ("제육|불백|두루치기", "dish_jeyuk"),
    ("불고기|한우|소고기|칡소|곱창|갈비", "dish_bulgogi"),
    ("삼겹|돼지고기|앞다리|구이용|고기", "dish_samgyeopsal"),
    ("조림|생선찜|붕어찜|우럭찜|잉어찜|명태|황태|코다리|갈치|병어|도루묵|건정", "dish_galchijorim"),
    (
        "생선|구이|고등어|굴비|조기|민어|우럭|가자미|삼치|방어|농어|매가리|망둑|밴댕이|자리돔|능성어|송어|잉어",
        "dish_fishgui",
    ),
    ("찜닭|닭찜|영계|닭요리|닭고기", "dish_andong_jjimdak"),
    ("찜", "dish_galchijorim"),
    ("샐러드|냉채", "dish_salad"),
    ("두부|콩가루|콩$", "dish_tofu"),
    ("잡채", "dish_japchae"),
    ("버섯", "dish_mushroom"),
    ("고구마|감자", "dish_sweetpotato"),
    ("토마토", "dish_tomato"),
    ("귤|레몬|자몽", "dish_citrus"),
    ("사과|바나나|참외|앵두|자두|살구|무화과|곶감|과일|푸룬", "dish_fruit"),
    ("어묵|오뎅", "dish_eomuk"),
    ("가지|볶음", "dish_gajibokkeum"),
    ("나물|무침|냉이|달래|봄동|머위|더덕|쑥|비빔", "dish_namul"),
    # 12/21 사용자 제미나이 그림 14장 (전엔 한식 상차림 공용 사진으로 나오던 음식)
    ("치즈|까망베르|모짜렐라|체다|브리$|양젖", "dish_cheese"),
    ("박대|은어|붕어|황석어|양태|조기$|굴비|전어|꽁치|빙어|쥐치|매가리|망둑", "dish_wholefish"),
    ("목청꿀|^꿀$|꿀단지|조청|벌꿀|토종꿀", "dish_honey"),
    ("견과|대추|^잣$|호두|땅콩|아몬드|^밤$|꿀밤|군밤|도토리|은행", "dish_nuts"),
    ("부각|튀각|뜸부기", "dish_bugak"),
    ("소시지|소세지|스팸|^햄$|베이컨", "dish_sausage"),
    ("타르트", "dish_eggtart"),
    ("크로켓|고로케|굴가스|굴튀김", "dish_croquette"),
    ("레모네이드|셰이크|쉐이크|우유|스무디|주스|^유$|순록 ?유|젖$|라떼|식혜|수정과", "dish_drink"),
    ("^(쌀|밥|쌀밥|흰쌀밥|햅쌀|오대쌀|이천쌀|철원쌀)$|쌀밥$", "dish_rice"),
    ("복령|천마|약초|당귀|더덕뿌리|도라지$|들깨", "dish_herbroot"),
    ("스테이크", "dish_steak"),
    ("게국지", "dish_gegukji"),
    ("배추|고추|채소|대파|파프리카|옥수수|양파|열무|상추|농산물|농작물|인삼|산삼|홍삼|칡", "dish_vegetable"),
)
DEFAULT_DISH_PHOTO = "dish_hansik"  # 한식 한 상


def dish_image(name: str) -> str:
    """음식 이름 → 사진. 그 음식 예시 사진(사전) → 음식 종류 대표 사진 → 한식 밥상 사진 (늘 한 장, 같은 그림 반복 줄임)."""
    if got := image_for(name):
        return got
    n = name.strip()
    key = next((k for pat, k in DISH_KIND_PHOTO if re.search(pat, n)), DEFAULT_DISH_PHOTO)
    return f"sample:{key}"


def hobby_image(topic: str) -> str:
    key = next((v for k, v in SAMPLES.get("hobby_images", {}).items() if k in topic), "")
    return f"sample:{key}" if key else ""


class ProgramNotFound(LookupError):
    pass


def _senior(session: Session, sid: str) -> None:
    sid = sid.split("@", 1)[0]  # 12/18: 'id@방이름' = 그 방(부스)만의 저장 목록. 어르신은 앞 id 로 확인
    if session.get(Senior, sid) is None:
        # 12/18: 시연 화면 id(demo1·demo2…) 는 who() 처럼 N번째 어르신으로 (API 를 직접 칠 때 404 나던 것)
        if re.fullmatch(r"demo\d+", sid) and session.scalar(select(Senior.id).limit(1)) is not None:
            return
        raise SeniorNotFound(sid)


# 편성표에 없는 방송(확인 화면 예시 등)을 이름으로 부를 때 쓰는 id: title:<주제>:<날짜>:<이름>
TITLE_ID = "title:"
GENRE_OF = {"food": "요리", "travel": "여행", "culture": "취미"}


def _program(session: Session, pid: str) -> Program:
    if pid.startswith(TITLE_ID):
        theme, day, title = (pid[len(TITLE_ID) :].split(":", 2) + ["", ""])[:3]
        try:
            d = date.fromisoformat(day)
        except ValueError:
            raise ProgramNotFound(pid) from None
        return program_by_title(session, title, theme, d)
    p = session.get(Program, pid)
    if p is None:
        raise ProgramNotFound(pid)
    return p


def program_by_title(session: Session, title: str, theme: str, day: date) -> Program:
    """이름으로 방송 찾기. 편성표에 있으면 그날(없으면 가장 가까운 앞) 회차, 없으면 저장 안 하는 임시 방송.

    임시 방송은 주제(theme)로 장르만 붙여 회차 정보 찾기에만 쓴다 (DB 에 안 넣음).
    """
    t = episode.base_title(title)
    if not t:
        raise ProgramNotFound(title)
    rows = [
        p
        for p in session.scalars(
            select(Program).where(Program.title.like(f"{t}%")).order_by(Program.start.desc())
        )
        if episode.base_title(p.title) == t
    ]
    if rows:
        return next((p for p in rows if p.start.date() <= day), rows[-1])
    # 12/10 화면 속 질문(ask)은 어느 주제든 → 테마 표의 첫 장르로
    g = GENRE_OF.get(theme) or (BY_KEY[theme].genres[0] if theme in BY_KEY and BY_KEY[theme].genres else "")
    if not g:
        raise ProgramNotFound(title)
    start = datetime.combine(day, time(12))
    return Program(
        id=f"{TITLE_ID}{theme}:{day.isoformat()}:{t}",
        channel_id="",
        title=t,
        series_key=t,
        genre=g,
        genres=[g],
        start=start,
        end=start + timedelta(hours=1),
        cast=[],
    )


PROGRAMS_TTL = (
    600.0  # 편성표 묶음 기억 (초). 팀 DB(원격 PostgreSQL)에서 일주일치 2만여 줄을 매번 받으면 첫 화면이 몇 초
)
_prog_memo: dict[tuple, tuple[float, list[Program], tuple]] = {}
_prog_lock = threading.Lock()


def _programs(session: Session, start: datetime, end: datetime) -> list[Program]:
    """기간 안 편성 (시작순). 같은 DB·기간은 10분 기억 — 12/15 사용자: 기능 화면 '불러오는 중' 없이.

    기억한 줄은 세션에서 떼어 둔 읽기 전용 (제목·시각·장르 칸만 씀)."""
    # 지문 = 기간 안 줄 수·마지막 id (한 줄 질의, 받는 양 없음). 편성이 바뀌면 다시 받음
    stamp = session.execute(
        select(func.count(), func.max(Program.id)).where(Program.start >= start, Program.start < end)
    ).one()
    key = (str(session.get_bind().url), start, end)
    with _prog_lock:
        hit = _prog_memo.get(key)
        if hit and _mono() - hit[0] < PROGRAMS_TTL and hit[2] == tuple(stamp):
            return hit[1]
    rows = list(
        session.scalars(
            select(Program)
            .where(Program.start >= start, Program.start < end)
            .order_by(Program.start, Program.id)
        )
    )
    for r in rows:
        session.expunge(r)
    with _prog_lock:
        _prog_memo[key] = (_mono(), rows, tuple(stamp))
        while len(_prog_memo) > 32:
            _prog_memo.pop(next(iter(_prog_memo)))
    return rows


def warm_features(session: Session, sid: str, day: date) -> None:
    """서버 켤 때 뒤에서: 기능 화면(추억·배움·동물·운동)이 쓰는 편성 묶음·공연 일정을 미리."""
    for fn in (favorites, animals, exercise):
        try:
            fn(session, sid, day)
        except Exception as e:  # noqa: BLE001 — 미리 계산 실패는 화면 요청 때 다시
            log.warning("기능 미리 계산 %s: %s", fn.__name__, e)
    try:
        concerts(session, sid, day)
    except Exception as e:  # noqa: BLE001
        log.warning("공연 미리 계산: %s", e)


def _day0(d: date) -> datetime:
    return datetime.combine(d, time.min)


def _when(t: datetime) -> str:
    """'12월 1일 19시 30분' (윈도에서 안 되는 %-m 대신)."""
    return f"{t.month}월 {t.day}일 {t.hour}시 {t.minute:02d}분"


# ---------------------------------------------------------------- 설정 (응원 팀·가수·식구 수)


def who(session: Session, sid: str) -> dict:
    """화면이 쓸 어르신 id: 그 id 가 있으면 그대로, 없으면(시연 화면 demo1 등) DB 첫 어르신."""
    s = session.get(Senior, sid)
    if (
        s is None
    ):  # 12/17: 시연 화면 demoN = N번째 어르신 (demo1·demo2 가 같은 편성이 되지 않게, '같은 시간 다른 편성표')
        m = re.fullmatch(r"demo(\d+)", sid)
        rows = session.scalars(select(Senior).order_by(Senior.id)).all()
        n = int(m.group(1)) - 1 if m else 0
        s = rows[n % len(rows)] if rows else None
    if s is None:
        raise SeniorNotFound(sid)
    return {"senior_id": s.id, "name": s.name, "asked": sid, "same": s.id == sid}


def get_prefs(session: Session, sid: str) -> FeaturePrefs:
    _senior(session, sid)
    rows = {
        r.key: list(r.value or []) for r in session.scalars(select(ZonePref).where(ZonePref.senior_id == sid))
    }
    servings = rows.get("servings") or ["2"]
    return FeaturePrefs(
        teams=rows.get("teams", []),
        artists=rows.get("artists", []),
        servings=int(servings[0]) if str(servings[0]).isdigit() else 2,
        **({"home": [h for h in rows["home"] if h in HOME]} if "home" in rows else {}),
    )


def put_prefs(session: Session, sid: str, p: FeaturePrefs) -> FeaturePrefs:
    _senior(session, sid)
    clean = lambda xs: list(dict.fromkeys(x.strip() for x in xs if x and x.strip()))[:10]
    want = {
        "teams": clean(p.teams),
        "artists": clean(p.artists),
        "servings": [str(p.servings)],
        "home": [h for h in dict.fromkeys(p.home) if h in HOME],
    }
    have = {r.key: r for r in session.scalars(select(ZonePref).where(ZonePref.senior_id == sid))}
    for k, v in want.items():
        if k in have:
            have[k].value = v
        else:
            session.add(ZonePref(senior_id=sid, key=k, value=v))
    session.commit()
    return get_prefs(session, sid)


# ---------------------------------------------------------------- 회차 정보 (여행·요리·배움 공통)


def episode_of(session: Session, sid: str, pid: str, kinds: tuple[str, ...] | None = None) -> FeatureEpisode:
    _senior(session, sid)
    return _episode(session, _program(session, pid), kinds)


def episode_by_title(
    session: Session, sid: str, title: str, theme: str, day: date, kinds: tuple[str, ...] | None = None
) -> FeatureEpisode:
    """제목으로 회차 정보. 없으면(유튜브·LG 채널 칸 등) 제목에 나온 곳·음식으로 (pointbook, 샘플은 안 붙임)."""
    _senior(session, sid)
    ep = _episode(session, program_by_title(session, title, theme, day), kinds)
    if ep.status != "found" and kinds is None:
        hit = pointbook.find(title, "", theme)
        if hit:
            return _point_episode(hit, ep, ep.title)
    return ep


def ask_of(session: Session, sid: str, pid: str, question: str) -> FeatureAnswer:
    """화면 속 질문 (ask.py). 편성표 방송 id 로."""
    from . import ask

    _senior(session, sid)
    return ask.answer(session, _program(session, pid), question)


def look(session: Session, sid: str, req, day: date) -> FeatureAnswer:
    """화면 보고 답하기 (scene.py · ask.look). 방송 = program_id 또는 title(확인 화면 예시 방송)."""
    from . import ask, scene

    _senior(session, sid)
    if req.program_id:
        p = _program(session, req.program_id)
    elif req.title:
        p = program_by_title(session, req.title, req.theme if req.theme in BY_KEY else "culture", day)
    else:
        raise ValueError("program_id 나 title 중 하나는 있어야 해요")
    if req.fast:  # 제목만 보고 바로 (밀리초, AI 안 씀). 화면을 보는 느린 답은 화면이 따로 받아 바꿔 끼움
        base = FeatureAnswer(
            program_id=p.id,
            title=episode.base_title(p.title),
            air_date=p.start.date().isoformat(),
            question=req.q,
            kind=ask.kind_of(req.q),
            status="none",
            say="",
        )
        got = _meta_word(base, req.video_id, req.video_title) or _title_word(base, req.video_title, fast=True)
        if got.status == "none" and not got.say:
            got = got.model_copy(update={"say": _meta_brief(req.video_id, req.video_title, got.kind)})
        return got
    frame = scene.frame_of(req.image, req.video_id, req.t, req.duration)
    out = ask.look(session, p, req.q, frame, req.video_title, quick=bool(req.video_id))
    got = _meta_word(out, req.video_id, req.video_title) or _title_word(out, req.video_title)
    if req.video_id and got.status == "none" and not got.say:
        got = got.model_copy(update={"say": _meta_brief(req.video_id, req.video_title, got.kind)})
    return got


KIND_WORD = {
    "place": "곳 이름",
    "food": "음식 이름",
    "animal": "동물 이름",
    "who": "나오는 분 이름",
    "song": "노래 제목",
}


def _meta_brief(video_id: str | None, video_title: str, kind: str) -> str:
    """12/21: 제목·영상 정보로 그 종류(곳·음식…)를 못 찾았을 때 화면이 마지막에 쓸 말 (status none 그대로, 화면 답이 오면 그게 먼저).
    '잠시 뒤에' 대신 영상 한 줄 소개(제목·설명에 쓰인 것만) + 못 찾은 것은 못 찾았다고. 카드 없으면 ''."""
    from . import vidmeta

    meta = vidmeta.get(video_id) or vidmeta.by_title(video_title) or {}
    summary = str(meta.get("summary") or "").strip()
    if not summary:
        return ""
    # 12/21 전수 점검(사용자 12/17: 질문에 대한 직접 답이 먼저): 영상 소개로 돌려 답하던 것 → 그 종류에 대한 답을 먼저, 소개는 뒤에
    vt = f"{video_title} {summary}"
    people = [n for n in meta.get("people") or [] if n]
    if kind == "place" and STUDIO.search(vt):
        return f"방송국 무대(스튜디오)에서 찍은 장면이에요. {summary}"
    if kind == "song" and people:
        who = ", ".join(people[:2])
        return f"{who} 님 무대를 모은 영상이라 곡마다 제목이 달라요. 지금 곡 제목은 화면 아래 자막에 나와요."
    if kind == "food" and COOK_SHOW.search(vt):
        return (
            f"셰프들이 겨루는 방송이라 장면마다 음식이 달라요. 지금 요리 이름은 화면 자막에 나와요. {summary}"
        )
    miss = KIND_WORD.get(kind)
    if not miss:
        return summary
    return (
        f"화면 속 {miss}{'은' if miss.endswith(('름', '목')) else '는'} 영상 정보에 나오지 않아요. {summary}"
    )


# 무대·스튜디오에서 찍는 방송 ("저기 어디야" 의 답 = 무대)
STUDIO = re.compile(
    r"무대|가요|트롯|트로트|콘서트|가요제|쇼\b|힛-?트|노래자랑|열린음악회|요리\s*대결|흑백요리사|냉장고를\s*부탁|토크|강연|아침마당"
)
COOK_SHOW = re.compile(r"대결|흑백요리사|냉장고를\s*부탁|경연|셰프")


META_SRC = "영상 설명에 나온 곳"
SCENE_KINDS = ("who", "song")
# 모음집·여러 회 묶음 (한 영상에 여러 사람·노래가 차례로 나옴)
COMPILATION = re.compile(
    r"모음|메들리|몰아\s?보기|명곡|베스트|BEST|하이라이트|레전드|[0-9]+곡|픽|PICK|스페셜|special",
    re.IGNORECASE,
)
# '제나픽'·'OO 추천' = 고른 사람이지 부른 사람이 아님
PICKER = r"\s?(?:픽|PICK|pick|가\s?고른|추천|의\s?선택)"


def _cast(names: list[str], title: str) -> list[str]:
    """카드의 인물·노래 중 고른 사람(제나픽 등)은 빼고. 제목에 '부른 사람'처럼 나오는지는 몰라도 후보로는 씀."""
    t = title or ""
    return [n for n in names if n and not re.search(re.escape(n) + PICKER, t)]


def _meta_word(out: FeatureAnswer, video_id: str | None, video_title: str) -> FeatureAnswer | None:
    """12/15 사용자: 영상 정보 카드(vidmeta, 제목·설명·태그를 Claude 가 한 번 읽어 둔 것)가 있으면 그게 먼저.
    화면 답·제목 낱말보다 앞 (설명에 글로 적힌 사실이라 더 정확). 카드가 없거나 그 종류가 비었으면 None → 기존 길.
    카드가 없는 영상은 뒤에서 만들어 둠 (다음 질문부터 씀)."""
    from . import vidmeta

    meta = vidmeta.get(video_id) or vidmeta.by_title(video_title)
    if meta is None:
        if video_id:
            vidmeta.ensure([{"id": video_id, "title": video_title}])
        return None
    k = out.kind
    ep, names, say, foods = None, [], "", []
    if k in SCENE_KINDS:  # 12/15: 인물·노래는 장면마다 바뀜 → 화면(자막 포함)이 답했으면 그게 먼저
        if out.status in ("found", "seen") and out.names:
            return None
        cast = _cast(meta.get("people" if k == "who" else "songs") or [], video_title)
        many = bool(COMPILATION.search(video_title or ""))
        if many:  # 모음집은 설명의 이름이 '지금 부른 사람'인지 모름 → 제목에 나온 이름만 후보로
            cast = [n for n in cast if re.sub(r"\s", "", n) in re.sub(r"\s", "", video_title or "")]
        if not cast:
            return None
        names = cast[:3]
        joined = ", ".join(names) if k == "who" else ", ".join(f"‘{n}’" for n in names)
        if many or len(names) > 1:  # 모음집·여러 명 = 정답 말고 후보로만
            say = (
                f"이 영상에는 {joined} 님이 나와요. 지금 화면 속 분은 자막으로 한번 확인해 보세요."
                if k == "who"
                else f"이 영상에는 {joined} 같은 노래가 나와요. 지금 곡은 화면 자막으로 한번 확인해 보세요."
            )
        else:
            say = (
                f"영상 정보를 보면 {joined} 님이 나와요."
                if k == "who"
                else f"영상 정보를 보면 {joined} 노래예요."
            )
    elif k == "place" and meta.get("places"):
        names = meta["places"][:2]
        hit = pointbook.Point(
            places=[pointbook._place(pointbook.place_named(n) or {"name": n}, META_SRC) for n in names]
        )
        ep = _point_episode(hit, None, out.title)
        for pl in ep.places:  # 사진 없는 곳 = 그 영상 썸네일 (지금 방송 그림·엉뚱한 나라 사진 X)
            if not pl.image:
                pl.image = vidmeta.place_thumb(pl.name, video_title, video_id)
        lead = ep.places[0].lead
        say = f"영상 정보를 보면 ‘{names[0]}’{_ida(names[0])}." + (
            f" {lead}" if lead else " 가고 싶은 곳 지도에 저장할까요?"
        )
    elif k == "food" and meta.get("foods"):
        names = meta["foods"][:2]
        ep = _point_episode(
            pointbook.Point(dishes=[pointbook._dish(n, "영상 설명에 나온 음식") for n in names]),
            None,
            out.title,
        )
        joined = "·".join(names)
        say = f"영상 정보를 보면 {joined}{_ida(joined)}. 몇 인분으로 정리해 드릴까요?"
    elif k == "animal" and meta.get("animals"):
        names = meta["animals"][:2]
        say = f"영상 정보를 보면 ‘{names[0]}’{_ida(names[0])}."
    elif k in ("story", "other") and meta.get("summary"):
        say = meta["summary"]
        # 12/21 사용자: '저게 뭐야'로 저장한 음식에도 레시피 만들기 → 요리 영상이면 음식 이름도 같이 줌
        if meta.get("zone") == "food" or "recipe" in (meta.get("hints") or []):
            foods = _meta_dishes(meta)
    else:
        return None
    if ep is not None:
        ep.program_id = out.program_id
    return out.model_copy(
        update={
            "status": "found",
            "say": say,
            "names": names,
            "foods": foods,
            "episode": ep or (out.episode if k not in ("place", "food") else None),
            "seen_from": "meta",
            "sample": False,
        }
    )


def _title_word(out: FeatureAnswer, video_title: str, fast: bool = False) -> FeatureAnswer:
    """12/14 사용자: 화면 인식이 못 맞혀도 영상 제목의 핵심 낱말로 답 (장소 = 지명, 동물 = 동물 이름, 음식 = 음식 이름).

    특정 곳·동물 목록 맞추기가 아니라 제목에 쓰인 낱말이면 어디든 (placename: 사전 → Haiku → 글자 규칙, fast 면 규칙만).
    화면을 보고 답했으면 그 답은 두고 낱말만 붙임. 곳·음식은 저장·여행 계획·레시피로 이어지게 회차 정보 모양으로."""
    from .placename import from_title, quick

    real = out.episode and (out.episode.places or out.episode.dishes) and not out.episode.sample
    if not video_title or out.kind not in ("place", "animal", "food") or real:
        return out
    if out.kind == "animal":
        names = (quick if fast else from_title)(video_title, "animal")
        if not names:
            return out
        ep, name = None, names[0]
    else:
        hit = pointbook.find(video_title, "", "travel" if out.kind == "place" else "food", ai=not fast)
        if not hit or not (hit.places or hit.dishes):
            return out
        ep = _point_episode(hit, None, out.title)
        ep.program_id = out.program_id
        name = (ep.places or ep.dishes)[0].name
    head = f"영상 제목을 보면 ‘{name}’{_ida(name)}."
    if out.status == "seen":
        say = out.say if name in out.say else f"{out.say} {head}"
        return out.model_copy(update={"say": say, "episode": ep or out.episode, "names": [name]})
    tail = ep.places[0].lead if ep and ep.places else "몇 인분으로 정리해 드릴까요?" if ep else ""
    say = " ".join(x for x in (head, tail) if x)
    return out.model_copy(
        update={"status": "found", "say": say, "episode": ep or out.episode, "names": [name]}
    )


def ask_by_title(
    session: Session, sid: str, title: str, theme: str, day: date, question: str
) -> FeatureAnswer:
    from . import ask

    _senior(session, sid)
    return ask.answer(
        session, program_by_title(session, title, theme if theme in BY_KEY else "culture", day), question
    )


def _about(session: Session, p: Program) -> ProgramAbout | None:
    """편성표에 있는 방송이면 채널·장르·시각·출연자 (임시 방송은 없음)."""
    ch = session.get(Channel, p.channel_id) if p.channel_id else None
    if ch is None:
        return None
    end = _run_end(session, p)
    return ProgramAbout(
        channel=ch.name,
        number=ch.number,
        genre=genre_of(p),
        start=p.start.strftime("%H:%M"),
        end=end.strftime("%H:%M"),
        cast=[c for c in (p.cast or []) if c][:3],
        live=bool(p.is_live),
        rerun=bool(episode.RERUN.search(p.title or "")),
    )


RUN_GAP = timedelta(minutes=10)  # tvplan.MERGE_GAP 과 같음 (화면이 한 칸으로 합치는 기준)


def _run_end(session: Session, p: Program) -> datetime:
    """같은 채널에서 같은 제목이 바로 이어지면(10분 안) 그 끝까지. 화면 하루표가 그렇게 한 칸으로 합쳐 보여 줘서
    '저게 뭐야?' 대답의 끝나는 시각이 화면과 다르던 것(12/16 점검: 화면 10:55 · 음성 10:40)을 맞춤."""
    end = p.end
    try:
        nxt = session.scalars(
            select(Program)
            .where(
                Program.channel_id == p.channel_id,
                Program.start >= p.end,
                Program.start <= p.end + timedelta(hours=6),
            )
            .order_by(Program.start)
            .limit(12)
        ).all()
    except Exception:  # noqa: BLE001 — 끝 시각 늘리기는 덤
        return end
    for x in nxt:
        if x.title != p.title or x.start - end > RUN_GAP:
            break
        end = max(end, x.end)
    return end


def _ida(word: str) -> str:
    """'…이에요/…예요' (받침 있으면 이에요). 한글이 아니면 이에요."""
    c = (word or " ")[-1]
    if "가" <= c <= "힣":
        return "이에요" if (ord(c) - 0xAC00) % 28 else "예요"
    return "이에요"


def _clock(hm: str) -> str:
    h, m = (int(x) for x in hm.split(":"))
    ampm = "오전" if h < 12 else "오후"
    h12 = h % 12 or 12
    return f"{ampm} {h12}시" + (f" {m}분" if m else "")


def say_about(title: str, a: ProgramAbout) -> str:
    """'저게 뭐야?' 첫 대답 한 줄 (TV 가 읽음). 편성표 사실만."""
    what = "재방송" if a.rerun else "생방송" if a.live else ""
    name = f"{a.channel} ‘{title}’"
    line = f"지금 보시는 건 {name} {what}{_ida(what)}." if what else f"지금 보시는 건 {name}{_ida(title)}."
    if a.genre:
        line += f" {a.genre} 방송이고, {_clock(a.end)}까지 해요."
    else:
        line += f" {_clock(a.end)}까지 해요."
    if a.cast:
        line += f" {', '.join(a.cast)} 님이 나와요."
    return line


def _episode(session: Session, p: Program, kinds: tuple[str, ...] | None) -> FeatureEpisode:
    ep = episode.ensure(session, p)
    title = episode.base_title(p.title)
    about = _about(session, p)
    base = {"program_id": p.id, "title": title, "air_date": p.start.date().isoformat(), "about": about}

    def none(status: str) -> FeatureEpisode:
        # 회차 정보가 없어도 편성표에 있는 방송이면 '무슨 방송인지'는 답함. 방송 속 곳·음식은 지어내지 않음
        if about is None:
            return FeatureEpisode(**base, status=status, say=NO_INFO)
        tail = " 이 회차에 나온 곳·음식 정보는 아직 없어요." if status != "not_topic" else ""
        return FeatureEpisode(**base, status=status, say=say_about(title, about) + tail)

    if ep is None:
        return none("none" if episode.wanted(p) else "not_topic")
    places = [
        FeaturePlace(**{**x, "image": x.get("image") or image_for(x.get("name", ""))})
        for x in ep.places
        if not kinds or x.get("kind") in kinds
    ]
    dishes = [
        FeatureDish(**{**x, "image": x.get("image") or dish_image(x.get("name", ""))}) for x in ep.dishes
    ]
    found = ep.status == "found" and bool(places or (dishes and not kinds))
    if not found:
        return none("none" if ep.status != "error" else "error")
    return FeatureEpisode(
        **base,
        status="found",
        places=places,
        dishes=[] if kinds else dishes,
        sample=ep.sample,
        say=_say_episode(places, [] if kinds else dishes),
    )


def _say_episode(places: list[FeaturePlace], dishes: list[FeatureDish]) -> str:
    if places:
        more = f" 외 {len(places) - 1}곳" if len(places) > 1 else ""
        last = more or places[0].name
        ga = "이" if _ida(last) == "이에요" else "가"
        return f"‘{places[0].name}’{more}{ga} 나왔어요. 가고 싶은 곳 지도에 저장할까요?"
    names = "·".join(d.name for d in dishes[:2])
    return f"오늘 방송 음식은 {names}{_ida(names)}. 몇 인분으로 정리해 드릴까요?"


def point(session: Session, sid: str, pid: str | None, title: str, video: str, theme: str) -> FeatureEpisode:
    """My Point 한 장 (12/11): 회차 정보에 곳·음식이 있으면 그것, 없으면 '제목에 나온 곳·음식'(pointbook).

    유튜브·LG 채널 칸처럼 편성표에 없는 칸도 받음 (pid 없음). 제목에도 없으면 표시 붙은 시연 샘플,
    그것도 없으면 회차 조회 결과(무슨 방송인지) 그대로. 방송 장면을 알아보는 게 아니라 제목이 말한 것만 답함.
    """
    _senior(session, sid)
    base: FeatureEpisode | None = None
    if pid:
        try:
            base = _episode(session, _program(session, pid), None)
        except ProgramNotFound:
            base = None
    if base and base.status == "found":
        return base
    # 시연 샘플은 편성표 방송 칸이고 다른 영상이 나오는 중이 아닐 때만 (영상 제목과 어긋나는 곳·음식을 붙이지 않음)
    hit = pointbook.find(
        video, title or (base.title if base else ""), theme, sample_ok=bool(pid) and not video
    )
    name = episode.base_title(title or video)
    if not hit:
        return base or FeatureEpisode(program_id="", title=name, air_date="", status="not_topic", say=NO_INFO)
    return _point_episode(hit, base, name)


# 영상 설명에서 뽑은 '음식'에 섞인 재료·묶음 낱말 (레시피로 못 만듦)
NOT_DISH = {"생선", "국", "탕", "찌개", "전골", "떡", "해산물", "고랭지 배추", "메밀", "묵", "장물", "치즈"}
# 12/21: 양념·날재료는 요리가 아님 (증도 편 '소금'이 첫 음식으로 떠 소금 요리법을 찾던 것)
NOT_DISH |= {
    "소금",
    "천일염",
    "간장",
    "된장",
    "고추장",
    "설탕",
    "식초",
    "참기름",
    "들기름",
    "함초",
    "젓갈",
    "쌀",
    "물",
}
# 12/21: 음식이 아닌 낱말·묶음 말 (이것만 있으면 레시피 단추를 안 붙임)
NOT_DISH |= {
    "음식",
    "한식",
    "일식",
    "독일음식",
    "조선음식",
    "사찰 음식",
    "사찰음식",
    "궁중요리",
    "수라간",
    "엄마의 밥상",
    "할머니의 밥상",
    "집밥",
    "밀키트",
    "여주 밀키트",
    "안주",
    "야참",
    "보양식",
    "울릉도 특식",
    "사료",
    "타이벡",
    "야시장 한 상",
    "맷돌",
    "청자5호",
    "종이냄비 요리",
    "농가맛집",
    "농산물",
    "농작물",
    "은행나무 씨앗",
    "파그",
    "독도 새우 사료",
    "유",
    "붓",
    "순록",
    "초이왕",
    "빙그레",
    "뽕소금",
    "붉나무 소금",
    "핑크 소금",
    "허브 소금",
    "죽염",
    "자죽염",
    "고춧가루",
    "밀가루",
    "부침가루",
    "메밀가루",
    "콩가루",
    "찹쌀가루",
    "멥쌀가루",
    "조청",
    "까나리 액젓",
    "전주 고추장",
    "장",
    "자리",
    "파",
    "이모카세",
    "개체굴가스",
    "부석태",
    "알긴산",
    "흰 물고기",
    "산지오베제",
    "수수노치",
    "쥐치애",
    "산골",
    "야시장",
    "한 상",
}
# 만드는 일 이름 → 그 영상에서 만든 음식 (김장 영상 = 배추김치)
# 12/17 사용자가 영상을 보고 알려 준 음식 (설명에 음식 이름이 없던 12/11 요리 칸 영상). 반찬가게 = 반찬 요리법 위주
VIDEO_DISHES: dict[str, tuple[str, ...]] = {
    "j6wcIaFR8z8": ("감자채볶음", "무나물", "가지볶음"),  # 휴먼다큐 시장 사람들 (반찬가게)
    "m_XEPtlHf1g": ("낙지 연포탕",),  # 한국인의 밥상 국물 요리
    "pJIEnNHeOO8": ("조개 칼국수",),  # 울산 택시기사 추천
    "jbFdNMxSVjM": ("브루스케타",),  # 세계테마기행 나폴리 (화면 자막)
    "_sAf0fwc7bQ": ("딸기 케이크",),  # 펭수 요리
    "YUftPtnSxb0": ("우엉장아찌",),  # 알토란 (제목에 나온 요리)
    "wqvWntYtQAk": ("시금치달걀찜",),
    "RGQXOQvDhhg": ("새송이버섯장조림",),
}
DISH_OF = {"김장": "배추김치"}


def video_dishes(video_id: str, title: str) -> FeatureEpisode | None:
    """그 칸 영상 설명에 나온 음식 (video_meta.json, 지어내지 않음). 음식이라 부를 게 없으면 None."""
    from . import vidmeta

    if video_id in VIDEO_DISHES:
        names = list(VIDEO_DISHES[video_id])
    else:
        names = _meta_dishes(vidmeta.get(video_id) or {})
    if not names:
        return None
    ep = _point_episode(
        pointbook.Point(dishes=[pointbook._dish(n, "방송에 나온 음식") for n in names]),
        None,
        episode.base_title(title) if title else "",
    )
    return ep


def _meta_dishes(meta: dict) -> list[str]:
    names = list(
        dict.fromkeys(
            DISH_OF.get(n, n)
            for n in meta.get("foods") or []
            if len(n) >= 2 and n not in NOT_DISH and "뷔페" not in n
        )
    )
    # 12/21: 재료 이름('건정')보다 그 재료로 만든 요리('건정찜')가 있으면 요리만 (재료 이름으로 요리법을 찾으면 엉뚱한 게 나옴)
    names = [n for n in names if not any(o != n and o.startswith(n) for o in names)] or names
    # 요리 이름(찜·조림·국수…)을 날재료 이름(감자·대파)보다 앞에: 첫 음식이 레시피 화면 제목이 됨
    names.sort(key=lambda n: not COOKED.search(n))
    return names[:3]


COOKED = re.compile(
    r"(찜|짜글이|조림|구이|볶음|무침|국|탕|찌개|전골|전|밥|죽|국수|칼국수|면|라면|수제비|떡|김치|장아찌|젓|회|숙회|백숙|게장|만두|"
    r"파스타|리조또|빵|부침|말이|샐러드|잡채|불고기|갈비|수육|보쌈|족발|무국|냉채|강정|빠스|나물|채|전병|묵사발)$"
)


def _point_episode(hit: pointbook.Point, base: FeatureEpisode | None, name: str) -> FeatureEpisode:
    """pointbook 이 찾은 곳·음식을 회차 정보 모양으로. base = 편성표 회차 조회 결과(있으면 방송 사실을 그대로 둠)."""
    places = [FeaturePlace(**x) for x in hit.places]
    dishes = [FeatureDish(**{**x, "image": dish_image(x["name"])}) for x in hit.dishes]
    if places:
        say = f"{places[0].lead or places[0].name} 가고 싶은 곳 지도에 저장할까요?"
    else:
        names = "·".join(d.name for d in dishes[:2])
        head = "이 방송의 음식은" if hit.sample else "제목에 나온 음식은"
        say = f"{head} {names}{_ida(names)}. 몇 인분으로 정리해 드릴까요?"
    return FeatureEpisode(
        program_id=base.program_id if base else "",
        title=base.title if base else name,
        air_date=base.air_date if base else "",
        status="found",
        places=places,
        dishes=dishes,
        sample=hit.sample,
        say=say,
        about=base.about if base else None,
    )


def culture_note(session: Session, sid: str, pid: str) -> FeatureEpisode:
    """문화 탐방 노트 = 방송 속 유적·전시만."""
    return episode_of(session, sid, pid, kinds=CULTURE_KINDS)


# ---------------------------------------------------------------- 여행: 가고 싶은 곳 지도


def _saved(r: ZonePlace) -> SavedPlace:
    from . import vidmeta

    src = [{"url": r.source_url, "title": r.program_title}] if r.source_url else []
    return SavedPlace(
        id=r.id,
        name=r.name,
        region=r.region,
        kind=r.kind,
        lat=r.lat,
        lng=r.lng,
        sources=src,
        program_title=r.program_title,
        air_date=r.air_date,
        sample=r.sample,
        # 12/21 사용자: 그 곳 실사진(pointbook)이 있으면 영상 썸네일보다 먼저
        image=image_for(r.name)
        or pointbook.photo_url(pointbook.own_photo(r.name))
        or vidmeta.place_thumb(r.name, r.program_title),
    )


def places(session: Session, sid: str) -> PlacesResponse:
    _senior(session, sid)
    rows = session.scalars(
        select(ZonePlace)
        .where(ZonePlace.senior_id == sid, ZonePlace.active.is_(True))
        .order_by(ZonePlace.saved_at)
    ).all()
    # 12/15 사용자: 예전 오답('전설'·'방어')이 저장돼 남아 홈 띠에 뜸 → 곳 이름 규칙을 못 넘는 저장은 목록·띠에서 뺌 (지우진 않음)
    out = [_saved(r) for r in rows if placename.not_word(r.name)]
    # 12/21 사용자: 같은 곳이 두 번 저장돼 무료 2칸을 다 차지함(동시에 두 번 저장된 것) → 이름이 같으면 한 칸, 방송 이름은 있는 쪽 것
    seen: dict[str, SavedPlace] = {}
    for p in out:
        if p.name not in seen:
            seen[p.name] = p
        elif p.program_title and not seen[p.name].program_title:
            seen[p.name] = seen[p.name].model_copy(
                update={"program_title": p.program_title, "air_date": p.air_date}
            )
    out = list(seen.values())
    lines = ["[가고 싶은 곳]"] + [
        f"· {p.name}"
        + (f" ({p.region})" if p.region else "")
        + (f" — {p.program_title}에서" if p.program_title else "")
        for p in out
    ]
    return PlacesResponse(
        places=out,
        share_text="\n".join(lines) if out else "",
        map_credit=OSM_CREDIT if env.real("geocoder") else "",
    )


def save_place(session: Session, sid: str, req: PlaceSaveRequest) -> SavedPlace:
    _senior(session, sid)
    name = req.name.strip()
    if not name:
        raise ValueError("장소 이름이 비어 있어요")
    dup = session.scalars(
        select(ZonePlace).where(
            ZonePlace.senior_id == sid, ZonePlace.name == name, ZonePlace.active.is_(True)
        )
    ).first()
    if dup:
        return _saved(dup)
    row = ZonePlace(senior_id=sid, name=name, region=req.region, kind=req.kind)
    if req.program_id:
        p = _program(session, req.program_id)
        ep = episode.ensure(session, p)
        hit = next((x for x in (ep.places if ep else []) if x.get("name") == name), None)
        row.program_title = episode.base_title(p.title)
        row.air_date = p.start.date().isoformat()
        if hit:
            row.region, row.kind = hit.get("region", ""), hit.get("kind", "")
            row.lat, row.lng = hit.get("lat"), hit.get("lng")
            row.source_url = next((s.get("url", "") for s in hit.get("sources", []) if s.get("url")), "")
            row.sample = bool(ep and ep.sample)
    known = pointbook.place_named(name)
    if known and not row.region:  # 제목에 나온 곳(My Point 사전): 지역·종류·그 곳 좌표
        row.region, row.kind = known.get("region", ""), row.kind or known.get("kind", "")
        row.lat, row.lng = known.get("lat"), known.get("lng")
    if row.lat is None:
        got = make_geocoder().locate(name, row.region)
        row.lat, row.lng = got if got else (None, None)
    # 위치 찾는 동안(몇 초) 같은 곳 저장이 먼저 끝났으면 그걸 씀 (두 번 눌러 두 줄 생기던 것)
    dup = session.scalars(
        select(ZonePlace).where(
            ZonePlace.senior_id == sid, ZonePlace.name == name, ZonePlace.active.is_(True)
        )
    ).first()
    if dup:
        return _saved(dup)
    session.add(row)
    session.commit()
    return _saved(row)


OUTING_MAX = 3  # 하루에 도는 곳 (어르신 걸음에 맞춘 우리 규칙)
OUTING_TIPS = [
    "여는 날과 시간은 가기 전에 전화나 누리집으로 확인해 주세요.",
    f"한 곳에서 넉넉히 쉬어 가시라고 하루 {OUTING_MAX}곳까지만 넣었어요.",
    "폰에서 지도 주소를 누르면 가는 길이 나와요.",
]


def _exact(r: ZonePlace) -> bool:
    """그 곳 자체의 좌표인가. 시연 샘플 좌표(시군청 근처 대략값)는 그 곳 위치가 아니라서 거리·길찾기에 안 씀."""
    if r.lat is None or r.lng is None:
        return False
    return not any(
        abs(r.lat - la) < 1e-4 and abs(r.lng - lo) < 1e-4 for la, lo in SAMPLES["regions"].values()
    )


def _km(a: ZonePlace, b: ZonePlace) -> float | None:
    """두 곳의 직선거리(km). 어느 한쪽이라도 그 곳 좌표가 아니면 None."""
    if not (_exact(a) and _exact(b)):
        return None
    p, q = math.radians(a.lat), math.radians(b.lat)
    h = (
        math.sin((q - p) / 2) ** 2
        + math.cos(p) * math.cos(q) * math.sin(math.radians(b.lng - a.lng) / 2) ** 2
    )
    return 6371.0 * 2 * math.asin(math.sqrt(h))


def _map_url(r: ZonePlace) -> str:
    name = quote(r.name.replace(",", " "))
    if not _exact(r):
        return f"https://map.kakao.com/link/search/{name}"
    return f"https://map.kakao.com/link/to/{name},{r.lat:.5f},{r.lng:.5f}"


def outing(session: Session, sid: str, region: str | None = None) -> OutingResponse:
    """나들이 계획: 담아 둔 곳 중 한 지역을 골라(안 주면 가장 최근에 담은 곳의 지역) 가까운 곳부터 이어 3곳까지.

    AI 를 쓰지 않는다. 순서는 좌표 직선거리로만 정하고, 여는 시간·걸리는 시간은 만들지 않는다."""
    _senior(session, sid)
    rows = session.scalars(
        select(ZonePlace)
        .where(ZonePlace.senior_id == sid, ZonePlace.active.is_(True))
        .order_by(ZonePlace.saved_at, ZonePlace.id)
    ).all()
    regions = list(dict.fromkeys(r.region for r in rows if r.region))
    if not rows:
        return OutingResponse(
            region="",
            stops=[],
            share_text="",
            say="가고 싶은 곳을 먼저 담아 주세요. 여행 방송을 보다가 “담아 줘”라고 하시면 돼요.",
        )
    pick = region if region in regions else rows[-1].region
    # 지역 모르는 곳(화면 보고 찾은 곳 등)은 서로 묶을 근거가 없어 방금 담은 그곳 하나로 (예전에 담은 다른 곳이 끼지 않게)
    left = [r for r in rows if r.region == pick] if pick else [rows[-1]]
    route = [left.pop(0)]  # 먼저 담은 곳에서 출발, 다음은 가장 가까운 곳 (좌표 없는 곳은 담은 순서로 뒤에)
    while left and len(route) < OUTING_MAX:
        far = [(d, i) for i, r in enumerate(left) if (d := _km(route[-1], r)) is not None]
        route.append(left.pop(min(far)[1] if far else 0))

    def stop(i: int, r: ZonePlace, prev: ZonePlace | None) -> OutingStop:
        km = _km(prev, r) if prev is not None else None
        km = None if km is None else round(km, 1) if km < 10 else float(round(km))
        # 샘플 대략 좌표로는 실시간으로 안 찾음 (엉뚱한 동네 가게가 붙지 않게) → 받아 둔 자료(곳 이름)만
        exact = _exact(r)
        found = eats.near(r.lat, r.lng, name=r.name) if exact else eats.saved(r.name)
        far = eats.abroad(r.lat if exact else None, r.lng if exact else None, r.region)
        return OutingStop(
            eats=[OutingEat(**vars(e)) for e in found],
            eats_note=eats.ABROAD_NOTE if far and not found else "",
            order=i + 1,
            name=r.name,
            region=r.region,
            kind=r.kind,
            program_title=r.program_title,
            image=image_for(r.name),
            from_prev_km=km,
            map_url=_map_url(r),
            sample=r.sample,
        )

    stops, lines = [], [f"[나들이 계획] {pick}".rstrip()]
    for i, r in enumerate(route):
        stops.append(stop(i, r, route[i - 1] if i else None))
        km = stops[-1].from_prev_km
        note = [f"‘{r.program_title}’에 나온 곳"] if r.program_title else []
        note += [f"앞 곳에서 직선거리 약 {km:g}km"] if km is not None else []
        lines += [
            f"{i + 1}. {r.name}" + (f" — {', '.join(note)}" if note else ""),
            f"   지도: {stops[-1].map_url}",
        ]
        lines += [
            f"   근처 밥집: {e.name}" + (f" ({e.address})" if e.address else "") + f" · 자료 {e.source}"
            for e in stops[-1].eats
        ]
        lines += [f"   근처 밥집: {stops[-1].eats_note}"] if stops[-1].eats_note else []
    later = [r.name for r in left]
    if later:
        lines.append("다음에 갈 곳: " + ", ".join(later))
    # 둘째 날 (화면용): 미룬 곳을 같은 방식으로 한 번 더 이음. 보내는 글은 그대로 '다음에 갈 곳' 한 줄
    second: list[ZonePlace] = [left.pop(0)] if left else []
    while left and len(second) < OUTING_MAX:
        far = [(d, i) for i, r in enumerate(left) if (d := _km(second[-1], r)) is not None]
        second.append(left.pop(min(far)[1] if far else 0))
    days = [stops] + (
        [[stop(i, r, second[i - 1] if i else None) for i, r in enumerate(second)]] if second else []
    )
    lines.append("· " + OUTING_TIPS[0])
    where = f"{pick} " if pick else ""
    return OutingResponse(
        region=pick,
        stops=stops,
        days=days,
        later=later,
        regions=regions,
        tips=OUTING_TIPS,
        share_text="\n".join(lines),
        say=f"{where}나들이 계획을 {len(stops)}곳으로 짰어요. 내 폰으로 보내 드릴까요?",
        sample=any(r.sample for r in route),
    )


def delete_place(session: Session, sid: str, place_id: int) -> None:
    _senior(session, sid)
    row = session.get(ZonePlace, place_id)
    if row is None or row.senior_id != sid or not row.active:
        raise ProgramNotFound(f"place:{place_id}")
    row.active = False
    session.commit()


# ---------------------------------------------------------------- 요리: 인원수별 레시피 · 장보기

_recipes: dict[tuple[str, str, int], RecipeResponse] = {}
_guides: dict[tuple[str, str], HobbyGuide] = {}


# 12/15: '방송 속 요리를 우리 집 조건으로' — 방송 레시피인 척하지 않고, 방송에서 본 음식의 일반 요리법을 우리 집(식구 수·입맛)에 맞춤
HOME = {"low_salt": "싱겁게", "mild": "덜 맵게", "soft": "부드럽게", "quick": "간단하게"}
_SALTY = ("소금", "간장", "된장", "고추장", "액젓", "젓갈", "굴소스", "쌈장", "새우젓", "국간장")
_HOT = ("고춧가루", "청양고추", "고추장", "고추")


def _home_steps(home: list[str], names: list[str]) -> list[str]:
    """우리 집 조건 요령 (분량은 그대로 두고 — 순서 글의 숫자와 어긋나지 않게 — 줄이는 요령을 그 재료 이름으로 덧붙임)."""
    salty = [x for x in names if any(w in x for w in _SALTY)][:3]
    hot = [x for x in names if any(w in x for w in _HOT)][:2]
    out = []
    for h in home:
        if h == "low_salt":
            what = "·".join(salty) if salty else "짠 양념"
            out.append(f"싱겁게: {what}은 적힌 양의 70%만 넣고, 맛보며 더해요.")
        elif h == "mild" and hot:
            out.append(f"덜 맵게: {'·'.join(hot)}는 절반만 넣어요.")
        elif h == "soft":
            out.append("부드럽게: 재료를 작게 썰고 3~5분 더 익혀요.")
        elif h == "quick":
            out.append("간단하게: 손질된 재료를 쓰면 시간이 줄어요.")
    return out


def home_words(home: list[str]) -> list[str]:
    return [HOME[h] for h in home if h in HOME]


def _any_recipe(ai, dish: str, n: int):
    """(요리법, 기억할지). AI 가 꺼짐·상한·네트워크로 못 줘도 이름에 맞춘 기본 요리법으로 늘 채움 (12/21 사용자: 무조건 나오게)."""
    from . import vidmeta
    from .adapters import basic_for

    hint = ""
    try:
        hint = vidmeta.food_hint(dish)
        r = ai.recipe(dish, n, hint)
        if r.steps and r.ingredients:
            return r, True
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 화면은 비지 않게
        log.warning("요리법 AI 실패 → 기본 요리법: %s (%s)", dish, type(e).__name__)
        return basic_for(dish, n), False
    return basic_for(dish, n), True


def recipe(session: Session, sid: str, req: RecipeRequest) -> RecipeResponse:
    prefs = get_prefs(session, sid)
    dish = req.dish.strip()
    if not dish:
        raise ValueError("음식 이름이 비어 있어요")
    n = req.servings or prefs.servings
    home = [h for h in dict.fromkeys(req.home if req.home is not None else prefs.home) if h in HOME]
    url = ""
    if req.program_id:
        ep = episode.ensure(session, _program(session, req.program_id))
        url = next((d.get("recipe_url", "") for d in (ep.dishes if ep else []) if d.get("name") == dish), "")
    ai = make_ai()
    key = (getattr(ai, "name", ""), dish, n, tuple(home))
    if key not in _recipes:
        r, keep = _any_recipe(ai, dish, n)
        ings = list(r.ingredients)
        shop = r.shopping or [i["name"] for i in ings]
        amount = {i["name"]: i["amount"] for i in ings}
        steps = safe_steps(dish, list(r.steps)) + (
            _home_steps(home, [i["name"] for i in ings]) if r.steps else []
        )
        cond = " · ".join([f"{n}인분", *home_words(home)])
        made = RecipeResponse(
            dish=dish,
            servings=n,
            ingredients=[Ingredient(**i) for i in ings],
            steps=steps,
            shopping=shop,
            # 이름만 보고 맞춘 요리법이면 그렇다고 알림
            label=f"‘{dish}’ 이름에 맞춘 기본 요리법({cond})이에요. 방송 레시피와 다를 수 있어요."
            if getattr(r, "basic", False)
            else f"방송에서 본 요리를 우리 집 조건({cond})으로 맞춘 일반 요리법이에요. 방송 레시피 그대로가 아니에요.",
            home=home_words(home),
            # 내 폰으로 가는 장보기 글에는 분량도 (얼마나 살지 알 수 있게)
            share_text="\n".join(
                [f"[장보기] {dish} {cond}"] + [f"· {x} {amount.get(x, '')}".rstrip() for x in shop]
            )
            if shop
            else "",
            appliance=list(getattr(r, "cook", []) or []),
        )
        if not keep:  # AI 가 잠깐 안 된 것이면 기억하지 않음 → 다음에 다시 물어봄
            return made.model_copy(update={"recipe_url": url, "image": dish_image(dish)})
        _recipes[key] = made
    return _recipes[key].model_copy(update={"recipe_url": url, "image": dish_image(dish)})


# ---------------------------------------------------------------- 배움: 취미 가이드


HOBBY_NAME_MAX = 30  # 이보다 길면 취미 이름이 아니라 영상 제목으로 봄


def _book_guide(topic: str) -> Guide:
    g = guide_named(topic)
    if not g:
        return Guide(topic=topic, steps=[], prep=[], record_tip="")
    return Guide(topic=g["name"], steps=list(g["steps"]), prep=list(g["prep"]), record_tip=g["record_tip"])


def _card_text(card: dict | None) -> str:
    if not card:
        return ""
    names = [n for k in ("places", "animals", "foods", "people", "songs") for n in card.get(k) or []]
    return " ".join([card.get("summary", ""), *names])


def _guide_for(title: str, card: dict | None) -> Guide:
    """12/15 팀원 피드백 3(취미 가이드 내용): 제목 낱말 하나로 고르던 것 → 제목 + 영상 정보 카드(설명 요약)에서
    사전 취미 낱말이 가장 많이 걸리는 것 (제목은 두 배). 카드가 없으면 예전처럼 제목만."""
    text = _card_text(card)
    best, top = None, 0
    for name, g in GUIDES.items():
        hit = sum(2 * title.count(k) + text.count(k) for k in g["keys"])
        if hit > top:
            best, top = name, hit
    if best is None:
        return _book_guide(title)
    g = GUIDES[best]
    return Guide(topic=best, steps=list(g["steps"]), prep=list(g["prep"]), record_tip=g["record_tip"])


def hobby(session: Session, sid: str, topic: str, video_id: str | None = None) -> HobbyGuide:
    """취미 가이드. 건강·병 이야기 방송은 따라 하기를 만들지 않고(12/10: 건강은 답 대신 안내), 모르는 주제는 없다고 알림.
    video_id(또는 제목)로 영상 정보 카드가 있으면 그 방송 내용에 맞는 취미 + 방송 한 줄(about)."""
    from . import vidmeta

    _senior(session, sid)
    topic = topic.strip()
    if HEALTH.search(topic):
        return HobbyGuide(topic=topic, steps=[], prep=[], record_tip="", label=NO_GUIDE_HEALTH)
    card = vidmeta.get(video_id) or vidmeta.by_title(topic)
    about = (card or {}).get("summary", "")
    if card is None and video_id:
        vidmeta.ensure([{"id": video_id, "title": topic}])
    ai = make_ai()
    key = (getattr(ai, "name", ""), topic, about)
    if key not in _guides:
        # 긴 글 = 영상 제목 → AI 에게 '이 제목을 취미로 시작하는 법'을 시키지 않고 사전(guides.json)에서만 찾음
        # 12/15: 사전(guides.json)에 있는 취미는 AI 를 기다리지 않고 바로 (AWS Haiku 5~7초 → 밀리초). 없는 것만 AI
        g = _guide_for(topic, card)
        if not g.steps and len(topic) <= HOBBY_NAME_MAX:
            g = ai.hobby_guide(topic)
        _guides[key] = HobbyGuide(
            topic=g.topic,
            steps=g.steps,
            prep=g.prep,
            record_tip=g.record_tip,
            image=hobby_image(g.topic),
            about=about if g.steps else "",
            **({} if g.steps else {"label": NO_GUIDE}),
        )
    return _guides[key]


# ---------------------------------------------------------------- 추억: 최애 모음 · 공연 일정


def _logs(session: Session, sid: str, day: date, days: int):
    rows = session.scalars(
        select(WatchLog).where(
            WatchLog.senior_id == sid,
            WatchLog.started_at >= _day0(day) - timedelta(days=days),
            WatchLog.started_at < _day0(day),
        )
    ).all()
    return logs_with_titles(session, list(rows))


HANGUL_NAME = re.compile(r"^[가-힣]{2,5}$")


def _people(programs: list[Program], n: int = 3) -> list[str]:
    """편성표 출연자 칸에 적힌 이름 중 많이 나오는 순 (한글 이름만). 지어낸 이름을 보기로 내놓지 않으려고."""
    count: dict[str, int] = defaultdict(int)
    for p in programs:
        for a in dict.fromkeys(p.cast or []):
            if HANGUL_NAME.match(a or ""):
                count[a] += 1
    return [a for a, _ in sorted(count.items(), key=lambda kv: (-kv[1], kv[0]))[:n]]


# 시연 편성표의 날짜와 실제 공연일은 별개다.
def concert_today() -> date:
    return datetime.now(ZoneInfo("Asia/Seoul")).date()


_concert_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="kopis")


def _concerts_by_artist(
    src: Concerts, names: list[str], day: date, days: int
) -> tuple[dict[str, list[Concert]], bool]:
    """조회 순서와 관계없이 방송 출연 순위를 지키고, 일부 실패해도 확인한 일정은 남긴다."""
    tasks = {name: _concert_pool.submit(src.search, name, day, days) for name in names}
    if not tasks:
        return {}, False
    done, pending = wait(tasks.values(), timeout=4)
    for task in pending:
        task.cancel()
    found = {}
    failed = bool(pending)
    for name, task in tasks.items():
        if task in done:
            try:
                if shows := task.result():
                    found[name] = shows
            except SourceError:
                failed = True
    return found, failed


def _show_thumb(title: str, day: date) -> str:
    from . import vmatch, ytsearch

    try:
        pick = vmatch.for_title(title, day)
        if pick and pick.how == "program":
            return pick.id
        hit = ytsearch.cached(title)
        return hit.id if hit else ""
    except Exception:  # noqa: BLE001 — 사진은 덤, 실패해도 목록은 그대로
        return ""


def demo_artists(day: date, days: int = 31) -> list[str]:
    """좋아하는 가수를 안 골랐을 때 보여 줄 가수: 설정값 → 받아 둔 실제 일정이 있는 분 → 후보 목록."""
    first = [env.demo_artist] if env.demo_artist else []
    out = first + [a for a in snapshot_concerts().artists(day, days) or SENIOR_SINGERS[:3] if a not in first]
    return out


def find_concerts(names: list[str], day: date, days: int) -> tuple[dict[str, list[Concert]], str, bool]:
    """실제 KOPIS → 받아 둔 KOPIS 일정 → 시연 샘플. 시연에서 '없어요'로 끝나지 않게 (12/14 사용자).

    돌려주는 출처: kopis | snapshot | sample. sample 은 응답 sample=true 로 남겨 실제 일정으로 오해되지 않게.
    """
    failed = False
    live = make_concerts()
    if not isinstance(live, FakeConcerts):
        found, failed = _concerts_by_artist(live, names, day, days)
        if found:
            return found, "kopis", failed
    snap = snapshot_concerts()
    found = {n: got for n in names if (got := snap.search(n, day, days))}
    if found:
        return found, "snapshot", failed
    demo = DemoConcerts()
    found = {n: got for n in names[:1] if (got := demo.search(n, day, days))}
    return found, "sample", failed


def favorites(session: Session, sid: str, day: date, at: datetime | None = None) -> FavoritesResponse:
    """자주 본 추억 방송(최근 14일 무게) + 좋아하는 가수·배우가 나오는 방송 → 앞으로 7일 방송 시각.

    12/10: 끝난 방송은 '다음 방송'에서 뺌(at). 모을 게 없으면 빈 화면 대신 오늘 남은 추억 방송을 보여 줌."""
    prefs = get_prefs(session, sid)
    memory = BY_KEY["memory"]
    logs = [lg for lg in _logs(session, sid, day, 14) if in_theme(memory, lg)]
    weight = taste.by_series(logs, day)
    titles = {lg.series_key: lg.title for lg in logs}
    ahead = [
        p
        for p in _programs(session, _day0(day), _day0(day) + timedelta(days=7))
        if in_theme(memory, p) and (at is None or p.end > at)
    ]
    candidates = _people(ahead, 12)
    # 고를 보기 = 공연 일정을 보여 줄 수 있는 분 (실제 KOPIS 로 확인된 방송 출연자 → 받아 둔 일정의 가수).
    # 12/16 사용자: 골라 둔 뒤에도 같은 보기를 늘 보여 줌 ('다른 분 고르기' 한 단계 없앰, 배우처럼 공연 없는 분은 안 넣음)
    matched: list[str] = []
    src = make_concerts()
    if candidates and not isinstance(src, FakeConcerts):
        matched = list(_concerts_by_artist(src, candidates, concert_today(), 31)[0])
    people = list(dict.fromkeys(matched + demo_artists(concert_today())))[:3]
    items: dict[str, FavoriteItem] = {}
    for p in ahead:  # 좋아하는 분이 나오는 방송이 먼저 (직접 고른 것)
        who = next((a for a in prefs.artists if a in (p.title or "") or a in " ".join(p.cast or [])), "")
        if who and p.series_key not in items:
            items[p.series_key] = FavoriteItem(
                title=episode.base_title(p.title), series_key=p.series_key, reason=f"좋아하는 {who} 나옴"
            )
    for key, _w in sorted(weight.items(), key=lambda kv: -kv[1])[:5]:
        if key not in items:
            items[key] = FavoriteItem(
                title=episode.base_title(titles[key]), series_key=key, reason="요즘 자주 보신 방송"
            )
    fallback = not items
    for p in ahead:  # 세 칸이 안 차면 오늘 남은 추억 방송으로 채움 (시작 순, 프로그램당 한 칸)
        if p.start >= _day0(day) + timedelta(days=1) or len(items) >= 3:
            break
        if p.series_key not in items:
            items[p.series_key] = FavoriteItem(
                title=episode.base_title(p.title), series_key=p.series_key, reason="오늘 하는 추억 방송"
            )
    for p in ahead:
        if p.series_key in items and len(items[p.series_key].airings) < 3:
            items[p.series_key].airings.append(
                FavoriteAiring(program_id=p.id, title=p.title, start=p.start, channel_id=p.channel_id)
            )
    out = list(items.values())
    if not out:
        return FavoritesResponse(items=[], people=people, say="오늘 남은 추억 방송이 편성표에 없어요.")
    for it in out:  # 12/16 사용자: 카드 사진 = 그 방송 사진 (같은 프로그램 공식 영상일 때만)
        it.thumb = _show_thumb(it.title, day)
    nxt = min((a for it in out for a in it.airings), key=lambda a: a.start, default=None)
    head = (
        "아직 자주 보신 방송이 없어서, 오늘 하는 추억 방송을 모았어요."
        if fallback
        else f"최애 방송 {len(out)}개를 모았어요."
    )
    if nxt and at is not None and nxt.start <= at:
        say = head + f" 지금 ‘{nxt.title}’ 하고 있어요."
    else:
        say = head + (f" 다음은 {_when(nxt.start)} ‘{nxt.title}’예요." if nxt else "")
    return FavoritesResponse(items=out, people=people, say=say)


WEEKDAY = "월화수목금토일"


def _show_when(c: ConcertItem, day: date) -> str:
    first = date.fromisoformat(c.start.replace(".", "-"))
    if first <= day:
        return "지금 공연 중"
    return f"{first.month}월 {first.day}일 {WEEKDAY[first.weekday()]}요일에"


def concerts(session: Session, sid: str, day: date, days: int = 31) -> ConcertsResponse:
    """좋아하는 가수 공연 일정. 안 골랐으면 시연 기본 가수 한 분으로 먼저 보여 줌 (12/14 사용자: '이때 있어요'가 보여야)."""
    prefs = get_prefs(session, sid)
    picked = bool(prefs.artists)
    names = prefs.artists[:5] if picked else demo_artists(day, days)[:3]
    by_artist, source, failed = find_concerts(names, day, days)
    if not picked:  # 기본 가수는 한 분만
        by_artist = dict(list(by_artist.items())[:1])
    found: dict[str, ConcertItem] = {}
    for got in by_artist.values():
        for c in got:
            found.setdefault(c.id, ConcertItem(**c.__dict__))
    out = sorted(found.values(), key=lambda c: c.start)
    lines = []
    for c in out:
        lines += [f"[공연] {c.title}", f"· {c.venue} ({c.area}) {c.start}~{c.end}"]
        if c.times:
            lines.append(f"· {c.times}")
        lines += [f"· 예매처: {s.name} {s.url}".rstrip() for s in c.sellers]  # 예매 대신 해 주기는 추후 연동
    who = ", ".join(list(by_artist)[:2] or names[:2])
    if out:
        say = f"{who} 공연이 {_show_when(out[0], day)} 있어요."
        say += " 내 폰으로 보내 드릴까요?" if picked else " 좋아하는 가수를 고르시면 그분 공연을 찾아 드려요."
    elif failed:
        say = "지금은 공연 일정을 확인하기 어려워요. 잠시 후 다시 시도해 주세요."
    else:
        say = "좋아하는 가수를 알려 주시면 공연 일정을 찾아 드릴게요."
    credit = {
        "kopis": KOPIS_CREDIT,
        "snapshot": f"{KOPIS_CREDIT} · {snapshot_concerts().fetched} 받아 둔 일정",
    }
    return ConcertsResponse(
        artists=list(by_artist) if not picked else prefs.artists,
        picked=picked,
        concerts=out,
        sample=source == "sample",
        source=source,
        share_text="\n".join(lines),
        say=say,
        credit=credit.get(source, ""),
    )


# ---------------------------------------------------------------- 응원: 팬 캘린더


# 경기 방송 = 제목 맨 앞 '[팀:팀]'·'[선수vs선수]'. U+ 편성표의 스포츠 2,377편 중 경기는 이 꼴뿐 (12/10 확인).
MATCH = re.compile(r"^\s*\[\s*([^\[\]:：]{1,12}?)\s*(?:[:：]|vs|VS)\s*([^\[\]:：]{1,12}?)\s*\]")
# 대진이 붙어 있어도 경기 그 자체가 아닌 방송
NOT_MATCH = (
    "하이라이트",
    "다이제스트",
    "리뷰",
    "프리뷰",
    "돌아보기",
    "다시 보는",
    "다시보는",
    "명경기",
    "타임머신",
)
NOT_MATCH += ("리마스터", "클래식", "classic", "rewind", "매거진", "스페셜")
LEAD_TAG = re.compile(r"^\s*(?:\[[^\]]*\]|\(생\)|\(재\))\s*")
YEAR = re.compile(r"(?<!\d)(20\d\d)(?!\d)")


def match_of(title: str, day: date) -> tuple[list[str], str, bool] | None:
    """경기 방송이면 (대진 두 쪽, 대회 이름, 생중계) · 아니면 None. 지난 시즌 경기 재방송도 None."""
    m = MATCH.match(title or "")
    if not m or any(w in title.lower() for w in NOT_MATCH):
        return None
    years = [int(y) for y in YEAR.findall(title)]
    if years and max(years) < day.year - (1 if day.month <= 2 else 0):
        return None
    league = title
    while (cut := LEAD_TAG.sub("", league, count=1)) != league:
        league = cut
    return [m.group(1).strip(), m.group(2).strip()], league.strip(), "(생)" in title


def fan_calendar(
    session: Session, sid: str, day: date, days: int = 7, at: datetime | None = None
) -> FanCalendarResponse:
    """앞으로 7일 경기 방송 (시작 순). 응원 팀이 있으면 그 팀이 대진에 있는 경기만.

    12/10: 스포츠 방송 전부가 아니라 경기 방송만 · 끝난 것은 뺌(at) · 같은 경기 재방은 가장 이른 한 번만."""
    prefs = get_prefs(session, sid)
    sports = BY_KEY["sports"]
    games, seen = [], set()
    for p in _programs(session, _day0(day), _day0(day) + timedelta(days=days)):
        if (at is not None and p.end <= at) or not in_theme(sports, p):
            continue
        found = match_of(p.title, day)
        if not found:
            continue
        sides, league, live = found
        team = next((t for t in prefs.teams if t in sides), "")
        if (prefs.teams and not team) or (key := (*sides, norm(league))) in seen:
            continue
        seen.add(key)
        games.append(
            GameItem(
                program_id=p.id,
                title=p.title,
                start=p.start,
                end=p.end,
                channel_id=p.channel_id,
                team=team,
                sides=sides,
                league=league,
                live=live,
                alert=f"{_when(p.start)} ‘{' 대 '.join(sides)}’ 시작 10분 전에 알려 드려요.",
            )
        )
    if not games:
        say = (
            f"앞으로 {days}일 안에 {', '.join(prefs.teams[:2])} 경기 방송이 편성표에 없어요."
            if prefs.teams
            else f"앞으로 {days}일 안에 경기 방송이 편성표에 없어요."
        )
    else:
        g = games[0]
        name = " 대 ".join(g.sides)
        say = (
            f"지금 ‘{name}’ 경기 방송을 하고 있어요."
            if at is not None and g.start <= at
            else f"다음 경기 방송은 {_when(g.start)} ‘{name}’예요."
        )
    return FanCalendarResponse(teams=prefs.teams, games=games, say=say)


# ---------------------------------------------------------------- 운동: 아침·저녁 운동 방송 · 따라 본 기록


def exercise(session: Session, sid: str, day: date, at: datetime | None = None) -> ExerciseResponse:
    """오늘 남은 운동 방송 + 최근 7일 따라 본 기록. 12/10: 끝난 방송은 뺌(at), 자동으로 틀지 않으니 '틀어 드릴게요' 안 함."""
    _senior(session, sid)
    ex = BY_KEY["exercise"]

    def when(t: datetime) -> str:
        return "morning" if 5 <= t.hour < 11 else ("evening" if 17 <= t.hour < 22 else "other")

    def clock(t: datetime) -> str:  # '아침 6시 00분' · '저녁 5시 30분' · '오후 2시 00분'
        head = {"morning": "아침", "evening": "저녁"}.get(when(t), "오전" if t.hour < 12 else "오후")
        return f"{head} {t.hour % 12 or 12}시 {t.minute:02d}분"

    def slots_of(d: date) -> list[ExerciseSlot]:
        return [
            ExerciseSlot(
                program_id=p.id,
                title=p.title,
                start=p.start,
                end=p.end,
                channel_id=p.channel_id,
                when=when(p.start),
            )
            for p in _programs(session, _day0(d), _day0(d) + timedelta(days=1))
            if in_theme(ex, p) and (at is None or p.end > at)
        ]

    slots = slots_of(day)
    logs = [
        lg
        for lg in _logs(session, sid, day, 7)
        if in_theme(ex, lg) and not lg.cancelled and lg.watched_min >= 5
    ]
    by_day: dict[date, float] = defaultdict(float)
    for lg in logs:
        by_day[lg.started_at.date()] += lg.watched_min
    rec = ExerciseRecord(
        days=len(by_day),
        minutes=int(sum(by_day.values())),
        titles=list(dict.fromkeys(episode.base_title(lg.title) for lg in logs))[:5],
        week=[
            ExerciseDay(day=d, minutes=int(by_day.get(d, 0)))
            for d in (day - timedelta(days=k) for k in range(7, 0, -1))
        ],
    )
    picks = [s for s in slots if s.when != "other"] or slots
    if picks:
        s = picks[0]
        say = (
            f"지금 ‘{s.title}’ 하고 있어요. 같이 따라 해 보세요."
            if at is not None and s.start <= at
            else f"{clock(s.start)}에 ‘{s.title}’ 해요."
        )
    elif at is not None and (tomorrow := slots_of(day + timedelta(days=1))):
        s = next((x for x in tomorrow if x.when == "morning"), tomorrow[0])
        say = f"오늘 운동 방송은 끝났어요. 내일 {clock(s.start)}에 ‘{s.title}’ 해요."
    else:
        say = "오늘 운동 방송은 끝났어요." if at is not None else "오늘은 운동 방송이 없어요."
    if rec.days:
        say += f" 이번 주 {rec.days}일, {rec.minutes}분 따라 하셨어요."
    return ExerciseResponse(slots=slots, record=rec, say=say)


# ---------------------------------------------------------------- 동물 (12/10): 편성표 사실만

# 제목(띄어쓰기 뺀 글자)에 이 말이 있으면 그 동물. 위에서부터 먼저 맞는 것. 없으면 '여러 동물'
ANIMAL_WORDS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("강아지", "animal_dog", ("강아지", "반려견", "개는훌륭", "나쁜개는", "애견", "멍멍", "꿀펫")),
    ("고양이", "animal_cat", ("고양이", "반려묘", "냥이")),
    ("새", "animal_bird", ("철새", "조류", "새들의", "독수리", "펭귄")),
    ("물속 친구", "animal_sea", ("고래", "물고기", "바닷속", "바다동물", "상어", "돌고래")),
    ("야생 동물", "animal_wild", ("야생", "왕국", "사파리", "맹수", "이색동물", "최강자")),
)
ANIMAL_REST = ("여러 동물", "animal_farm")


def _today(session: Session, theme_key: str, day: date, at: datetime | None) -> list[Program]:
    """그 주제의 오늘 방송 중 아직 안 끝난 것 (시작 순)."""
    th = BY_KEY[theme_key]
    return [
        p
        for p in _programs(session, _day0(day), _day0(day) + timedelta(days=1))
        if in_theme(th, p) and (at is None or p.end > at)
    ]


def _airing(session: Session, p: Program, names: dict) -> ThemeAiring:
    if p.channel_id not in names:
        names[p.channel_id] = session.get(Channel, p.channel_id)
    ch = names[p.channel_id]
    return ThemeAiring(
        program_id=p.id,
        title=episode.base_title(p.title),
        channel=ch.name if ch else p.channel_id,
        number=ch.number if ch else None,
        start=p.start,
        end=p.end,
    )


def _first_say(a: ThemeAiring, at: datetime | None) -> str:
    on = at is not None and a.start <= at
    return f"지금 {a.channel}에서 ‘{a.title}’ 하고 있어요." if on else (
        f"{_clock(a.start.strftime('%H:%M'))}에 {a.channel}에서 ‘{a.title}’ 해요."
    )  # fmt: skip


def animals(session: Session, sid: str, day: date, at: datetime | None = None) -> AnimalsResponse:
    """동물 ZONE: 오늘 남은 동물 방송을 제목에 적힌 동물로 묶음. 방송 속에 어떤 동물이 나오는지는 짐작하지 않음."""
    _senior(session, sid)
    names: dict = {}
    found: dict[str, list[ThemeAiring]] = {}
    image = {name: img for name, img, _ in ANIMAL_WORDS} | {ANIMAL_REST[0]: ANIMAL_REST[1]}
    for p in _today(session, "animal", day, at):
        t = norm(p.title)
        name = next((n for n, _, words in ANIMAL_WORDS if any(w in t for w in words)), ANIMAL_REST[0])
        found.setdefault(name, []).append(_airing(session, p, names))
    # 이름이 적힌 동물 먼저(편수 많은 순), '여러 동물'은 맨 뒤
    order = sorted(found, key=lambda n: (n == ANIMAL_REST[0], -len(found[n]), found[n][0].start))
    groups = [
        AnimalGroup(animal=n, image=f"sample:{image[n]}", count=len(found[n]), airings=found[n][:3])
        for n in order
    ]
    if not groups:
        return AnimalsResponse(date=day, groups=[], say="오늘 남은 동물 방송이 없어요.")
    g = groups[0]
    say = f"오늘 {g.animal} 방송이 {g.count}편 있어요. " + _first_say(g.airings[0], at)
    return AnimalsResponse(date=day, groups=groups, say=say)


def reset_caches() -> None:
    _prog_memo.clear()
    _recipes.clear()
    _guides.clear()
