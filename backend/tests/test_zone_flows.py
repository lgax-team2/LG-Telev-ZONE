"""피그마 새 화면 동작(12/10 밤): 말로 ZONE 만들기 · 방송 찾기 · 나의 ZONE 보기 · 좋아하는 가수.

- wish     말 → ZONE 주제 (규칙만으로, 못 알아들으면 AI 가 정해진 목록에서만)
- tvflow   POST …/tv/make · …/tv/search (DB 에 아무것도 안 씀, 편성표에 있는 방송만)
- flowtalk 음성 뜻 4개 (기존 음성 문장을 가로채지 않는지)
"""

import asyncio
import json
import re
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.api.schedules import get_session, open_session
from app.main import app
from app.models.db import Program
from app.zone import flowtalk, mix, tvflow, wish
from app.zone.themes import BY_KEY
from app.zone.voice_eval import CASES, ZONES

EXTRA = [  # 시연일(12/1)에 요리·여행·옛 노래 방송을 더 넣음
    ("f-bapsang", "MBC", "한국인의 밥상", "bapsang", "요리", 11, 0, 50),
    ("f-cook", "KBS1", "최고의 요리비결", "cook", "요리", 15, 0, 30),
    ("f-world", "EBS1", "세계테마기행", "worldtheme", "교양", 9, 30, 50),
    ("f-walk", "KBS2", "걸어서 세계속으로", "walkworld", "교양", 17, 0, 50),
    ("f-gayo", "KBS1", "가요무대", "gayo", "음악", 22, 0, 60),
]


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "flow.db"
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
                cast=["김영철"] if key == "walkworld" else [],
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


# ── wish: 말 → 주제 ─────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    ("text", "want"),
    [
        ("80년대 그 시절 노래와 추억의 드라마를 보고 싶어.", ["memory", "drama"]),  # 피그마 04.1 예시 넷
        ("해외의 맛있는 음식 구경하면서 TV 여행 떠나고 싶어.", ["travel", "food"]),
        ("오늘은 지치는 날이라서 잔잔하거나 조용한 프로그램 보며 쉬고 싶어.", ["travel", "animal"]),
        ("신나는 공연이나 예능 같이 기분 좋아지는 방송 보고 싶어.", ["memory", "variety"]),
        ("드라마는 빼고 노래랑 여행", ["memory", "travel"]),  # 빼 달라는 주제는 안 넣음
        ("뉴스 보고 싶어", ["news"]),
        ("뉴스랑 요리", ["food"]),  # 뉴스는 섞는 재료가 아님
        ("경기도 여행 가고 싶네", ["travel"]),  # '경기'(스포츠)로 읽지 않음
        ("아무거나", []),
    ],
)
def test_wish_topics(text, want):
    got = wish.topics(text)
    assert got == want
    assert len(got) <= wish.MAX_PARTS
    if len(got) > 1:
        assert all(k in mix.MIX_KEYS for k in got)


def test_wish_llm_only_when_rules_fail():
    class Fake:
        def __init__(self, answer):
            self.answer, self.calls = answer, 0

        async def complete(self, *a, **k):
            self.calls += 1
            return self.answer

    llm = Fake("travel, 낚시, food")
    assert asyncio.run(wish.understand("요리 방송 보고 싶어", llm)) == (["food"], "rule") and llm.calls == 0
    keys, via = asyncio.run(wish.understand("바람 좀 쐬고 싶네", llm))
    assert via in ("llm", "none") and set(keys) <= {"travel", "food"}  # 목록 밖 낱말(낚시)은 버림
    assert asyncio.run(wish.understand("아무거나", None)) == ([], "none")
    assert wish.from_llm("없음") == [] and wish.from_llm("drama memory drama") == ["drama", "memory"]


