"""ZONE 편성용 영상 목록(video_pool.json)과 광고 목록(ad_pool.json)을 YouTube Data API v3 로 만든다.

    cd backend && uv run python scripts/build_video_pool.py [--dry-run] [--videos-only] [--offline] [--refresh]

- 키: 환경 변수 YOUTUBE_API_KEY, 없으면 backend/.env (youtube_api.py). 출력하지 않는다
- 아래 CHANNELS 의 공식 채널만. search 는 안 쓴다 (playlists · playlistItems · videos = 1단위씩)
- 제외: 퍼가기 불가 · 비공개 · 연령 제한 · 한국에서 차단 · 어린이용(madeForKids) · 생중계 · 거름 규칙(app/zone/video_filter.py)
- 주제·세부 주제는 제목·재생목록 이름 규칙이라 틀린 것이 섞일 수 있다. 눈에 띈 것은 video_filter.py 에 적는다
- 목록은 유튜브 API 서비스 약관에 따라 주기적으로(30일 안에) 다시 만든다
- 12/14 풀 확대: 기존 풀(topic_off.json 뺀 것)을 먼저 유지하고 새 영상만 더한다. ZONE 당 TARGET(150)개 목표, MIN_TARGET(120) 미만이면 멈춤
  (규칙을 풀어서 채우지 않음). 채널 ≤25%·프로그램 키(이름 → 제목 앞 [대괄호] → 끝 #태그)는 ZONE 별 상한. 길이는 20분 이상 약 60%·5~15분 약 20%
- 자동 제외는 video_filter.unfit()(안 맞는 주제 규칙 포함). '(B) ZONE 낱말 없음'은 검토 목록에 표시만 한다
- API 응답은 bench/out/yt_cache 에 저장(30일). 같은 요청은 0단위. --offline 이면 캐시에 없는 요청은 실패, --refresh 면 캐시를 안 읽음
- topic_off.json 에 적힌 영상은 풀 파일에 원래 줄 그대로 남긴다 (후보·선택에서는 빠짐). --videos-only: ad_pool.json 은 다시 만들지도 쓰지도 않음. 검토 목록(제목 있음)은 bench/out/pool_review/ (Git 제외)
"""

import argparse
import csv
import hashlib
import json
import re
import statistics
import sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

import youtube_api as api

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.zone.video_filter import KEEP_IDS, lacks_topic_words, unfit

ZONE_DIR = Path(__file__).resolve().parents[1] / "app" / "zone"
OUT_DIR = Path(__file__).resolve().parents[1] / "bench" / "out"  # Git 제외 (bench/.gitignore 의 out/)
CACHE_DIR = OUT_DIR / "yt_cache"
REVIEW_DIR = OUT_DIR / "pool_review"
CACHE_DAYS = 30  # 유튜브 API 약관: 저장한 응답은 30일 안에만
THEMES = ("food", "memory", "culture", "travel")  # 같은 영상은 앞 테마 하나에만
MIN_SEC, MAX_SEC = 240, 9000
# 풀 크기·상한 (2026-12-14 사용자 승인). 후보가 모자라도 규칙을 풀어 채우지 않고, MIN_TARGET 미만이면 멈춘다
TARGET, MIN_TARGET = 150, 120
CHANNEL_SHARE_MAX = 0.25
PROGRAM_SHARE_MAX = {"food": 0.12, "travel": 0.15, "memory": 0.10, "culture": 0.12}
BIN_TARGET = {"short": 0.20, "mid": 0.20, "long": 0.60}  # 15분 미만(5~15분 섞기) · 15~20분 · 20분 이상
# 탐색 깊이 (이전: 재생목록 8개 × 2쪽, 업로드 4쪽)
LISTS_PER_CHANNEL, LIST_PAGES, UPLOAD_PAGES = 12, 4, 8

