"""My Point 가 '제목에 나온 곳·음식'으로 답하는 사전 (12/11 사용자: 여행 ZONE My Point 는 곳 이름·설명·사진이 나와야).

방송 속 장면을 AI 가 알아보는 게 아니다. 근거는 둘뿐:
1. 제목이 말한 것 — 유튜브 영상·방송 제목에 곳·음식 낱말이 있으면 그걸로 답함 (sample 아님, 출처 '제목에 나온 곳')
2. 시연 샘플 — 제목에 낱말이 없는 몇몇 방송(programs)에는 표시 붙은 샘플을 붙임 (그 회차 내용 아님, sample=true)

곳 설명(lead·note)은 그 곳의 널리 알려진 사실이고 방송 내용이 아니다. 사진은 photos/ 의 실제 사진 (출처 credits.json).
"""

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from html import escape
from pathlib import Path

HERE = Path(__file__).parent
PHOTOS = HERE / "photos"
THEMES = (
    "travel",
    "food",
    "culture",
)  # 이 주제 칸에서만 (드라마 '공주'·영화 '로마의 휴일' 같은 제목을 곳으로 읽지 않게)
SRC_TITLE = "제목에 나온 곳"
SRC_DISH = "제목에 나온 음식"
SRC_SAMPLE = "시연 샘플 (방송 내용 아님)"


@dataclass
class Point:
    places: list[dict] = field(default_factory=list)  # FeaturePlace 모양
    dishes: list[dict] = field(default_factory=list)  # FeatureDish 모양
    sample: bool = False  # True = 제목에 근거 없음 → 시연 샘플


@lru_cache(maxsize=1)
def _book() -> dict:
    book = json.loads((HERE / "pointbook.json").read_text(encoding="utf-8"))
    recipes = json.loads((HERE / "recipes.json").read_text(encoding="utf-8"))["recipes"]
    book["dishes"] = [{"name": k, "keys": v.get("keys") or [k]} for k, v in recipes.items()]
    return book


@lru_cache(maxsize=1)
def credits() -> dict:
    """사진 출처 장부: {파일 이름: {shows, author, license, title, page, url}}. url = 위키미디어 공용의 그 사진 주소."""
    f = PHOTOS / "credits.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def photo_url(name: str) -> str:
    """사진 파일 이름 → 화면이 부를 주소. 장부에도 폴더에도 없으면 빈 글자 (화면은 방송 그림 그대로)."""
    return f"/api/zones/photos/{name}" if name and (name in credits() or (PHOTOS / name).is_file()) else ""


def photo_credit(name: str) -> str:
    c = credits().get(name)
    if not c:
        return ""
    return " · ".join(
        x
        for x in (
            f"사진: {c.get('shows', '')}".rstrip(": "),
            c["author"],
            c["license"],
            "위키미디어 공용" if c.get("page") else "",
        )
        if x
    )


def _place(p: dict, src: str) -> dict:
    photo = p.get("photo", "") or own_photo(p["name"])
    return {
        "name": p["name"],
        "region": p.get("region", ""),
        "kind": p.get("kind", ""),
        "note": p.get("note", ""),
        "lead": p.get("lead", ""),
        "sights": list(p.get("sights", [])),
        "lat": p.get("lat"),
        "lng": p.get("lng"),
        "sources": [{"url": "", "title": src}],
        "image": photo_url(photo),
        "image_credit": photo_credit(photo) if photo_url(photo) else "",
    }


def gallery_html() -> str:
    """곳 이름 · 사진 · 출처를 한 쪽에 (사진이 그 곳이 맞는지 사람이 확인하는 쪽). 사진 없는 곳은 맨 아래 이름만."""
    cards, bare = [], []
    for p in _book()["places"]:
        c = credits().get(p.get("photo", ""))
        if not c:
            bare.append(p["name"])
            continue
        cards.append(
            f'<figure><img loading="lazy" src="/api/zones/photos/{escape(p["photo"])}" alt="">'
            f"<figcaption><b>{escape(p['name'])}</b> — 사진에 보이는 것: {escape(c.get('shows', ''))}<br>"
            f'{escape(c["author"])} · {escape(c["license"])} · <a href="{escape(c["page"])}">위키미디어 공용</a>'
            f"</figcaption></figure>"
        )
    return (
        '<!doctype html><meta charset="utf-8"><title>My Point 곳 사진 확인</title>'
        "<style>body{font:16px sans-serif;margin:24px;background:#111;color:#eee}a{color:#9cf}"
        ".g{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:16px}"
        "figure{margin:0}img{width:100%;aspect-ratio:16/9;object-fit:cover;background:#333}</style>"
        f"<h1>My Point 곳 사진 {len(cards)}장</h1><p>사진이 그 곳이 맞는지 확인하는 쪽이에요. 출처는 위키미디어 공용.</p>"
        f'<div class="g">{"".join(cards)}</div><p>사진 없는 곳: {escape(", ".join(bare))}</p>'
    )


