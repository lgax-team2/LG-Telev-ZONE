"""My Point '제목에 나온 곳·음식'과 일반 요리법 (12/11). 네트워크 없음.

지키는 것: 방송 장면을 알아보는 척하지 않음 — 제목이 말한 것만 답하고, 유튜브 영상에는 제목에 없는 곳·음식을 붙이지 않음.
"""

import json
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.schedules import get_session, open_session
from app.main import app
from app.models.db import Program
from app.zone import adapters, features, pointbook

BOOK = json.loads((pointbook.HERE / "pointbook.json").read_text(encoding="utf-8"))
RECIPES = json.loads((pointbook.HERE / "recipes.json").read_text(encoding="utf-8"))["recipes"]
FREE = (
    "CC0",
    "Public domain",
    "CC BY 2.0",
    "CC BY 3.0",
    "CC BY 4.0",
    "CC BY-SA 2.5",
    "CC BY-SA 3.0",
    "CC BY-SA 4.0",
)
EXTRA = [
    ("p-world", "EBS1", "세계테마기행", "worldtheme", "교양", 9),
    ("p-bapsang", "MBC", "한국인의 밥상", "bap", "요리", 11),
]


@pytest.fixture
def client(tmp_path):
    path = tmp_path / "point.db"
    s = next(open_session(path))
    for pid, ch, title, key, genre, h in EXTRA:
        start = datetime(2026, 12, 1, h, 0)
        s.add(
            Program(
                id=pid,
                channel_id=ch,
                title=title,
                series_key=key,
                genre=genre,
                genres=[genre],
                start=start,
                end=start + timedelta(minutes=50),
                cast=[],
                is_new=True,
            )
        )
    s.commit()
    s.close()
    features.reset_caches()
    app.dependency_overrides[get_session] = lambda: (yield from open_session(path))
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


def url(path):
    return f"/api/zones/s1/features/{path}"


# ── 사전: 제목이 말한 것만 ──────────────────────────────────────────────────
def test_title_place_is_not_a_sample():
    hit = pointbook.find("[Full] 세계테마기행 - 하늘에 더 가까이, 페루 천공의 도시 쿠스코", "", "travel")
    p = hit.places[0]
    assert (p["name"], hit.sample, p["sources"][0]["title"]) == ("쿠스코", False, pointbook.SRC_TITLE)
    assert p["lead"].endswith("쿠스코입니다.") and p["note"] and len(p["sights"]) >= 3
    assert p["image"] == "/api/zones/photos/cusco.jpg" and "Diego Delso" in p["image_credit"]


@pytest.mark.parametrize(
    ("video", "theme"),
    [
        ("밥상을 살리는 한 꼬집! 지리산 뽕소금 | 한국인의 밥상", "food"),  # 음식 ZONE 은 곳을 읽지 않음
        ("이탈리아 여행시리즈 : 로마 제국, 위대한 탄생", "food"),
        ("공연 전 필수 코스?! 매콤한 고추장삼겹살!", "travel"),  # 여행 ZONE 은 음식을 읽지 않음
        (
            "양인모, 프랑스 메츠 국립 오케스트라 - Saint-Saens",
            "culture",
        ),  # 악단 이름의 나라를 곳으로 읽지 않음
        (
            "기와로드 EP.5 | 완주·무주·진안·전주 기접놀이보존회",
            "culture",
        ),  # '전주' 한 낱말로 한옥마을이라 하지 않음
        ("가요무대 - 로마의 휴일", "memory"),  # 세 주제 밖은 안 읽음
        (
            "🎊한국기행 4000회 특집맞이 추억여행🎊",
            "travel",
        ),  # 영상 제목에 곳이 없으면 못 찾음 (샘플을 붙이지 않음)
    ],
)
def test_reads_nothing_that_the_title_did_not_say(video, theme):
    assert pointbook.find(video, "", theme) is None