# 채널 ID → (이름, 공식이라고 본 근거 = channels.list 의 이름·소개·구독자 2026-12-10, 쓰는 테마, 읽을 재생목록 제목 규칙)
# 뺀 것: '한국맛집K'(@KBS_food) — 소개에 'KBS 공식' 이라 적혀 있지만 채널 스스로의 문구 말고는 확인 못 함
CHANNELS = {
    "UC4LW3sOslC14Vn5bcoNUBkg": ("KBS 다큐", "소개 'KBS 다큐 공식 채널' · ⓒKBS · 283만", ("food", "travel", "culture"), r"밥상|맛|음식|자연|지식|역사"),
    "UCHlSeJxRIXZWMARC2oMwmcQ": ("KBS 교양", "소개 'KBS 교양 공식 채널' · 185만", ("food", "travel", "culture"), r"밥상|맛|요리|먹|동네|여행|건강|생생"),
    "UCFw4M1BJYYdN1YtS8SzlDzg": ("KBS 트래블", "KBS '걸어서 세계속으로' 채널 · 86만", ("travel", "food"), r"걸어서|걸세|맛|먹|여행"),
    "UCFCtZJTuJhE18k8IXwmXTYQ": ("EBS 다큐", "EBS 다큐 대표 채널(EBS 소개문) · 549만", ("food", "travel", "culture"), r"밥|맛|요리|음식|기행|정원|건축|명의"),
    "UCl_tB4AqPkkxuYcJQHz6dMw": ("EBS 교양", "EBS 교양 대표 채널(EBS 소개문) · 310만", ("food", "travel", "culture"), r"밥|맛|요리|음식|기행|장수|취미"),
    "UC-swf20n5xdKW0waeLpXPFQ": ("EBS", "소개 'EBS 공식 유튜브 채널' · 72만", ("food", "travel", "culture"), r"밥|맛|요리|식당|기행|여행"),
    "UCKdvqF-mmgiifS_pinO_bRA": ("EBS 건강", "EBS 명의·귀하신 몸 건강 채널 · 51만", ("culture",), r"EBS ?건강"),
    "UCiV4_cGVt-t-j6jMQ7RCrXw": ("KBS 생로병사의 비밀", "소개 'KBS 생로병사의 비밀 공식 채널' · 88만", ("culture",), r"생로"),
    "UCyehTGXOlmDGDBOavSD1kWQ": ("KBS클래식", "소개 'KBS 한국방송 클래식 전문 채널 · Official' · 5.5만", ("culture",), r"국악|콘서트|오케스트라"),
    "UCG5bAssl2H0wjLG4BEv5ScQ": ("옛드 (MBC)", "소개 '전통 드라마 명가 MBC' · 435만", ("memory",), r"전원일기|수사반장|허준|대장금|사랑이 뭐길래|육남매|상도|서울의 달"),
    "UCn0nlepACCBD6rxj-GUwn5A": ("KBS Drama Classic", "소개에 kbs.co.kr · 214만", ("memory",), r"용의 눈물|태조|첫사랑|TV문학관|목욕탕"),
    "UCmZ19AIj_wcpwRcqG7p9L8g": ("KBS 가요톱10 클래식", "KBS KPOP Classic 채널 · 109만", ("memory",), r"가요톱10|7080|작은 음악회|꿈의 콘서트"),
    "UCR5cyf8hncN_AaQPfmvmlgA": ("KBS 레전드 케이팝", "소개 'official YouTube channel for KBS' · 228만", ("memory",), r"가요무대|7080|열린음악회"),
    "UC33yEDM8q3N8BeMpZMdP66Q": ("TV조선 뮤직", "소개 'TV CHOSUN 음악전문채널 · ©TV CHOSUN' · 93만", ("memory",), r"트롯|트로트"),
    "UCsxbX6QnOLal_qzzMK9AR9g": ("MBN MUSIC", "소개 'MBN 공식 음악 채널' · 238만", ("memory",), r"트롯|가요"),
    "UCp3Vy7dFjIheDLbMekpdMQw": ("KBS 같이삽시다", "소개 'KBS 시니어 공식채널' · 193만", ("food", "memory"), r"밥상|요리|레시피|노래|추억"),
}  # fmt: skip
EXTRA_CHANNELS: dict[str, tuple] = {  # 12/14 사용자 승인 (search.list 로 찾고 channels.list 로 확인한 ID, 재생목록은 전부)
    "UCLUJsGYtuS2vRovTGqSCbbw": ("농촌진흥청", "소개 '농촌진흥청 공식 유튜브 채널' · rda.go.kr · 구독자 91천 (channels.list 2026-12-14)", ("food",), r"."),
    "UCMYWTWEIyAhd98yifsq6vEg": ("한식진흥원", "소개에 hansik.or.kr (공공기관 주소) · 구독자 19천 (channels.list 2026-12-14)", ("food",), r"."),
    "UC2MDW7cjUSt7_Q2F7Cg2Iaw": ("한국관광공사TV", "소개 '한국관광공사 공식 유튜브 채널' · 구독자 93천 (channels.list 2026-12-14)", ("travel",), r"."),
    "UCxWZbyZ-UhohFp3BYNh2d7Q": ("국가유산청", "소개 '국가유산청이 운영하는 공식 유튜브 채널' · 구독자 64천 (channels.list 2026-12-14)", ("travel",), r"."),
    "UCrBI3umiAJ6GcwD7jmD3AmQ": ("한국영상자료원(KOFA)", "소개 '한국영상자료원 채널입니다' (사용자 승인 12/14) · 구독자 38천 (channels.list 2026-12-14)", ("memory",), r"."),
    "UCjXHIWPMZPyU3jWN4iz2JEA": ("국립민속박물관", "소개에 영문 기관명 National Folk Museum of Korea (사용자 승인 12/14) · 구독자 23천 (channels.list 2026-12-14)", ("memory",), r"."),
    "UCmN4xFSlmWw-_d2riM-ep0A": ("국립국악원", "소개 '국립국악원 공식 유튜브 채널' · 구독자 75천 (channels.list 2026-12-14)", ("culture",), r"."),
    "UC7Pc7sflxGNdgh-ep_jlbEg": ("국립중앙박물관", "소개에 영문 기관명 National Museum of Korea (사용자 승인 12/14) · 구독자 101천 (channels.list 2026-12-14)", ("culture",), r"."),
    "UCUn8h6aG6rCM1zvXKIuNpVQ": ("예술의전당", "소개 '예술의전당 공식 유튜브' · 구독자 16천 (channels.list 2026-12-14)", ("culture",), r"."),
}  # fmt: skip
LG = ("UCrIAnDo3VuWex3fywkGpB1g", "LG전자")  # 소개 'LG전자 공식 유튜브 채널' · 49.6만

