"""v2 전체 흐름. 응답 모양(ScheduleResponse·ScheduleItem)과 plan_items 저장은 v1 과 같다."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..contracts.rest import ScheduleItem, ScheduleResponse
from ..engine.rules import RuleSet
from ..engine.service import SeniorNotFound
from ..models.db import Channel, LgContent, PlanItem, Program, Senior, UserRule, WatchLog
from . import config
from .extra import Extra, load_extra, load_schedule_rows, load_seen_episodes
from .planner import build_plan
from .profile import Profile, build_profile
from .reason import make_reason
from .regular import from_schedule, merge


@dataclass
class Inputs:
    senior: Senior
    programs: list[Program]
    logs: list[WatchLog]
    rules: RuleSet
    lg: list[LgContent]
    numbers: dict[str, int | None]
    profile: Profile
    extra: Extra


def load_inputs(session: Session, senior_id: str, day: date) -> Inputs:
    senior = session.get(Senior, senior_id)
    if senior is None:
        raise SeniorNotFound(senior_id)
    day_start = datetime.combine(day, time.min)
    programs = list(
        session.scalars(
            select(Program)
            .where(Program.start >= day_start, Program.start < day_start + timedelta(days=1))
            .order_by(Program.start, Program.id)  # DB 마다 순서가 달라지지 않게
        )
    )
    logs = list(
        session.scalars(
            select(WatchLog)
            .where(WatchLog.senior_id == senior_id, WatchLog.started_at < day_start)
            .order_by(WatchLog.started_at, WatchLog.id)
        )
    )
    rules = RuleSet(list(session.scalars(select(UserRule).where(UserRule.senior_id == senior_id))), day)
    lg = list(session.scalars(select(LgContent).order_by(LgContent.id)))
    numbers = {c.id: c.number for c in session.scalars(select(Channel))}
    extra = load_extra(session, day_start)
    profile = build_profile(logs, senior, day, extra.channels, extra.links)
    if config.SKIP_SEEN_RERUN:
        profile.seen_episodes = load_seen_episodes(
            session, logs, day_start, config.SEEN_EPISODE_LOOKBACK_DAYS
        )
    seed_series = list((senior.seed_prefs or {}).get("series") or [])
    if (
        config.REGULAR_SLOTS and seed_series
    ):  # 초기 선택 시리즈 중 평일 같은 채널·시각에 편성되는 것도 정기 프로
        rows = load_schedule_rows(
            session,
            seed_series,
            day_start - timedelta(days=config.REGULAR_SCHEDULE_DAYS),
            day_start + timedelta(days=1),
        )
        profile.regular_slots = merge(profile.regular_slots, from_schedule(rows, seed_series))
    return Inputs(senior, programs, logs, rules, lg, numbers, profile, extra)


def make_schedule(session: Session, senior_id: str, day: date) -> ScheduleResponse:
    x = load_inputs(session, senior_id, day)
    entries = build_plan(x.programs, x.lg, x.senior, x.profile, x.rules, day, x.extra)
    items = [
        ScheduleItem(
            program_id=e.program_id,
            channel_id=e.channel_id,
            channel_number=x.numbers.get(e.channel_id),
            title=e.title,
            start=e.start,
            end=e.end,
            score=round(e.score, 3),
            reason=make_reason(e, x.profile),
            kind=e.kind,
        )
        for e in entries
    ]
    session.execute(delete(PlanItem).where(PlanItem.senior_id == senior_id, PlanItem.date == day.isoformat()))
    session.add_all(
        PlanItem(
            senior_id=senior_id,
            date=day.isoformat(),
            program_id=i.program_id,
            score=i.score,
            reason=i.reason,
            kind=i.kind,
        )
        for i in items
    )
    session.commit()
    return ScheduleResponse(senior_id=senior_id, date=day.isoformat(), items=items)
