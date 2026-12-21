"""영상 정보 카드 (12/15, vidmeta.py): 제목·설명·태그를 Claude 가 한 번 읽어 둔 것. 네트워크 없음 (가짜 Claude·가짜 유튜브)."""

import json

import pytest
from fastapi.testclient import TestClient

from app.api.schedules import get_session, open_session
from app.main import app
from app.zone import features, placename, vidmeta

KIHAENG = "EBS1-20261201-1100"
GOHEUNG = {
    "id": "gohEung0001",
    "zone": "travel",
    "title": "[한국기행] 주는 대로 먹어요 3부 - 전남 고흥, 겨울 바다의 선물 방어",
    "channel": "EBS 다큐",
}
ITALY = {"id": "italy000001", "zone": "travel", "title": "세계테마기행 - 이탈리아 남부의 전설을 찾아서"}


class FakeLLM:
    judge_model = "fake-haiku"

    def __init__(self, answers):
        self.answers = list(answers)
        self.prompts = []

    def ask_json(self, prompt, schema=None):
        self.prompts.append(prompt)
        return json.dumps(self.answers.pop(0))


def card(**kw):
    base = {k: [] for k in vidmeta.LISTS} | {"summary": "", "hints": []}
    return base | kw


@pytest.mark.parametrize(
    ("title", "want"),
    [
        (GOHEUNG["title"], "전남 고흥"),
        (ITALY["title"], "이탈리아"),
        ("걸어서세계속으로 포르투갈 리스본", "리스본"),
        ("후쿠오카 여행 브이로그", "후쿠오카"),
    ],
)
def test_title_rules_come_first_and_know_countries(title, want):
    assert placename.from_title(title, "place")[0] == want


@pytest.mark.parametrize("word", ["방어", "전설", "겨울 바다", "가리비", "고등어"])
def test_ai_place_words_that_are_not_places_are_dropped(word):
    assert not placename.valid(word, "place")


def test_extract_keeps_only_written_names_and_drops_fish_as_place():
    v = {**GOHEUNG, "description": "전남 고흥 나로도 앞바다. 박지현 님이 방어 손질을 해요.", "tags": ["고흥"]}
    llm = FakeLLM(
        [
            card(
                places=["방어", "전남 고흥", "제주"],
                foods=["방어"],
                people=["박지현", "유재석"],
                summary="고흥 방어 이야기예요.",
            )
        ]
    )
    got = vidmeta.extract(v, llm)
    assert got["places"] == ["전남 고흥"]  # '방어' = 생선, '제주' = 글에 없음
    assert got["foods"] == ["방어"] and got["people"] == ["박지현"]
    assert got["from"] == "title+description" and "고흥 나로도" in llm.prompts[0]


def test_vague_travel_card_is_rechecked_by_stronger_model():
    v = {**ITALY, "description": "이탈리아 풀리아 지방 알베로벨로 마을을 걷습니다. 알베로벨로의 트룰리."}
    haiku = FakeLLM([card(places=["전설"])])
    strong = FakeLLM([card(places=["알베로벨로", "이탈리아"])])
    strong.judge_model = "fake-sonnet"
    got = vidmeta.extract(v, haiku, strong)
    assert got["places"] == ["알베로벨로", "이탈리아"] and got["model"] == "fake-sonnet"


def test_build_reads_descriptions_and_skips_done(monkeypatch):
    calls = []

    def opener(url, headers, timeout):
        calls.append(url)
        return json.dumps(
            {
                "items": [
                    {
                        "id": GOHEUNG["id"],
                        "snippet": {"title": GOHEUNG["title"], "description": "전남 고흥 녹동항"},
                    }
                ]
            }
        ).encode()

    have = {ITALY["id"]: {"v": vidmeta.VERSION, "places": ["이탈리아"]}}
    llm = FakeLLM([card(places=["전남 고흥", "녹동항"])])
    vidmeta.build([GOHEUNG, ITALY], have, llm, key="k", opener=opener)
    assert len(calls) == 1 and "id=gohEung0001" in calls[0]  # 만든 것(이탈리아)은 다시 안 물음
    assert have[GOHEUNG["id"]]["places"] == ["전남 고흥", "녹동항"]


@pytest.fixture
def client(tmp_path):
    path = tmp_path / "s.db"
    next(open_session(path)).close()
    features.reset_caches()
    app.dependency_overrides[get_session] = lambda: (yield from open_session(path))
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


@pytest.fixture
def meta(monkeypatch):
    book = {
        GOHEUNG["id"]: card(
            title=GOHEUNG["title"],
            places=["전남 고흥"],
            foods=["방어"],
            people=["박지현"],
            summary="전남 고흥 바닷가 사람들의 겨울 밥상 이야기예요.",
        )
    }
    monkeypatch.setattr(vidmeta, "_book", lambda: book)
    return book