KW = {
    "food": r"밥상|요리|맛집|맛있|음식|레시피|밥|김치|국수|반찬|백반|장터|식당|손맛|별미|한 ?끼|먹거리|먹는|국밥|찌개",
    "travel": r"기행|여행|세계|걸어서|한 ?바퀴|트레킹|섬|마을|풍경|따라 떠|도시|둘레길",
    "memory": r"전원일기|수사반장|허준|대장금|사랑이 뭐길래|육남매|상도|서울의 ?달|용의 눈물|태조|첫사랑|문학관|전설의 고향|목욕탕"
    r"|가요|7080|트로트|트롯|콘서트|노래|명곡|추억|그 시절|메들리|음악회|영웅시대",
    "culture": r"건강|명의|생로병사|정원|꽃|원예|텃밭|클래식|교향|국악|연주|공예|장인|취미|그림|미술|관절|혈압|당뇨|치매|수면|걷기|근육|식단|협주|합창",
}
DEFAULT = {  # 제목 낱말이 없어도 그 테마로 보는 채널
    "memory": {"UCG5bAssl2H0wjLG4BEv5ScQ", "UCn0nlepACCBD6rxj-GUwn5A", "UCmZ19AIj_wcpwRcqG7p9L8g", "UCR5cyf8hncN_AaQPfmvmlgA"},
    "culture": {"UCiV4_cGVt-t-j6jMQ7RCrXw", "UCKdvqF-mmgiifS_pinO_bRA", "UCyehTGXOlmDGDBOavSD1kWQ"},
    "travel": {"UCFw4M1BJYYdN1YtS8SzlDzg"},
}  # fmt: skip
OLD_DRAMA = r"전원일기|수사반장|허준|대장금|사랑이 뭐길래|육남매|상도|서울의 ?달|용의 눈물|태조 ?왕건|첫사랑|젊은이의 양지|목욕탕집|보고 ?또 ?보고|TV문학관|전설의 고향|영웅시대"
TRUST_CHANNELS = {
    c for ids in DEFAULT.values() for c in ids
}  # (B) 낱말 확인을 면제하는 믿는 채널 (제목 낱말 없이도 그 ZONE 으로 보는 채널)
DRAMA_CHANNELS = {"UCG5bAssl2H0wjLG4BEv5ScQ", "UCn0nlepACCBD6rxj-GUwn5A"}
PROGRAMS = (
    "한국인의 밥상", "동네 한 바퀴", "백반기행", "한국기행", "세계테마기행", "걸어서 세계속으로", "가요무대", "콘서트7080", "가요톱10",
    "열린음악회", "생로병사의 비밀", "명의", "전원일기", "수사반장", "허준", "대장금", "사랑이 뭐길래", "육남매", "상도", "용의 눈물",
    "태조 왕건", "TV문학관", "영웅시대", "미스터트롯", "미스트롯",
)  # fmt: skip

AD_CATEGORIES = (  # (분류, 어울리는 ZONE, [(제목 규칙, 제품)])
    ("주방", ["food"], [(r"얼음 ?정수기", "얼음정수기"), (r"정수기", "정수기"), (r"냉장고|김치톡톡", "냉장고"), (r"식기 ?세척", "식기세척기"), (r"광파|오븐", "광파오븐"), (r"전기레인지|인덕션", "전기레인지")]),
    ("TV", ["memory", "travel", "culture"], [(r"올레드|OLED", "올레드 TV"), (r"스탠바이 ?미", "스탠바이미"), (r"QNED|LG TV", "TV")]),
    ("생활", ["travel", "memory", "culture"], [(r"스타일러", "스타일러"), (r"워시콤보|워시타워|세탁기|트롬", "세탁·건조기"), (r"청소기|코드제로|로보킹", "청소기"), (r"제습기", "제습기")]),
    ("공기·건강", ["culture", "memory"], [(r"공기 ?청정", "공기청정기"), (r"휘센|에어컨|콜드프리", "에어컨"), (r"바스 ?에어", "욕실 공기 시스템"), (r"안마|메디|프라엘", "건강 기기"), (r"가습", "가습기")]),
)  # fmt: skip
AD_BAD = re.compile(
    r"ASMR|[Tt]easer|티저|#|챌린지|인턴|앰버서더|Real Test|ART|전파사|메이킹|비하인드|인터뷰|사용법|꿀팁|방법|속보|썰|리뷰|세척 서비스|가전 세척"
    r"|AI DOL|실태|담당자|알바|배우들|쉬운|설치|클래스|현장|공개합니다|출시 기념|이벤트|게이밍|모니터"
)
AD_PER_CATEGORY = 7


def seconds(iso: str) -> int:
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    if not m:
        return 0
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


