"""여행 계획 2일 (12/15 사용자: 피그마 07.3 처럼 DAY 1·2 시간별 일정이 늘 채워져야 함).

12/15 사용자 품질 기준: 저장한(방송에서 찾은) 곳은 반드시 들어감 / 모든 칸에 실제 고유 지명·명소 이름 ("호수를 걷습니다" X)
/ 점심은 그 지역 향토 음식 이름 / 가게 이름은 안 지어냄 / AI 가 모르면 웹 검색(출처 있는 문장)에 나온 이름만.
AI 가 꺼져 있으면(시험·로컬) 같은 모양의 기본 틀.
"""

from __future__ import annotations

import json
import logging
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pydantic import BaseModel

from .adapters import ClaudeAI, ZoneGate, make_ai
from .env import env

log = logging.getLogger(__name__)
HERE = Path(__file__).resolve().parent
BOOK = (
    HERE / "trip_book.json"
)  # 저장소에 커밋한 여행 사전 (영상 정보 카드에 나온 곳마다 웹 검색으로 확인한 2일 일정)
LIVE = HERE.parents[1] / "data" / "zone_trip_book.db.json"  # 서버가 뒤에서·그 자리에서 만든 것

TIMES = (("오전 10:00", "오후 1:00", "오후 4:00"), ("오전 9:30", "오후 12:30", "오후 4:00"))
TITLE_MAX = 11  # 칸 제목 (26px, 260 폭)
LINE_MAX = 12  # 설명 한 줄 (22px, 240 폭)


class TripStop(BaseModel):
    time: str
    title: str
    desc: str


class TripDay(BaseModel):
    label: str
    title: str
    stops: list[TripStop]


class TripRequest(BaseModel):
    place: str
    region: str = ""
    sights: list[str] = []


VERSION = 2  # 사전 일정 규칙 판 (올리면 서버가 옛 판을 뒤에서 다시 만듦)


class TripResponse(BaseModel):
    v: int = VERSION
    place: str
    title: str
    note: str
    days: list[TripDay]
    source: str  # ai · basic
    # 12/21 사용자: 아무 곳이나 계획을 짜도 오른쪽 사진 칸이 비지 않게 — 그 곳 실제 사진, 없으면 지역 대표 사진 (features_api 가 채움)
    image: str = ""
    image_credit: str = ""


