"""편성표 날짜 고르기 (12/15 사용자: 12/1 고정 대신 편성표에 들어온 최근 날짜).

오늘(한국 시각) 편성이 있으면 오늘, 없으면 그 전 가장 가까운 날, 그것도 없으면 가장 최근 날.
'편성이 있다' = 그날 방송 수가 가장 많은 날의 30% 이상 (수집이 반만 된 날은 건너뜀).
ZONE_DEMO_DATE=YYYY-MM-DD 면 그 날로 고정 (시연 날 고정용, env.demo_date: .env 에 적거나 OS 환경변수로). 형식이 틀리면 무시하고 아래 선택을 씀. test 프로필은 시연일(DEMO_DATE) 고정.
DB 를 10분마다 한 번만 봄 → 새로 수집된 날이 들어오면 10분 안에 따라감.
"""

from __future__ import annotations

import logging
import threading
from datetime import date, datetime
from time import monotonic
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..api.schedules import DEMO_DATE
from ..models.db import Program
from ..settings import settings
from .env import env

log = logging.getLogger(__name__)
CHECK_SEC = 600
FULL_SHARE = 0.3
_seen: dict[str, tuple[float, date]] = {}
_lock = threading.Lock()
_warned: list[bool] = []  # 형식 오류 경고는 한 번만
SHOW_DAY = date(2026, 12, 11)  # ZONE_DEMO_DATE 가 비었을 때 쓰는 시연 날짜 (12/17 사용자)


def pick(counts: dict[date, int], today: date) -> date | None:
    """날짜별 방송 수 → 쓸 날짜. 비면 None."""
    if not counts:
        return None
    top = max(counts.values())
    full = sorted(d for d, n in counts.items() if n >= top * FULL_SHARE)
    past = [d for d in full if d <= today]
    return past[-1] if past else full[0]


def _counts(session: Session) -> dict[date, int]:
    day = func.date(Program.start)
    out: dict[date, int] = {}
    for d, n in session.execute(select(day, func.count()).group_by(day)):
        if d is not None:
            k = d if isinstance(d, date) else date.fromisoformat(str(d)[:10])
            out[k] = out.get(k, 0) + n
    return out


def today_kst() -> date:
    return datetime.now(ZoneInfo("Asia/Seoul")).date()


def _pin() -> date | None:
    """ZONE_DEMO_DATE 로 고정한 날. 비었거나 형식이 틀리면 None (틀린 값은 로그에 안 남기고 '형식 오류'만)."""
    raw = env.demo_date.strip()
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        if not _warned:
            _warned.append(True)
            log.warning("ZONE_DEMO_DATE 형식 오류 (YYYY-MM-DD 여야 함) — 무시하고 오늘 기준으로 고름")
        return None


def demo_day(session: Session) -> date:
    pin = _pin()
    if pin:
        return pin
    if settings.profile == "test":
        return DEMO_DATE
    url = str(session.get_bind().url)
    with _lock:
        hit = _seen.get(url)
    if hit and monotonic() - hit[0] < CHECK_SEC:
        return hit[1]
    counts = _counts(session)
    # 12/17 사용자: 시연 편성 날짜 = 12월 11일 고정 (팀원이 수집본 중 가장 좋은 날로 결론). 그날 편성이 DB 에 있을 때만
    top = max(counts.values(), default=0)
    got = (
        SHOW_DAY
        if counts.get(SHOW_DAY, 0) >= top * FULL_SHARE > 0
        else pick(counts, today_kst()) or DEMO_DATE
    )
    with _lock:
        _seen[url] = (monotonic(), got)
    return got


def known_day() -> date:
    """DB 없이 부르는 곳(영상 고르기 등): 마지막으로 고른 날, 아직 없으면 시연일."""
    pin = _pin()
    if pin:
        return pin
    with _lock:
        got = max(_seen.values(), default=None)
    return got[1] if got and settings.profile != "test" else DEMO_DATE
