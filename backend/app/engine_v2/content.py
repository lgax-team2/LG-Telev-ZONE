"""방송 성격 판정 (어린이·교육 / 외국어 / 성인). 편성표 제목·채널만으로 판단한다."""

import re
from typing import Any

from . import config

_HANGUL = re.compile("[가-힣]")

KIDS_EDU, FOREIGN, ADULT = "어린이·교육", "외국어", "성인"


def unfit_kind(title: str, channel_id: str) -> str | None:
    """하루표에 넣기 전에 '좋아한다는 신호'가 있어야 하는 방송이면 그 종류, 아니면 None."""
    if channel_id in config.KIDS_EDU_CHANNELS or any(w in title for w in config.KIDS_EDU_WORDS):
        return KIDS_EDU
    if any(w in title for w in config.ADULT_WORDS):
        return ADULT
    if not _HANGUL.search(title):
        return FOREIGN
    return None


def program_kind(p: Any) -> str | None:
    return unfit_kind(p.title, p.channel_id)


def log_kind(log: Any) -> str | None:
    """시청 기록은 제목이 없어 시리즈 키(title:정리한제목)로 판단."""
    key = log.series_key or ""
    title = key.split(":", 1)[1] if ":" in key else key
    return unfit_kind(title, log.channel_id)
