"""ZONE 편성: 그날 방송 중 테마에 드는 것만 모아 겹치지 않게 한 줄로 잇는다.

- 후보·점수 = 팀 v2 (reader). 테마는 후보를 거르는 역할만 (팀 설계안 §4 와 같음)
- 순위 가산: 즐겨 본 프로그램(liked, taste) · 어제 본 것 따라가기(recent) · 고른 세부 주제(signal) · 조합 ZONE 의 다리 방송(bridge)
- 고르기: 겹치지 않는 칸 중 (점수 + 1) × 분 합이 가장 큰 조합 (테마 방송국이라 빈 시간을 줄이는 쪽으로).
  같은 시리즈는 하루 한 번
"""

from bisect import bisect_right
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta

from . import config, limits, recent, taste
from .reader import Cand, DayView
from .themes import FACETS, GENRE_FACETS, Theme, facets_of, in_theme


@dataclass
class Signal:
    facet: str
    direction: str  # deeper | wider
    day: date


@dataclass
class Slot:
    cand: Cand
    score: float
    themes: list[str]
    why: str = ""
    boosts: dict[str, float] = field(default_factory=dict)

    @property
    def program(self):
        return self.cand.program

    @property
    def minutes(self) -> float:
        return (self.program.end - self.program.start).total_seconds() / 60


def signal_weight(s: Signal, day: date) -> float:
    age = (day - s.day).days
    return max(0.0, 1.0 - age / config.SIGNAL_DAYS) if age >= 0 else 0.0


def _why(slot: Slot, parts: list[Theme], signals: list[Signal]) -> str:
    facets = facets_of(slot.program)
    picked = next((s for s in signals if s.facet in facets), None)
    if picked is not None and slot.boosts.get("signal"):
        return f"고르신 '{FACETS[picked.facet]['say']}' 방송이에요"
    if slot.boosts.get("liked", 0) >= config.SERIES_BOOST / 2:
        return "즐겨 보시는 프로그램이에요"
    if slot.boosts.get("recent"):
        return "요즘 즐겨 보신 방송과 비슷해요"
    if len(parts) > 1 and len(slot.themes) >= 2:
        return "취향 두 가지가 함께 담긴 방송이에요"
    own = {f for t in parts for f in t.facets}
    facets = sorted(facets, key=lambda f: (f not in own, f in GENRE_FACETS))  # 그 ZONE 세부 주제 먼저
    if facets and (facets[0] in own or facets[0] not in GENRE_FACETS):
        return f"{FACETS[facets[0]]['say']} 방송이에요" if facets[0] in FACETS else ""
    return f"{parts[0].name} 방송이에요" if len(parts) == 1 else "좋아하시는 주제의 방송이에요"


def major(channel_id: str) -> float:
    """공중파·종편 가산 (12/15 사용자 승인: ZONE 이 작은 케이블로 쏠리고 공중파가 적음). 팀 엔진 표는 읽기만."""
    from ..engine_v2.config import CHANNEL_TIER

    if channel_id in CHANNEL_TIER:
        return config.MAJOR_BOOST * CHANNEL_TIER[channel_id]
    return config.MAJOR_BOOST * 0.5 if channel_id.startswith(config.MAJOR_FAMILY) else 0.0


def rank(
    view: DayView, parts: list[Theme], signals: list[Signal] = (), now: datetime | None = None
) -> list[Slot]:
    """테마 후보 + 가산점 (아직 겹침 정리 전)."""
    shares = {t.key: recent.shares(view.logs, t, view.day) for t in parts}
    liked = taste.by_series(view.logs, view.day)
    out = []
    for c in view.cands:
        p = c.program
        if now is not None and p.end <= now:
            continue
        hit = [t for t in parts if in_theme(t, p)]
        facets = facets_of(p)
        # '새롭게'로 고른 이웃 주제는 테마 밖이어도 그 ZONE 에 들어옴 (여행 → 시장·고장의 맛)
        picked = any(s.facet in facets and signal_weight(s, view.day) > 0 for s in signals)
        if not hit and not picked:
            continue
        boosts = {}
        if hit and liked.get(p.series_key):
            boosts["liked"] = config.SERIES_BOOST * liked[p.series_key]
        r = max((recent.boost(shares[t.key], p) for t in hit), default=0.0)
        if r:
            boosts["recent"] = r
        sig = sum(
            config.SIGNAL_BOOST[s.direction] * signal_weight(s, view.day)
            for s in signals
            if s.facet in facets
        )
        if sig:
            boosts["signal"] = sig
        m = major(p.channel_id or "")
        if m:
            boosts["major"] = m
        if len(parts) > 1 and len(hit) >= 2:
            boosts["bridge"] = config.BRIDGE_BOOST * (len(hit) - 1)
        out.append(Slot(c, c.score + sum(boosts.values()), [t.key for t in hit], boosts=boosts))
    return out


