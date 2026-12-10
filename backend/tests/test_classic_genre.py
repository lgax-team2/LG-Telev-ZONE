"""클래식·국악 전문 채널의 장르 바로잡기 (engine/genres.py) 와 ZONE 담기. 채널 이름 말고는 가상 값."""

from datetime import datetime
from types import SimpleNamespace

import pytest

from app.engine.genres import CLASSIC_CHANNELS, GUGAK_CHANNELS, genre_of, genres_of
from app.engine.reason import make_reason
from app.zone.themes import BY_KEY, facets_of, in_theme


def program(channel, title="가상 저녁 연주", genre="트로트", genres=None):
    return SimpleNamespace(
        channel_id=channel, title=title, series_key=f"title:{title}", genre=genre, genres=genres or []
    )


@pytest.mark.parametrize("channel", CLASSIC_CHANNELS)
def test_classic_channel_is_classic_whatever_is_stored(channel):
    for p in (program(channel), program(channel, genre="교양", genres=["교양", "다큐"])):
        assert genres_of(p) == ["클래식"]
        assert genre_of(p) == "클래식"


def test_gugak_channel_is_gugak():
    assert GUGAK_CHANNELS == ("국악방송",)
    assert genres_of(program("국악방송")) == ["국악"]


def test_other_channels_and_items_without_channel_are_unchanged():
    assert genres_of(program("가상TV")) == ["트로트"]
    assert genres_of(program("가상TV", genre="교양", genres=["교양", "건강"])) == ["교양", "건강"]
    assert genre_of(program("가상TV", genre="교양", genres=["건강"])) == "교양"
    assert genres_of(SimpleNamespace(genre="트로트", genres=[])) == ["트로트"]  # LG 콘텐츠: 채널 없음


@pytest.mark.parametrize("channel", CLASSIC_CHANNELS)
@pytest.mark.parametrize("title", ["가상 저녁 연주", "가상 추억의 노래"])
def test_classic_stays_out_of_memory_and_goes_to_culture(channel, title):
    p = program(channel, title)
    assert not in_theme(BY_KEY["memory"], p)  # 제목에 '추억·노래'가 있어도
    assert in_theme(BY_KEY["culture"], p)
    assert "클래식" in facets_of(p)


def test_gugak_goes_to_culture():
    p = program("국악방송", "가상 우리 가락")
    assert in_theme(BY_KEY["culture"], p)
    assert not in_theme(BY_KEY["memory"], p)


def test_trot_elsewhere_still_in_memory():
    assert in_theme(BY_KEY["memory"], program("가상TV", "가상 노래 무대"))


def test_fill_reason_does_not_say_trot_for_classic_channel():
    p = program("ORFEO")
    e = SimpleNamespace(kind="lg", source=p, channel_id="ORFEO", start=datetime(2026, 12, 10, 9))
    said = make_reason(e)
    assert "클래식" in said and "트로트" not in said


def test_classic_music_with_scenery_title_is_not_travel():
    assert not in_theme(BY_KEY["travel"], program("한경arteTV", "가상 선율이 흐르는 풍경"))
    assert in_theme(BY_KEY["travel"], program("국악방송", "가상 고장 여행"))  # 국악방송의 여행 프로는 남김