# ── tv/make · tv/search ─────────────────────────────────────────────────────
def test_make_zone_from_words_writes_nothing(db, client):
    s = next(open_session(db))
    writes = []
    event.listen(
        s.get_bind(),
        "before_cursor_execute",
        lambda c, cur, sql, *a: (
            writes.append(sql) if sql.split()[0].upper() in ("INSERT", "UPDATE", "DELETE") else None
        ),
    )
    req = tvflow.TvMakeRequest(genres=["요리·음식"], clock="09:00", text="여행이랑 요리 방송 보고 싶어")
    out = asyncio.run(tvflow.tv_make(s, "demo1", req))
    one = asyncio.run(
        tvflow.tv_make(s, "demo1", tvflow.TvMakeRequest(clock="09:00", text="요리 방송만 볼래"))
    )
    found = tvflow.tv_search(s, "demo1", tvflow.TvSearchRequest(clock="09:00", q="밥상"))
    s.close()
    assert writes == []
    assert out.ok and out.kind == "mix" and out.key == "food+travel" and out.main == "travel"
    assert out.parts == ["food", "travel"] and out.part_names[0] == "여행"  # 먼저 말한 주제가 주
    assert out.name == mix.default_name(("food", "travel"), "travel") and out.intro
    live = [i for i in out.items if i.source == "live"]
    assert live and all(set(i.themes) & {"food", "travel"} for i in live)  # 편성표에 있는 그 주제 방송만
    assert out.name.removesuffix(" ZONE") in out.say and out.via == "rule"
    assert one.ok and one.kind == "theme" and one.key == "food" and one.parts == ["food"]
    assert "한국인의 밥상" in [i.title for i in found.items] and all("밥상" in i.title for i in found.items)
    assert found.zones == ["food"]


def test_make_mix_has_every_part_and_nothing_ended(db):
    """12/16 사용자: '트로트랑 여행'으로 만들었는데 여행 방송만, 끝난 방송까지 들어감 → 주제마다 남은 방송, 지금 이후만"""
    s = next(open_session(db))
    for clock in ("09:00", "15:00", "19:00"):
        out = asyncio.run(
            tvflow.tv_make(s, "demo1", tvflow.TvMakeRequest(clock=clock, text="트로트랑 여행 같이 보는 거"))
        )
        assert out.ok and out.kind == "mix" and set(out.parts) == {"memory", "travel"}
        live = [i for i in out.items if i.source != "ad"]
        at = live[0].start.replace(hour=int(clock[:2]), minute=0)
        assert all(i.end > at for i in live), clock
        for k in out.parts:  # 그날 남은 그 주제 방송이 있으면 꼭 들어감
            assert any(k in (i.themes or []) for i in live), (clock, k, [(i.title, i.themes) for i in live])
        assert [i.start for i in out.items] == sorted(i.start for i in out.items)
    s.close()