def pages(resource: str, limit: int, **params):
    token = None
    for _ in range(limit):
        got = api.call(resource, maxResults=50, **params, **({"pageToken": token} if token else {}))
        yield from got.get("items", [])
        token = got.get("nextPageToken")
        if not token:
            return


def playlist_ids(playlist: str, limit: int) -> list[str]:
    try:
        return [
            i["contentDetails"]["videoId"]
            for i in pages("playlistItems", limit, part="contentDetails", playlistId=playlist)
        ]
    except api.ApiError as e:
        if "404" in str(e):
            return []
        raise


_INDEX: dict[str, dict] | None = None
USE_INDEX = True  # --refresh 면 끔
OFFLINE = False  # --offline: 캐시에 없는 영상 ID 는 받지 않고 건너뜀 (처음 받을 때 API 가 안 돌려준 비공개·삭제 영상)
SKIPPED = Counter()


def _video_index() -> dict[str, dict]:
    """저장해 둔(30일 안) 영상 상세 응답 전부를 영상 ID 로 찾을 수 있게. 요청 묶음이 달라도 같은 영상은 다시 안 받는다."""
    global _INDEX
    if _INDEX is None:
        _INDEX = {}
        limit = date.today() - timedelta(days=CACHE_DAYS)
        for path in sorted(CACHE_DIR.glob("videos_*.json")):
            saved = json.loads(path.read_text(encoding="utf-8"))
            if date.fromisoformat(saved["fetched"]) >= limit:
                for item in saved["data"].get("items", []):
                    if "contentDetails" in item and "status" in item:
                        _INDEX[item["id"]] = item
    return _INDEX


def details(ids: list[str]) -> list[dict]:
    index = _video_index() if USE_INDEX else {}
    out = [index[i] for i in ids if i in index]
    missing = [i for i in ids if i not in index]
    if OFFLINE:
        SKIPPED["영상 상세"] += len(missing)
        return out
    for i in range(0, len(missing), 50):
        got = api.call("videos", part="snippet,contentDetails,status", id=",".join(missing[i : i + 50])).get(
            "items", []
        )
        out += got
        if USE_INDEX:
            index.update({v["id"]: v for v in got})
    return out


def playable(v: dict) -> bool:
    status, content = v["status"], v["contentDetails"]
    region = content.get("regionRestriction", {})
    return (
        status.get("embeddable", False)
        and status.get("privacyStatus") == "public"
        and not status.get("madeForKids", False)
        and content.get("contentRating", {}).get("ytRating") != "ytAgeRestricted"
        and "KR" not in region.get("blocked", [])
        and ("allowed" not in region or "KR" in region["allowed"])
        and v["snippet"].get("liveBroadcastContent", "none") == "none"
    )


def program_of(text: str, channel: str) -> str:
    flat = re.sub(r"\s", "", text)
    for p in PROGRAMS:
        if p.replace(" ", "") in flat:
            return p
    return {
        "UCFw4M1BJYYdN1YtS8SzlDzg": "걸어서 세계속으로",
        "UCiV4_cGVt-t-j6jMQ7RCrXw": "생로병사의 비밀",
    }.get(channel, "")


def facets_of(theme: str, text: str, program: str, channel: str) -> list[str]:
    def has(pat: str) -> bool:
        return re.search(pat, text) is not None

    f = []
    if theme == "food":
        f += ["맛집"] if has(r"맛집|식당|백반|노포|밥집") else []
        f += ["향토음식"] if has(r"밥상|향토|고향|토속|제철|바다|섬|산골") else []
        f += ["시장"] if has(r"시장|장터|오일장") else []
        f += ["집밥"] if has(r"레시피|만드는|만들|집밥|반찬|김치|요리") else []
    elif theme == "travel":
        abroad = program in ("세계테마기행", "걸어서 세계속으로") or has(
            r"세계|일본|중국|유럽|프랑스|이탈리아|스페인|베트남|태국|인도|미국|남미|아프리카|몽골|튀르키예|그리스|스위스|호주|뉴질랜드|캐나다|멕시코|페루|이집트|타이완"
        )
        f.append("해외여행" if abroad and program not in ("한국기행", "동네 한 바퀴") else "국내여행")
        f += ["문화유산"] if has(r"유산|역사|궁|사찰|성곽|고대|문화재|유적|박물관") else []
    elif theme == "memory":
        f += ["옛드라마"] if has(OLD_DRAMA) else []
        f += ["옛가요"] if has(r"가요|7080|콘서트|노래|명곡|음악회") else []
        f += ["트로트"] if has(r"트로트|트롯|가요무대") else []
        f += ["옛이야기"] if has(r"그 시절|추억|옛날|옛 ") else []
    else:
        if channel in ("UCiV4_cGVt-t-j6jMQ7RCrXw", "UCKdvqF-mmgiifS_pinO_bRA") or has(
            r"건강|명의|생로병사|혈압|당뇨|치매|관절"
        ):
            f.append("건강")
        if has(r"국악|판소리|가야금|해금"):
            f.append("국악")
        elif has(r"클래식|교향|협주|연주|심포니|오케스트라|합창"):
            f.append("클래식")
        f += ["취미"] if has(r"정원|꽃|원예|텃밭|공예|장인|취미|그림|미술") else []
    return f


