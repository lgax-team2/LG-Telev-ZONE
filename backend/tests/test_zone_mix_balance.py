"""조합 편성: 한 주제(긴 여행 다큐)가 다른 주제(먹는 방송)를 다 밀어내지 않게 (12/15 사용자 '숟가락 들고 팔도 일주')."""

from datetime import datetime, timedelta
from types import SimpleNamespace as NS

from app.zone import planner
from app.zone.themes import BY_KEY


def slot(i, start_h, minutes, theme, score):
    s = datetime(2026, 12, 1, start_h)
    p = NS(id=f"p{i}", start=s, end=s + timedelta(minutes=minutes), series_key=f"s{i}")
    return planner.Slot(cand=NS(program=p), score=score, themes=[theme])


def test_each_part_gets_a_fair_share():
    # 여행 2시간짜리가 점수도 높아 그냥 고르면 여행만, 같은 시각 1시간 요리 방송 두 편
    pool = []
    for h in range(6, 22, 2):
        pool += [
            slot(f"t{h}", h, 120, "travel", 0.9 + h / 20),
            slot(f"f{h}a", h, 60, "food", 0.6),
            slot(f"f{h}b", h + 1, 60, "food", 0.6),
        ]
    plain = planner._best(pool)
    assert all("travel" in x.themes for x in plain)
    got = planner._balanced(pool, [BY_KEY["food"], BY_KEY["travel"]])
    food = sum(x.minutes for x in got if "food" in x.themes) / sum(x.minutes for x in got)
    assert 0.3 <= food <= 0.7 + 0.1  # 둘 다 30% 이상
