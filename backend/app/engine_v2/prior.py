"""3단계: 집단 사전값 — 그 사람 정보가 없을 때 '많은 분이 볼 만한 것'.

사전값 = 시간대별 시니어 장르 선호(가정) · 채널 등급(지상파·종편 본방 우선) · 인기 대리 지표(오늘 여러 채널·여러 번 나오는 시리즈)
각각 0~1, config.PRIOR_WEIGHTS 로 섞는다. 개인 점수와의 섞는 비율은 personal_share() (기록이 쌓일수록 개인 쪽).
"""

import math
from collections import defaultdict
from dataclasses import dataclass

from ..engine.genres import genres_of
from ..engine.preference import band_of
from ..models.db import Program
from . import config


@dataclass(frozen=True)
class Prior:
    value: float  # 0~1
    genre: float
    channel: float
    popular: float
    band: str
    top_genre: str


def channel_tier(p: Program, first_run_known: bool) -> float:
    tier = config.CHANNEL_TIER.get(p.channel_id, config.CHANNEL_TIER_OTHER)
    if not first_run_known or p.is_new or p.is_live:
        return tier
    return tier * config.RERUN_FACTOR


def popularity(programs: list[Program]) -> dict[str, float]:
    """시리즈 → 0~1. 오늘 그 시리즈를 방송하는 채널 수·방송 횟수 (편성이 많을수록 찾는 사람이 많다고 보는 대리 지표, 가정)."""
    channels: dict[str, set[str]] = defaultdict(set)
    airings: dict[str, int] = defaultdict(int)
    for p in programs:
        channels[p.series_key].add(p.channel_id)
        airings[p.series_key] += 1
    raw = {k: math.log1p(len(channels[k])) + 0.5 * math.log1p(airings[k]) for k in channels}
    top = max(raw.values(), default=0.0)
    return {k: v / top for k, v in raw.items()} if top > 0 else {}


def priors(programs: list[Program]) -> dict[str, Prior]:
    pop = popularity(programs)
    first_run_known = any(p.is_new for p in programs)  # 본방 정보가 있는 날만 재방송을 깎음
    w = config.PRIOR_WEIGHTS
    out = {}
    for p in programs:
        band = band_of(p.start)
        table = config.SENIOR_GENRE_BY_BAND.get(band, {})
        top_genre = max(genres_of(p), key=lambda g: (table.get(g, config.SENIOR_GENRE_OTHER), g))
        g = table.get(top_genre, config.SENIOR_GENRE_OTHER)
        c = channel_tier(p, first_run_known)
        q = pop.get(p.series_key, 0.0)
        out[p.id] = Prior(w["genre"] * g + w["channel"] * c + w["popular"] * q, g, c, q, band, top_genre)
    return out


def personal_share(n_logs: int, seed: dict) -> float:
    """개인 점수 비중 = 정보량 / (정보량 + K). 설정 항목 하나는 기록 SEED_ITEM_EQUIV 건으로 침 (가정)."""
    seed_items = sum(len(seed.get(k) or []) for k in ("series", "cast", "genres"))
    info = n_logs + config.SEED_ITEM_EQUIV * seed_items
    return info / (info + config.PERSONAL_K) if info > 0 else 0.0