def collect_videos() -> dict[str, list[dict]]:
    """테마 → 후보 (재생할 수 있고 걸러지지 않은 것)."""
    pool: dict[str, dict[str, dict]] = defaultdict(dict)
    for cid, (name, _why, themes, playlist_rule) in {**CHANNELS, **EXTRA_CHANNELS}.items():
        lists = [
            (p["id"], p["snippet"]["title"])
            for p in pages("playlists", 3, part="snippet", channelId=cid)
            if re.search(playlist_rule, p["snippet"]["title"])
            and not re.search(r"예고|[Ss]horts|쇼츠", p["snippet"]["title"])
        ][:LISTS_PER_CHANNEL]
        source: dict[str, str] = {}  # 영상 ID → 재생목록 이름 (업로드 목록은 빈 이름)
        for pid, title in lists:
            for v in playlist_ids(pid, LIST_PAGES):
                source.setdefault(v, title)
        for v in playlist_ids("UU" + cid[2:], UPLOAD_PAGES):
            source.setdefault(v, "")
        for v in details(list(source)):
            title, sec = v["snippet"]["title"], seconds(v["contentDetails"].get("duration", ""))
            if not MIN_SEC <= sec <= MAX_SEC or not playable(v):
                continue
            listed = source.get(v["id"], "")
            for theme in themes:
                # 주제는 제목이 먼저. 재생목록 이름은 음식·여행에서만 보조 (잡다한 재생목록이 많음)
                text = title + (
                    " " + listed if theme in ("food", "travel") and re.search(KW[theme], listed) else ""
                )
                if not (re.search(KW[theme], text) or cid in DEFAULT.get(theme, ())):
                    continue
                if cid in DRAMA_CHANNELS and not re.search(OLD_DRAMA, title + " " + listed):
                    continue
                program = program_of(title + " " + listed, cid)
                facets = facets_of(theme, text + " " + listed, program, cid)
                if not facets:
                    continue
                if why := unfit(
                    theme,
                    title,
                    v["snippet"]["channelTitle"],
                    source.get(v["id"], ""),
                    v["id"],
                    program,
                    cid in TRUST_CHANNELS,
                ):
                    REJECTS[why] += 1
                    continue
                pool[theme][v["id"]] = {
                    "zone": theme, "id": v["id"], "title": title, "channel": v["snippet"]["channelTitle"],
                    "channel_id": cid, "program": program, "facets": facets, "duration_sec": sec, "_list": listed,
                    "_in": "채널 기본" if cid in DEFAULT.get(theme, ()) else "제목·재생목록 낱말",
                }  # fmt: skip
        print(f"  {name}: 재생목록 {len(lists)}개 · 영상 {len(source)}개 확인", flush=True)
    return {t: list(pool[t].values()) for t in THEMES}


REJECTS: Counter = Counter()  # 거름 이유 → 영상 수 (숫자만 출력)
CACHED: Counter = Counter()  # 캐시에서 읽은 호출 수


def install_cache(offline: bool = False, refresh: bool = False, cache_dir: Path | None = None) -> None:
    """api.call 을 응답 저장판으로 바꾼다. 키는 헤더로만 가서 저장 파일에 들어가지 않는다."""
    real = getattr(api.call, "_real", api.call)  # 두 번 불러도 겹쳐 씌우지 않음
    root = cache_dir or CACHE_DIR

    def cached(resource: str, **params):
        blob = json.dumps([resource, sorted(params.items())], ensure_ascii=False)
        path = root / f"{resource}_{hashlib.sha1(blob.encode()).hexdigest()[:24]}.json"
        if not refresh and path.exists():
            saved = json.loads(path.read_text(encoding="utf-8"))
            if date.fromisoformat(saved["fetched"]) >= date.today() - timedelta(days=CACHE_DAYS):
                CACHED[resource] += 1
                return saved["data"]
        if offline:
            raise api.ApiError(f"오프라인: 캐시에 없는 요청 ({resource})")
        got = real(resource, **params)
        root.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps({"fetched": date.today().isoformat(), "data": got}, ensure_ascii=False),
            encoding="utf-8",
        )
        return got

    cached._real = real  # type: ignore[attr-defined]
    api.call = cached


def program_key(row: dict) -> str:
    """프로그램 점유율을 세는 키: 프로그램 이름 → 제목 앞 [대괄호] → 제목 끝 #태그. 없으면 빈 글자(상한 없이 채널 상한만)."""
    if row.get("program"):
        return row["program"]
    title = row["title"]
    m = re.match(r"\s*\[([^\]]{2,16})\]", title) or re.search(r"#([가-힣A-Za-z0-9_]{3,16})\s*$", title)
    return m.group(1) if m else ""


def length_bin(sec: float) -> str:
    m = sec / 60
    return "short" if m < 15 else "mid" if m < 20 else "long"


def title_key(row: dict) -> str:
    return re.sub(r"[^가-힣]", "", row["title"])[:14] or row["id"]


