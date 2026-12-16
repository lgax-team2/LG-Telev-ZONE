"""제목에서 지명 뽑기 (12/14 사용자: 특정 곳만 X, 제목에 지명이 있으면 어디든). 네트워크 없음 = 글자 규칙 길."""

import pytest

from app.zone import placename, pointbook


@pytest.mark.parametrize(
    ("title", "name"),
    [
        ("바람 불기 시작하면 생각나는 뜨끈한 국물~후쿠오카에 어묵먹으러 갈까? #kbs트래블", "후쿠오카"),
        ("전남 고흥 한 바퀴", "전남 고흥"),
        ("[걸어서 세계속으로] 포르투갈 리스본 여행", "리스본"),
        ("강원도 정선 5일장 나들이", "강원도 정선"),
        ("오사카 2박3일 브이로그", "오사카"),
        ("다낭에서 한 달 살기", "다낭"),
        ("설악산 단풍 등산", "설악산"),
    ],
)
def test_rules_pick_the_place_in_any_title(title, name):
    assert placename.by_rules(title)[0] == name


@pytest.mark.parametrize("title", ["아들과 함께 세계여행 스페셜", "나 혼자 산다 다시 보기", "세계테마기행"])
def test_rules_do_not_make_up_places(title):
    assert placename.by_rules(title) == []


def test_pointbook_uses_title_place_even_if_not_in_the_book():
    hit = pointbook.find("전남 고흥 한 바퀴", "", "travel")
    assert hit and hit.places[0]["name"] == "전남 고흥"