def _best_gapped(s: list[Slot], gap_pen: float) -> list[Slot]:
    """_best 에 '짧은 틈' 벌점 더함: 고른 두 칸 사이가 0 < 틈 < SHORT_GAP_MIN 분이면 영상이 못 들어가는 빈 시간이라 gap_pen 감점."""
    ends = [x.program.end for x in s]
    short = timedelta(minutes=config.SHORT_GAP_MIN)
    f, par, pm = [0.0] * len(s), [-1] * len(s), [(0.0, -1)]  # pm[k] = 앞 k개 중 가장 큰 (값, 번호)
    for i, x in enumerate(s):
        k1, k2 = bisect_right(ends, x.program.start - short, 0, i), bisect_right(ends, x.program.start, 0, i)
        bv, bj = pm[k1]  # 틈이 충분한 앞 칸은 벌점 없이 앞까지의 최댓값
        for j in range(k1, k2):
            v = f[j] - (gap_pen if x.program.start > ends[j] else 0.0)
            if v > bv:
                bv, bj = v, j
        f[i], par[i] = (max(x.score, 0.0) + 1.0) * x.minutes + bv, bj
        pm.append((f[i], i) if f[i] > pm[-1][0] else pm[-1])
    out, i = [], pm[-1][1]
    while i >= 0:
        out.append(s[i])
        i = par[i]
    return sorted(out, key=lambda x: (x.program.start, x.program.id))


def short_gap_penalty(parts: list[Theme]) -> float:
    """짧은 틈 벌점. ZONE 하나만 열었고 따로 정해 둔 값이 있으면 그것, 아니면(조합 ZONE 포함) 0(= 벌점 없음)."""
    return config.SHORT_GAP_PENALTY_BY_ZONE.get(parts[0].key, 0.0) if len(parts) == 1 else 0.0


def _best(slots: list[Slot], gap_pen: float = 0.0) -> list[Slot]:
    """가중 구간 스케줄링 (겹치지 않으면서 (점수+1)×분 합 최대). 시작 순으로 돌려줌."""
    s = sorted(slots, key=lambda x: (x.program.end, x.program.start, x.program.id))
    if gap_pen > 0:
        return _best_gapped(s, gap_pen)
    ends = [x.program.end for x in s]
    best = [0.0] * (len(s) + 1)
    take = [False] * len(s)
    for i, x in enumerate(s):
        j = bisect_right(ends, x.program.start, 0, i)
        w = (max(x.score, 0.0) + 1.0) * x.minutes + best[j]
        take[i] = w > best[i]
        best[i + 1] = max(best[i], w)
    out, i = [], len(s)
    while i > 0:
        if take[i - 1]:
            x = s[i - 1]
            out.append(x)
            i = bisect_right(ends, x.program.start, 0, i - 1)
        else:
            i -= 1
    return sorted(out, key=lambda x: (x.program.start, x.program.id))


