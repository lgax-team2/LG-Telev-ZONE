"""B2: 매일 같은 시각에 보는 '정기 프로' 판정.

판정 (둘 중 하나면 정기 프로, 같은 (채널·시리즈)에 시각이 여러 묶음이면 묶음마다)
(a) 시청 기록: 같은 (채널·시리즈)를 서로 다른 REGULAR_LOG_MIN_DAYS 일 이상, 시작 시각이 ±REGULAR_TOLERANCE_MIN 분 안에서 직접 골라 봄
(b) 초기 선택(seed_prefs)에 든 시리즈가 최근 편성표(REGULAR_SCHEDULE_DAYS 일)의 평일 REGULAR_SEED_MIN_DAYS 일 이상 같은 채널·시각에 편성

계산은 모두 순수 함수 (DB 는 service.load_inputs 가 읽어서 넘김). 판정 결과는 Profile.regular_slots 에 담긴다.
"""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from statistics import median

from . import config


@dataclass(frozen=True)
class RegularSlot:
    series_key: str
    channel_id: str
    minute: int  # 하루 중 분 (평소 시작 시각)
    source: str  # "log" (본 기록) | "seed" (초기 선택 + 편성표)
    days: int = 0  # 근거가 된 서로 다른 날짜 수

    def matches(self, series_key: str, channel_id: str, start: datetime) -> bool:
        return (
            series_key == self.series_key
            and channel_id == self.channel_id
            and abs(start.hour * 60 + start.minute - self.minute) <= config.REGULAR_TOLERANCE_MIN
        )


def _clusters(points: list[tuple[date, int]], tol: int, min_days: int) -> list[tuple[int, int]]:
    """(날짜, 시각 분) 모음 → [(대표 시각, 날짜 수)]. 날짜 수가 가장 많은 시각부터 묶고, 묶인 점은 빼고 반복."""
    left = sorted(points)
    out: list[tuple[int, int]] = []
    while left:
        best: tuple[int, int] | None = None  # (날짜 수, -시각) 큰 쪽 (같으면 이른 시각)
        for _d, m in left:
            n = len({d for d, x in left if abs(x - m) <= tol})
            if best is None or (n, -m) > best:
                best = (n, -m)
        assert best is not None
        n, m = best[0], -best[1]
        if n < min_days:
            break
        group = [(d, x) for d, x in left if abs(x - m) <= tol]
        out.append((round(median(x for _, x in group)), n))
        left = [p for p in left if p not in group]
    return out


def from_logs(logs: Iterable, *, tol: int | None = None, min_days: int | None = None) -> list[RegularSlot]:
    """(a) 직접 고른(chosen) 시청 기록으로. logs 는 취소·5분 미만이 이미 걸러진 것."""
    tol = config.REGULAR_TOLERANCE_MIN if tol is None else tol
    min_days = config.REGULAR_LOG_MIN_DAYS if min_days is None else min_days
    pts: dict[tuple[str, str], list[tuple[date, int]]] = defaultdict(list)
    for lg in logs:
        if lg.how_started == "chosen":
            pts[(lg.series_key, lg.channel_id)].append(
                (lg.started_at.date(), lg.started_at.hour * 60 + lg.started_at.minute)
            )
    return [
        RegularSlot(key, ch, minute, "log", n)
        for (key, ch), p in sorted(pts.items())
        for minute, n in _clusters(p, tol, min_days)
    ]


def from_schedule(
    rows: Iterable[tuple[str, str, datetime]],
    seed_series: Iterable[str],
    *,
    tol: int | None = None,
    min_days: int | None = None,
) -> list[RegularSlot]:
    """(b) 초기 선택 시리즈 중, 편성표(rows = (시리즈, 채널, 시작))의 평일 min_days 일 이상 같은 채널·시각에 나오는 것."""
    tol = config.REGULAR_TOLERANCE_MIN if tol is None else tol
    min_days = config.REGULAR_SEED_MIN_DAYS if min_days is None else min_days
    wanted = set(seed_series)
    pts: dict[tuple[str, str], list[tuple[date, int]]] = defaultdict(list)
    for key, ch, start in rows:
        if key in wanted and start.weekday() < 5:
            pts[(key, ch)].append((start.date(), start.hour * 60 + start.minute))
    by_series: dict[str, list[RegularSlot]] = defaultdict(list)
    for (key, ch), p in sorted(pts.items()):
        per_day = defaultdict(int)
        for d, _m in p:
            per_day[d] += 1
        if max(per_day.values()) > config.REGULAR_SEED_MAX_AIRINGS_PER_DAY:
            continue  # 하루에 여러 번 반복되는 채움 편성
        by_series[key] += [RegularSlot(key, ch, m, "seed", n) for m, n in _clusters(p, tol, min_days)]
    return [s for slots in by_series.values() if len(slots) <= config.REGULAR_SEED_MAX_SLOTS for s in slots]


def merge(*groups: list[RegularSlot]) -> list[RegularSlot]:
    """같은 (시리즈·채널·시각 ±허용)이 겹치면 본 기록(log) 쪽을 남긴다."""
    out: list[RegularSlot] = []
    for g in groups:
        for s in g:
            if not any(
                o.series_key == s.series_key
                and o.channel_id == s.channel_id
                and abs(o.minute - s.minute) <= config.REGULAR_TOLERANCE_MIN
                for o in out
            ):
                out.append(s)
    return out