def place_named(name: str) -> dict | None:
    """저장할 때: 이름이 사전에 있으면 지역·종류·좌표를 채움."""
    return next((p for p in _book()["places"] if p["name"] == name.strip()), None)


# 12/21 사용자: 아무 곳이나 저장해 여행 계획을 짜도 사진 칸이 비면 안 됨 → 그 곳 사진이 없으면 지역 대표 실사진 (여행 계획에만.
# My Point 배경은 그 곳 사진만 — 다른 곳 사진이 그 장소처럼 보이지 않게)
# (낱말, 사진) 앞에서부터 맞는 것 하나. 곳 이름·지역 글에 낱말이 들면 그 지역. 사진은 위 credits.json 에 있는 것만 씀
# 12/21 사용자가 준 곳 그림(AI 생성 예시)과 할슈타트 실사진: 그 곳 이름이 들어 있을 때만 (지역 대표가 아니라 그 곳)
# 도시·군 이름만 말했을 때만 그 사진 ('경주 불국사'에 대릉원 사진을 붙이지 않게)
PLACE_PHOTOS: tuple[tuple[str, str], ...] = (
    (r"범섬", "beomseom.jpg"),
    (r"거문도", "geomundo-lighthouse.jpg"),
    (r"섬진강", "seomjin-river.jpg"),
    (r"하동.*(차|다원)|^(경남 )?하동군?$", "hadong-tea.jpg"),
    (r"다랑이|다랭이|가천마을|^(경남 )?남해군?$", "namhae-darangi.jpg"),
    (r"봉평", "bongpyeong-buckwheat.jpg"),
    (r"대릉원|^(경북 )?경주시?$", "gyeongju-daereungwon.jpg"),
    (r"증도|태평염전", "jeungdo-salt.jpg"),
    (r"광안|^부산(광역시|시)?$", "busan-gwangan.jpg"),
    (r"할슈타트", "hallstatt.jpg"),
)


def own_photo(name: str) -> str:
    """그 곳 사진 파일 이름: 사전(pointbook.json) 사진 → 받은 곳 사진. 없으면 빈 글자."""
    n = name.strip()
    return (place_named(n) or {}).get("photo", "") or next(
        (f for pat, f in PLACE_PHOTOS if re.search(pat, n)), ""
    )