def _balanced(pool: list[Slot], parts: list[Theme], gap_pen: float = 0.0) -> list[Slot]:
    """조합 편성: _best 가 긴 방송 한 주제로 쏠리면(예: 여행 다큐가 먹는 방송을 다 밀어냄) 모자란 주제 칸 무게를 올려 다시.

    주제마다 시간 비중 MIX_PART_FLOOR/재료 수 이상이 목표 (그날 그 주제 방송이 모자라면 있는 만큼). 특정 조합용 아님."""
    chosen = _best(pool, gap_pen)
    keys = [t.key for t in parts]
    if len(keys) < 2:
        return chosen
    floor, boost = config.MIX_PART_FLOOR / len(keys), dict.fromkeys(keys, 1.0)
    has = {k for k in keys if any(k in x.themes for x in pool)}

    def lack(ch: list[Slot]) -> tuple[list[str], float]:
        total = sum(x.minutes for x in ch) or 1.0
        share = {k: sum(x.minutes for x in ch if k in x.themes) / total for k in has}
        return [k for k in has if share[k] < floor], sum(max(0.0, floor - v) for v in share.values())

    best, (low, gap) = chosen, lack(chosen)
    for _ in range(8):  # 모자란 주제 무게를 조금씩 올려 보며 가장 고른 판을 고름 (넘치게 뒤집히지 않게)
        if not low:
            break
        for k in low:
            boost[k] *= 1.3
        by_id, scaled = {}, []
        for x in pool:
            y = replace(
                x,
                score=(max(x.score, 0.0) + 1.0) * max((boost[k] for k in x.themes if k in boost), default=1.0)
                - 1.0,
            )
            by_id[id(y)] = x
            scaled.append(y)
        chosen = [by_id[id(y)] for y in _best(scaled, gap_pen)]
        low, g = lack(chosen)
        if g < gap:
            best, gap = chosen, g
    return best


def fit_min_score(parts: list[Theme]) -> float:
    """실시간 칸으로 넣을 최소 점수. ZONE 하나만 열었고 따로 정해 둔 값이 있으면 그것, 아니면(조합 ZONE 포함) 기본."""
    if len(parts) == 1:
        return config.FIT_MIN_SCORE_BY_ZONE.get(parts[0].key, config.FIT_MIN_SCORE)
    return config.FIT_MIN_SCORE


def fits(x: Slot, min_score: float | None = None) -> bool:
    """ZONE 편성의 실시간 칸으로 넣을 만한가 (테마는 rank 가 이미 거름). min_score 를 안 주면 기본 기준선."""
    floor = config.FIT_MIN_SCORE if min_score is None else min_score
    fit = x.score - x.boosts.get("major", 0.0)  # 채널 가산은 순서만 (맞는 방송인지 기준선엔 안 씀)
    return fit >= floor and x.minutes >= config.FIT_MIN_MIN


def keys_of_slot(x: Slot) -> list[tuple[str, str]]:
    p = x.program
    return limits.keys(p.title, p.channel_id, limits.is_stage(p.title), facets_of(p))


def _over_cap(chosen: list[Slot], view: DayView, parts: list[Theme]) -> Slot | None:
    """비중 상한을 넘긴 묶음이 있으면 그 묶음에서 뺄 칸 (점수가 가장 낮은 것)."""
    cap = limits.caps(view.wake, view.sleep, {t.key for t in parts})
    groups: dict[tuple[str, str], list[Slot]] = {}
    used: dict[tuple[str, str], float] = {}
    for x in chosen:
        inside = (min(x.program.end, view.sleep) - max(x.program.start, view.wake)).total_seconds() / 60
        for k in keys_of_slot(x):
            groups.setdefault(k, []).append(x)
            used[k] = used.get(k, 0.0) + max(inside, 0.0)
    over = [k for k, m in used.items() if m > cap(k)]
    if not over:
        return None
    return min(groups[min(over)], key=lambda x: (x.score, x.program.start, x.program.id))


def build(
    view: DayView,
    parts: list[Theme],
    signals: list[Signal] = (),
    now: datetime | None = None,
    fit: bool = False,
) -> list[Slot]:
    """실시간 칸만. fit=True 면 적합 기준선을 넘는 방송만 (ZONE 편성표. 조합 ZONE 제안은 기본값 그대로)."""
    pool = rank(view, parts, signals, now)
    if fit:
        floor = fit_min_score(parts)
        pool = [x for x in pool if fits(x, floor)]
    while True:
        chosen = _balanced(pool, parts, short_gap_penalty(parts) if fit else 0.0)
        seen: dict[str, Slot] = {}
        dup = None
        for x in sorted(chosen, key=lambda x: (-x.score, x.program.start)):
            key = x.program.series_key
            if key in seen:
                dup = x
                break
            seen[key] = x
        if dup is None and fit:
            dup = _over_cap(chosen, view, parts)  # 한 프로그램·채널·무대에 몰리면 빼고 다음 후보
        if dup is None:
            for x in chosen:
                x.why = _why(x, parts, list(signals))
            return chosen
        pool = [x for x in pool if x is not dup]  # 같은 시리즈 두 번째 칸을 빼고 다시
