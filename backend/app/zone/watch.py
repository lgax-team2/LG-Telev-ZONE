"""직접 시청 보호 · 볼 거 찾는 중 감지 · KPI (12/14 사용자).

원칙
- 어르신이 직접 채널을 틀면 그 방송이 끝날 때까지 자동 전환·제안을 하지 않는다 (auto_ok=False).
- 그 방송이 끝날 즈음(END_LEAD_MIN 전부터) "이어서 ○○ 틀어 드릴까요?" 를 **한 번만** 제안한다.
  "아니요"면 그 채널 다음 방송이 끝날 때까지 다시 묻지 않는다.
- 채널을 BROWSE_WINDOW_SEC 안에 BROWSE_HOPS 번 이상 넘기면 '볼 거 찾는 중' → 우리 편성 한 줄 제안
  (BROWSE_COOLDOWN_MIN 안엔 다시 안 함). 오래 본 것 자체는 만족 신호라 끼어들지 않는다.
- 직접 본 방송은 시청 기록(how_started=chosen)으로 남긴다. ZONE_WATCH_LOGS=true(기본, 12/14 사용자)면 구간이 끝날 때
  팀 watch_logs 에 써서 팀 하루표도 배움 (ZONE 층의 유일한 팀 표 쓰기). false 면 쓰지 않고 ZONE 취향 계산에만 더함(manual_logs).

상태는 따로 저장하지 않고 그날 이벤트(zone_events)를 처음부터 다시 훑어 계산한다 → 서버를 여러 대 띄워도 같음.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.genres import genres_of
from ..models.db import Channel, PlanItem, Program, Senior, WatchLog
from .env import env
from .models import ZoneEvent

# 임시값 (12/14 코디네이터 제안·사용자 승인). 시범 데이터로 다시 정할 것
BROWSE_HOPS = 5  # 12/15 사용자: 3번은 너무 적음 → 5번 (취향 더하기·넓히기 카드)
BROWSE_WINDOW_SEC = 60
BROWSE_COOLDOWN_MIN = 5
END_LEAD_MIN = 2  # 직접 튼 방송이 끝나기 이만큼 전부터 '이어서' 제안
NO_PROGRAM_HOLD_MIN = 30  # 편성표에 없는 채널(외부 입력 등)을 틀었을 때 보호 시간
ACCEPT_MIN = 5  # 자동 재생 뒤 이 시간 안에 채널을 안 돌리면 '받아들임' (첫 편성 수용률·유지율)
FIRST_HOUR_MIN = 60

KINDS = ("shown", "auto_play", "channel", "suggest_shown", "answer", "off", "save", "send", "plus_pick")
# 시청 흐름과 무관한 기록(③ 관심 활용 KPI). 켠 시각·직접 시청 보호 계산에서 뺀다 (12/16)
LIFE_KINDS = ("save", "send")
PAID_VALUES = ("once", "sub")
SIDE_KINDS = (*LIFE_KINDS, "plus_pick")


@dataclass
class Hold:
    """직접 튼 방송 보호 구간."""

    channel_id: str
    since: datetime
    until: datetime
    program: Program | None
    asked: bool = False  # '이어서' 제안을 이미 띄웠나 (한 번만)


@dataclass
class Replay:
    hold: Hold | None = None
    hops: list[datetime] = field(default_factory=list)
    shown_refs: set[str] = field(default_factory=set)
    last_browse_ask: datetime | None = None
    segments: list[tuple[str, datetime, datetime]] = field(default_factory=list)  # 직접 본 구간


def _airing(session: Session, channel_id: str, at: datetime) -> Program | None:
    return session.scalars(
        select(Program)
        .where(Program.channel_id == channel_id, Program.start <= at, Program.end > at)
        .order_by(Program.start.desc())
        .limit(1)
    ).first()


def _next_on(session: Session, channel_id: str, after: datetime) -> Program | None:
    return session.scalars(
        select(Program)
        .where(Program.channel_id == channel_id, Program.start >= after)
        .order_by(Program.start)
        .limit(1)
    ).first()


def channel_of(session: Session, channel_id: str = "", number: int | None = None) -> str:
    if channel_id or number is None:
        return channel_id
    ch = session.scalars(select(Channel).where(Channel.number == number)).first()
    return ch.id if ch else f"no:{number}"


def day_events(session: Session, senior_id: str, day: date, until: datetime | None = None) -> list[ZoneEvent]:
    lo = datetime.combine(day, time.min)
    hi = until if until is not None else lo + timedelta(days=1)
    q = select(ZoneEvent).where(ZoneEvent.senior_id == senior_id, ZoneEvent.at >= lo)
    q = q.where(ZoneEvent.at <= hi) if until is not None else q.where(ZoneEvent.at < hi)
    return list(session.scalars(q.order_by(ZoneEvent.at, ZoneEvent.id)))


def _close(r: Replay, at: datetime) -> None:
    if r.hold is not None:
        end = min(at, r.hold.until)
        if end > r.hold.since:
            r.segments.append((r.hold.channel_id, r.hold.since, end))
    r.hold = None


def replay(session: Session, events: list[ZoneEvent]) -> Replay:
    r = Replay()
    for e in events:
        late_answer = e.kind == "answer" and r.hold is not None and e.ref == _end_ref(r.hold)
        if r.hold is not None and e.at >= r.hold.until and not late_answer:
            _close(r, e.at)  # 보호 끝 (방송이 끝남)
        if e.kind == "channel":
            _close(r, e.at)
            p = _airing(session, e.channel_id, e.at)
            until = p.end if p else e.at + timedelta(minutes=NO_PROGRAM_HOLD_MIN)
            r.hold = Hold(e.channel_id, e.at, until, p)
            r.hops.append(e.at)
        elif e.kind in ("auto_play", "off"):
            _close(r, e.at)
        elif e.kind == "suggest_shown":
            r.shown_refs.add(e.ref)
            if e.ref.startswith("browse:"):
                r.last_browse_ask = e.at
            if r.hold is not None and e.ref == _end_ref(r.hold):
                r.hold.asked = True
        elif e.kind == "answer":
            r.shown_refs.add(e.ref)
            if r.hold is not None and e.ref == _end_ref(r.hold):
                if (
                    e.value == "no"
                ):  # 그대로 보심 → 그 채널 다음 방송 끝까지 보호, 그 방송 끝날 때 한 번 더 물음
                    nxt = _next_on(session, r.hold.channel_id, r.hold.until)
                    r.hold.program = nxt
                    r.hold.until = nxt.end if nxt else r.hold.until + timedelta(minutes=NO_PROGRAM_HOLD_MIN)
                    r.hold.asked = False
                else:
                    _close(r, e.at)
            elif e.ref.startswith("browse:") and e.value == "yes":
                _close(r, e.at)
    return r


def _end_ref(h: Hold) -> str:
    return f"end:{h.channel_id}:{h.program.id if h.program else h.since.isoformat()}"


# ── 지금 우리 편성의 칸 ──


@dataclass
class PlanSlot:
    program_id: str
    title: str
    channel_id: str
    channel_number: int | None
    start: datetime
    end: datetime


def plan_now(session: Session, senior_id: str, at: datetime) -> PlanSlot | None:
    """그 시각 우리 하루표 칸 (방송 중 → 없으면 다음). 팀 하루표 API 가 저장한 plan_items 를 읽기만 한다.
    plan_items 가 없으면(확인 화면처럼 저장 안 하는 곳) None → 화면이 자기 하루표 칸으로 문장을 채운다."""
    rows = session.execute(
        select(PlanItem.program_id).where(
            PlanItem.senior_id == senior_id, PlanItem.date == at.date().isoformat()
        )
    ).all()
    ids = [x for (x,) in rows]
    if not ids:
        return None
    progs = list(session.scalars(select(Program).where(Program.id.in_(ids)).order_by(Program.start)))
    pick = next((p for p in progs if p.start <= at < p.end), None) or next(
        (p for p in progs if p.start > at), None
    )
    if pick is None:
        return None
    ch = session.get(Channel, pick.channel_id)
    return PlanSlot(pick.id, pick.title, pick.channel_id, ch.number if ch else None, pick.start, pick.end)


# ── 상태 ──


@dataclass
class Suggestion:
    id: str  # 화면이 띄우면 suggest_shown 으로, 답하면 answer 로 이 id 를 돌려보냄
    kind: str  # after_manual | browsing
    text: str
    slot: PlanSlot | None


@dataclass
class State:
    mode: str  # plan(우리 편성대로) | manual(직접 튼 방송 보호 중)
    auto_ok: bool  # 지금 자동 전환·예고를 해도 되나
    hold_until: datetime | None
    watching: str  # 직접 보는 방송 제목 (없으면 "")
    suggest: Suggestion | None


def _say(kind: str, slot: PlanSlot | None) -> str:
    title = f"'{slot.title}'" if slot else "오늘 편성표 방송"
    if kind == "after_manual":
        return f"이어서 {title} 틀어 드릴까요?"
    return f"볼 거 찾으세요? 지금 {title} 하고 있어요. 틀어 드릴까요?"


def state_at(session: Session, senior_id: str, at: datetime) -> State:
    r = replay(session, day_events(session, senior_id, at.date(), until=at))
    h = r.hold
    if h is not None and (h.asked or _end_ref(h) in r.shown_refs) and at >= h.until:
        h = None  # 끝났고 이미 물었음 → 편성으로 돌아감
    slot = plan_now(session, senior_id, at)
    suggest: Suggestion | None = None

    recent = [t for t in r.hops if (at - t).total_seconds() <= BROWSE_WINDOW_SEC]
    cooled = r.last_browse_ask is None or at - r.last_browse_ask >= timedelta(minutes=BROWSE_COOLDOWN_MIN)
    if len(recent) >= BROWSE_HOPS and cooled:
        sid = f"browse:{recent[0].isoformat(timespec='seconds')}"
        if sid not in r.shown_refs:
            suggest = Suggestion(sid, "browsing", _say("browsing", slot), slot)
    if (
        suggest is None
        and h is not None
        and not h.asked
        and _end_ref(h) not in r.shown_refs
        and at >= h.until - timedelta(minutes=END_LEAD_MIN)
    ):
        suggest = Suggestion(_end_ref(h), "after_manual", _say("after_manual", slot), slot)

    if h is None or at >= h.until:
        return State("plan", True, None, "", suggest)
    title = h.program.title if h.program else ""
    return State("manual", False, h.until, title, suggest)


# ── 직접 본 방송 → 시청 기록 모양 (ZONE 취향 계산에만 더함) ──


def manual_logs(session: Session, senior_id: str, before: datetime, days: int = 28) -> list[WatchLog]:
    """before 전 days 일 동안 직접 본 구간 → WatchLog 객체(세션에 넣지 않음). 방송마다 나눠 머문 분을 셈."""
    out: list[WatchLog] = []
    start = (before - timedelta(days=days)).date()
    events = list(
        session.scalars(
            select(ZoneEvent)
            .where(
                ZoneEvent.senior_id == senior_id,
                ZoneEvent.at >= datetime.combine(start, time.min),
                ZoneEvent.at < before,
            )
            .order_by(ZoneEvent.at, ZoneEvent.id)
        )
    )
    if not events:
        return out
    by_day: dict[date, list[ZoneEvent]] = {}
    for e in events:
        by_day.setdefault(e.at.date(), []).append(e)
    for evs in by_day.values():
        r = replay(session, evs)
        _close(r, min(r.hold.until, before) if r.hold else before)  # 마지막 구간은 그 방송 끝까지 본 것으로
        out += segment_logs(session, senior_id, r.segments)
    return out


def segment_logs(
    session: Session, senior_id: str, segments: list[tuple[str, datetime, datetime]]
) -> list[WatchLog]:
    """직접 본 구간 → 방송마다 나눈 WatchLog (세션에 넣지 않음)."""
    out: list[WatchLog] = []
    for ch, s, e in segments:
        for p in session.scalars(
            select(Program).where(Program.channel_id == ch, Program.start < e, Program.end > s)
        ):
            mins = (min(e, p.end) - max(s, p.start)).total_seconds() / 60
            if mins <= 0:
                continue
            out.append(
                WatchLog(
                    senior_id=senior_id,
                    channel_id=ch,
                    series_key=p.series_key,
                    genre=p.genre,
                    genres=genres_of(p),
                    cast=list(p.cast or []),
                    started_at=max(s, p.start),
                    watched_min=round(mins, 1),
                    feedback="none",
                    how_started="chosen",
                    cancelled=False,
                )
            )
    return out


def write_closed(session: Session, senior_id: str, before: list[ZoneEvent], after: list[ZoneEvent]) -> int:
    """새 이벤트로 막 끝난 직접 시청 구간을 팀 watch_logs 에 씀 (env.watch_logs, 그 어르신이 seniors 에 있을 때만).
    5분 미만도 그대로 남김 (팀 엔진이 MIN_WATCH_MIN 으로 거름). 돌려주는 값 = 쓴 줄 수."""
    if not env.watch_logs or session.get(Senior, senior_id) is None:
        return 0
    done = len(replay(session, before).segments)
    new = replay(session, after).segments[done:]
    rows = segment_logs(session, senior_id, new)
    session.add_all(rows)
    return len(rows)


# ── KPI ──


@dataclass
class Kpi:
    senior_id: str
    date: str
    first_accept: bool | None  # 첫 자동 재생을 5분 넘게 봤나 (첫 편성 수용률의 한 가구 값)
    changes_first_hour: int | None  # TV 켠 뒤 첫 1시간 직접 채널 돌린 횟수
    keep_rate: float | None  # 자동 재생 중 5분 안에 안 돌린 비율 (편성 유지율)
    suggest_yes_rate: float | None  # 띄운 제안 중 "네" 비율
    manual_min: float  # 직접 튼 방송을 본 분
    counts: dict[str, int]
    life_actions: int = 0  # My Point 저장 + 폰 전송 건수 (생활 연계 이용)
    paid_rate: float | None = None  # My Point+ 이용 방식 고른 것 중 유료(1회 구매·구독) 비율


def _accepted(play: ZoneEvent, events: list[ZoneEvent]) -> bool:
    lim = play.at + timedelta(minutes=ACCEPT_MIN)
    return not any(e.kind in ("channel", "off") and play.at < e.at <= lim for e in events)


def kpi_of(session: Session, senior_id: str, day: date) -> Kpi:
    alls = day_events(session, senior_id, day)
    counts = {k: sum(1 for e in alls if e.kind == k) for k in KINDS}
    evs = [e for e in alls if e.kind not in SIDE_KINDS]
    picks = [e for e in alls if e.kind == "plus_pick"]
    plays = [e for e in evs if e.kind == "auto_play"]
    first = plays[0] if plays else None
    on = evs[0].at if evs else None
    hour = (
        sum(1 for e in evs if e.kind == "channel" and e.at < on + timedelta(minutes=FIRST_HOUR_MIN))
        if on
        else None
    )
    keep = [_accepted(p, evs) for p in plays]
    asked = {e.ref for e in evs if e.kind == "suggest_shown"}
    yes = {e.ref for e in evs if e.kind == "answer" and e.value == "yes" and e.ref in asked}
    r = replay(session, evs)
    _close(r, r.hold.until if r.hold else datetime.combine(day, time.max))
    manual = sum((e - s).total_seconds() / 60 for _, s, e in r.segments)
    return Kpi(
        senior_id,
        day.isoformat(),
        _accepted(first, evs) if first else None,
        hour,
        round(sum(keep) / len(keep), 3) if keep else None,
        round(len(yes) / len(asked), 3) if asked else None,
        round(manual, 1),
        counts,
        sum(counts[k] for k in LIFE_KINDS),
        round(sum(e.value in PAID_VALUES for e in picks) / len(picks), 3) if picks else None,
    )


def kpi_summary(session: Session, day: date) -> dict:
    """그날 이벤트가 있는 모든 가구 평균 (A/B 배정이 붙으면 묶음별로 나눠 볼 것)."""
    lo = datetime.combine(day, time.min)
    ids = sorted(
        set(
            session.scalars(
                select(ZoneEvent.senior_id).where(ZoneEvent.at >= lo, ZoneEvent.at < lo + timedelta(days=1))
            )
        )
    )
    ks = [kpi_of(session, s, day) for s in ids]

    def avg(xs: list) -> float | None:
        xs = [float(x) for x in xs if x is not None]
        return round(sum(xs) / len(xs), 3) if xs else None

    return {
        "date": day.isoformat(),
        "households": len(ks),
        "first_accept_rate": avg([k.first_accept for k in ks]),
        "changes_first_hour": avg([k.changes_first_hour for k in ks]),
        "keep_rate": avg([k.keep_rate for k in ks]),
        "suggest_yes_rate": avg([k.suggest_yes_rate for k in ks]),
        "life_actions": avg([k.life_actions for k in ks]),
        "paid_rate": avg([k.paid_rate for k in ks]),
    }
