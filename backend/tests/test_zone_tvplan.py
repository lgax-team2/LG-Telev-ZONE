"""확인 화면 전용 tv/setup · tv/plan: 처음 설정 취향이 팀 엔진 하루표·ZONE 에 들어가는지, DB 에 아무것도 안 쓰는지."""

from datetime import datetime, timedelta
from itertools import pairwise

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select

from app.api.schedules import get_session, open_session
from app.main import app
from app.models.db import PlanItem, Program, Senior
from app.zone import tvplan

EXTRA = [  # 시연일(12/1)에 요리·여행 방송을 더 넣음
    ("t-bapsang", "KBS1", "한국인의 밥상", "bapsang", "요리", 11, 0, 50),
    ("t-cook", "KBS1", "최고의 요리비결", "cook", "요리", 15, 0, 30),
    ("t-world", "EBS1", "세계테마기행", "worldtheme", "교양", 9, 30, 50),
    ("t-walk", "KBS2", "걸어서 세계속으로", "walkworld", "교양", 17, 0, 50),
    ("t-animal", "SBS", "TV 동물농장", "animalfarm", "교양", 9, 0, 60),
    ("t-kids", "EBS1", "어린이 동물티비", "kidsanimal", "교양", 8, 0, 30),
    ("t-song", "KBS1", "임영웅 콘서트 다시 보기", "hero-live", "트로트", 20, 0, 60),
]
CAST = {"t-bapsang": ["최불암"], "t-song": ["임영웅"]}


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "tv.db"
    s = next(open_session(path))
    for pid, ch, title, key, genre, h, m, mins in EXTRA:
        start = datetime(2026, 12, 1, h, m)
        s.add(
            Program(
                id=pid,
                channel_id=ch,
                title=title,
                series_key=key,
                genre=genre,
                genres=[genre],
                start=start,
                end=start + timedelta(minutes=mins),
                cast=CAST.get(pid, []),
                is_new=True,
            )
        )
    s.commit()
    s.close()
    return path


@pytest.fixture
def client(db):
    app.dependency_overrides[get_session] = lambda: (yield from open_session(db))
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


def test_setup_candidates_follow_genre(client):
    r = client.get("/api/zones/demo1/tv/setup")
    assert r.status_code == 200
    by = {g["label"]: g for g in r.json()["genres"]}
    assert list(by) == list(tvplan.SETUP_GENRES)  # 화면 GEN 과 같은 순서
    food = [p["title"] for p in by["요리·음식"]["programs"]]
    assert "한국인의 밥상" in food
    travel = [p["title"] for p in by["여행·기행"]["programs"]]
    assert "세계테마기행" in travel
    assert all(len(g["programs"]) <= tvplan.SETUP_PER_GENRE for g in by.values())


def test_setup_cards_have_program_picture(client):
    """12/11 사용자: 카드는 장르 공용 그림 말고 그 프로그램 그림 → 공식 영상이 있는 프로그램만, 영상 ID(thumb)와 함께."""
    r = client.get("/api/zones/demo1/tv/setup")
    progs = [p for g in r.json()["genres"] for p in g["programs"]]
    assert progs and all(p["thumb"] for p in progs)
    pick = tvplan.vmatch.for_title("한국인의 밥상", tvplan.DEMO_DATE)
    food = next(g for g in r.json()["genres"] if g["label"] == "요리·음식")["programs"]
    assert pick and any(p["title"] == "한국인의 밥상" and p["thumb"] == pick.id for p in food)


def test_setup_more_candidates_and_no_kids(client):
    """12/10: 후보를 장르마다 여러 개 (per 로 조절), 어린이 방송은 빼고."""
    r = client.get("/api/zones/demo1/tv/setup", params={"per": 2})
    assert all(len(g["programs"]) <= 2 for g in r.json()["genres"])
    r = client.get("/api/zones/demo1/tv/setup")
    titles = [p["title"] for g in r.json()["genres"] for p in g["programs"]]
    assert "TV 동물농장" in titles
    assert not any("어린이" in t for t in titles)
    assert tvplan.SETUP_PER_GENRE > 4
    assert client.get("/api/zones/demo1/tv/setup", params={"per": 999}).status_code == 422


