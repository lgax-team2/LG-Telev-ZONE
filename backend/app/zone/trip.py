"""여행 계획 2일 (12/15 사용자: 피그마 07.3 처럼 DAY 1·2 시간별 일정이 늘 채워져야 함).

12/15 사용자 품질 기준: 저장한(방송에서 찾은) 곳은 반드시 들어감 / 모든 칸에 실제 고유 지명·명소 이름 ("호수를 걷습니다" X)
/ 점심은 그 지역 향토 음식 이름 / 가게 이름은 안 지어냄 / AI 가 모르면 웹 검색(출처 있는 문장)에 나온 이름만.
AI 가 꺼져 있으면(시험·로컬) 같은 모양의 기본 틀.
"""

from __future__ import annotations

import re
import threading

from pydantic import BaseModel

from .adapters import ClaudeAI, make_ai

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


class TripResponse(BaseModel):
    place: str
    title: str
    note: str
    days: list[TripDay]
    source: str  # ai · basic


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
            if ok:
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
    """1차 Haiku(빠름) → 이름 없는 칸이 있으면 2차 웹 검색(출처 있는 문장)에 나온 이름만으로 다시 → 그래도 안 되는 칸은 뺌."""
    where = f"{req.region} {req.place}".strip()
    hint = f" 참고 명소: {', '.join(req.sights[:5])}." if req.sights else ""
    ask = lambda src="": ai._json(
        PROMPT.format(
            where=where, hint=hint, src=src, place=req.place.strip(), tmax=TITLE_MAX, lmax=LINE_MAX
        ),
        SCHEMA,
    )
    days, bad = _check(ask(), req)
    if days and not bad:
        return days
    try:
        from .web import _grounded

        res = ai.llm.search(WEB_Q.format(where=where))
        text = (_grounded(res) or "") if res.sources else ""
    except Exception:  # noqa: BLE001 — 검색이 안 되면 1차 결과(빠진 칸 뺀 것)로
        text = ""
    if text:
        days2, bad2 = _check(
            ask(f" 아래 자료에 나온 명소·음식 이름만 쓰세요. 자료: {text[:1500]}"), req, text
        )
        if days2 and (not days or bad2 < bad):
            return days2
    return days or None


_memo: dict[tuple[str, str, str], TripResponse] = {}
_lock = threading.Lock()


def plan(req: TripRequest) -> TripResponse:
    place = req.place.strip()
    if not place:
        raise ValueError("곳 이름이 비어 있어요")
    ai = make_ai()
    key = (getattr(ai, "name", "fake"), place, req.region.strip())
    with _lock:
        hit = _memo.get(key)
    if hit:
        return hit
    days, source = None, "basic"
    if isinstance(ai, ClaudeAI):
        try:
            days = _ai_days(ai, req)
        except Exception:  # noqa: BLE001 — AI 가 실패해도 기본 일정으로 (빈 화면 X)
            days = None
        source = "ai" if days else "basic"
    out = TripResponse(
        place=place,
        title=f"나만의 {place} 2일 여행 완성",
        note=f"방송 속 {place}{'를' if _no_final(place) else '을'} 바탕으로 일정 · 이동 · 식사 · 준비물까지 한 번에 준비했어요.",
        days=days or basic(req.model_copy(update={"place": place})),
        source=source,
    )
    with _lock:
        if len(_memo) > 200:
            _memo.clear()
        _memo[key] = out
    return out


def _no_final(w: str) -> bool:
    c = ord(w[-1]) - 0xAC00
    return not (0 <= c < 11172 and c % 28)
