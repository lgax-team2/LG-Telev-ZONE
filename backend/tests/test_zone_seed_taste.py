"""시청 기록이 없는 신규 사용자의 초기 선택(seed_prefs) → 영상 세부 주제 가중치 (네트워크 없음)."""

from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.zone import fill, seed_taste
from app.zone.reader import Cand, DayView, Log
from app.zone.themes import BY_KEY, FACETS, _table

DAY = date(2026, 12, 1)
MEMORY = [BY_KEY["memory"]]


def senior(sid="n1", **seed):
    return SimpleNamespace(id=sid, seed_prefs=seed)


def prog(pid, series, genres=("드라마",), cast=(), title="아무 방송"):
    start = datetime(2026, 12, 1, 9)
    return SimpleNamespace(
        id=pid, title=title, series_key=series, genre=genres[0], genres=list(genres), cast=list(cast),
        start=start, end=start + timedelta(hours=1), channel_id="KBS1",
    )  # fmt: skip


def view(who, cands=(), logs=()):
    return DayView(
        who,
        DAY,
        datetime(2026, 12, 1, 6),
        datetime(2026, 12, 1, 22),
        [Cand(p, 0.5, 9) for p in cands],
        list(logs),
    )


def strength(items):
    info = items * seed_taste.SEED_ITEM_EQUIV
    return seed_taste.VIDEO_SEED_W * info / (info + seed_taste.SEED_K)


def test_genre_named_like_a_facet_maps_directly_and_wider_neighbors_get_half():
    w, s = seed_taste.facet_weights(view(senior(genres=["트로트"])))
    assert w["트로트"] == 1.0
    assert all(w[f] == seed_taste.WIDER_SHARE for f in FACETS["트로트"]["wider"])
    assert s == pytest.approx(strength(1))


def test_strength_grows_with_the_number_of_mappable_items_like_the_engine_blend():
    _, one = seed_taste.facet_weights(view(senior(genres=["트로트"])))
    _, two = seed_taste.facet_weights(view(senior(genres=["트로트", "건강"])))
    assert 0 < one < two < seed_taste.VIDEO_SEED_W


def test_unmappable_genres_have_no_effect():
    assert seed_taste.facet_weights(view(senior(genres=["교양", "다큐", "스포츠"]))) == ({}, 0.0)
    assert seed_taste.facet_weights(view(senior(series=["없는시리즈"], cast=["없는사람"]))) == ({}, 0.0)


def test_no_seed_or_any_log_means_nothing():
    assert seed_taste.facet_weights(view(SimpleNamespace(id="n"))) == ({}, 0.0)  # seed_prefs 칸이 없는 사용자
    assert seed_taste.facet_weights(view(senior())) == ({}, 0.0)
    log = Log("k", "아무 방송", "드라마", ["드라마"], datetime(2026, 11, 30, 12), 40, "chosen", False)
    assert seed_taste.facet_weights(view(senior(genres=["트로트"]), logs=[log])) == ({}, 0.0)


def test_series_and_cast_borrow_facets_from_todays_programs():
    cands = [prog("a", "title:가요무대", genres=("트로트",), cast=("김가수",))]
    w, _ = seed_taste.facet_weights(view(senior(series=["title:가요무대"]), cands))
    assert w["트로트"] == 1.0
    w, _ = seed_taste.facet_weights(view(senior(cast=["김가수"]), cands))
    assert w["트로트"] == 1.0
    assert seed_taste.facet_weights(view(senior(series=["title:다른"]), cands)) == ({}, 0.0)


def test_series_found_by_title_table_even_when_not_on_today():
    name = next(n for n, tags in _table() if any(t in FACETS for t in tags))
    tags = dict(_table())[name]
    w, _ = seed_taste.facet_weights(view(senior(series=[f"title:{name}"])))
    assert all(w[t] == 1.0 for t in tags if t in FACETS)


# ── 영상 점수 ──


def test_seeded_facet_videos_move_up_and_reason_says_so():
    pool = fill.candidates(MEMORY, [])
    plain = fill.scorer(view(senior(genres=[])), MEMORY, [], set())
    seeded = fill.scorer(view(senior(genres=["트로트"])), MEMORY, [], set())

    def top_share(s):
        top = sorted(pool, key=lambda v: -s(v)[0])[:15]
        return sum("트로트" in v.facets for v in top) / len(top)

    assert top_share(seeded) > top_share(plain)
    hit = next(v for v in pool if "트로트" in v.facets and plain(v)[0] > 0.1)  # 0.01 바닥에 눌리지 않는 영상
    miss = next(
        v for v in pool if plain(v)[0] > 0.1 and not ({"트로트", "옛가요", "옛드라마"} & set(v.facets))
    )
    assert seeded(hit)[0] - plain(hit)[0] == pytest.approx(strength(1))
    assert seeded(miss)[0] == pytest.approx(plain(miss)[0])  # 안 맞는 영상은 그대로
    assert "처음에 고르신" in seeded(hit)[1]


def test_users_with_logs_are_unchanged_by_seed_prefs():
    log = Log("k", "아무 방송", "드라마", ["드라마"], datetime(2026, 11, 30, 12), 40, "chosen", False)
    pool = fill.candidates(MEMORY, [])
    with_seed = fill.scorer(view(senior(genres=["트로트"]), logs=[log]), MEMORY, [], set())
    without = fill.scorer(view(senior(genres=[]), logs=[log]), MEMORY, [], set())
    assert [with_seed(v) for v in pool] == [without(v) for v in pool]


def test_remembered_plan_is_recomputed_when_initial_choices_change():
    """편성 기억(fill._memo) 키에 초기 선택이 들어가야 한다 (안 그러면 초기 선택을 바꿔도 예전 편성이 나옴)."""
    base = view(senior(genres=["트로트"]))
    other = view(senior(genres=["건강"]))
    none = view(senior(genres=[]))
    keys = {fill._seed_key(v) for v in (base, other, none)}
    assert len(keys) == 3 and fill._seed_key(base) == fill._seed_key(view(senior(genres=["트로트"])))