@pytest.mark.parametrize(
    ("q", "kind", "name"),
    [
        ("저기가 어디야", "place", "전남 고흥"),
        ("저 음식 뭐야", "food", "방어"),
        ("저 사람 누구야", "who", "박지현"),
    ],
)
def test_look_answers_from_video_card_first(client, meta, q, kind, name):
    for fast in (True, False):
        r = client.post(
            "/api/zones/s1/features/look",
            json={
                "program_id": KIHAENG,
                "q": q,
                "video_id": GOHEUNG["id"],
                "video_title": GOHEUNG["title"],
                "fast": fast,
            },
        ).json()
        assert (r["kind"], r["status"], r["seen_from"], r["names"][0]) == (kind, "found", "meta", name)
    if kind == "place":
        assert r["episode"]["places"][0]["name"] == "전남 고흥"


def test_look_without_card_falls_back_to_title_word(client, meta):
    r = client.post(
        "/api/zones/s1/features/look",
        json={
            "program_id": KIHAENG,
            "q": "저기가 어디야",
            "video_id": ITALY["id"],
            "video_title": ITALY["title"],
            "fast": True,
        },
    ).json()
    assert r["seen_from"] is None and r["names"] == ["이탈리아"]


def test_compilation_card_names_are_not_the_singer_now():
    """12/15: '제나픽 트로트 모음집' → 카드 인물(제나=고른 사람, 리센느=설명에만) 을 '지금 부르는 가수'로 답하지 않음."""
    from app.zone import features
    from app.zone.contracts import FeatureAnswer

    title = "[스페셜] 아~니~ 내는 원래 트로트를 사랑해! 제나픽 트로트 모음집 #한일톱텐쇼"
    book = {"v1": card(title=title, people=["제나", "리센느"], songs=["잘 있거라 나는 간다"])}
    old = vidmeta._book
    vidmeta._book = lambda: book
    try:
        out = FeatureAnswer(
            program_id="p",
            title=title,
            air_date="2026-12-15",
            question="지금 부르는 가수 누구야",
            kind="who",
            status="none",
            say="",
        )
        assert features._meta_word(out, "v1", title) is None  # 화면·제목 길로
        seen = out.model_copy(update={"status": "seen", "names": ["김준수"]})
        assert features._meta_word(seen, "v1", title) is None  # 화면 답 그대로
    finally:
        vidmeta._book = old
    assert features._cast(["제나", "김준수"], title) == ["김준수"]


def test_empty_card_is_filled_from_web_with_cited_text_only():
    """12/15 사용자: 제목·설명으로 아무것도 못 얻으면 웹 검색 (출처 붙은 글에 쓰인 이름만)."""
    from types import SimpleNamespace

    llm = FakeLLM([card(), card(places=["여수", "가짜섬"], summary="여수 바다을 걸어요.")])
    llm.search = lambda prompt: SimpleNamespace(
        text="이 영상은 여수 바다을 걷는 내용이에요.",
        sources=[SimpleNamespace(uri="https://example.com/a")],
        supports=[("여수 바다을 걷는 내용", [0])],
        queries=["q"],
    )
    have = vidmeta.build(
        [{"id": "x1", "title": "가을 산책", "channel": "c", "zone": "travel"}], {}, llm, web_ok=True
    )
    c = have["x1"]
    assert c["from"] == "web" and c["places"] == ["여수"] and c["sources"] == ["https://example.com/a"]
    assert not vidmeta.retry(c)


def test_web_miss_marks_tried_so_it_is_not_searched_again():
    from types import SimpleNamespace

    llm = FakeLLM([card()])
    llm.search = lambda prompt: SimpleNamespace(text="찾지 못했어요", sources=[], supports=[], queries=[])
    have = vidmeta.build([{"id": "x2", "title": "무제", "channel": "c", "zone": ""}], {}, llm, web_ok=True)
    assert have["x2"]["web_tried"] and not vidmeta.retry(have["x2"])


def test_what_is_that_on_food_video_carries_foods():
    """12/21 사용자: '저게 뭐야'로 저장한 음식에도 레시피 만들기 → 요리 영상이면 음식 이름(재료보다 요리 먼저)을 같이 줌."""
    from app.zone import features
    from app.zone.contracts import FeatureAnswer

    food = card(title="t", foods=["묵은지", "숯불 닭 짜글이"], summary="요리 영상이에요.", hints=["recipe"])
    trip = card(title="t2", foods=["귤"], summary="여행 영상이에요.")
    trip.update(zone="travel", hints=[])
    old = vidmeta._book
    vidmeta._book = lambda: {"v1": food, "v2": trip}
    try:
        out = FeatureAnswer(
            program_id="p", title="t", air_date="", question="저게 뭐야", kind="other", status="none", say=""
        )
        got = features._meta_word(out, "v1", "t")
        assert got.foods[0] == "숯불 닭 짜글이" and got.say == "요리 영상이에요."
        assert features._meta_word(out, "v2", "t2").foods == []
    finally:
        vidmeta._book = old


def test_saved_place_prefers_real_photo_over_thumbnail():
    from app.zone import pointbook

    assert pointbook.photo_url(pointbook.place_named("포지타노")["photo"]) == "/api/zones/photos/positano.jpg"