def select_zone(
    zone: str, existing: list[dict], candidates: list[dict], used_ids: set[str], target: int = TARGET
) -> list[dict]:
    """기존 영상을 먼저 두고 새 영상만 더한다. 새 영상은 상한을 안 넘는 것 중 길이 구성이 목표에 가장 모자란 쪽, 그다음 덜 쓴 채널·프로그램 순.
    목표에 못 미치면 규칙을 풀지 않고 거기서 멈춘다. 기존 영상이 상한을 넘으면 그대로 두고(보고만) 그 그룹엔 새 영상을 안 더한다."""
    chosen = list(existing)
    ch_cap, pg_cap = int(CHANNEL_SHARE_MAX * target), int(PROGRAM_SHARE_MAX[zone] * target)
    ch = Counter(r["channel_id"] for r in chosen)
    pg = Counter(k for r in chosen if (k := program_key(r)))
    bins = Counter(length_bin(r["duration_sec"]) for r in chosen)
    titles = {title_key(r) for r in chosen}
    pool = sorted((r for r in candidates if r["id"] not in used_ids), key=lambda r: r["id"])
    added: list[dict] = []
    while len(chosen) < target:
        best, best_score = None, None
        n = max(len(chosen), 1)
        for r in pool:
            k = program_key(r)
            if (
                r["id"] in used_ids
                or ch[r["channel_id"]] >= ch_cap
                or (k and pg[k] >= pg_cap)
                or title_key(r) in titles
            ):
                continue
            deficit = BIN_TARGET[length_bin(r["duration_sec"])] - bins[length_bin(r["duration_sec"])] / n
            score = (r["id"] in KEEP_IDS, round(deficit, 6), -ch[r["channel_id"]], -(pg[k] if k else 0))
            if best_score is None or score > best_score:
                best, best_score = r, score
        if best is None:
            break
        chosen.append(best)
        added.append(best)
        used_ids.add(best["id"])
        ch[best["channel_id"]] += 1
        if k := program_key(best):
            pg[k] += 1
        bins[length_bin(best["duration_sec"])] += 1
        titles.add(title_key(best))
    # 목표에 못 미쳐 크기가 줄었으면 상한(비율)을 실제 크기로 다시 보고, 새로 더한 것만 덜어 낸다
    while added:
        size = len(chosen)
        cap_c, cap_p = int(CHANNEL_SHARE_MAX * size), int(PROGRAM_SHARE_MAX[zone] * size)
        ch = Counter(r["channel_id"] for r in chosen)
        pg = Counter(k for r in chosen if (k := program_key(r)))
        over = next(
            (
                r
                for r in reversed(added)
                if ch[r["channel_id"]] > cap_c or ((k := program_key(r)) and pg[k] > cap_p)
            ),
            None,
        )
        if over is None:
            break
        chosen.remove(over)
        added.remove(over)
        used_ids.discard(over["id"])
    return chosen


def shares(rows: list[dict], zone: str) -> dict:
    n = max(len(rows), 1)
    ch = Counter(r["channel_id"] for r in rows)
    pg = Counter(k for r in rows if (k := program_key(r)))
    d = [r["duration_sec"] / 60 for r in rows] or [0]
    return {
        "n": len(rows), "channels": len(ch), "top_channel": round(max(ch.values(), default=0) / n, 3),
        "programs": len(pg), "keyless": round(sum(1 for r in rows if not program_key(r)) / n, 3),
        "top_program": round(max(pg.values(), default=0) / n, 3), "over_20": round(sum(x >= 20 for x in d) / n, 3),
        "five_to_15": round(sum(5 <= x < 15 for x in d) / n, 3), "median_min": round(statistics.median(d), 1),
    }  # fmt: skip


def load_existing() -> dict[str, list[dict]]:
    """지금 풀에서 topic_off.json(사람이 뺀 것)을 뺀 영상 = 먼저 유지할 기존 영상. 두 파일은 읽기만 한다."""
    pool = json.loads((ZONE_DIR / "video_pool.json").read_text(encoding="utf-8"))["videos"]
    off = json.loads((ZONE_DIR / "topic_off.json").read_text(encoding="utf-8")).get("off", {})
    out: dict[str, list[dict]] = defaultdict(list)
    for r in pool:
        if r["id"] not in off.get(r["zone"], {}):
            out[r["zone"]].append(
                {k: v for k, v in r.items() if k not in ("checked", "embed_url", "watch_url")} | {"_list": ""}
            )
    return out


def topic_off_rows() -> list[dict]:
    """topic_off.json 에 적힌 영상의 풀 파일 속 원래 줄. 풀 파일에 그대로 남겨 둔다 (topic.py 가 실행할 때 거름 · 다른 코드가 영상 ID 로 찾음)."""
    pool = json.loads((ZONE_DIR / "video_pool.json").read_text(encoding="utf-8"))["videos"]
    off = json.loads((ZONE_DIR / "topic_off.json").read_text(encoding="utf-8")).get("off", {})
    return [r for r in pool if r["id"] in off.get(r["zone"], {})]


