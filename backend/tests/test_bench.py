"""비교 틀(bench): 시뮬레이터·지표 계산만, DB·네트워크 없이."""

from datetime import date, datetime, timedelta

from bench.run import METRIC_KEYS, SPLITS, measure, reason_kind, summarize, unfit_kind
from bench.sim import Persona, Prog, View, simulate_day, will_watch

DAY = date(2026, 12, 4)


def prog(pid, hour, minutes=60, series="title:x", genre="교양", cast=(), ch="A"):
    start = datetime(2026, 12, 4, hour)
    return Prog(
        pid,
        ch,
        f"방송 {pid}",
        series,
        genre,
        (genre,),
        start,
        start + timedelta(minutes=minutes),
        tuple(cast),
    )


def persona(**kw):
    truth = {
        "cast": ["홍길동"],
        "genres": {"트로트": 1.0},
        "series": ["title:fav"],
        "tv_hours": [[6, 22, 1.0]],
    }
    truth.update(kw)
    return Persona("t1", "시험", 70, "06:00", "22:00", truth, {"genres": ["트로트"]})


def day_progs():
    out = []
    for h in range(6, 22):
        out.append(prog(f"A{h}", h, series="title:fav" if h % 3 == 0 else "title:etc", ch="A"))
        out.append(prog(f"B{h}", h, genre="트로트" if h % 2 else "뉴스", ch="B"))
        out.append(prog(f"C{h}", h, cast=("홍길동",) if h == 20 else (), ch="C"))
    return out


def test_appeal_and_likes():
    p = persona()
    assert p.likes(prog("a", 6, series="title:fav"))
    assert p.likes(prog("b", 6, cast=("홍길동",)))
    assert p.likes(prog("c", 6, genre="트로트"))
    assert not p.likes(prog("d", 6, genre="뉴스"))


def test_simulation_is_fixed_by_seed():
    a = simulate_day(persona(), DAY, day_progs())
    b = simulate_day(persona(), DAY, day_progs())
    assert [(v.prog.id, v.started_at, v.minutes, v.how) for v in a] == [
        (v.prog.id, v.started_at, v.minutes, v.how) for v in b
    ]
    assert a  # 하루 종일 켜 있음 → 기록이 있음


def test_will_watch_skips_noise():
    p = prog("x", 8)
    views = [
        View(p, p.start, 3, "chosen", surf=True),
        View(prog("y", 9), p.start, 50, "continued"),
        View(prog("z", 10), p.start, 40, "chosen"),
        View(prog("w", 11), p.start, 5, "chosen"),
    ]
    assert will_watch(views) == ["z"]


def item(pid, hour, minutes=60, kind="pick", reason="좋아하시는 트로트예요"):
    start = datetime(2026, 12, 4, hour)
    return {
        "program_id": pid,
        "start": start,
        "end": start + timedelta(minutes=minutes),
        "kind": kind,
        "reason": reason,
    }


def test_strict_like_needs_habit_time_for_genre_only():
    p = persona(tv_hours=[[18, 22, 1.0]])
    assert p.likes_strict(prog("a", 8, series="title:fav"))  # 선호 프로는 시간 상관없이
    assert p.likes_strict(prog("b", 8, cast=("홍길동",)))
    assert not p.likes_strict(prog("c", 8, genre="트로트"))  # 장르만 맞고 습관 시간 밖
    assert p.likes_strict(prog("d", 19, genre="트로트"))


def test_measure_metrics():
    progs = {
        "fav": prog("fav", 8, series="title:fav", genre="교양"),
        "news": prog("news", 9, series="title:news", genre="뉴스"),
        "fav2": prog("fav2", 10, series="title:fav", genre="교양"),
        "kids": prog("kids", 11, series="title:kids", genre="교양", ch="EBS English"),
        "late": prog("late", 21, minutes=120, series="title:late", genre="트로트"),
    }
    items = [
        item("fav", 8, reason="자주 보시는 프로그램이에요"),
        item("news", 9, reason="이 시간에 자주 보시는 방송이에요"),
        item("fav2", 10),
        item("kids", 11),
        item("late", 21, minutes=120, reason="홍길동 님이 나와요"),
    ]
    m = measure(
        items,
        persona(),
        DAY,
        progs,
        watch_ids=["fav", "zzz"],
        top_cast=["홍길동", "남"],
        seed={"genres": ["트로트"]},
    )
    assert m["적중률"] == round(3 / 5, 3)  # 기상~취침 5시간 중 fav·fav2·late(21~22시)
    assert m["장르일치율"] == round(1 / 5, 3)
    assert m["부적합비율"] == round(1 / 5, 3)
    assert m["취침후분"] == 60
    assert m["챙김률"] == 0.5 and m["선호인물예측"] == 1.0
    assert m["같은시리즈중복"] == 1
    # 기록이 없음 → '자주 보시는 프로그램'·'이 시간에 자주'·'홍길동 님이' 는 근거 없음, '좋아하시는 트로트'는 설정에 있음
    assert m["근거없는이유"] == 3


def test_reason_kinds():
    assert reason_kind("장민호 님이 나와요") == "인물"
    assert reason_kind("자주 보시는 프로그램 새 회차예요") == "시리즈"
    assert reason_kind("채널을 그대로 두고 이어서 봐요") == "채널 유지"
    assert reason_kind("많은 분이 즐겨 보는 저녁 드라마예요") == "집단 인기"


def test_unfit_kind():
    assert unfit_kind(prog("a", 8, ch="EBS English")) == "어린이·교육"
    assert (
        unfit_kind(
            Prog(
                "b",
                "BBC",
                "BBC News",
                "k",
                "뉴스",
                ("뉴스",),
                datetime(2026, 12, 4, 8),
                datetime(2026, 12, 4, 9),
                (),
            )
        )
        == "외국어"
    )
    assert (
        unfit_kind(
            Prog(
                "c",
                "KBS1",
                "성인가요 콘서트",
                "k",
                "트로트",
                (),
                datetime(2026, 12, 4, 8),
                datetime(2026, 12, 4, 9),
                (),
            )
        )
        is None
    )


def test_summarize_by_split_ignores_missing_catch():
    base = {k: 0 for k in METRIC_KEYS if k != "이유종류수"} | {"적중률": 0.5, "이유종류": ["장르"]}
    runs = [
        {"split": "조정용", "stage": "없음", "cast": "있음", "metrics": {**base, "챙김률": None}},
        {"split": "조정용", "stage": "없음", "cast": "있음", "metrics": {**base, "챙김률": 0.4}},
        {"split": "검증용", "stage": "1일", "cast": "지움", "metrics": {**base, "챙김률": 0.2}},
    ]
    s = summarize(runs)
    assert list(s) == ["조정용", "검증용"]
    assert s["조정용"][0]["챙김률"] == 0.4 and s["조정용"][0]["n"] == 2
    assert s["검증용"][0]["scenario"] == "1일 / 출연진 지움"


def test_splits_do_not_overlap():
    tune, valid = SPLITS["조정용"], SPLITS["검증용"]
    assert not set(tune["personas"]) & set(valid["personas"])
    assert not set(tune["days"]) & set(valid["days"])