REGION_PHOTOS: tuple[tuple[tuple[str, ...], str], ...] = (
    (("신안", "증도", "비금도", "태평염전", "임자도", "자은도", "도초도"), "shinan.jpg"),
    (("제주", "서귀포", "성산", "한라", "우도", "마라도", "범섬", "문섬", "섶섬", "백록담"), "jeju.jpg"),
    (("여수", "순천", "광양", "고흥", "보성", "돌산", "거금도", "나로도", "득량만"), "odongdo.jpg"),
    (
        (
            "목포",
            "무안",
            "해남",
            "완도",
            "진도",
            "강진",
            "영암",
            "나주",
            "담양",
            "곡성",
            "구례",
            "전남",
            "전라남도",
            "광주",
        ),
        "mokpo.jpg",
    ),
    (
        (
            "전주",
            "군산",
            "남원",
            "부안",
            "고창",
            "순창",
            "무주",
            "김제",
            "익산",
            "선유도",
            "내장산",
            "전북",
            "전라북도",
        ),
        "jeonju.jpg",
    ),
    (("지리산", "반야봉", "하동", "산청", "함양"), "jirisan.jpg"),
    (
        (
            "통영",
            "거제",
            "남해",
            "사천",
            "삼천포",
            "고성",
            "진주",
            "창원",
            "마산",
            "김해",
            "밀양",
            "창녕",
            "함안",
            "거창",
            "사량도",
            "경남",
            "경상남도",
        ),
        "tongyeong.jpg",
    ),
    (("부산", "해운대", "광안리", "동백섬", "울산", "기장"), "haeundae.jpg"),
    (("봉화", "청량산"), "cheongnyang.jpg"),
    (
        (
            "안동",
            "하회",
            "경주",
            "영주",
            "문경",
            "상주",
            "청도",
            "포항",
            "구룡포",
            "영덕",
            "울진",
            "울릉",
            "독도",
            "영천",
            "경산",
            "구미",
            "김천",
            "대구",
            "경북",
            "경상북도",
        ),
        "hahoe.jpg",
    ),
    (
        (
            "공주",
            "부여",
            "논산",
            "보령",
            "서천",
            "서산",
            "당진",
            "태안",
            "아산",
            "천안",
            "예산",
            "홍성",
            "대전",
            "세종",
            "계룡",
            "금산",
            "청주",
            "충주",
            "제천",
            "단양",
            "괴산",
            "보은",
            "옥천",
            "영동",
            "충남",
            "충북",
            "충청",
        ),
        "gongsanseong.jpg",
    ),
    (
        (
            "설악",
            "속초",
            "양양",
            "강릉",
            "동해",
            "삼척",
            "평창",
            "봉평",
            "정선",
            "영월",
            "태백",
            "춘천",
            "홍천",
            "횡성",
            "원주",
            "인제",
            "철원",
            "양구",
            "화천",
            "곰배령",
            "선자령",
            "강원",
        ),
        "seorak.jpg",
    ),
    (
        (
            "수원",
            "화성",
            "용인",
            "이천",
            "여주",
            "안성",
            "양평",
            "가평",
            "남양주",
            "파주",
            "연천",
            "포천",
            "광명",
            "시흥",
            "안산",
            "고양",
            "김포",
            "의정부",
            "경기",
            "인천",
            "강화",
            "백령도",
        ),
        "hwaseong.jpg",
    ),
    (("창덕궁", "종묘", "북촌"), "changdeok.jpg"),
    (("서울", "경복궁", "광화문", "남산", "한양도성", "북한산", "덕수궁", "종로", "명동"), "gyeonghoeru.jpg"),
    (("홋카이도", "삿포로", "오타루", "비에이", "노보리베쓰", "아바시리"), "hokkaido.jpg"),
    (
        (
            "일본",
            "후쿠오카",
            "규슈",
            "벳푸",
            "가고시마",
            "나가사키",
            "도쿄",
            "오사카",
            "교토",
            "나라",
            "고베",
            "나고야",
            "가나자와",
            "닛코",
            "오키나와",
        ),
        "fukuoka.jpg",
    ),
    (("포지타노", "아말피", "나폴리"), "positano.jpg"),
    (("이탈리아", "로마", "밀라노", "베네치아", "피렌체", "시칠리아"), "rome.jpg"),
    (("그리스", "산토리니", "아테네", "메테오라", "아크로폴리스"), "greece.jpg"),
    (("체코", "프라하"), "czech.jpg"),
    (("네덜란드", "암스테르담", "델프트"), "delft.jpg"),
    (("베니스",), "rome.jpg"),
    (("프랑스", "파리", "니스", "리옹", "몽생미셸", "생말로"), "paris.jpg"),
    (("아일랜드", "더블린", "스코틀랜드", "에든버러", "영국", "런던"), "ireland.jpg"),
    (("스위스", "알프스", "루체른", "오스트리아", "독일", "뮌헨", "돌로미티"), "dolomiti.jpg"),
    (("루마니아",), "balea.jpg"),
    (("조지아", "러시아", "모스크바", "상트페테르부르크"), "georgia.jpg"),
    (("요르단", "페트라", "두바이"), "jordan.jpg"),
    (("페루", "마추픽추", "쿠스코", "성스러운계곡"), "cusco.jpg"),
    (("볼리비아", "우유니"), "bolivia.jpg"),
    (("남아프리카", "케이프타운", "아프리카"), "tablemountain.jpg"),
    (
        (
            "미국",
            "샌프란시스코",
            "뉴욕",
            "하와이",
            "라스베이거스",
            "그랜드캐니언",
            "로스앤젤레스",
            "캐나다",
        ),
        "goldengate.jpg",
    ),
    (("중국", "베이징", "북경", "상하이", "만리장성", "장가계", "백두산", "홍콩", "마카오"), "greatwall.jpg"),
    (("베트남", "하롱", "다낭", "하노이", "호치민", "나트랑", "동남아"), "halong.jpg"),
    (("대만", "타이완", "타이베이", "지우펀", "가오슝", "타이중", "화롄"), "taiwan.jpg"),
    (("태국", "방콕", "치앙마이", "푸껫", "푸켓", "파타야"), "thailand.jpg"),
    (("호주", "태즈메이니아", "시드니", "멜버른"), "cradle.jpg"),
)
# 국내인데 지역 낱말이 없을 때 · 해외인데 나라 낱말이 없을 때 (둘 다 '지역 대표 사진'으로 표시)
HOME_PHOTO, ABROAD_PHOTO = "jirisan.jpg", "abroad.jpg"
_KOREA = (
    "한국",
    "국내",
    "서울",
    "부산",
    "대구",
    "인천",
    "광주",
    "대전",
    "울산",
    "세종",
    "경기",
    "강원",
    "충청",
    "충북",
    "충남",
    "전라",
    "전북",
    "전남",
    "경상",
    "경북",
    "경남",
    "제주",
)


