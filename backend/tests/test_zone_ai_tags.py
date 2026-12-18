"""AI 주제 표시(ai_tags.json): 사람 목록 우선, 빼기 규칙 우선, 파일이 없거나 꺼도 예전 그대로."""

import json
from types import SimpleNamespace

import pytest

from app.zone import ai_tags, themes


def _clear():
    ai_tags.table.cache_clear()
    themes.tags_by_title.cache_clear()
    themes._match_known.cache_clear()


@pytest.fixture
def book(tmp_path, monkeypatch):
    f = tmp_path / "ai_tags.json"
    f.write_text(
        json.dumps(
            {
                "programs": {
                    "골목골목장터기행": ["국내여행", "시장"],
                    "최고의요리비결": ["맛집"],  # 사람 목록(tags.json)엔 '집밥'
                    "위대한유산": ["국내여행"],  # 영화 채널에서 하면 빼야 함
                    "모르는주제쇼": ["뉴스", "없는주제"],  # 목록 밖 → 버림
                    "세개붙은쇼": ["집밥", "맛집", "시장"],  # 최대 2개
                }
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(ai_tags, "FILE", f)
    monkeypatch.setenv("ZONE_AI_TAGS", "on")
    _clear()
    yield f
    _clear()


def _prog(title, genre="교양", channel="KBS1"):
    return SimpleNamespace(title=title, genre=genre, genres=[genre], channel_id=channel, series_key="")


def test_ai_tag_puts_program_in_zone(book):
    p = _prog("골목골목 장터기행 (재)")
    assert themes.tags_by_title("골목골목 장터기행") == ("국내여행", "시장")
    assert "travel" in themes.themes_of(_prog("골목골목 장터기행"))
    assert "food" in themes.themes_of(_prog("골목골목 장터기행"))  # 시장 → 음식 ZONE
    assert (
        themes.tags_by_title(p.title) == ()
    )  # 제목이 정확히 같을 때만 (회차 꼬리표 붙은 건 사람 목록처럼 앞부분 X)


def test_hand_list_wins(book):
    assert themes.tags_by_title("최고의 요리비결") == ("집밥",)


def test_veto_rules_beat_ai(book):
    assert "travel" not in themes.themes_of(_prog("위대한 유산", channel="씨네프"))
    assert "travel" in themes.themes_of(_prog("위대한 유산"))


def test_bad_facets_dropped_and_capped(book):
    assert ai_tags.facets_for("모르는 주제 쇼") == ()
    assert ai_tags.facets_for("세개 붙은 쇼") == ("집밥", "맛집")


def test_switch_off_and_missing_file(book, monkeypatch):
    monkeypatch.setenv("ZONE_AI_TAGS", "off")
    _clear()
    assert themes.tags_by_title("골목골목 장터기행") == ()
    monkeypatch.setenv("ZONE_AI_TAGS", "on")
    monkeypatch.setattr(ai_tags, "FILE", book.parent / "없음.json")
    _clear()
    assert themes.tags_by_title("골목골목 장터기행") == ()
    book.write_text("{깨진", encoding="utf-8")
    monkeypatch.setattr(ai_tags, "FILE", book)
    _clear()
    assert ai_tags.table() == {}


def test_parse_keeps_only_known():
    batch = [{"key": "a"}, {"key": "b"}]
    raw = json.dumps(
        {
            "items": [
                {"i": 0, "facets": ["집밥", "뉴스"]},
                {"i": 5, "facets": ["동물"]},
                {"i": 1, "facets": []},
            ]
        }
    )
    assert ai_tags.parse(raw, batch) == {"a": ["집밥"], "b": []}
    assert ai_tags.parse("깨진 답", batch) == {}


def test_default_off(book, monkeypatch):
    """12/18 사용자: 기본은 꺼짐 → 환경 변수 없으면 예전 규칙 그대로."""
    monkeypatch.delenv("ZONE_AI_TAGS", raising=False)
    _clear()
    assert themes.tags_by_title("세개 붙은 쇼") == ()
    assert "food" not in themes.themes_of(_prog("세개 붙은 쇼"))