def test_make_asks_again_when_not_understood(client):
    r = client.post("/api/zones/demo1/tv/make", json={"text": "아무거나", "clock": "09:00"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is False and body["items"] == [] and body["say"] == wish.SAY_UNKNOWN
    assert "tv/make" not in json.dumps(client.get("/openapi.json").json())  # 확인 화면 전용 (계약 밖)


def test_search_finds_only_what_is_on_today(client):
    def find(q, clock="09:00"):
        r = client.post("/api/zones/demo1/tv/search", json={"q": q, "clock": clock})
        assert r.status_code == 200, r.text
        return r.json()

    r = find("가요무대")
    assert [i["title"] for i in r["items"]] == ["가요무대"] and "1개" in r["say"]
    assert r["items"][0]["channel_number"] is not None  # 번호 있는 채널만 (바로 틀 수 있게)
    assert all(
        i["source"] != "live" for i in find("가요무대", "23:30")["items"]
    )  # 끝난 방송은 안 나옴 (대신 영상)
    assert [i["title"] for i in find("김영철")["items"]] == ["걸어서 세계속으로"]  # 출연자 이름으로도
    r = find("세계", "17:10")  # 지금 하는 방송이 먼저 (세계테마기행은 끝남)
    titles = [i["title"] for i in r["items"]]
    assert titles[0] == "걸어서 세계속으로" and "세계테마기행" not in titles
    none = find("없는방송이름")
    assert none["items"] == [] and "못 찾았어요" in none["say"]
    assert find("요")["items"] == [] and "말씀해 주세요" in find("요")["say"]  # 한 글자는 안 찾음
    assert len(find("뉴스")["items"]) <= tvflow.SEARCH_MAX


# ── flowtalk: 음성 뜻 4개 ───────────────────────────────────────────────────
def hit(text, pending=None):
    return flowtalk.match(text, ZONES, pending)


@pytest.mark.parametrize(
    ("text", "intent", "query"),
    [
        ("새 ZONE 만들어 줘", "zone_make", None),
        (
            "옛날 노래랑 여행 방송 모아서 ZONE 만들어 줘",
            "zone_make",
            "옛날 노래랑 여행 방송 모아서 ZONE 만들어 줘",
        ),
        ("나의 ZONE 보여줘", "zone_list", None),
        ("새 좀 만들어 줘", "zone_make", None),  # 12/15 사용자: STT 가 ZONE 을 '좀' 으로
        ("나의 좀 보여줘", "zone_list", None),
        ("가요무대 찾아 줘", "search", "가요무대"),
        ("동물 나오는 방송 찾아 줘", "search", "동물"),
        ("나훈아 좋아해", "singer_like", "나훈아"),
    ],
)
def test_flow_intents(text, intent, query):
    h = hit(text)
    assert h is not None and h.status == "do" and h.intent == intent and h.say
    assert (h.query or None) == query


def test_flow_singer_unknown_name_is_confirmed_first():
    h = hit("박미자 팬이야")  # 목록에 없는 이름 → 넣기 전에 되물음
    assert h.status == "confirm" and h.intent == "singer_like" and h.query == "박미자" and "박미자" in h.say
    pending = SimpleNamespace(intent="singer_like", query="박미자", value="on")
    yes, no = hit("응", pending), hit("아니", pending)
    assert yes.status == "do" and yes.query == "박미자"
    assert no.status == "cancel"
    off = hit("나훈아 이제 안 좋아해")
    assert off.status == "do" and off.value == "off" and off.query == "나훈아"


@pytest.mark.parametrize(
    "text",
    [
        "리모컨 찾아줘",  # 물건·사람 찾기는 방송 찾기가 아님
        "약 찾아줘",
        "우리 딸이 좋아해",
        "된장국 좋아해",
        "아까 보던 거 찾아줘",
        "동물농장 틀어줘",
        "트로트 가수 중에 누가 제일 잘해",
        "저 트로트 가수 이름이 뭐야",
        "추억의 노래 하면 이미자지",
    ],
)
def test_flow_leaves_other_talk_alone(text):
    assert hit(text) is None


def test_flow_never_steals_existing_voice_sentences():
    """기존 음성 시험 문장(정답이 있는 1,700여 개)은 한 문장도 새 뜻으로 가로채지 않는다."""
    data = json.loads(CASES.read_text(encoding="utf-8"))
    texts = [t for split in data.values() for rows in split.values() for t, _ in rows]
    stolen = [t for t in texts if hit(t) is not None]
    assert len(texts) > 1500 and stolen == []


def test_flow_through_voice_api(client):
    def ask(text, pending=None):
        r = client.post("/api/zones/demo1/voice", json={"text": text, "pending": pending})
        assert r.status_code == 200, r.text
        return r.json()

    r = ask("나의 ZONE 보여줘")
    assert r["status"] == "do" and r["actions"][0]["intent"] == "zone_list" and r["via"] == "rule"
    r = ask("가요무대 찾아 줘")
    assert r["actions"][0]["intent"] == "search" and r["actions"][0]["query"] == "가요무대"
    assert r["actions"][0]["api"].endswith("/tv/search")
    r = ask("박미자 팬이야")
    assert r["status"] == "confirm" and r["actions"][0]["query"] == "박미자"
    again = ask("응", r["actions"][0])
    assert again["status"] == "do" and again["actions"][0]["intent"] == "singer_like"
    assert again["actions"][0]["api"].startswith("PUT ") and "features/prefs" in again["actions"][0]["api"]
    # 되묻는 중에 딴 말을 하면 되물음은 버리고 그 말을 처리
    other = ask("자막 켜줘", r["actions"][0])
    assert other["actions"][0]["intent"] == "caption"
    # 기존 뜻은 그대로
    assert ask("추억여행 ZONE 틀어줘")["actions"][0]["intent"] == "zone_on"


@pytest.mark.parametrize(
    ("q", "zone", "word"),
    [
        ("축구 관련 영상", "sports", "K리그|축구"),
        ("야구 보고싶어", "sports", "야구|KBO"),
        ("요리 영상", "food", ""),
        ("동물 영상", "animal", ""),
        ("옛날 노래", "memory", ""),
        ("여행 영상", "travel", ""),
        ("골프", "sports", "골프"),  # 12/20 골프 공식 영상(대학동문골프최강전)을 넣어 이제 찾음
        ("씨름", "sports", ""),  # 씨름 영상은 없음 → 같은 스포츠 영상을 골라 주고, 그렇다고 말함
    ],
)
def test_search_by_topic_never_ends_at_no_title(db, q, zone, word):
    """12/20: '축구 관련 영상' → '제목은 없어요'로 끝나던 것. 편성표 → LG 채널·유튜브 영상 순으로 실제 볼거리 1~3개."""
    s = next(open_session(db))
    r = tvflow.tv_search(s, "demo1", tvflow.TvSearchRequest(clock="09:00", q=q))
    s.close()
    assert zone in r.zones and 1 <= len(r.items) <= 3
    assert "제목은 없어요" not in r.say and "ZONE을 열어" not in r.say
    for i in r.items:  # 틀 수 있는 것만: 편성 방송 · 영상이 있는 LG 채널 · 영상 주소가 있는 유튜브
        assert i.source in ("live", "lgch", "youtube")
        assert i.source != "youtube" or i.embed_url
        assert i.source != "lgch" or i.video
    if word:
        assert all(re.search(word, i.title) for i in r.items) and "볼거리" in r.say
    if q == "씨름":
        assert "오늘 없어서" in r.say  # 못 찾은 낱말을 찾은 척하지 않음


def test_search_unknown_topic_says_so_and_guides(db):
    s = next(open_session(db))
    r = tvflow.tv_search(s, "demo1", tvflow.TvSearchRequest(clock="09:00", q="한강 영상"))
    s.close()
    assert r.items == [] and "못 찾았어요" in r.say and "주제로 말씀해" in r.say


def test_core_of_strips_only_ending_words():
    from app.zone.topicfind import core_of

    assert core_of("축구 관련 영상") == "축구" and core_of("축구 경기 틀어줘") == "축구"
    assert core_of("프로야구") == "프로야구" and core_of("은행") == "은행"  # 낱말 가운데는 안 건드림


def test_make_custom_topic_zone_even_when_not_on_schedule(db):
    """12/21 사용자: 알아들었지만 편성표에 없는 주제("액션 영화")도 ZONE 은 만든다. 지어낸 방송은 없음."""
    s = next(open_session(db))
    out = asyncio.run(
        tvflow.tv_make(s, "demo1", tvflow.TvMakeRequest(clock="09:00", text="액션 영화 보고 싶어"))
    )
    s.close()
    assert out.ok and out.kind == "mix" and out.name == "액션 영화 ZONE" and out.part_names == ["액션 영화"]
    assert out.key == "custom:액션영화" and out.main in BY_KEY and out.parts == [out.main]
    assert "액션 영화 ZONE을 만들었어요" in out.say or "모아 봤어요" in out.say
    assert out.say.count("ZONE") == 1 and "잘 못 알아들었어요" not in out.say
    titles = {i.title for i in out.items}
    assert len(titles) == len(out.items)  # 같은 방송 중복 없음


def test_make_custom_topic_not_for_mumbles_or_questions(db):
    s = next(open_session(db))
    for text in ("아무거나", "어어어", "음", "저게 뭐야", "으아", "응 그래"):
        out = asyncio.run(tvflow.tv_make(s, "demo1", tvflow.TvMakeRequest(clock="09:00", text=text)))
        assert not out.ok and out.say == wish.SAY_UNKNOWN, text
    s.close()