def blocked_ids() -> set[str]:
    off = json.loads((ZONE_DIR / "topic_off.json").read_text(encoding="utf-8")).get("off", {})
    return {i for rows in off.values() for i in rows}


def revalidate(existing: dict[str, list[dict]]) -> tuple[dict[str, list[dict]], Counter]:
    """기존 영상이 지금도 재생 가능하고 새 거름 규칙에 안 걸리는지 (영상 상세 1단위/50개)."""
    ids = [r["id"] for rows in existing.values() for r in rows]
    alive = {v["id"]: v for v in details(ids)}
    dropped: Counter = Counter()
    out: dict[str, list[dict]] = {}
    for zone, rows in existing.items():
        keep = []
        for r in rows:
            v = alive.get(r["id"])
            if v is None or not playable(v):
                dropped["더는 재생 못 함"] += 1
            elif why := unfit(
                zone, r["title"], r["channel"], "", r["id"], r["program"], r["channel_id"] in TRUST_CHANNELS
            ):
                dropped[why] += 1
            else:
                keep.append(r)
        out[zone] = keep
    return out, dropped


def collect_ads() -> list[dict]:
    cid = LG[0]
    ids = playlist_ids("UU" + cid[2:], 40)
    got: dict[str, list[dict]] = defaultdict(list)
    seen: set[str] = set()
    rows = sorted(details(ids), key=lambda v: v["snippet"]["publishedAt"], reverse=True)  # 새 광고 먼저
    for v in rows:
        title, sec = v["snippet"]["title"], seconds(v["contentDetails"].get("duration", ""))
        if not 15 <= sec <= 60 or not playable(v) or AD_BAD.search(title):
            continue
        hit = next(
            ((c, z, p) for c, z, rules in AD_CATEGORIES for pat, p in rules if re.search(pat, title)), None
        )
        key = re.sub(r"\W", "", title.lower())
        if not hit or key in seen:
            continue
        seen.add(key)
        category, zones, product = hit
        got[category].append(
            {"id": v["id"], "title": title, "channel": v["snippet"]["channelTitle"], "duration_sec": sec,
             "product_category": category, "product": product, "zones": zones}
        )  # fmt: skip
    out = []
    for category, _zones, _rules in AD_CATEGORIES:
        by_product: dict[str, list[dict]] = defaultdict(list)
        for r in got[category]:
            by_product[r["product"]].append(r)
        chosen: list[dict] = []
        while len(chosen) < AD_PER_CATEGORY and any(by_product.values()):  # 제품을 돌아가며
            for p in sorted(by_product):
                if by_product[p] and len(chosen) < AD_PER_CATEGORY:
                    chosen.append(by_product[p].pop(0))
        print(f"  광고 {category}: 후보 {len(got[category])} → {len(chosen)}")
        out += chosen
    return out


def finish(row: dict, today: str) -> dict:
    row = {k: v for k, v in row.items() if not k.startswith("_")}
    return {**row, "checked": today, "embed_url": f"https://www.youtube.com/embed/{row['id']}?rel=0",
            "watch_url": f"https://www.youtube.com/watch?v={row['id']}"}  # fmt: skip


def write(name: str, note: str, key: str, rows: list[dict]) -> None:
    text = json.dumps({"_설명": note, key: rows}, ensure_ascii=False, indent=1)
    (ZONE_DIR / name).write_text(text + "\n", encoding="utf-8", newline="\n")


