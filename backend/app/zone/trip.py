"""여행 계획 2일 (12/15 사용자: 피그마 07.3 처럼 DAY 1·2 시간별 일정이 늘 채워져야 함).

AI(Haiku)가 켜져 있으면 그 곳의 널리 알려진 명소로 2일 일정을 짜고, 꺼져 있거나 실패하면 같은 모양의 기본 틀로 채움.
지어내기 금지: 가게·식당·호텔 이름은 안 씀(식사는 '현지 음식 점심'처럼 일반 말), 명소는 실제로 널리 알려진 곳만.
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


SCHEMA = {
    "type": "object",
    "properties": {
        "days": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "stops": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"title": {"type": "string"}, "desc": {"type": "string"}},
                            "required": ["title", "desc"],
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["title", "stops"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["days"],
    "additionalProperties": False,
}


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


def _ai_days(ai: ClaudeAI, req: TripRequest) -> list[TripDay] | None:
    where = f"{req.region} {req.place}".strip()
    hint = f" 참고 명소: {', '.join(req.sights[:5])}." if req.sights else ""
    got = ai._json(
        f"시니어 부부가 '{where}'에 가는 2일 여행 일정을 짜 주세요.{hint} "
        "하루 3칸(오전·점심·오후), 무리 없는 동선. "
        "명소는 실제로 널리 알려진 곳만, 식당·카페·호텔·상점의 이름은 절대 쓰지 말고 '현지 해산물 점심'처럼 일반 말로. "
        f"칸 title 은 {TITLE_MAX}자 이내 명사형, desc 는 두 줄(줄바꿈 \\n 한 번, 한 줄 {LINE_MAX}자 이내). "
        "day title 은 그날 주제를 두 줄(\\n 한 번, 한 줄 8자 이내). 한국어, 존댓말 아닌 짧은 명사형.",
        SCHEMA,
    )
    days = got.get("days") or []
    out = []
    for d, day in enumerate(days[:2]):
        stops = (day.get("stops") or [])[:3]
        if len(stops) < 3:
            return None
        xs = [(str(x.get("title", "")).strip(), _wrap(str(x.get("desc", "")))) for x in stops]
        head = _wrap(str(day.get("title", "")), 8)
        if not all(_fits(t, TITLE_MAX) and _fits(x, LINE_MAX + 2) for t, x in xs) or not _fits(head, 9):
            return None
        out.append(
            TripDay(
                label=f"DAY {d + 1}",
                title=head,
                stops=[TripStop(time=TIMES[d][k], title=t, desc=x) for k, (t, x) in enumerate(xs)],
            )
        )
    return out if len(out) == 2 else None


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
