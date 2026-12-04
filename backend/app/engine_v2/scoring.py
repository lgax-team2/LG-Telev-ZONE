"""v2 점수: 신호마다 앎/모름을 나눈다.

- 아는 신호: 그 값 그대로 (0 도 '안 좋아함'으로 앎)
- 모르는 신호: 그 사람의 평균 기대값(오늘 후보 중 그 신호를 아는 방송들의 평균), 그것도 없으면 집단 평균
  → v1 의 '출연자 모르면 나머지 ÷0.75' 보정은 없앰 (모르는 방송이 아는 방송보다 유리해지지 않게)
- 이유 문장용 근거(evidence): 실제 설정·기록에서 온 값만 (채운 평균값은 근거가 아님)
- (3단계) 최종 점수 = α·개인 점수 + (1−α)·집단 사전값, α = prior.personal_share (기록·설정이 많을수록 개인 쪽)
"""

from dataclasses import dataclass, field
from datetime import datetime
from statistics import mean

from ..engine.genres import genres_of
from ..models.db import Program
from . import config
from .prior import Prior, personal_share, priors
from .profile import Profile

SIGNALS = ("series", "cast", "genre", "timeslot", "fresh", "family")


@dataclass
class Scored:
    score: float
    parts: dict[str, float]  # 가중치 곱한 기여
    known: dict[str, bool]
    evidence: dict[str, str] = field(
        default_factory=dict
    )  # 신호 → "log"(본 기록) | "seed"(설정) | "fact"(편성 정보)
    top_cast: str | None = None
    top_genre: str | None = None
    personal: float = 0.0  # 개인 점수 (α 섞기 전)
    alpha: float = 1.0  # 개인 점수 비중
    prior: Prior | None = None


@dataclass
class Raw:
    values: dict[str, float | None]  # None = 모름
    evidence: dict[str, str]
    top_cast: str | None
    top_genre: str | None


def _best(names: list[str], liked: dict[str, float]) -> tuple[str | None, float]:
    best = max(names, key=lambda n: (liked.get(n, 0.0), n), default=None)
    return (best, liked.get(best, 0.0)) if best is not None else (None, 0.0)


def raw_signals(p: Program, profile: Profile, family_picks: list[str]) -> Raw:
    v: dict[str, float | None] = dict.fromkeys(SIGNALS)
    ev: dict[str, str] = {}
    k = profile.known
    if k.series:
        v["series"] = profile.base.series.get(p.series_key, 0.0)
        if v["series"] > 0:
            ev["series"] = "log" if p.series_key in profile.seen_series else "seed"
    top_cast = None
    if k.cast and p.cast:
        top_cast, v["cast"] = _best(list(p.cast), profile.base.cast)
        if v["cast"] > 0:
            ev["cast"] = "log" if top_cast in profile.seen_cast else "seed"
        else:
            top_cast = None
    top_genre = None
    if k.genre:
        top_genre, v["genre"] = _best(genres_of(p), profile.base.genre)
        if v["genre"] > 0:
            ev["genre"] = "log" if top_genre in profile.seen_genres else "seed"
        else:
            top_genre = None
    if k.timeslot:
        v["timeslot"] = profile.timeslot_value(p.start)
        if v["timeslot"] >= config.TIMESLOT_EVIDENCE_MIN:
            ev["timeslot"] = "log"
    v["fresh"] = 1.0 if (p.is_new or p.is_live) else 0.0
    if v["fresh"]:
        ev["fresh"] = "fact"
    v["family"] = 1.0 if p.series_key in (family_picks or []) else 0.0
    if v["family"]:
        ev["family"] = "seed"
    return Raw(v, ev, top_cast, top_genre)


def fill_means(raws: list[Raw]) -> dict[str, float]:
    """모르는 칸을 채울 값: 오늘 후보 중 그 신호를 아는 방송들의 평균, 없으면 집단 평균(config)."""
    out = {}
    for s in SIGNALS:
        known = [r.values[s] for r in raws if r.values[s] is not None]
        out[s] = mean(known) if known else config.POPULATION_MEAN[s]
    return out


def combine(r: Raw, means: dict[str, float]) -> Scored:
    w = config.WEIGHTS
    parts, known = {}, {}
    for s in SIGNALS:
        known[s] = r.values[s] is not None
        parts[s] = w[s] * (r.values[s] if known[s] else means[s])
    return Scored(sum(parts.values()), parts, known, r.evidence, r.top_cast, r.top_genre)


def score_all(programs: list[Program], profile: Profile, family_picks: list[str]) -> dict[str, Scored]:
    raws = {p.id: raw_signals(p, profile, family_picks) for p in programs}
    means = fill_means(list(raws.values()))
    pri = priors(programs)
    alpha = personal_share(profile.n_logs, profile.seed)
    out = {}
    for pid, r in raws.items():
        s = combine(r, means)
        s.personal, s.alpha, s.prior = s.score, alpha, pri[pid]
        s.score = alpha * s.personal + (1 - alpha) * pri[pid].value
        out[pid] = s
    return out


def at_minutes(dt: datetime) -> int:
    return dt.hour * 60 + dt.minute