STOP = {
    "type": "object",
    "properties": {
        "kind": {"type": "string", "enum": ["sight", "meal"]},
        "name": {"type": "string"},
        "title": {"type": "string"},
        "desc": {"type": "string"},
    },
    "required": ["kind", "name", "title", "desc"],
    "additionalProperties": False,
}
SCHEMA = {
    "type": "object",
    "properties": {
        "area": {"type": "boolean"},
        "days": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"title": {"type": "string"}, "stops": {"type": "array", "items": STOP}},
                "required": ["title", "stops"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["area", "days"],
    "additionalProperties": False,
}

# 12/15 사용자: "호수를 걷습니다" 같은 이름 없는 칸 금지. 칸의 name 이 이 낱말들로만 되어 있으면 이름 없는 칸으로 봄
_GENERIC_WORDS = (
    "현지 지역 그 고장 향토 대표 특산 특산물 음식 요리 식사 점심 저녁 아침 한식 해산물 생선 백반 정식 맛집 맛 카페 차 "
    "디저트 산책 산책로 걷기 둘러보기 구경 관람 감상 방문 탐방 체험 투어 휴식 쉬기 여행 마무리 기념품 쇼핑 드라이브 사진 해변 "
    "바다 해안 해안길 호수 강 강변 계곡 폭포 산 숲 숲길 들 공원 정원 마을 골목 거리 시장 전통시장 전통 항구 섬 다리 전망 "
    "전망대 좋은 곳 명소 풍경 일출 일몰 야경 온천 사찰 절 신사 성당 박물관 미술관 농원 농장 해수욕장 동네 시내 구시가지 "
    "건너기 오르기 타기 즐기기 맛보기 코스 길 언덕 광장 "
)
GENERIC = frozenset(_GENERIC_WORDS.split())


def _wrap(t: str, n: int = LINE_MAX) -> str:
    """설명을 두 줄로: 이미 줄바꿈이 있으면 그대로, 길면 가운데 가까운 띄어쓰기에서 나눔."""
    t = re.sub(r"\s+", " ", t.replace("\n", " \n ")).replace(" \n ", "\n").strip()
    if "\n" in t or len(t) <= n:
        return t
    cut = [i for i, c in enumerate(t) if c == " "]
    if not cut:
        return t
    i = min(cut, key=lambda k: abs(k - len(t) / 2))
    return t[:i] + "\n" + t[i + 1 :]


def _fits(t: str, n: int) -> bool:
    return bool(t) and all(len(x) <= n for x in t.split("\n")) and t.count("\n") <= 1


def basic(req: TripRequest) -> list[TripDay]:
    """AI 없이도 빈 화면이 안 되게: 같은 모양의 일반 일정 (가게 이름 없음, 명소는 받은 것만)."""
    p, s = req.place, [x for x in req.sights if len(x) <= TITLE_MAX]
    one = [
        (f"{p} 둘러보기" if len(p) <= 6 else "동네 골목 산책", "천천히 걸으며\n풍경 즐기기"),
        ("현지 음식 점심", "그 고장 대표 음식\n맛보기"),
        (s[0] if s else "전망 좋은 곳", "사진 찍고\n쉬어 가기"),
    ]
    two = [
        (s[1] if len(s) > 1 else "전통 시장 구경", "현지 분위기\n느껴 보기"),
        (s[2] if len(s) > 2 else "산책로 걷기", "무리 없이\n천천히 걷기"),
        ("여행 마무리", "카페에서 쉬고\n기념품 고르기"),
    ]
    heads = (f"{p}의\n풍경을 걷는 날" if len(p) <= 6 else "풍경을\n천천히 걷는 날", "여유롭게\n마무리하는 날")
    return [
        TripDay(
            label=f"DAY {d + 1}",
            title=heads[d],
            stops=[TripStop(time=TIMES[d][k], title=t, desc=x) for k, (t, x) in enumerate(xs)],
        )
        for d, xs in enumerate((one, two))
    ]


def _flat(t: str) -> str:
    return re.sub(r"[\s·・,()\-]", "", t)


def _named(name: str, skip: set[str] = frozenset()) -> bool:
    """고유한 이름이 있는 칸인지: 일반 낱말·곳 이름을 다 빼고도 두 글자 넘는 낱말이 남아야 함 ('해변 산책'·'교토 해산물' X)."""
    left = [w for w in re.split(r"[\s·,]+", name.strip()) if w and w not in GENERIC and w not in skip]
    return any(len(w) >= 2 for w in left)


PROMPT = (
    "시니어 부부가 '{where}'에 가는 2일 여행 일정을 짜 주세요.{hint}{src} "
    "규칙: 하루 3칸(오전 명소·점심·오후 명소), 무리 없는 동선. "
    "1) 명소 칸은 실제로 있는 고유 지명·명소 이름(예: 성산일출봉, 기요미즈데라)을 name 에 쓰고, title 에도 그 이름이 들어가게. "
    "'호수 산책'·'해변 걷기'처럼 이름 없는 칸은 절대 안 됨. "
    "2) 점심 칸(kind=meal)은 그 지역에서 이름난 향토 음식 이름을 name 에(예: 제주 흑돼지, 교토 유도후). '현지 해산물'처럼 뭉뚱그리지 말 것. "
    "식당·카페·호텔·상점의 이름은 절대 쓰지 말 것. "
    "3) '{place}'가 도시·지역 전체면 area=true, 한 장소(섬·해변·마을·명소)면 area=false 이고 DAY 1 첫 칸 title 에 '{place}'를 그대로 넣을 것. "
    "4) 잘 모르는 곳이면 지어내지 말고 아는 이름만, 확신 없는 칸은 빼도 됨. "
    "title 은 {tmax}자 이내 명사형, desc 는 두 줄(줄바꿈 \\n 한 번, 한 줄 {lmax}자 이내). "
    "day title 은 그날 주제를 두 줄(\\n 한 번, 한 줄 8자 이내). 한국어."
)
WEB_Q = "'{where}' 여행: 시니어가 가기 좋은 대표 명소 이름 6곳과 그 지역 향토 음식 이름 2가지를 출처와 함께 알려 주세요. 가게 이름은 빼 주세요."


def _check(got: dict, req: TripRequest, src: str = "") -> tuple[list[TripDay], int]:
    """AI 답 검사 → (통과한 일정, 빠진 칸 수). 이름 없는 칸·자료에 없는 이름·길이 넘침은 뺌. 저장한 곳은 반드시 넣음."""
    place, bad, out = req.place.strip(), 0, []
    skip = set(f"{req.region} {place}".split())
    flat_src = _flat(src)
    seen: set[str] = set()
    for d, day in enumerate((got.get("days") or [])[:2]):
        keep, stops = [], (day.get("stops") or [])[:3]
        bad += 3 - len(stops)
        for k, x in enumerate(stops):
            name, title, desc = (str(x.get(f, "")).strip() for f in ("name", "title", "desc"))
            desc = _wrap(desc)
            ok = (
                _named(name, skip)
                and _flat(name.split()[-1] if x.get("kind") == "meal" else name)[:2] in _flat(title)
                and _fits(title, TITLE_MAX)
                and _fits(desc, LINE_MAX + 2)
                and (not flat_src or _flat(name)[:3] in flat_src or _flat(name.split()[-1])[:3] in flat_src)
            )
            if ok and _flat(name) in seen:
                ok = False  # 같은 곳·음식 두 번 X (DAY 2 에 DAY 1 반복)
            if ok:
                seen.add(_flat(name))
                keep.append(TripStop(time=TIMES[d][k] if k < 3 else TIMES[d][-1], title=title, desc=desc))
            else:
                bad += 1
        head = _wrap(str(day.get("title", "")), 8)
        if keep:
            out.append(
                TripDay(
                    label=f"DAY {d + 1}",
                    title=head if _fits(head, 9) else "여유롭게\n둘러보는 날",
                    stops=keep,
                )
            )
    if len(out) < 2:
        return [], 6
    # 저장한(방송에서 찾은) 곳은 반드시: 한 장소인데 어느 칸에도 없으면 DAY 1 첫 칸을 그곳으로
    if not got.get("area") and not any(_flat(place) in _flat(s.title) for dd in out for s in dd.stops):
        first = TripStop(
            time=TIMES[0][0],
            title=place if len(place) <= TITLE_MAX else place[:TITLE_MAX],
            desc="방송에서 본\n바로 그곳",
        )
        out[0].stops = [first] + [s for s in out[0].stops if s.time != TIMES[0][0]]
    return out, bad


def _ai_days(ai: ClaudeAI, req: TripRequest) -> list[TripDay] | None:
    """12/15 사용자 "AI 가 모르는 곳은 검색해서 확인": 웹 검색(출처 있는 문장)에 나온 명소·음식 이름만으로 일정 →
    검색이 안 되면 AI 가 아는 이름으로(같은 검사) → 이름 없는 칸은 뺌."""
    where = f"{req.region} {req.place}".strip()
    hint = f" 참고 명소: {', '.join(req.sights[:5])}." if req.sights else ""

    def ask(src: str = "") -> dict:
        p = PROMPT.format(
            where=where, hint=hint, src=src, place=req.place.strip(), tmax=TITLE_MAX, lmax=LINE_MAX
        )
        return ai._json(p, SCHEMA)

    text = ""
    llm = getattr(ai, "llm", None)
    if llm is not None:
        try:
            from .web import _grounded

            res = llm.search(WEB_Q.format(where=where))
            text = (_grounded(res) or "") if res.sources and "찾지 못" not in (res.text or "") else ""
        except Exception as e:
            if type(e).__name__ in ("CostCap", "PaidLlmDisabled"):
                raise
            text = ""
    best = None
    if text:
        best, _ = _check(ask(f" 아래 자료에 나온 명소·음식 이름만 쓰세요. 자료: {text[:1500]}"), req, text)
        best = best or None
    if not best:  # 웹 자료로 못 짠 때만 AI 가 아는 이름으로 (확인 안 된 이름이 섞이지 않게)
        days, _ = _check(ask(), req)
        if days:
            best = days
    return best


_memo: dict[tuple[str, str, str], TripResponse] = {}
_lock = threading.Lock()
_LIVE_BOOK: dict[str, dict] = {}
STATUS: dict = {"made": 0, "failed": 0, "skipped": 0, "todo": 0, "stopped": "", "running": False}


def _key(place: str) -> str:
    return _flat(place)


def _repo_book() -> dict:
    try:
        return json.loads(BOOK.read_text(encoding="utf-8")).get("places", {})
    except (OSError, ValueError):
        return {}


_REPO: dict = {}


def book_get(place: str) -> TripResponse | None:
    """여행 사전에 있으면 그 일정 (저장소 → 서버가 만든 것)."""
    if not _REPO:
        _REPO.update(_repo_book() or {"": {}})
    if not _LIVE_BOOK:
        try:
            _LIVE_BOOK.update(json.loads(LIVE.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            _LIVE_BOOK[""] = {}
    for d in (_REPO.get(_key(place)), _LIVE_BOOK.get(_key(place))):
        if d and d.get("v", 1) >= VERSION:
            return TripResponse(**d)
    return None


def _book_put(out: TripResponse) -> None:
    with _lock:
        _LIVE_BOOK[_key(out.place)] = out.model_dump()
        try:
            LIVE.parent.mkdir(parents=True, exist_ok=True)
            LIVE.write_text(json.dumps(_LIVE_BOOK, ensure_ascii=False), encoding="utf-8")
        except OSError:
            log.warning("여행 사전 저장 실패", exc_info=True)


def dump() -> dict:
    """저장소에 커밋할 여행 사전 전부 (trip_book.json 모양)."""
    book_get("")
    every = {k: v for k, v in {**_REPO, **_LIVE_BOOK}.items() if k and v}
    return {
        "_설명": "여행 사전 (trip.py). 곳마다 웹 검색(출처 있는 문장)에 나온 명소·향토 음식 이름만으로 짠 2일 일정.",
        "places": dict(sorted(every.items())),
    }


def _make(req: TripRequest, ai) -> TripResponse:
    place = req.place.strip()
    days, source = None, "basic"
    if isinstance(ai, ClaudeAI):
        try:
            days = _ai_days(ai, req)
        except Exception as e:  # AI 가 실패해도 기본 일정으로 (빈 화면 X)
            if type(e).__name__ in ("CostCap", "PaidLlmDisabled"):
                raise
            STATUS["last_error"] = f"{type(e).__name__}: {str(e)[:200]}"  # 점검용 (…/tv/tripbook)
            days = None
        source = "ai" if days else "basic"
    return TripResponse(
        place=place,
        title=f"나만의 {place} 2일 여행 완성",
        note=f"방송 속 {place}{'를' if _no_final(place) else '을'} 바탕으로 일정 · 이동 · 식사 · 준비물까지 한 번에 준비했어요.",
        days=days or basic(req.model_copy(update={"place": place})),
        source=source,
    )


_pool = ThreadPoolExecutor(2)
_SUFFIX = ("특별자치도", "특별자치시", "특별시", "광역시", "도", "시", "군", "구", "읍", "면")


def _near(req: TripRequest) -> TripResponse | None:
    """사전 밖 곳 → 가까운 사전 지역 일정 (곳·지역 이름 속 시·군·도 낱말로 찾음). 그 곳은 DAY 1 첫 칸에 넣음.
    12/16 사용자: 이름 없는 기본 일정('포천 둘러보기') 대신."""
    place = req.place.strip()
    words: list[str] = []
    for w in f"{place} {req.region}".split():
        words.append(w)
        for suf in _SUFFIX:
            if w.endswith(suf) and len(w) - len(suf) >= 2:
                words.append(w[: -len(suf)])
    if len(place) >= 3:
        words.append(place[:2])
    for w in dict.fromkeys(words):
        if _flat(w) == _flat(place):
            continue
        hit = book_get(w)
        if not hit:
            continue
        days = [d.model_copy(deep=True) for d in hit.days]
        if not any(_flat(place) in _flat(s.title) for d in days for s in d.stops):
            first = TripStop(
                time=TIMES[0][0],
                title=place if len(place) <= TITLE_MAX else place[:TITLE_MAX],
                desc="방송에서 본\n바로 그곳",
            )
            days[0].stops = [first] + days[0].stops[1:]
        return hit.model_copy(update={"place": place, "title": f"나만의 {place} 2일 여행 완성",
                                      "note": f"방송 속 {place}{'를' if _no_final(place) else '을'} 바탕으로, 가까운 {hit.place} 명소와 음식으로 일정을 준비했어요.",
                                      "days": days, "source": "near"})  # fmt: skip
    return None


def plan(req: TripRequest) -> TripResponse:
    place = req.place.strip()
    if not place:
        raise ValueError("곳 이름이 비어 있어요")
    if hit := book_get(place):
        return hit
    ai = make_ai()
    key = (getattr(ai, "name", "fake"), place, req.region.strip())
    with _lock:
        hit = _memo.get(key)
    if hit:
        return hit
    near = _near(req)

    def work() -> TripResponse:
        try:
            return _make(req, ai)
        except Exception:  # noqa: BLE001 — 상한·스위치: 기본 일정
            return _make(req, None)

    def keep(out: TripResponse) -> None:
        if out.source == "ai":
            _book_put(out)  # 사전 밖 곳도 한 번 짜면 사전에 (다음부터 바로)
            with _lock:
                _memo[key] = out

    if not isinstance(ai, ClaudeAI):
        out = work()
    else:
        # 12/16: 그 자리 AI(웹 검색+정리)가 30초를 넘기도 함 → 기다림은 trip_live_wait_s 까지, 넘으면 가까운 사전 지역 일정.
        # AI 는 뒤에서 끝내고 사전에 넣음 (다음엔 바로)
        fut = _pool.submit(work)
        fut.add_done_callback(lambda f: f.exception() is None and keep(f.result()))
        try:
            out = fut.result(timeout=env.trip_live_wait_s)
        except TimeoutError:
            return near or _make(req, None)
    if out.source != "ai" and near:
        return near
    with _lock:
        if len(_memo) > 200:
            _memo.clear()
        _memo[key] = out
    if out.source == "ai":
        _book_put(out)  # 사전 밖 곳도 한 번 짜면 사전에 (다음부터 바로)
    return out


def card_places() -> list[str]:
    """영상 정보 카드(vidmeta)에 나온 곳 전부 (자주 나온 순)."""
    from collections import Counter

    from . import vidmeta

    c: Counter = Counter()
    for v in vidmeta.pool_videos():
        card = vidmeta.get(v["id"]) or {}
        c.update(p.strip() for p in card.get("places", []) if len(p.strip()) >= 2)
    return [p for p, _ in c.most_common()]


def ensure_book(places: list[str], workers: int = 3) -> None:
    """서버가 뒤에서: 사전에 없는 곳만 웹 검색 확인 일정을 만들어 둠 (키·유료 스위치 없으면 아무것도 안 함, 상한 trip_cap_usd)."""
    from . import vidmeta

    if not env.trip_book_auto or not vidmeta.can_make() or STATUS["running"]:
        return
    todo = [p for p in dict.fromkeys(places) if not book_get(p)]
    STATUS.update(todo=len(todo), skipped=len(places) - len(todo))
    if not todo:
        return
    ai = ClaudeAI(ZoneGate(env.trip_cap_usd))
    ai.name = "book"

    def one(p: str) -> None:
        if STATUS["stopped"]:
            return
        try:
            out = _make(TripRequest(place=p), ai)
        except Exception as e:  # noqa: BLE001
            STATUS["stopped"] = STATUS["stopped"] or f"{type(e).__name__}: {str(e)[:120]}"
            return
        if out.source == "ai":
            _book_put(out)
            STATUS["made"] += 1
        else:
            STATUS["failed"] += 1

    def run() -> None:
        STATUS.update(running=True, stopped="")
        try:
            with ThreadPoolExecutor(workers) as ex:
                list(ex.map(one, todo))
        finally:
            STATUS["running"] = False
            STATUS["spent_usd"] = round(ai.gate.spent, 3)

    threading.Thread(target=run, daemon=True).start()


def _no_final(w: str) -> bool:
    c = ord(w[-1]) - 0xAC00
    return not (0 <= c < 11172 and c % 28)