@pytest.mark.parametrize(
    ("text", "words"),
    [
        ("임영웅 나오는 거", ["임영웅"]),
        ("임영웅 나오는 거 찾아줘", ["임영웅"]),
        ("임영웅나오는거", ["임영웅"]),
        ("동물농장", ["동물농장"]),
        ("동물농장 틀어줘", ["동물농장"]),
        ("TV 동물농장 보여줘", ["tv", "동물농장"]),
        ("최불암이 나오는 프로그램", ["최불암"]),
        ("트로트 방송", ["트로트"]),
        ("찾아줘", []),
    ],
)
def test_search_words(text, words):
    from app.zone.setup_search import words_of

    assert words_of(text) == words


def _search(client, q):
    r = client.get("/api/zones/demo1/tv/setup/search", params={"q": q})
    assert r.status_code == 200
    return r.json()


def test_search_title_cast_genre(client):
    j = _search(client, "동물농장")
    assert [p["title"] for p in j["programs"]][:1] == ["TV 동물농장"]
    assert j["programs"][0]["why"] == "제목"
    assert not any("어린이" in p["title"] for p in j["programs"])  # 어린이 방송은 안 찾음
    j = _search(client, "한국인의밥상")  # 띄어쓰기 없이 말해도
    assert "한국인의 밥상" in [p["title"] for p in j["programs"]]
    j = _search(client, "최불암 나오는 거")  # 출연자
    assert j["programs"][0]["title"] == "한국인의 밥상"
    assert j["programs"][0]["why"] == "출연: 최불암"
    assert "1개" in j["say"]
    j = _search(client, "트로트")  # 장르 낱말
    assert any(p["title"] == "임영웅 콘서트 다시 보기" for p in j["programs"])


def test_search_not_found_does_not_make_up(client):
    j = _search(client, "세상에없는프로그램")
    assert j["programs"] == []
    assert "못 찾았어요" in j["say"]
    j = _search(client, "찾아줘")
    assert j["words"] == [] and j["programs"] == []


