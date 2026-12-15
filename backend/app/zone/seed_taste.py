"""시청 기록이 없는 신규 사용자의 초기 선택(seed_prefs: 시리즈·출연자·장르)을 영상 세부 주제 가중치로.

영상은 ZONE 마다 정해진 세부 주제(FACETS 중 집밥·옛가요·트로트·건강·국내여행 …)를 달고 있어서, 초기 선택을 거기에 이을 수 있는 만큼만 잇는다.
- 장르: 이름이 세부 주제이면 그대로 (트로트·건강 …), 그 세부 주제의 '넓히기'(wider) 이웃은 절반 (예: 드라마 → 옛드라마)
- 시리즈·출연자: 이름만으로는 영상에 못 잇는다. 오늘 방송표(view.cands)에서 그 시리즈·출연자가 나오는 방송의 세부 주제(제목 표·장르)를 빌리고,
  시리즈는 'title:이름' 이면 제목 표(tags.json)로도 찾아 위와 같이 잇는다 (출연자는 오늘 방송표에 나올 때만)
- 이을 수 없는 항목(교양·다큐·뉴스 같은 장르, 방송표에 없는 시리즈)은 아무 영향이 없다. 항목마다 지어내지 않는다

세기: 팀 엔진의 개인 점수 혼합과 같은 꼴 α = info / (info + K) (info = 이을 수 있었던 항목 수 × SEED_ITEM_EQUIV). 영상 점수에 최대 VIDEO_SEED_W × α.
기록이 하나라도 있으면 쓰지 않는다 (기록 쪽 취향이 이미 영상 점수에 들어가므로 기록 있는 사용자의 결과는 그대로).
"""

from collections import defaultdict

from .reader import DayView
from .themes import FACETS, facets_of, tags_by_title

VIDEO_SEED_W = 0.25  # ⚠ 기록으로 고른 세부 주제(VIDEO_FACET_W 0.5)의 절반까지만 (초기 선택은 약한 단서)
SEED_K = 3  # 엔진 PERSONAL_K 와 같은 꼴
SEED_ITEM_EQUIV = 5  # 엔진 SEED_ITEM_EQUIV 와 같음: 이을 수 있는 초기 선택 하나 = 기록 5건만큼
WIDER_SHARE = 0.5  # 넓히기 이웃에는 절반


def _spread(names: set[str]) -> dict[str, float]:
    """세부 주제 이름들 → {세부 주제: 0~1} (이름 자체 1, 넓히기 이웃 WIDER_SHARE)."""
    out: dict[str, float] = defaultdict(float)
    for n in names:
        if n not in FACETS:
            continue
        out[n] = 1.0
        for w in FACETS[n]["wider"]:
            out[w] = max(out[w], WIDER_SHARE)
    return dict(out)


def facet_weights(view: DayView) -> tuple[dict[str, float], float]:
    """(세부 주제 → 0~1, 세기 α·VIDEO_SEED_W). 기록이 있거나 이을 수 있는 항목이 없으면 ({}, 0)."""
    seed = getattr(view.senior, "seed_prefs", None) or {}
    if view.logs or not seed:
        return {}, 0.0
    by_series: dict[str, set[str]] = defaultdict(set)
    by_cast: dict[str, set[str]] = defaultdict(set)
    for c in view.cands:
        p = c.program
        got = set(facets_of(p))
        if not got:
            continue
        by_series[p.series_key] |= got
        for person in p.cast or []:
            by_cast[person] |= got
    items: list[dict[str, float]] = []
    for g in seed.get("genres") or []:
        items.append(_spread({g}))
    for key in seed.get("series") or []:
        # 오늘 방송표에 있으면 거기서, 없어도 'title:이름' 이면 제목 표(tags)로 (날마다 매핑이 달라지지 않게)
        name = key.split(":", 1)[1] if key.startswith("title:") else key
        items.append(_spread(by_series.get(key, set()) | set(tags_by_title(name))))
    for name in seed.get("cast") or []:
        items.append(_spread(by_cast.get(name, set())))
    items = [i for i in items if i]
    if not items:
        return {}, 0.0
    total: dict[str, float] = defaultdict(float)
    for i in items:
        for f, v in i.items():
            total[f] += v
    info = len(items) * SEED_ITEM_EQUIV
    return {f: min(1.0, v) for f, v in total.items()}, VIDEO_SEED_W * info / (info + SEED_K)
