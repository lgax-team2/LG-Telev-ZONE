"""장르 목록 읽기. 외부 편성표는 장르가 여러 개(genres)일 수 있고, 예전 데이터는 대표 장르(genre) 하나뿐이다.
엔진은 어디서나 genres_of() 로만 장르를 읽어서 두 경우를 똑같이 다룬다.

예외 = 클래식·국악 전문 채널: 편성표의 '음악' 분류가 표준 장르에서 '트로트' 로 묶여 클래식 방송에
"좋아하시는 트로트"가 붙었다. DB 는 그대로 두고 읽을 때 채널 이름으로 바로잡는다 (방송·시청 기록 모두 channel_id 가 있음)."""

from typing import Any

CLASSIC_CHANNELS = ("한경arteTV", "토마토클래식", "STINGRAY cmusic", "ORFEO")  # channel_id = 채널 이름
GUGAK_CHANNELS = ("국악방송",)
CHANNEL_GENRE = dict.fromkeys(CLASSIC_CHANNELS, "클래식") | dict.fromkeys(GUGAK_CHANNELS, "국악")


def genre_of(item: Any) -> str:
    """대표 장르 하나 (문장에 넣을 때). 클래식·국악 전문 채널이면 그 장르, 아니면 저장된 대표 장르."""
    return CHANNEL_GENRE.get(getattr(item, "channel_id", None)) or getattr(item, "genre", "") or ""


def genres_of(item: Any) -> list[str]:
    """방송·시청 기록·LG 콘텐츠의 장르 전부. genres 가 비어 있거나 없으면 [대표 장르].
    클래식·국악 전문 채널은 저장된 장르 대신 [그 장르]."""
    fixed = CHANNEL_GENRE.get(getattr(item, "channel_id", None))
    if fixed:
        return [fixed]
    return list(getattr(item, "genres", None) or [item.genre])