def test_plan_uses_setup_and_writes_nothing(db, client):
    s = next(open_session(db))
    before = (
        s.scalar(select(func.count()).select_from(Senior)),
        s.scalar(select(func.count()).select_from(PlanItem)),
    )
    s.close()
    r = client.post(
        "/api/zones/demo1/tv/plan", json={"genres": ["요리·음식"], "series": ["bapsang"], "clock": "10:30"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["seed"] == {"series": ["bapsang"], "cast": [], "genres": ["요리"]}
    assert body["themes"][0] == "food"
    day = body["day"]
    assert day and all(a["end"] <= b["start"] for a, b in pairwise(day)), [
        (i["start"], i["end"], i["title"]) for i in day
    ]
    assert any(i["title"] == "한국인의 밥상" for i in day)  # 고른 프로그램이 하루표에
    now = day[body["now_index"]]
    assert now["end"] > "2026-12-01T10:30:00"
    food = next(z for z in body["zones"] if z["key"] == "food")
    assert food["items"] and all("food" in i["themes"] for i in food["items"] if i["source"] != "ad")
    assert all(i["end"] > "2026-12-01T10:30:00" for i in food["items"])
    assert any(m["key"] == "memory+travel" for m in body["mixes"])
    s = next(open_session(db))
    after = (
        s.scalar(select(func.count()).select_from(Senior)),
        s.scalar(select(func.count()).select_from(PlanItem)),
    )
    s.close()
    assert after == before  # 어르신·plan_items 저장 안 함


def test_plan_runs_no_write_sql(db):
    s = next(open_session(db))
    writes = []
    event.listen(
        s.get_bind(),
        "before_cursor_execute",
        lambda c, cur, sql, *a: (
            writes.append(sql) if sql.split()[0].upper() in ("INSERT", "UPDATE", "DELETE") else None
        ),
    )
    out = tvplan.tv_plan(s, "demo1", tvplan.TvPlanRequest(genres=["여행·기행"], clock="09:00"))
    s.close()
    assert writes == []
    assert out.seed["genres"] == ["다큐"]  # 여행 방송은 편성표 장르가 대부분 다큐 (12/16)
    assert out.themes[0] == "travel"


def test_taste_change_marks_new_items(client):
    body = client.post("/api/zones/demo1/tv/plan", json={"genres": ["요리·음식", "여행·기행"]}).json()
    for z in body["zones"]:
        for d in ("deeper", "wider"):
            t = z[d]
            if t:
                assert t["why"] and t["direction"] == d
    assert body["suggest"] == "food+travel"


def test_unknown_genre_is_422(client):
    r = client.post("/api/zones/demo1/tv/plan", json={"genres": ["없는 장르"]})
    assert r.status_code == 422


def test_channels_by_number_with_program_at_clock(client):
    body = client.post("/api/zones/demo1/tv/plan", json={"genres": ["예능"], "clock": "11:10"}).json()
    ch = body["channels"]
    nums = [c["number"] for c in ch]
    assert nums == sorted(nums)
    for c in ch:
        if c["now"]:
            assert c["now"]["end"] > "2026-12-01T11:10:00" and c["now"]["channel_number"] == c["number"]
    kbs1 = next(c for c in ch if c["channel_id"] == "KBS1")
    assert kbs1["name"] and kbs1["now"]


def test_fast_forward_history_is_seeded_and_not_saved(db):
    s = next(open_session(db))
    writes = []
    event.listen(
        s.get_bind(),
        "before_cursor_execute",
        lambda c, cur, sql, *a: (
            writes.append(sql) if sql.split()[0].upper() in ("INSERT", "UPDATE", "DELETE") else None
        ),
    )
    req = tvplan.TvPlanRequest(genres=["요리·음식"], clock="09:00", days_after=3, watched=["bapsang"])
    a = tvplan.tv_plan(s, "demo1", req)
    b = tvplan.tv_plan(s, "demo1", req)
    s.close()
    assert writes == []
    assert a.history and [h.model_dump() for h in a.history] == [
        h.model_dump() for h in b.history
    ]  # 같은 입력 = 같은 기록
    assert {h.date for h in a.history} == {"2026-11-28", "2026-11-29", "2026-11-30"}
    assert sum(h.title == "한국인의 밥상" for h in a.history) == 3  # 시연 중 본 방송은 매일
    assert a.themes[0] == "food"
    assert any(i.title == "한국인의 밥상" for i in a.day)


def test_fast_forward_zero_days_has_no_history(client):
    body = client.post("/api/zones/demo1/tv/plan", json={"genres": ["예능"]}).json()
    assert body["history"] == []


def test_zone_items_follow_team_auto_schedule(client):
    """ZONE 칸 = 팀 ZONE 자동 편성(실시간 → LG채널·유튜브 → 광고) 그대로. 겹치지 않고, 영상·광고엔 채널 번호를 지어내지 않음."""
    body = client.post("/api/zones/demo1/tv/plan", json={"genres": ["요리·음식"]}).json()
    items = [x for z in body["zones"] for x in z["items"]]
    assert {x["source"] for x in items} <= {"live", "lgch", "youtube", "ad"}
    for x in items:
        if x["source"] != "live":
            assert x["channel_number"] is None and x["label"]
        if x["source"] in ("youtube", "ad"):
            assert x["embed_url"]
    for z in body["zones"]:
        assert all(a["end"] <= b["start"] for a, b in pairwise(z["items"]))


def test_plan_puts_a_zone_the_viewer_said_they_like_in_front(client):
    """12/10 오후: "나 로맨스 재밌어해" → 숨긴 사랑 ZONE 을 맨 앞에 (show). 말 안 하면 숨김 그대로, 모르는 이름은 버림."""
    plain = client.post("/api/zones/demo1/tv/plan", json={"genres": ["요리·음식"]}).json()
    assert "love" not in plain["themes"] and plain["themes"][0] == "food"
    body = client.post(
        "/api/zones/demo1/tv/plan", json={"genres": ["요리·음식"], "show": ["love", "없는주제", "love"]}
    ).json()
    assert body["themes"][:2] == ["love", "food"] and body["themes"].count("love") == 1
    assert body["zones"][0]["key"] == "love" and body["zones"][0]["name"] == "내가 중매 서고 싶네 ZONE"
    assert [z["key"] for z in body["zones"][1:]] == [z["key"] for z in plain["zones"]]


def test_fast_forward_never_watches_kids_or_study_shows():
    """12/11 사용자: 빨리 감기 뒤 TV 유치원·EBSe 초등·키즈 디스커버리가 '새로' 들어감 → 가상 기록에 안 넣음
    (기록에 남으면 팀 엔진의 부적합 거름이 풀림)."""
    import random as _r
    from datetime import date

    day = date(2026, 12, 1)
    titles = [
        "TV 유치원",
        "EBSe 초등 6학년 영어",
        "키즈 디스커버리",
        "중학 수학 특강",
        "TV 동물농장",
        "세계테마기행",
    ]
    progs = [
        Program(
            id=f"p{i}", channel_id="EBS1", title=t, series_key=f"k{i}", genre="교양", genres=["교양"],
            start=datetime(2026, 12, 1, 8 + i), end=datetime(2026, 12, 1, 8 + i, 50),
        )
        for i, t in enumerate(titles)
    ]  # fmt: skip
    seed = {"genres": ["교양"], "series": [], "cast": []}
    logs = tvplan.fake_history(progs, "s", seed, ["animal"], [], 7, day, _r.Random(1))
    seen = {lg.series_key for lg in logs}
    assert seen and seen <= {"k4", "k5"}
    assert [t for t in titles if tvplan._unfit(next(p for p in progs if p.title == t))] == titles[:4]


def test_ebs_cartoons_are_kids_but_vj_special_forces_is_not(db):
    def prog(title, ch):
        return Program(id="x", channel_id=ch, title=title, series_key="x", genre="교양", genres=["교양"])

    assert tvplan._kids(prog("지구 영웅 번개맨", "EBS1")) and tvplan._kids(
        prog("강철소방대 파이어로보Z", "EBS1")
    )
    assert not tvplan._kids(prog("VJ특공대 리턴즈", "리빙TV")) and not tvplan._kids(prog("한국기행", "EBS1"))
    s = next(open_session(db))
    req = tvplan.TvPlanRequest(genres=["동물·반려"], clock="09:00", days_after=7)
    a = tvplan.tv_plan(s, "demo1", req)
    s.close()
    assert not any("어린이" in i.title for i in a.day)


def test_lite_first_then_full_is_the_same_plan(client, monkeypatch):
    """12/14 기다림 줄이기: lite = 취향 더하기·넓히기만 빠진 같은 편성, 뒤에서 마저 짠 답을 lite 없이 다시 부르면 받음."""
    monkeypatch.setattr(tvplan, "_stand", {})  # 미리 짠 대신 편성 없음
    body = {"genres": ["트로트·가요"], "clock": "10:00"}
    lite = client.post("/api/zones/demo1/tv/plan", json={**body, "lite": True}).json()
    full = client.post("/api/zones/demo1/tv/plan", json=body).json()
    assert lite["lite"] is True and full["lite"] is False
    assert all(z["deeper"] is None and z["wider"] is None for z in lite["zones"])
    assert any(z["deeper"] or z["wider"] for z in full["zones"])
    for k in ("day", "channels", "themes"):
        assert lite[k] == full[k]
    assert lite["mixes"] == [] and full["mixes"]  # 12/21: 조합 제안은 full 에서만 (첫 편성 빨리)
    assert [z["items"] for z in lite["zones"]] == [z["items"] for z in full["zones"]]


def test_compose_memo_gives_same_answer(db):
    """ZONE 편성 기억(fill.compose): 기억을 비우고 다시 계산해도 같은 답."""
    from app.zone import fill

    s = next(open_session(db))
    req = tvplan.TvPlanRequest(genres=["요리·음식"], clock="12:00")
    a = tvplan.tv_plan(s, "demo1", req).model_dump()
    fill._memo.clear()
    b = tvplan.tv_plan(s, "demo1", req).model_dump()
    c = tvplan.tv_plan(s, "demo1", req.model_copy(update={"clock": "15:00"})).model_dump()
    s.close()
    assert a == b
    assert [z["key"] for z in c["zones"]] == [z["key"] for z in a["zones"]]


def test_stand_in_first_then_real_plan(client, tmp_path, monkeypatch):
    """12/14 첫 진입 몇 초 안: 미리 짠 장르 하나짜리 편성이 있으면 고른 조합은 그걸 대신 바로 주고, full 은 고른 대로."""
    monkeypatch.setenv("ZONE_WARM_FILE", str(tmp_path / "warm.pkl"))
    monkeypatch.setattr(tvplan, "_stand", {})
    tvplan.warm(lambda: (yield from client.app.dependency_overrides[get_session]()), ["요리·음식"])
    assert (tmp_path / "warm.pkl").exists() and f"{tvplan.DEMO_DATE}|요리·음식" in tvplan._stand
    body = {"genres": ["요리·음식", "동물·반려"], "clock": "10:00"}
    fast = client.post("/api/zones/demo1/tv/plan", json={**body, "lite": True}).json()
    real = client.post("/api/zones/demo1/tv/plan", json=body).json()
    assert fast["stand_in"] is True and fast["lite"] is True
    assert real["stand_in"] is False and real["lite"] is False
    assert real["seed"] != fast["seed"]
    # 12/15: full 을 짜는 길에 고른 대로 짠 lite 를 먼저 기억 → 화면이 lite 를 다시 부르면 대신 편성이 아님 (취향 더하기만 빠짐)
    again = client.post("/api/zones/demo1/tv/plan", json={**body, "lite": True}).json()
    assert again["stand_in"] is False and again["seed"] == real["seed"] and again["day"] == real["day"]
    assert [z["items"] for z in again["zones"]] == [z["items"] for z in real["zones"]]
    got = []
    s = next(client.app.dependency_overrides[get_session]())
    full = tvplan.tv_plan(s, "demo1", tvplan.TvPlanRequest(**body), on_lite=got.append)
    assert got[0].lite is True and full.lite is False and got[0].day == full.day
    assert all(z.deeper is None for z in got[0].zones) and any(z.deeper for z in full.zones)
    tvplan._stand.clear()
    assert (
        tvplan._warm_load(next(client.app.dependency_overrides[get_session]()), "아님", tvplan.DEMO_DATE)
        is False
    )


def test_demo_day_counts_db_days(client):
    """12/15: 날짜를 안 주면 편성표에 들어온 날짜 중 오늘(없으면 그 전날) — DB 날짜 세기가 sqlite 에서도 됨."""
    from app.zone import day

    s = next(client.app.dependency_overrides[get_session]())
    got = day._counts(s)
    assert got and max(got, key=got.get) == tvplan.DEMO_DATE
    assert day.pick(got, tvplan.DEMO_DATE + timedelta(days=30)) == tvplan.DEMO_DATE


def test_stand_in_prefers_same_pair(monkeypatch):
    """12/15: 고른 장르 조합(순서 상관없이) → 그 안의 두 장르 → 한 장르 순으로 대신 편성."""
    one, two = object(), object()
    monkeypatch.setattr(tvplan, "_stand", {})
    d = tvplan.DEMO_DATE
    tvplan._stand[tvplan._stand_key(d, ["여행·기행"])] = one
    assert tvplan._stand_for(d, ["트로트·가요", "여행·기행"]) is one
    tvplan._stand[tvplan._stand_key(d, ["여행·기행", "요리·음식"])] = two
    assert tvplan._stand_for(d, ["여행·기행", "요리·음식"]) is two
    assert tvplan._stand_for(d, ["트로트·가요", "요리·음식", "여행·기행"]) is two


def _ti(title, h1, m1, h2, m2, themes=(), source="live"):
    d = datetime(2026, 12, 16)
    return tvplan.TvItem(
        program_id=title,
        title=title,
        series_key=title,
        channel_id="c",
        channel_number=1,
        start=d.replace(hour=h1, minute=m1),
        end=d.replace(hour=h2, minute=m2),
        kind="pick",
        reason="",
        themes=list(themes),
        source=source,
    )


def test_chosen_theme_gets_slots_when_engine_gives_none():
    # 12/16 2차 점검: 음식을 골랐는데 하루표 요리 0칸 → 그 시각 실시간 요리 방송을 고르지 않은 주제 칸 자리에
    day = [
        _ti("가요", 18, 0, 19, 0, ["memory"]),
        _ti("뉴스", 19, 0, 20, 0),
        _ti("법률쇼", 20, 0, 21, 0),
        _ti("다큐", 21, 0, 22, 0, ["travel"]),
    ]
    live = [_ti("요리 A", 19, 30, 20, 0, ["food"]), _ti("요리 B", 21, 0, 22, 0, ["food"])]
    out = tvplan.ensure_themes(day, live, ["food", "travel", "memory"], None)
    titles = [x.title for x in out]
    assert "요리 A" in titles and "요리 B" not in titles  # 고른 주제(다큐) 칸은 안 밀어냄
    assert all(a.end <= b.start for a, b in pairwise(out))
    assert [x.title for x in out if x.start.hour == 19] == ["뉴스", "요리 A"]


def test_short_slots_merge_into_previous():
    day = [_ti("다큐", 14, 0, 14, 30), _ti("기행", 14, 30, 14, 31), _ti("타미아", 14, 31, 15, 0)]
    out = tvplan.squash_short(day)
    assert [(x.title, x.end.minute) for x in out] == [("다큐", 31), ("타미아", 0)]


def test_chosen_theme_gets_three_spread_slots_from_now():
    # 12/16 사용자: 2칸은 짜 놓은 편성처럼 안 보임 → 남은 하루에 3칸, 한 시간대에 몰리지 않게
    day = [_ti(f"뉴스{h}", h, 0, h + 1, 0) for h in range(8, 22)]
    live = [_ti(f"요리{h}", h, 0, h + 1, 0, ["food"]) for h in range(8, 22)]
    at = datetime(2026, 12, 16, 10, 30)
    out = tvplan.ensure_themes(day, live, ["food"], at)
    hours = [x.start.hour for x in out if "food" in x.themes]
    assert len(hours) == 3 and min(hours) >= 10
    assert all(b - a >= 3 for a, b in pairwise(sorted(hours)))


def test_taste_choice_always_brings_new_programs_ahead(client):
    """12/17 사용자: 취향 키우기에서 고르면 고른 쪽과 관련된 방송이 앞으로의 편성에 실제로 들어와야 함 (띠에 표시)"""
    for clock in ("07:45", "19:00"):
        r = client.post("/api/zones/demo1/tv/plan", json={"genres": ["트로트·가요"], "clock": clock})
        assert r.status_code == 200, r.text
        body = r.json()
        at = body["at"]
        memory = next(z for z in body["zones"] if z["key"] == "memory")
        d = memory["deeper"]
        assert d, clock
        fresh = [x for x in d["items"] if x["changed"] and x["start"] > at]
        assert fresh, (clock, [(x["start"], x["title"], x["changed"]) for x in d["items"]])
        live = [x for x in d["items"] if x["source"] != "ad"]
        assert all(a["end"] <= b["start"] for a, b in pairwise(live)), clock  # 겹치는 칸 없음


def test_taste_card_both_choices_bring_programs(client):
    """12/17 사용자: 취향 카드 두 칸 = 고르면 바로 트는 방송. 더하기·넓히기 둘 다 앞으로 들어올 방송이 있어야 함
    (예전엔 그날 세부 주제 방송이 적으면 넓히기·더하기가 비어, 화면이 예시 방송을 보여 주고 골라도 편성이 그대로였음)"""
    r = client.post(
        "/api/zones/demo1/tv/plan",
        json={"genres": ["트로트·가요", "요리·음식", "여행·기행"], "clock": "09:25"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    at = body["at"]
    for key in ("memory", "food", "travel"):
        z = next(z for z in body["zones"] if z["key"] == key)
        for d in ("deeper", "wider"):
            t = z[d]
            assert t, (key, d)
            assert any(x["changed"] and x["end"] > at for x in t["items"]), (key, d)
            assert t["pick"] and t["pick"]["changed"] and t["pick"]["end"] > at, (key, d, t["pick"])


def test_taste_choice_switches_to_related_show_on_now(client):
    """12/17 사용자: 고르면 편성이 바뀜과 동시에 바뀐 방송(채널)이 바로 틀어져야 함
    → 지금 다른 채널에서 고른 쪽 주제 방송을 하면, 지금 칸이 그 방송(바뀜)"""
    r = client.post(
        "/api/zones/demo1/tv/plan",
        json={"genres": ["트로트·가요", "요리·음식", "여행·기행"], "clock": "11:10"},
    )
    body = r.json()
    at = body["at"]
    hits = [
        (z["key"], d)
        for z in body["zones"]
        for d in ("deeper", "wider")
        if z[d] and any(x["changed"] and x["start"] <= at < x["end"] for x in z[d]["items"])
    ]
    assert hits, at
    for z in body["zones"]:
        for d in ("deeper", "wider"):
            if z[d]:
                live = [x for x in z[d]["items"] if x["source"] != "ad"]
                assert all(a["end"] <= b["start"] for a, b in pairwise(live)), (z["key"], d)


@pytest.mark.parametrize("genres", [["옛 드라마·추억"], ["동물·반려"], ["트로트·가요", "옛 드라마·추억"]])
def test_every_slot_has_something_to_play(client, genres):
    """12/17 사용자: 영상 대신 그림만 나오는 칸 X. 주제 영상을 다 쓴 ZONE(드라마·동물)도 앞서 쓴 영상을 다시 써서 채우고,
    틀 영상이 없는 LG 채널 샘플 칸은 뺌."""
    p = client.post(
        "/api/zones/demo1/tv/plan",
        json={"genres": genres, "series": [], "show": [], "clock": "10:00"},
    ).json()
    rows = p["day"] + [x for z in p["zones"] for x in z["items"]]
    empty = [
        (x["source"], x["title"])
        for x in rows
        if x["source"] != "ad" and not x.get("video") and not x.get("embed_url")
    ]
    assert rows and empty == []


def test_setup_cards_put_famous_shows_first():
    """12/17 사용자: 처음 설정 카드는 잘 아는 프로그램 먼저 (재방송 많은 덜 알려진 것보다)."""
    from app.zone.tvplan import _famous

    assert _famous("전국노래자랑") > 0 and _famous("TV 동물농장") > 0
    assert _famous("성인가요 콘서트") == 0


def test_taste_card_never_empty_late_night(client):
    """12/18 사용자: 밤늦게 남은 실시간 방송이 없어도 취향 카드 두 칸이 '더 넣을 게 없어요'로 비면 안 됨
    → 같은 주제 LG 채널·유튜브 다음 칸이라도 새 칸으로 보임"""
    r = client.post(
        "/api/zones/demo1/tv/plan",
        json={"genres": ["요리·음식", "트로트·가요", "예능", "자연·풍경", "전통·민속"], "clock": "22:30"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    at = body["at"]
    for z in body["zones"]:
        for d in ("deeper", "wider"):
            t = z[d]
            if not t:
                continue
            assert any(x["changed"] and x["end"] > at for x in t["items"]), (
                z["key"],
                d,
                at,
                [(x["start"][11:16], x["end"][11:16], x["source"], x["title"][:10]) for x in t["items"]][-6:],
            )


def test_slot_and_warm_clocks_1221():
    """12/21: 편성 기억 열쇠 = 30분 칸, 칸 절반이 지나면 다음 칸도 미리 짬, 넘치면 오래된 것만 버림."""
    from datetime import datetime

    # 12/21: 2시간 반 칸 (부스 13:30~16:20 = 12:30·15:00 두 칸)
    assert tvplan._clock_slot("13:30") == tvplan._clock_slot("14:59") == "12:30"
    assert tvplan._clock_slot("15:00") == tvplan._clock_slot("16:20") == "15:00"
    assert tvplan._clock_slot("00:10") == "00:00"
    assert tvplan._slot_clocks(datetime(2026, 12, 21, 12, 40)) == ["12:30"]
    assert tvplan._slot_clocks(datetime(2026, 12, 21, 14, 0)) == ["12:30", "15:00"]
    assert tvplan._slot_clocks(datetime(2026, 12, 21, 23, 50)) == ["22:30"]  # 다음 날로 넘어가는 칸은 안 짬
    old = dict(tvplan._memo)
    try:
        tvplan._memo.clear()
        for i in range(tvplan.MEMO_MAX + 1):
            tvplan._memo[f"k{i}"] = (float(i), None)
        with tvplan._memo_lock:
            tvplan._trim_memo()
        assert "k0" not in tvplan._memo and f"k{tvplan.MEMO_MAX}" in tvplan._memo
    finally:
        tvplan._memo.clear()
        tvplan._memo.update(old)
