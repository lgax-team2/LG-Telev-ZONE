"""직접 시청 보호 · 제안 · KPI API (watch.py). 화면(React·확인 화면)이 일어난 일을 보내고, 자동 전환 전에 상태를 묻는다.

POST /api/zones/{senior_id}/watch/event   {kind, at, channel_id?|channel_number?, program_id?, ref?, value?} → 지금 상태
GET  /api/zones/{senior_id}/watch/state?at=                                                         → 지금 상태
GET  /api/zones/{senior_id}/watch/kpi?date=        그 가구 하루 KPI   (senior_id=all 이면 그날 전체 평균)
"""

from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..api.schedules import get_session
from . import watch
from .day import demo_day
from .models import ZoneEvent

router = APIRouter(tags=["zones-watch"])
DB = Annotated[Session, Depends(get_session)]


class WatchEventIn(BaseModel):
    kind: Literal[
        "shown", "auto_play", "channel", "suggest_shown", "answer", "off", "save", "send", "plus_pick"
    ] = Field(
        description="shown=편성 칸·제안 노출 · auto_play=편성대로 자동 재생 · channel=어르신이 직접 채널 바꿈(▲▼·번호·음성) "
        "· suggest_shown=제안 띠 띄움 · answer=제안에 답함 · off=TV 끔 "
        "· save=My Point 정보 저장 · send=폰으로 보내기 · plus_pick=My Point+ 이용 방식 고름(value=ad·once·sub)"
    )
    at: datetime = Field(description="그때 시각 (시연 가상 시계)")
    channel_id: str = ""
    channel_number: int | None = Field(default=None, description="channel_id 대신 번호로 줘도 됨")
    program_id: str = ""
    ref: str = Field(default="", description="suggest_shown·answer: 받은 suggest.id 그대로")
    value: Literal["", "yes", "no", "ad", "once", "sub"] = ""


class PlanSlotOut(BaseModel):
    program_id: str
    title: str
    channel_id: str
    channel_number: int | None
    start: datetime
    end: datetime


class SuggestOut(BaseModel):
    id: str
    kind: str = Field(description="after_manual(직접 튼 방송이 끝남) · browsing(채널을 연달아 넘김)")
    text: str = Field(description="어르신께 보일 한 줄")
    slot: PlanSlotOut | None = Field(
        description="틀어 드릴 우리 편성 칸 (저장된 하루표가 없으면 null → 화면이 자기 하루표 칸 제목으로 text 를 바꿔 씀)"
    )


class WatchStateOut(BaseModel):
    mode: str = Field(description="plan(우리 편성대로) · manual(직접 튼 방송 보호 중)")
    auto_ok: bool = Field(description="false 면 자동 전환·예고 띠 금지")
    hold_until: datetime | None = Field(description="보호가 끝나는 시각 (직접 튼 방송 끝)")
    watching: str = Field(description="직접 보는 방송 제목")
    suggest: SuggestOut | None = Field(
        description="띄울 제안 (띄우면 suggest_shown, 답하면 answer 로 id 를 보냄)"
    )


class KpiOut(BaseModel):
    senior_id: str
    date: str
    first_accept: bool | None = Field(description="첫 자동 재생을 5분 넘게 봄 (첫 편성 수용률의 한 가구 값)")
    changes_first_hour: int | None = Field(description="TV 켠 뒤 첫 1시간 직접 채널 돌린 횟수")
    keep_rate: float | None = Field(description="자동 재생 중 5분 안에 안 돌린 비율 (편성 유지율)")
    suggest_yes_rate: float | None = Field(description="띄운 제안 중 '네' 비율")
    manual_min: float = Field(description="직접 튼 방송을 본 분")
    counts: dict[str, int]
    life_actions: int = Field(default=0, description="My Point 저장 + 폰 전송 건수 (생활 연계 이용)")
    paid_rate: float | None = Field(
        default=None, description="My Point+ 이용 방식 중 유료(1회 구매·구독)를 고른 비율"
    )


def _out(s: watch.State) -> WatchStateOut:
    sg = s.suggest
    return WatchStateOut(
        mode=s.mode,
        auto_ok=s.auto_ok,
        hold_until=s.hold_until,
        watching=s.watching,
        suggest=SuggestOut(
            id=sg.id,
            kind=sg.kind,
            text=sg.text,
            slot=PlanSlotOut(**vars(sg.slot)) if sg.slot else None,
        )
        if sg
        else None,
    )


@router.post("/{senior_id}/watch/event", response_model=WatchStateOut)
def post_event(senior_id: str, body: WatchEventIn, session: DB) -> WatchStateOut:
    ch = watch.channel_of(session, body.channel_id, body.channel_number)
    at = body.at.replace(tzinfo=None)
    before = watch.day_events(session, senior_id, at.date(), until=at)
    e = ZoneEvent(
        senior_id=senior_id,
        kind=body.kind,
        at=at,
        channel_id=ch,
        program_id=body.program_id,
        ref=body.ref,
        value=body.value,
    )
    session.add(e)
    watch.write_closed(session, senior_id, before, [*before, e])
    session.commit()
    return _out(watch.state_at(session, senior_id, body.at.replace(tzinfo=None)))


@router.get("/{senior_id}/watch/state", response_model=WatchStateOut)
def get_state(senior_id: str, at: datetime, session: DB) -> WatchStateOut:
    return _out(watch.state_at(session, senior_id, at.replace(tzinfo=None)))


@router.get("/{senior_id}/watch/kpi", response_model=KpiOut | dict)
def get_kpi(senior_id: str, session: DB, day: Annotated[date | None, Query(alias="date")] = None):
    d = day or demo_day(session)
    if senior_id == "all":
        return watch.kpi_summary(session, d)
    return KpiOut(**vars(watch.kpi_of(session, senior_id, d)))