def test_program_sample_only_for_a_broadcast_slot():
    assert pointbook.find("", "세계테마기행", "travel") is None
    hit = pointbook.find("", "세계테마기행", "travel", sample_ok=True)
    assert hit.sample and hit.places[0]["sources"][0]["title"] == pointbook.SRC_SAMPLE
    food = pointbook.find("", "한국인의 밥상", "food", sample_ok=True)
    assert (
        food.sample
        and [d["name"] for d in food.dishes] == ["시래기 된장국", "고등어 무조림"]
        and not food.places
    )


def test_dish_in_title():
    hit = pointbook.find("[한국인의 밥상] 찬바람이 불면 생각나는 한 그릇, ‘파개장’", "", "food")
    assert [d["name"] for d in hit.dishes] == ["파개장"] and not hit.sample


def test_book_is_consistent():
    names = [p["name"] for p in BOOK["places"]]
    assert len(names) == len(set(names))
    for p in BOOK["places"]:
        assert p["keys"] and p["lead"] and p["note"], p["name"]
        assert all(len(k) >= 2 for k in p["keys"]), p["name"]
    for row in BOOK["programs"]:
        assert set(row.get("places", [])) <= set(names) and set(row.get("dishes", [])) <= set(RECIPES), row


def test_photo_credits_are_free_licences():
    credits = {k: v for k, v in pointbook.credits().items() if not k.startswith("_")}
    used = (
        {p["photo"] for p in BOOK["places"] if p.get("photo")}
        | {f for _, f in pointbook.REGION_PHOTOS}
        | {f for _, f in pointbook.PLACE_PHOTOS}
        | {pointbook.HOME_PHOTO, pointbook.ABROAD_PHOTO}
    )
    assert set(credits) <= used  # 안 쓰는 사진을 장부에 두지 않음 (곳 사진 + 지역 대표 사진)
    assert {f for _, f in pointbook.REGION_PHOTOS} <= set(credits)  # 지역 대표 사진은 모두 장부에 있음
    for name, c in credits.items():
        if (
            c["license"] == "AI 생성 예시"
        ):  # 12/21 사용자가 만든 예시 그림(교육용): 저장소에 파일로 두고 출처 줄에 그렇게 표시
            assert (pointbook.PHOTOS / name).is_file() and c["shows"] and c["author"], name
            continue
        assert name.endswith(".jpg") and c["license"] in FREE, name
        assert (
            c["author"] and c["shows"] and c["page"].startswith("https://commons.wikimedia.org/wiki/File:")
        ), name
        assert c["url"].startswith("https://") and "wikimedia.org/" in c["url"], name


# ── API ─────────────────────────────────────────────────────────────────────
def test_point_for_a_youtube_slot(client):
    r = client.get(
        url("point"), params={"theme": "travel", "title": "네덜란드 델프트 여행 [ 걸어서 세계속으로 847회 ]"}
    ).json()
    assert r["status"] == "found" and not r["sample"] and r["places"][0]["name"] == "델프트"
    assert r["say"].endswith("가고 싶은 곳 지도에 저장할까요?") and r["program_id"] == ""
    r = client.get(url("point"), params={"theme": "food", "title": "칼칼한 강릉 토속의 맛, 장칼국수!"}).json()
    assert r["say"].startswith("제목에 나온 음식은 장칼국수예요.") and r["dishes"][0]["name"] == "장칼국수"
    r = client.get(url("point"), params={"theme": "travel", "title": "고양이를 부탁해"}).json()
    assert r["status"] == "not_topic" and r["places"] == [] and r["say"] == features.NO_INFO


def test_point_sample_only_when_no_other_video_is_playing(client):
    r = client.get(
        url("point"), params={"theme": "travel", "program_id": "p-world", "title": "세계테마기행"}
    ).json()
    assert (
        r["status"] == "found"
        and r["sample"]
        and r["places"][0]["name"] == "쿠스코"
        and r["program_id"] == "p-world"
    )
    q = {"theme": "travel", "program_id": "p-world", "title": "세계테마기행"}
    r = client.get(url("point"), params={**q, "video": "휘파람이 언어라고요?!"}).json()
    assert r["places"] == [] and not r["sample"]  # 다른 영상이 나오는 중이면 샘플을 붙이지 않음
    r = client.get(url("point"), params={**q, "video": "요르단 여행"}).json()
    assert r["places"][0]["name"] == "요르단" and not r["sample"]  # 그 영상 제목이 말한 곳


