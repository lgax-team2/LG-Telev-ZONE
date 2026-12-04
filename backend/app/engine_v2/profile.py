"""v2 취향: (1단계) v1 취향표 + 부적합 콘텐츠를 실제로 본 적이 있는지."""

from dataclasses import dataclass, field
from datetime import date

from ..engine import config as v1config
from ..engine.preference import Profile as V1Profile
from ..engine.preference import build_profile as v1_build_profile
from ..models.db import Senior, WatchLog
from .content import log_kind


@dataclass
class Profile:
    base: V1Profile
    n_logs: int
    unfit_ok: set[str] = field(default_factory=set)  # 실제로 5분 이상 골라 본 부적합 종류 (어린이·교육 등)

    def cast_scores(self) -> dict[str, float]:
        return dict(self.base.cast)


def build_profile(logs: list[WatchLog], senior: Senior, today: date) -> Profile:
    base = v1_build_profile(logs, senior, today)
    ok = {
        k
        for lg in logs
        if not lg.cancelled and lg.watched_min >= v1config.MIN_WATCH_MIN and lg.how_started == "chosen"
        for k in [log_kind(lg)]
        if k
    }
    return Profile(base=base, n_logs=base.n_logs, unfit_ok=ok)
