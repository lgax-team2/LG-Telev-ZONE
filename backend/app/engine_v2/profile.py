"""v2 취향.

- 값(시리즈·인물·장르)은 v1 취향표(설정과 기록을 섞은 0~1)를 그대로 쓴다
- (2단계) 신호마다 '앎/모름'과 근거 출처(본 기록 / 설정)를 따로 기록
  · 시리즈·장르: 설정에 있거나 기록이 있으면 앎
  · 인물: 설정에 인물이 있거나, 출연진이 적힌 기록이 있으면 앎
  · 시간대: 기록이 있어야 앎 (v1 은 기록이 없어도 0.5 를 섞었음) — 값은 기록만으로 정규화
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime

from ..engine import config as v1config
from ..engine.preference import Profile as V1Profile
from ..engine.preference import band_of, weigh_logs
from ..engine.preference import build_profile as v1_build_profile
from ..models.db import Senior, WatchLog
from . import config
from .content import log_kind


@dataclass
class Known:
    series: bool = False
    cast: bool = False
    genre: bool = False
    timeslot: bool = False


@dataclass
class Profile:
    base: V1Profile
    n_logs: int
    unfit_ok: set[str] = field(default_factory=set)  # 실제로 5분 이상 골라 본 부적합 종류 (어린이·교육 등)
    known: Known = field(default_factory=Known)
    seen_series: set[str] = field(default_factory=set)  # 기록에 있는 것 (근거 출처 '본 기록')
    seen_cast: set[str] = field(default_factory=set)
    seen_genres: set[str] = field(default_factory=set)
    slot_history: dict[str, float] = field(default_factory=dict)  # 시간대 → 기록만으로 정규화한 0~1
    seed: dict = field(default_factory=dict)  # 첫날 설정 (개인 점수 비중 계산에 씀)

    def cast_scores(self) -> dict[str, float]:
        return dict(self.base.cast)

    slot_hourly: list[float] = field(
        default_factory=list
    )  # 0~23시 → 기록만으로 정규화한 0~1 (앞뒤 1시간 번짐)

    def timeslot_value(self, dt: datetime) -> float:
        """(3b) 시간 단위 습관. 같은 시리즈의 여러 방송 중 '평소 보는 시각'을 고르게 한다."""
        if self.slot_hourly:
            return self.slot_hourly[dt.hour]
        return self.slot_history.get(band_of(dt), 0.0)


def build_profile(logs: list[WatchLog], senior: Senior, today: date) -> Profile:
    base = v1_build_profile(logs, senior, today)
    weighted = weigh_logs(logs, today)
    kept = [w.log for w in weighted]
    seed = senior.seed_prefs or {}
    slot: dict[str, float] = defaultdict(float)
    for w in weighted:
        slot[band_of(w.log.started_at)] += w.weight
    top = max(slot.values(), default=0.0)
    hourly = [0.0] * 24
    for w in weighted:
        h = w.log.started_at.hour
        hourly[h] += w.weight
        for nb in (h - 1, h + 1):
            hourly[nb % 24] += w.weight * config.TIMESLOT_NEIGHBOR
    htop = max(hourly)
    ok = {
        k
        for lg in logs
        if not lg.cancelled and lg.watched_min >= v1config.MIN_WATCH_MIN and lg.how_started == "chosen"
        for k in [log_kind(lg)]
        if k
    }
    seen_cast = {c for lg in kept for c in (lg.cast or [])}
    return Profile(
        base=base,
        n_logs=base.n_logs,
        unfit_ok=ok,
        known=Known(
            series=bool(seed.get("series")) or bool(kept),
            cast=bool(seed.get("cast")) or bool(seen_cast),
            genre=bool(seed.get("genres")) or bool(kept),
            timeslot=bool(kept),
        ),
        seen_series={lg.series_key for lg in kept},
        seen_cast=seen_cast,
        seen_genres={g for lg in kept for g in (lg.genres or [lg.genre])},
        slot_history={k: v / top for k, v in slot.items()} if top > 0 else {},
        seed=dict(seed),
        slot_hourly=[v / htop for v in hourly] if htop > 0 else [],
    )
