"""ZONE 하루 편성이 한쪽에 몰리지 않게 하는 상한. 실시간(planner)과 영상(fill)이 같이 쓴다.

- 한 프로그램·한 채널: 깨어 있는 시간의 SERIES_SHARE_MAX 까지
- 한 세부 주제(facet): FACET_SHARE_MAX 까지, ZONE 하나만 열었으면 FACET_SHARE_BY_ZONE 의 그 값 (세부 주제가 없는 칸은 안 셈)
- 배움 ZONE 의 클래식 + 국악: 합쳐서 CLASSIC_GUGAK_SHARE_MAX 까지 (세부 주제 상한과 둘 다 적용)
- 추억 ZONE 의 최근 경연·예능 무대: SHOW_STAGE_SHARE_MAX 까지. 옛 것으로 분류되면 무대로 세지 않음
상한을 넘기는 것은 빼고 다음 후보를 쓴다. 후보가 없으면 비워 둔다.
"""

import re
from datetime import datetime

from . import config
from .themes import norm

_OLD = re.compile(config.OLD_PATTERN)
_STAGE = re.compile(config.STAGE_PATTERN)
STAGE = ("stage", "")
CLASSIC = ("classic", "")  # 클래식 + 국악 합산
CLASSIC_FACETS = frozenset({"클래식", "국악"})


def is_old(*texts: str) -> bool:
    return bool(_OLD.search(" ".join(texts)))


def is_stage(*texts: str) -> bool:
    """최근 경연·예능 무대인가 ('가요무대'·'레전드' 처럼 옛 것이면 아님)."""
    return bool(_STAGE.search(" ".join(texts))) and not is_old(*texts)


def keys(program: str, channel: str, stage: bool, facets=()) -> list[tuple[str, str]]:
    """이 칸이 세어지는 묶음들."""
    out = [("program", norm(program))] if program else []
    out += [("channel", channel)] if channel else []
    out += [("facet", f) for f in facets]
    out += [CLASSIC] if CLASSIC_FACETS & set(facets) else []
    return [*out, STAGE] if stage else out


def facet_share(themes: set[str]) -> float:
    """세부 주제 하나가 차지할 수 있는 비중. ZONE 하나만 열었고 따로 정해 둔 값이 있으면 그것, 아니면 기본."""
    if len(themes) == 1:
        return config.FACET_SHARE_BY_ZONE.get(next(iter(themes)), config.FACET_SHARE_MAX)
    return config.FACET_SHARE_MAX


def caps(wake: datetime, sleep: datetime, themes: set[str]):
    """묶음 → 하루 최대 분."""
    total = (sleep - wake).total_seconds() / 60

    def cap(key: tuple[str, str]) -> float:
        if key == STAGE:
            return config.SHOW_STAGE_SHARE_MAX * total if "memory" in themes else total
        if key == CLASSIC:
            return config.CLASSIC_GUGAK_SHARE_MAX * total if "culture" in themes else total
        if key[0] == "facet":
            return facet_share(themes) * total
        return config.SERIES_SHARE_MAX * total

    return cap
