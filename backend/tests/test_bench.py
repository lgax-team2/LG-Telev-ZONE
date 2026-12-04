"""비교 틀(bench): 시뮬레이터·지표 계산만, DB·네트워크 없이."""

from datetime import date, datetime, timedelta

from bench.run import measure, reason_kind, summarize
from bench.sim import Persona, Prog, View, simulate_day, will_watch

DAY = date(2026, 12, 4)


def prog(pid, hour, minutes=60, series="title:x", genre="교양", cast=(), ch="A"):
    start = datetime(2026, 12, 4, hour)
    return Prog(pid, ch, pid, series, genre, (genre,), start, start + timedelta(minutes=minutes), tuple(cast))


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


def test_measure_metrics():
    progs = {
        "fav": prog("fav", 8, series="title:fav", genre="교양"),
        "news": prog("news", 9, genre="뉴스"),
        "fav2": prog("fav2", 10, series="title:fav", genre="교양"),
    }
    items = [
        item("fav", 8),
        item("news", 9),
        item("fav2", 10),
        item("lg1", 11, kind="lg", reason="빈 시간에 볼 만한 X예요"),
    ]
    m = measure(items, persona(), DAY, progs, watch_ids=["fav", "zzz"], top_cast=["홍길동", "남"])
    assert m["적중률"] == 0.5  # 4시간 중 좋아할 방송 2시간
    assert m["챙김률"] == 0.5
    assert m["선호인물예측"] == 1.0
    assert m["빈시간분"] == 16 * 60 - 4 * 60
    assert m["같은프로반복"] == 1
    assert m["장르쏠림"] == round(2 / 3, 3) and m["쏠린장르"] == "교양"
    assert m["이유종류"] == ["LG 빈 시간", "장르"]


def test_reason_kinds():
    assert reason_kind("장민호 님이 나와요") == "인물"
    assert reason_kind("자주 보시는 프로그램 새 회차예요") == "시리즈"
    assert reason_kind("채널을 그대로 두고 이어서 봐요") == "채널 유지"


def test_summarize_ignores_missing_catch():
    base = {
        "적중률": 0.5,
        "선호인물예측": 0,
        "빈시간분": 10,
        "장르쏠림": 1,
        "같은프로반복": 0,
        "이유종류": ["장르"],
    }
    runs = [
        {"stage": "없음", "cast": "있음", "metrics": {**base, "챙김률": None}},
        {"stage": "없음", "cast": "있음", "metrics": {**base, "챙김률": 0.4}},
    ]
    s = summarize(runs)[0]
    assert s["챙김률"] == 0.4 and s["n"] == 2 and s["이유종류"] == {"장르": 2}
