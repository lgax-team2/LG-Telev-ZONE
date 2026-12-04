"""v2 배치.

2단계 (점수): engine_v2.scoring — 신호마다 앎/모름, 모르는 칸은 평균 기대값으로 채움 (÷0.75 보정 없음)
1단계 (후보 거르기·중복)
- 부적합(어린이·교육·외국어·성인) 방송은 좋아한다는 신호가 없으면 뺌
  신호 = 그 종류를 실제로 골라 본 기록 / 그 시리즈를 좋아함 / 좋아하는 출연자가 나옴
- 취침 + SLEEP_OVERRUN_MAX_MIN 보다 늦게 끝나는 방송은 뺌
- 같은 시리즈는 하루에 가장 점수 높은 방송 하나만 후보
배치(가중 구간 스케줄링)와 빈 시간 채우기는 v1 과 같은 방식을 쓴다.
"""

from dataclasses import dataclass
from datetime import date, timedelta

from ..engine.genres import genres_of
from ..engine.planner import (
    Candidate,
    Entry,
    _entry,
    _fill_gaps,
    candidate_floor,
    select_best,
    wake_and_sleep,
)
from ..engine.rules import RuleSet
from ..models.db import LgContent, Program, Senior
from . import config
from .content import program_kind
from .profile import Profile
from .scoring import Scored, score_all


@dataclass
class Judged:
    """후보 판정 (확인 화면이 '왜 빠졌나'를 보여 줄 때도 씀)."""

    program: Program
    scored: Scored
    why_out: str | None  # None 이면 후보


def judge(
    programs: list[Program], senior: Senior, profile: Profile, rules: RuleSet, day: date
) -> tuple[list[Judged], float]:
    wake, sleep = wake_and_sleep(senior, day)
    latest_end = sleep + timedelta(minutes=config.SLEEP_OVERRUN_MAX_MIN)
    scores = score_all(programs, profile, senior.family_picks or [])
    out: list[Judged] = []
    for p in programs:
        s = scores[p.id]
        if not (wake <= p.start < sleep):
            why = "기상 전·취침 후"
        elif not rules.allows_start(p.start) or rules.blocks(p.series_key, genres_of(p)):
            why = "규칙으로 제외"
        elif p.end > latest_end and not rules.is_pinned(p.series_key):
            why = "취침을 크게 넘김"
        elif not _liked_enough(p, profile):
            why = f"취향 밖 {program_kind(p)}"
        else:
            why = None
        out.append(Judged(p, s, why))
    usable = [j for j in out if j.why_out is None]
    floor = candidate_floor([j.scored.score for j in usable])
    if config.ONE_AIRING_PER_SERIES:
        best: dict[str, Judged] = {}
        for j in sorted(usable, key=lambda j: (-j.scored.score, j.program.start, j.program.id)):
            best.setdefault(j.program.series_key, j)
        for j in usable:
            if best[j.program.series_key] is not j:
                j.why_out = "같은 시리즈 다른 시간"
    for j in out:
        if j.why_out is None and j.scored.score < floor and not rules.is_pinned(j.program.series_key):
            j.why_out = "기준점 미만"
    return out, floor


def _liked_enough(p: Program, profile: Profile) -> bool:
    kind = program_kind(p)
    if kind is None or kind in profile.unfit_ok:
        return True
    base = profile.base
    return base.series.get(p.series_key, 0.0) > 0 or any(base.cast.get(c, 0.0) > 0 for c in p.cast or [])


def build_plan(
    programs: list[Program],
    lg_contents: list[LgContent],
    senior: Senior,
    profile: Profile,
    rules: RuleSet,
    day: date,
) -> list[Entry]:
    wake, _ = wake_and_sleep(senior, day)
    judged, floor = judge(programs, senior, profile, rules, day)
    cands = [
        Candidate(
            j.program.id,
            j.program.start,
            j.program.end,
            j.scored.score,
            floor=floor,
            pinned=rules.is_pinned(j.program.series_key),
            payload=(j.program, j.scored),
        )
        for j in judged
        if j.why_out is None
    ]
    picks = [_entry(c.payload[0], c.payload[1], "pick", pinned=c.pinned) for c in select_best(cands)]
    # 빈 시간 '채널 유지'는 걸러진 방송(부적합·취침 넘김)으로 채우지 않게, 후보로 남을 수 있었던 방송만 씀
    fillable = [j.program for j in judged if j.why_out in (None, "같은 시리즈 다른 시간", "기준점 미만")]
    return _fill_gaps(picks, fillable, lg_contents, profile.base, rules, wake)