def test_saving_a_book_place_fills_region_and_position(client):
    r = client.post(url("places"), json={"name": "쿠스코"}).json()
    assert r["region"] == "페루" and r["lat"] == pytest.approx(-13.5, 0.01)


def test_photo_route(client):
    r = client.get("/api/zones/photos/positano.jpg", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == pointbook.credits()["positano.jpg"]["url"]
    assert client.get("/api/zones/photos/nope.jpg", follow_redirects=False).status_code == 404
    assert client.get("/api/zones/photos/credits.json", follow_redirects=False).status_code == 404
    page = client.get("/api/zones/photos")
    assert page.status_code == 200 and "포지타노" in page.text and "Bernard Gagnon" in page.text


# ── 일반 요리법 ─────────────────────────────────────────────────────────────
def test_every_recipe_is_complete():
    for name, r in RECIPES.items():
        assert len(r["ingredients"]) >= 4 and len(r["steps"]) >= 4 and r["cook"] and r["keys"], name
        assert all(len(i) == 2 and i[0] and i[1] for i in r["ingredients"]), name


def test_doenjang_jjigae_is_a_real_recipe(client):
    r = client.post(url("recipe"), json={"dish": "된장찌개", "servings": 3, "home": []}).json()
    amounts = {i["name"]: i["amount"] for i in r["ingredients"]}
    assert amounts["된장"] == "3큰술" and amounts["두부"] == "¾모" and len(r["steps"]) == 5
    assert "주재료" not in amounts and r["appliance"] and "인덕션" in r["appliance"][0]
    assert r["share_text"].startswith("[장보기] 된장찌개 3인분")


def test_unknown_dish_still_gets_a_recipe_from_its_name(client):
    """12/21 사용자: 어떤 음식이든 레시피·사진이 무조건 나오게. 이름의 재료를 쓰고, 방송 레시피가 아니라고 알림."""
    r = client.post(url("recipe"), json={"dish": "붕장어짜글이"}).json()
    assert r["ingredients"][0]["name"] == "붕장어" and len(r["steps"]) >= 4
    assert "기본 요리법" in r["label"] and "다를 수 있어요" in r["label"]
    assert r["image"] == "sample:dish_jjageuli" and "· 붕장어 " in r["share_text"]


def test_every_dish_in_our_videos_has_a_recipe_and_a_photo_file():
    """영상 설명에 나온 음식 전부: 재료·순서가 차 있고, 사진 키가 화면에 있는 파일."""
    from app.zone import vidmeta
    from app.zone.basic_recipe import basic

    img = Path(__file__).parents[2] / "frontend/public/img"
    names = {n for v in vidmeta._book().values() for n in features._meta_dishes(v)}
    assert len(names) > 300
    for n in names | {"처음 듣는 음식", "ABC", "가"}:
        ing, steps = basic(n)
        assert len(ing) >= 3 and len(steps) >= 3 and all(a for a, _ in ing), n
        assert "{" not in "".join(steps), n
        k = features.dish_image(n).removeprefix("sample:")
        assert any((img / f"{x}.webp").is_file() for x in (k, k.replace("_", "-"), f"gen-{k}")), (n, k)


def test_ai_failure_still_gives_a_recipe_and_is_not_remembered(client, monkeypatch):
    class Down:
        name = "down"

        def recipe(self, dish, servings, hint=""):
            raise RuntimeError("AI 꺼짐")

    monkeypatch.setattr(features, "make_ai", lambda: Down())
    r = client.post(url("recipe"), json={"dish": "묵은지 닭짜글이"}).json()
    assert r["steps"] and r["ingredients"]
    assert not any(k[0] == "down" for k in features._recipes)


def test_puffer_fish_always_warns():
    from app.zone.basic_recipe import PUFFER_NOTE, safe_steps

    assert safe_steps("복어매운탕", ["끓여요"])[0] == PUFFER_NOTE
    assert safe_steps("전복죽", ["끓여요"]) == ["끓여요"]


def test_given_place_photos_only_for_that_place():
    assert pointbook.own_photo("거문도 등대") == "geomundo-lighthouse.jpg"
    assert pointbook.own_photo("부산") == "busan-gwangan.jpg"
    assert pointbook.own_photo("경주 불국사") != "gyeongju-daereungwon.jpg"
    assert all((pointbook.PHOTOS / f).is_file() for _, f in pointbook.PLACE_PHOTOS)


def test_recipe_named_by_word_in_a_longer_name():
    assert adapters.recipe_named("어남선생 김치찌개") is adapters.RECIPES["김치찌개"]
    assert adapters.recipe_named("제육볶음 백반") is adapters.RECIPES["제육볶음"]
    assert adapters.recipe_named("고등어구이") is None


def test_shopping_text_carries_amounts(client):
    r = client.post(url("recipe"), json={"dish": "된장찌개", "servings": 2}).json()
    assert (
        r["share_text"].startswith("[장보기] 된장찌개 2인분 · 싱겁게 · 부드럽게")
        and "· 된장 2큰술" in r["share_text"]
        and r["shopping"][0] == "된장"
    )


# ── 기능 화면을 실제 편성 칸(유튜브 영상 제목)에서 열 때 ─────────────────────
def test_where_by_title_falls_back_to_what_the_title_says(client):
    q = {
        "theme": "food",
        "title": "공연 전 필수 코스?! 가수 신유의 단골 밥집 매콤한 고추장삼겹살! [2TV 생생정보]",
    }
    r = client.get(url("where"), params=q).json()
    assert r["status"] == "found" and r["dishes"][0]["name"] == "고추장 삼겹살" and not r["sample"]
    rec = client.post(url("recipe"), json={"dish": "고추장 삼겹살", "program_id": r["program_id"]}).json()
    assert len(rec["steps"]) >= 4
    r = client.get(
        url("where"), params={"theme": "travel", "title": "🎊한국기행 4000회 특집맞이 추억여행🎊"}
    ).json()
    assert r["status"] != "found" and r["places"] == []


@pytest.mark.parametrize(
    ("topic", "guide"),
    [
        (
            "부천필하모닉 오케스트라(Bucheon Philharmonic Orchestra) - N.Rimsky-Korsakov / Scheherazade",
            "클래식 음악 듣기",
        ),
        ("[KBS 국악관현악단] 제264회 정기연주회 1부 | KBS 250702 방송", "국악 듣기"),
        ("뜨개질 고수의 원조, 80년 경력의 뜨개질 장인 이정자 씨 [동네 한 바퀴]", "뜨개질"),
    ],
)
def test_hobby_guide_from_a_video_title(client, topic, guide):
    r = client.post(url("hobby"), json={"topic": topic}).json()
    assert r["topic"] == guide and len(r["steps"]) >= 3 and r["prep"] and r["label"] == "AI 정리"


@pytest.mark.parametrize(
    ("topic", "label"),
    [
        ("당뇨병의 마지막 시그널, 전당뇨 진단받고도 방심했더니｜명의", features.NO_GUIDE_HEALTH),
        ("오십견 통증에 도움 되는 스트레칭 운동 자세", features.NO_GUIDE_HEALTH),
        ("백제의 숨결이 살아 있는 전통과 장인의 도시, 전북 익산 [동네 한 바퀴]", features.NO_GUIDE),
        ("서핑", features.NO_GUIDE),  # 사전에 없는 주제: 빈 틀을 만들지 않음
    ],
)
def test_no_hollow_hobby_guide(client, topic, label):
    r = client.post(url("hobby"), json={"topic": topic}).json()
    assert r["steps"] == [] and r["prep"] == [] and r["label"] == label


@pytest.mark.parametrize("topic", ["바둑", "서예", "하모니카 배우기", "동네 둘레길 걷기"])
def test_senior_hobby_book_answers(client, topic):
    r = client.post(url("hobby"), json={"topic": topic}).json()
    assert r["steps"] and r["prep"]


def test_hobby_guide_follows_video_card(client, monkeypatch):
    """12/15 팀원 피드백 3: 제목만으론 모르는 방송도 영상 정보 카드(설명 요약)에 맞는 취미 + 방송 한 줄."""
    from app.zone import vidmeta

    card = {
        "title": "골목 끝 작은 교실 [동네 한 바퀴]",
        "summary": "장구와 사물놀이를 배우는 어르신들 이야기",
    }
    monkeypatch.setattr(vidmeta, "get", lambda vid: card if vid == "v1" else None)
    r = client.post(url("hobby"), json={"topic": card["title"], "video_id": "v1"}).json()
    assert r["topic"] == "국악 장단" and r["steps"] and r["about"] == card["summary"]
    r = client.post(url("hobby"), json={"topic": card["title"]}).json()  # 카드 없음 = 예전처럼
    assert r["steps"] == [] and r["about"] == ""


def test_harsh_titles_never_scheduled():
    from app.zone.video_filter import harsh

    assert harsh("뻑가요") and harsh("100분 토론") and harsh("불륜 치정극")
    for ok in ("가요무대", "미스터트롯", "KBS 뉴스9", "한국기행", "흙에 물을 흠뻑 주는 법", "전국노래자랑"):
        assert not harsh(ok)


def test_recipe_fits_our_home_not_the_broadcast(client):
    """12/15: 방송 속 요리를 우리 집 조건으로 — 기본 싱겁게·부드럽게: 짠 양념 줄이고 순서에 요령, 방송 레시피인 척 X."""
    r = client.post(url("recipe"), json={"dish": "된장찌개", "servings": 3}).json()
    amounts = {i["name"]: i["amount"] for i in r["ingredients"]}
    assert amounts["된장"] == "3큰술"  # 분량은 그대로 (순서 글 숫자와 맞게), 줄이는 요령을 덧붙임
    assert r["home"] == ["싱겁게", "부드럽게"] and len(r["steps"]) == 7
    assert r["steps"][5] == "싱겁게: 된장은 적힌 양의 70%만 넣고, 맛보며 더해요."
    assert (
        "우리 집 조건(3인분 · 싱겁게 · 부드럽게)" in r["label"]
        and "방송 레시피 그대로가 아니에요" in r["label"]
    )
    m = client.post(url("recipe"), json={"dish": "김치찌개", "servings": 2, "home": ["mild"]}).json()
    assert m["home"] == ["덜 맵게"] and (not m["steps"] or "덜 맵게" in m["steps"][-1])


def test_trip_photo_never_blank():
    """12/21 사용자: 아무 곳이나 저장해 여행 계획을 짜도 사진 칸이 비면 안 됨 → 그 곳 사진, 없으면 지역 대표 사진."""
    assert pointbook.place_photo("포지타노")[1].startswith("사진: 포지타노")
    img, credit = pointbook.place_photo("신안", "전남")
    assert img.endswith("shinan.jpg") and credit.startswith("지역 대표 사진")
    assert pointbook.place_photo("강릉")[0].endswith("seorak.jpg")
    assert pointbook.place_photo("후쿠오카")[0].endswith("fukuoka.jpg")
    for name, region in [("처음 듣는 곳", ""), ("어딘가", "먼 나라")]:
        assert pointbook.place_photo(name, region)[0].startswith("/api/zones/photos/")


def test_region_photos_for_asia_and_unknown_abroad():
    assert pointbook.region_photo("왓아룬", "태국 방콕") == "thailand.jpg"
    assert pointbook.region_photo("지우펀", "대만") == "taiwan.jpg"
    assert pointbook.region_photo("증도", "전남 신안") == "shinan.jpg"
    assert pointbook.region_photo("어느 마을", "칠레") == "abroad.jpg"  # 나라를 모르면 특정 나라가 아닌 사진
    assert "AI 생성 예시" in pointbook.place_photo("왓아룬", "태국")[1]
    for n in ("그린란드", "아이슬란드", "스페인", "인도"):  # 12/22: 지역 글이 비어도 해외에 지리산 사진 X
        assert pointbook.region_photo(n) == "abroad.jpg"
    assert pointbook.region_photo("어느 마을", "전북") == "jeonju.jpg"
