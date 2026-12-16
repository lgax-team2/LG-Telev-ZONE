"""웹 검색 답(총괄 오케스트레이터 마지막 길, 12/15). 네트워크 없이 가짜 검색으로."""

from types import SimpleNamespace

from app.data.enrich.llm import SearchResult, Source
from app.zone import voice, voice_api, web


class _Gate:
    last = 0.0


class _AI:
    def __init__(self, res: SearchResult, cost: float = 0.02):
        self.gate = _Gate()
        self.res, self.cost, self.calls = res, cost, 0
        self.llm = SimpleNamespace(search=self._search)

    def _search(self, prompt: str) -> SearchResult:
        self.calls += 1
        self.gate.last = self.cost
        return self.res


def _res(*cited: str, extra: str = "") -> SearchResult:
    src = [Source("https://example.org/a", "가")]
    return SearchResult(" ".join(cited) + extra, src, [(c, [0]) for c in cited])


def setup_function():
    web._memo.clear()


def test_reads_only_cited_sentences(tmp_path, monkeypatch):
    monkeypatch.setattr(web, "LOG", tmp_path / "log.jsonl")
    ai = _AI(_res("고흥 나로도에는 우주센터가 있어요.", extra=" 지어낸 김철수 씨가 만들었어요."))
    out = web.ask("고흥에 뭐가 유명해", "한국기행", ai=ai)
    assert out.status == "found"
    assert out.say == "고흥 나로도에는 우주센터가 있어요."
    assert "김철수" not in out.say
    assert out.sources == [{"url": "https://example.org/a", "title": "가"}]
    assert (tmp_path / "log.jsonl").read_text(encoding="utf-8").count("\n") == 1


def test_no_citation_means_not_found(tmp_path, monkeypatch):
    monkeypatch.setattr(web, "LOG", tmp_path / "log.jsonl")
    out = web.ask("내일 고흥 날씨", ai=_AI(SearchResult("맑을 거예요.", [], [])))
    assert out.status == "none" and out.say == web.SAY_NONE and out.sources == []


def test_same_question_is_remembered(tmp_path, monkeypatch):
    monkeypatch.setattr(web, "LOG", tmp_path / "log.jsonl")
    ai = _AI(_res("고흥은 유자로 유명해요."))
    web.ask("고흥 특산물 뭐야", "한국기행", ai=ai)
    again = web.ask("고흥  특산물 뭐야", "한국기행", ai=ai)
    assert ai.calls == 1 and again.cached and again.status == "found"


def test_off_without_switch():
    assert not web.enabled()  # test 프로필 = 늘 꺼짐
    assert web.ask("고흥 특산물 뭐야").status == "off"


def test_daily_cap(tmp_path, monkeypatch):
    monkeypatch.setattr(web, "LOG", tmp_path / "log.jsonl")
    monkeypatch.setattr(web.env, "web_cap_usd", 0.01)
    ai = _AI(_res("고흥은 유자로 유명해요."), cost=0.02)
    web._day[1] = 0.0
    assert web.ask("고흥 특산물 뭐야", ai=ai).status == "found"
    assert web.ask("여수 특산물 뭐야", ai=ai).status == "cap"
    web._day[1] = 0.0


def test_route_only_unanswered_questions(monkeypatch):
    monkeypatch.setattr(web, "enabled", lambda: True)
    unsure = voice.Parsed("answer", [], "llm", "그건 제가 잘 모르겠어요.")
    guide = voice.Parsed("guide", [], "none", voice.GUIDE)
    health = voice.Parsed("answer", [], "answer", "건강과 약은 제가 답해 드리기 어려워요.")
    assert voice_api._to_web("고흥 인구 몇 명이야", unsure)
    assert voice_api._to_web("나로도 우주센터 언제 생겼어", guide)
    assert not voice_api._to_web("아 졸리다", guide)  # 묻는 말 아님
    assert not voice_api._to_web("혈압약 뭐 먹어", health)  # 정해 둔 안내는 그대로
    monkeypatch.setattr(web, "enabled", lambda: False)
    assert not voice_api._to_web("고흥 인구 몇 명이야", unsure)


def test_citation_fragment_picks_whole_sentence(tmp_path, monkeypatch):
    monkeypatch.setattr(web, "LOG", tmp_path / "log.jsonl")
    text = "나로우주센터는 2009년에 문을 열었어요. 전남 고흥 외나로도에 있어요. 지어낸 말이에요."
    res = SearchResult(
        text, [Source("https://example.org/a", "가")], [("2009년에 문을 열었", [0]), ("외나로도에", [0])]
    )
    out = web.ask("나로도 우주센터 언제 생겼어", ai=_AI(res))
    assert out.status == "found"
    assert out.say == "나로우주센터는 2009년에 문을 열었어요. 전남 고흥 외나로도에 있어요."


def test_broken_ending_is_fixed():
    """12/15 실측: '…으로이에요' 같은 깨진 끝맺음은 조사를 빼고 받침에 맞춰 다시."""
    from app.zone import web

    assert web._fix_ending("임영웅 고향은 포천으로이에요.") == "임영웅 고향은 포천이에요."
    assert web._fix_ending("본사는 부산으로 예요.") == "본사는 부산이에요."
    assert web._fix_ending("여기는 고속도로예요.") == "여기는 고속도로예요."
    assert web._fix_ending("서울로 가요.") == "서울로 가요."
