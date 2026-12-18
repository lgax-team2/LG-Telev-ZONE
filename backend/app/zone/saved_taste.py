"""My Point 로 저장한 '가고 싶은 곳'(zone_places) → 다음 편성에 아주 약한 취향 신호 (12/18).

- 저장한 곳의 좌표가 우리나라 안이면 '국내여행', 밖이면 '해외여행', 종류가 시장이면 '시장'. 좌표가 없으면 지어내지 않고 건너뜀
- 세부 주제마다 신호는 하나 (몇 곳을 저장해도 한 번만 = 시청 기록·고른 방향보다 커질 수 없음), 날짜는 가장 최근에 저장한 날
- 세기 config.SAVED_BOOST, 기간 SIGNAL_DAYS(날마다 약해짐). 이미 그 ZONE 에 들어올 방송의 순서만 바꾸고 새로 끌어오지 않음 (planner)
- 편성이 기억돼 있어도 신호 목록이 key 에 들어 있어 저장하면 다음 계산부터 반영됨
"""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import config
from .models import ZonePlace
from .planner import Signal

KOREA = (33.0, 38.9, 124.5, 132.0)  # 위도 남·북, 경도 서·동 (우리나라 둘레)


def facet_of(kind: str, lat: float | None, lng: float | None) -> str | None:
    if kind == "시장":
        return "시장"
    if lat is None or lng is None:
        return None
    s, n, w, e = KOREA
    return "국내여행" if s <= lat <= n and w <= lng <= e else "해외여행"


def saved_signals(session: Session, senior_id: str, day: date) -> list[Signal]:
    rows = session.scalars(
        select(ZonePlace)
        .where(ZonePlace.senior_id == senior_id, ZonePlace.active.is_(True))
        .order_by(ZonePlace.saved_at, ZonePlace.id)
    ).all()
    latest: dict[str, date] = {}
    for r in rows:
        f = facet_of(r.kind, r.lat, r.lng)
        d = r.saved_at.date()
        if f and 0 <= (day - d).days < config.SIGNAL_DAYS:
            latest[f] = d  # 오름차순이라 마지막 = 가장 최근
    return [Signal(f, "saved", d) for f, d in latest.items()]