def write_review(new_rows: dict[str, list[dict]], name: str = "new_videos.csv") -> Path:
    """새로 들어온 영상의 검토용 목록 (제목 있음 → Git 제외 폴더 bench/out/pool_review/)."""
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    path = REVIEW_DIR / name
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(
            [
                "zone",
                "video_id",
                "title",
                "channel",
                "minutes",
                "program_key",
                "facets",
                "why_in",
                "B_not_passed",
            ]
        )
        for zone, rows in new_rows.items():
            for r in sorted(rows, key=lambda r: (r["channel"], program_key(r), r["id"])):
                b = lacks_topic_words(
                    zone, r["title"], r.get("program", ""), r["channel_id"] in TRUST_CHANNELS
                )
                w.writerow([zone, r["id"], r["title"], r["channel"], round(r["duration_sec"] / 60, 1), program_key(r), "/".join(r["facets"]),
                            r.get("_in", ""), "(B) 미통과" if b else ""])  # fmt: skip
    return path


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--dry-run", action="store_true", help="video_pool.json 을 쓰지 않음 (검토 목록·숫자는 만듦)"
    )
    ap.add_argument(
        "--videos-only", action="store_true", help="영상만 다시 만듦: 광고(ad_pool.json)는 읽지도 쓰지도 않음"
    )
    ap.add_argument("--offline", action="store_true", help="캐시에 없는 요청이 있으면 실패 (API 0단위 보장)")
    ap.add_argument("--refresh", action="store_true", help="캐시를 읽지 않고 새로 받음")
    ap.add_argument(
        "--review-name", default="new_videos.csv", help="검토 목록 파일 이름 (bench/out/pool_review/ 아래)"
    )
    a = ap.parse_args()
    global USE_INDEX, OFFLINE
    USE_INDEX = not a.refresh
    OFFLINE = a.offline
    install_cache(offline=a.offline, refresh=a.refresh)
    today = date.today().isoformat()
    final: dict[str, list[dict]] = {}
    before: dict[str, list[dict]] = {}
    ads: list[dict] = []
    dropped: Counter = Counter()
    try:
        blocked = blocked_ids()
        off_rows = topic_off_rows()
        existing, dropped = revalidate(load_existing())
        before = {z: list(existing.get(z, [])) for z in THEMES}
        pool = collect_videos()
        used = {r["id"] for rows in existing.values() for r in rows}
        for theme in THEMES:
            final[theme] = select_zone(
                theme,
                existing.get(theme, []),
                [r for r in pool[theme] if r["id"] not in blocked],
                used,
                TARGET,
            )
        if not a.videos_only:
            ads = [finish(r, today) for r in collect_ads()]
    except api.ApiError as e:
        print("API 오류:", e)
        return 1
    finally:
        print(
            "쓴 할당량 단위:",
            sum(api.USED.values()),
            dict(api.USED),
            "· 캐시에서 읽은 호출",
            sum(CACHED.values()),
        )
    if SKIPPED:
        print("캐시에 없어 건너뛴 영상 ID 수 (처음 받을 때 API 가 안 돌려준 것):", dict(SKIPPED))
    print("거름 이유별 영상 수:", dict(REJECTS.most_common()), "· 기존 영상 중 빠진 것:", dict(dropped))
    new_rows = {z: [r for r in final[z] if r["id"] not in {x["id"] for x in before[z]}] for z in THEMES}
    review = write_review(new_rows, a.review_name)
    short = {z: len(final[z]) for z in THEMES if len(final[z]) < MIN_TARGET}
    print(
        "ZONE | 기존 → 지금 (새로 +) | 채널 수 · 최다 채널 몫 | 프로그램 키 · 최다 몫 · 키 없음 | 20분↑ · 5~15분 · 중앙값"
    )
    for z in THEMES:
        b, n = shares(before[z], z), shares(final[z], z)
        print(f"{z} | {b['n']} → {n['n']} (+{len(new_rows[z])}) | {n['channels']} · {n['top_channel']:.0%} | {n['programs']} · {n['top_program']:.0%} · {n['keyless']:.0%} "
              f"| {n['over_20']:.0%} · {n['five_to_15']:.0%} · {n['median_min']}분")  # fmt: skip
        cap = int(PROGRAM_SHARE_MAX[z] * n["n"])
        pg = Counter(k for r in final[z] if (k := program_key(r)))
        if over := {k: c for k, c in pg.items() if c > cap}:
            print(
                f"   기존 영상 유지 때문에 프로그램 상한({PROGRAM_SHARE_MAX[z]:.0%}={cap}개) 초과: {len(over)}개 그룹, 최대 {max(over.values())}개"
            )
        if max(Counter(r["channel_id"] for r in final[z]).values(), default=0) > int(
            CHANNEL_SHARE_MAX * n["n"]
        ):
            print(f"   채널 상한({CHANNEL_SHARE_MAX:.0%}) 초과 그룹 있음")
    print("검토 목록:", review)
    if short:
        print(
            f"멈춤: 후보가 모자라 ZONE {short} 가 최소 {MIN_TARGET}개에 못 미침 (규칙을 풀어 채우지 않음). 풀 파일은 안 씀"
        )
        for z in short:
            by_ch = dict(Counter(r["channel"] for r in final[z]).most_common())
            print(
                f"   {z}: 후보 {len(pool[z])}개 중 {len(final[z])}개 선택 → {MIN_TARGET}개까지 {MIN_TARGET - len(final[z])}개 부족 · 채널별 {by_ch}"
            )
        return 2
    if a.dry_run:
        print("(--dry-run: 풀 파일을 쓰지 않음)")
        return 0
    videos = [finish(r, today) for z in THEMES for r in final[z]]
    for z in THEMES:  # topic_off 영상은 원래 줄 그대로 (checked 날짜도 안 바꿈)
        videos += [r for r in off_rows if r["zone"] == z]
    write(
        "video_pool.json",
        "ZONE 편성용 유튜브 영상. scripts/build_video_pool.py 가 YouTube Data API v3 로 만듦 — 손으로 고치지 말 것. "
        "checked = API 로 퍼가기 허용·공개·한국 재생 가능을 확인한 날. 영상은 저장하지 않고 유튜브 재생기로만 튼다.",
        "videos",
        videos,
    )
    if not a.videos_only:
        write(
            "ad_pool.json",
            "광고 후보(LG전자 공식 유튜브 채널 15~60초). scripts/build_video_pool.py 가 만듦 — 손으로 고치지 말 것. 시연용 광고 자리.",
            "ads",
            ads,
        )
    print(
        f"저장: 영상 {len(videos)}개 (topic_off {len(off_rows)}개 포함, 실제로 쓰는 것 {len(videos) - len(off_rows)}개)"
        + ("" if a.videos_only else f" · 광고 {len(ads)}개")
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