def region_photo(name: str, region: str = "") -> str:
    """그 곳 사진이 없을 때 쓸 지역 대표 사진 파일 이름. 장부에 없으면 빈 글자."""
    text = f"{name} {region}".replace(" ", "")
    pick = next((f for keys, f in REGION_PHOTOS if any(k in text for k in keys)), "")
    if not pick:
        # 12/22: 지역을 모르는 곳(그린란드 등)에 지리산 사진이 붙던 것 → 국내라고 확인된 곳만 국내 사진, 모르면 특정 장소가 아닌 하늘 사진
        home = any(k in text for k in _KOREA) or bool(re.search(r"[가-힣][시군구]$", region.strip()))
        pick = HOME_PHOTO if home else ABROAD_PHOTO
    return pick if pick in credits() else ""


def place_photo(name: str, region: str = "") -> tuple[str, str]:
    """곳 → (사진 주소, 출처 표시). 사전에 그 곳 사진이 있으면 그것, 없으면 지역 대표 사진 (출처 줄에 '지역 대표 사진')."""
    p = place_named(name) or next((x for x in _book()["places"] if name.strip() in x.get("keys", [])), None)
    own = (p or {}).get("photo", "") or own_photo(name)
    if photo_url(own):
        return photo_url(own), photo_credit(own)
    f = region_photo(name, region or (p or {}).get("region", ""))
    return (photo_url(f), "지역 대표 " + photo_credit(f)) if f else ("", "")


def _hits(rows: list[dict], text: str) -> list[dict]:
    """제목에 낱말이 든 줄을 제목에 나온 순서로. 같은 줄은 한 번."""
    found = []
    for r in rows:
        at = min((text.find(k) for k in r["keys"] if k in text), default=-1)
        if at >= 0:
            found.append((at, r))
    return [r for _, r in sorted(found, key=lambda x: x[0])]


def _dish(name: str, src: str) -> dict:
    return {"name": name, "recipe_url": "", "sources": [{"url": "", "title": src}]}


def find(video: str, title: str, theme: str, sample_ok: bool = False, ai: bool = True) -> Point | None:
    """지금 나오는 영상 제목(video)·방송 제목(title)에서 곳·음식을 찾음. 없으면 None.

    - 음식 ZONE 은 음식만, 여행·배움 ZONE 은 곳만 (음식 영상 제목의 '지리산 소금'을 곳으로 읽지 않게)
    - 시연 샘플(programs)은 sample_ok 일 때만 = 편성표 방송 칸이고 다른 영상이 나오는 중이 아닐 때.
      유튜브 영상은 제목이 내용을 말하므로 제목에 없는 곳·음식을 붙이면 영상과 어긋남 → 못 찾았다고 답함
    """
    if theme not in THEMES:
        return None
    book = _book()
    for text in (t for t in (video, title) if t):  # 1) 제목이 말한 것
        if theme == "food":
            dishes = [_dish(d["name"], SRC_DISH) for d in _hits(book["dishes"], text)]
            if not dishes:  # 사전에 없는 음식도 제목에 쓰여 있으면
                from .placename import from_title, quick

                dishes = [_dish(n, SRC_DISH) for n in (from_title if ai else quick)(text, "food")]
            if dishes:
                return Point(dishes=dishes[:2])
        else:
            rows = [p for p in book["places"] if theme in p.get("themes", THEMES)]
            places = [_place(p, SRC_TITLE) for p in _hits(rows, text)]
            if not places:  # 사전에 없는 곳도 제목에 쓰여 있으면 (12/14 사용자: 특정 곳만 X, 어디든)
                from .placename import from_title, quick

                names = (from_title if ai else quick)(text, "place")
                places = [_place(place_named(n) or {"name": n}, SRC_TITLE) for n in names]
            if places:
                return Point(places=places[:2])
    if not sample_ok or not title:
        return None
    names = {p["name"]: p for p in book["places"]}
    for row in _hits(book["programs"], title):  # 2) 시연 샘플 (편성표 방송 칸만)
        places = [
            _place(names[n], SRC_SAMPLE) for n in row.get("places", []) if n in names and theme != "food"
        ]
        dishes = [_dish(n, SRC_SAMPLE) for n in row.get("dishes", []) if theme == "food"]
        if places or dishes:
            return Point(places=places, dishes=dishes, sample=True)
    return None
