"""영상 풀 만들기(scripts/build_video_pool.py)와 주제 판정 규칙(video_filter) — 가짜 제목·가짜 응답만 쓴다 (실제 영상 제목 없음)."""

import importlib
import json
import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

import pytest

from app.zone.video_filter import KEEP_IDS, lacks_topic_words, off_topic, unfit

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


@pytest.fixture(scope="module")
def bvp():
    sys.path.insert(0, str(SCRIPTS))
    try:
        yield importlib.import_module("build_video_pool")
    finally:
        sys.path.remove(str(SCRIPTS))


def row(i, channel="c1", prog="", minutes=30.0, zone="food", title=None):
    # 제목은 한글 글자가 서로 달라야 같은 제목으로 안 묶임 (title_key 는 한글 앞 14글자)
    fake = f"가상 {chr(0xAC00 + i)}{chr(0xB400 + i // 7)} 영상"
    return {
        "zone": zone, "id": f"id{i}", "title": title or fake, "channel": channel, "channel_id": channel, "program": prog,
        "facets": ["집밥"], "duration_sec": int(minutes * 60), "_list": "", "_in": "제목·재생목록 낱말",
    }  # fmt: skip


# ── 주제 판정 규칙 (A) ──


@pytest.mark.parametrize(
    ("zone", "title", "rule"),
    [
        ("travel", "가상 고양이 구조 이야기", "동물 이야기"),
        ("food", "가상 건축탐구 집 이야기", "집·건축·건설"),
        ("culture", "가상 인간극장 부부 이야기", "사람·가족 사연"),
        ("travel", "가상 역사스페셜 함대 이야기", "역사·전쟁 다큐"),
        ("food", "가상 한국인의 밥상 봄 편", ""),  # 음식 ZONE 에서는 OK
        ("travel", "가상 한국인의 밥상 봄 편", "음식 방송(음식 ZONE 밖)"),
        ("culture", "가상 한국인의 밥상 봄 편", "음식 방송(음식 ZONE 밖)"),
        ("food", "가상 사우나 탐방", "온천·사우나"),
        ("travel", "가상 온천 마을 여행", ""),  # 여행에서는 OK
        ("culture", "가상 국수 가게 이야기", "음식·가게 이야기(배움 ZONE)"),
        ("culture", "가상 국수 식단 건강 이야기", ""),  # 건강 이야기면 OK
        ("culture", "가상 건강검진 결과 이야기", "건강검진 말뿐(배움 ZONE)"),
        ("culture", "가상 건강검진 명의 이야기", ""),
        ("memory", "가상 극한직업 수리 맡 모음", ""),  # 추억은 수리 규칙을 안 씀
        ("food", "가상 덴트 수리 이야기", "수리·직업"),
    ],
)
def test_off_topic_rules(zone, title, rule):
    assert off_topic(zone, title) == rule


@pytest.mark.parametrize(
    ("zone", "title"),
    [
        ("food", "가상 제철 나물 밥상"),
        ("travel", "가상 마을 한 바퀴 기행"),
        ("memory", "가상 전원일기 모음"),
        ("culture", "가상 혈압 관리법 명의"),
        ("food", "가상 요리 계급 전쟁"),  # '전쟁' 낱말만으로는 안 걸림 (BAD 가 따로 봄)
    ],
)
def test_ordinary_titles_pass_off_topic(zone, title):
    assert off_topic(zone, title) == ""


def test_unfit_carries_off_topic_reason_and_keeps_old_rules():
    assert unfit("travel", "가상 고양이 구조 이야기", "x") == "주제 밖: 동물 이야기"
    assert unfit("food", "초등학생 요리 대장", "EBS") == "어린이"  # 기존 규칙이 먼저
    assert not unfit("food", "가상 제철 나물 밥상", "x")


def test_topic_words_check_is_a_flag_not_an_exclusion():
    assert lacks_topic_words("food", "가상 아무 이야기")
    assert not lacks_topic_words("food", "가상 제철 나물 밥상")
    assert not lacks_topic_words("food", "가상 아무 이야기", program="가상프로그램")  # 이름 있으면 믿음
    assert not lacks_topic_words("food", "가상 아무 이야기", trusted=True)  # 믿는 채널
    assert not lacks_topic_words("memory", "가상 아무 이야기")  # 낱말 목록이 없는 ZONE
    assert not unfit("food", "가상 아무 이야기", "x")  # 낱말이 없어도 자동 제외는 아님


# ── 프로그램 키 · 길이 구간 ──


def test_program_key_and_length_bins(bvp):
    assert bvp.program_key({"program": "가상쇼", "title": "[다른] 제목"}) == "가상쇼"
    assert bvp.program_key({"program": "", "title": "[가상 프로그램] 제목"}) == "가상 프로그램"
    assert bvp.program_key({"program": "", "title": "제목 #가상태그"}) == "가상태그"
    assert bvp.program_key({"program": "", "title": "그냥 제목"}) == ""
    assert [bvp.length_bin(m * 60) for m in (5, 14.9, 15, 19.9, 20, 60)] == [
        "short",
        "short",
        "mid",
        "mid",
        "long",
        "long",
    ]


# ── 고르기: 기존 먼저 · 상한 · 길이 구성 · 모자라면 멈춤 ──


def test_select_keeps_existing_first_and_adds_only_new(bvp):
    existing = [row(i) for i in range(5)]
    cands = [row(i, channel=f"n{i % 7}") for i in range(100, 160)]
    used = {r["id"] for r in existing}
    got = bvp.select_zone("food", existing, cands, used, 40)
    assert got[:5] == existing and len(got) == 40
    assert len({r["id"] for r in got}) == 40
    assert used >= {r["id"] for r in got}  # 다른 ZONE 이 못 가져가게 표시됨


def test_select_respects_channel_and_program_caps(bvp):
    cands = (
        [row(i, channel="big") for i in range(200, 260)]
        + [row(i, channel=f"ch{i % 6}", prog="가상쇼") for i in range(300, 360)]
        + [row(i, channel=f"f{i % 8}") for i in range(400, 480)]
    )
    got = bvp.select_zone("food", [], cands, set(), 40)
    assert len(got) == 40
    assert max(Counter(r["channel_id"] for r in got).values()) <= int(bvp.CHANNEL_SHARE_MAX * len(got))
    assert sum(r["program"] == "가상쇼" for r in got) <= int(bvp.PROGRAM_SHARE_MAX["food"] * len(got))


def test_select_steers_length_mix_to_target(bvp):
    cands = []
    for i in range(300):
        cands.append(row(i, channel=f"ch{i % 8}", minutes=(8, 17, 30, 45)[i % 4]))
    got = bvp.select_zone("travel", [], cands, set(), 100)
    bins = Counter(bvp.length_bin(r["duration_sec"]) for r in got)
    assert 0.5 <= bins["long"] / len(got) <= 0.7
    assert 0.15 <= bins["short"] / len(got) <= 0.25


def test_select_does_not_relax_rules_when_short(bvp):
    cands = [row(i, channel=f"ch{i % 4}") for i in range(10)]
    got = bvp.select_zone("food", [], cands, set(), 150)
    assert len(got) < 150  # 억지로 채우지 않음
    assert max(Counter(r["channel_id"] for r in got).values()) <= int(bvp.CHANNEL_SHARE_MAX * len(got)) + 0


def test_existing_over_cap_is_kept_but_group_gets_no_new(bvp):
    existing = [row(i, channel=f"ch{i % 5}", prog="가상쇼") for i in range(8)]  # 상한(4)보다 많음
    cands = [row(i, channel=f"ch{i % 5}", prog="가상쇼") for i in range(100, 120)] + [
        row(i, channel=f"x{i % 5}") for i in range(200, 240)
    ]
    got = bvp.select_zone("food", existing, cands, set(), 40)
    assert existing == got[:8]
    assert sum(r["program"] == "가상쇼" for r in got) == 8  # 새 영상은 안 더함


def test_keep_ids_are_added_first(bvp):
    keep_id = next(iter(KEEP_IDS))
    cands = [row(i, channel=f"ch{i % 5}") for i in range(40)] + [row(99, channel="ch9") | {"id": keep_id}]
    got = bvp.select_zone("food", [], cands, set(), 5)
    assert keep_id in {r["id"] for r in got}


# ── 응답 캐시 ──


def test_cache_returns_saved_answer_and_offline_fails_on_miss(bvp, tmp_path, monkeypatch):
    calls = Counter()

    def fake(resource, **params):
        calls[resource] += 1
        return {"items": [params.get("id", "x")]}

    monkeypatch.setattr(bvp.api, "call", fake)
    monkeypatch.setattr(bvp, "CACHED", Counter())
    bvp.install_cache(cache_dir=tmp_path)
    assert bvp.api.call("videos", id="a") == {"items": ["a"]} and calls["videos"] == 1
    assert bvp.api.call("videos", id="a") == {"items": ["a"]} and calls["videos"] == 1  # 두 번째는 0단위
    assert bvp.CACHED["videos"] == 1
    bvp.api.call("videos", id="b")
    assert calls["videos"] == 2
    bvp.install_cache(offline=True, cache_dir=tmp_path)
    assert bvp.api.call("videos", id="a")  # 캐시에 있음
    with pytest.raises(bvp.api.ApiError):
        bvp.api.call("videos", id="never")


def test_cache_expires_after_30_days_and_has_no_key(bvp, tmp_path, monkeypatch):
    calls = Counter()
    monkeypatch.setattr(bvp.api, "call", lambda r, **p: calls.update([r]) or {"n": calls[r]})
    bvp.install_cache(cache_dir=tmp_path)
    bvp.api.call("videos", id="a")
    (path,) = tmp_path.glob("videos_*.json")
    saved = json.loads(path.read_text(encoding="utf-8"))
    assert set(saved) == {"fetched", "data"} and "key" not in path.read_text(
        encoding="utf-8"
    ).lower().replace("keyword", "")
    saved["fetched"] = (date.today() - timedelta(days=31)).isoformat()
    path.write_text(json.dumps(saved), encoding="utf-8")
    assert bvp.api.call("videos", id="a") == {"n": 2}  # 오래돼서 다시 받음
    bvp.install_cache(refresh=True, cache_dir=tmp_path)
    bvp.api.call("videos", id="a")
    assert calls["videos"] == 3  # --refresh 는 캐시를 안 읽음


def test_review_files_go_to_git_ignored_folder(bvp):
    ignore = (SCRIPTS.parent / "bench" / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "out/" in [x.strip() for x in ignore]
    assert bvp.REVIEW_DIR.is_relative_to(SCRIPTS.parent / "bench" / "out") and bvp.CACHE_DIR.is_relative_to(
        SCRIPTS.parent / "bench" / "out"
    )


# ── main: 영상만 · dry-run · 멈춤 ──


@pytest.fixture
def fake_main(bvp, tmp_path, monkeypatch):
    zone_dir = tmp_path / "zone"
    zone_dir.mkdir()
    old = {
        z: [row(i + 10 * n, channel=f"e{i % 5}", zone=z) for i in range(10)] for n, z in enumerate(bvp.THEMES)
    }
    pool = {"_설명": "x", "videos": [r | {"checked": "2026-12-10"} for rows in old.values() for r in rows]}
    (zone_dir / "video_pool.json").write_text(json.dumps(pool, ensure_ascii=False), encoding="utf-8")
    (zone_dir / "topic_off.json").write_text(json.dumps({"off": {}}), encoding="utf-8")
    (zone_dir / "ad_pool.json").write_text('{"ads": ["원래 광고"]}', encoding="utf-8")
    monkeypatch.setattr(bvp, "ZONE_DIR", zone_dir)
    monkeypatch.setattr(bvp, "REVIEW_DIR", tmp_path / "review")
    monkeypatch.setattr(bvp, "TARGET", 30)
    monkeypatch.setattr(bvp, "MIN_TARGET", 20)
    monkeypatch.setattr(bvp, "revalidate", lambda existing: (existing, Counter()))
    monkeypatch.setattr(bvp, "install_cache", lambda **kw: None)
    monkeypatch.setattr(
        bvp, "collect_ads", lambda: (_ for _ in ()).throw(AssertionError("광고를 만들면 안 됨"))
    )
    cands = {
        z: [row(1000 + 100 * n + i, channel=f"n{i % 6}", zone=z) for i in range(60)]
        for n, z in enumerate(bvp.THEMES)
    }
    monkeypatch.setattr(bvp, "collect_videos", lambda: cands)
    return zone_dir


def test_main_videos_only_writes_pool_and_never_touches_ads(bvp, fake_main, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["x", "--videos-only"])
    assert bvp.main() == 0
    pool = json.loads((fake_main / "video_pool.json").read_text(encoding="utf-8"))["videos"]
    assert len(pool) == 4 * 30
    assert (fake_main / "ad_pool.json").read_text(encoding="utf-8") == '{"ads": ["원래 광고"]}'
    first_food = [r for r in pool if r["zone"] == "food"][:10]
    assert [r["id"] for r in first_food] == [f"id{i}" for i in range(10)]  # 기존 먼저
    assert all(
        r["checked"] == date.today().isoformat() and not any(k.startswith("_") for k in r) for r in pool
    )
    assert (bvp.REVIEW_DIR / "new_videos.csv").exists()


def test_main_dry_run_writes_no_pool(bvp, fake_main, monkeypatch):
    before = (fake_main / "video_pool.json").read_text(encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["x", "--videos-only", "--dry-run"])
    assert bvp.main() == 0
    assert (fake_main / "video_pool.json").read_text(encoding="utf-8") == before


def test_main_stops_when_candidates_fall_short(bvp, fake_main, monkeypatch):
    before = (fake_main / "video_pool.json").read_text(encoding="utf-8")
    monkeypatch.setattr(
        bvp, "collect_videos", lambda: {z: [] for z in bvp.THEMES}
    )  # 새 영상 없음: 기존 10개 < 최소 20
    monkeypatch.setattr(sys, "argv", ["x", "--videos-only"])
    assert bvp.main() == 2
    assert (fake_main / "video_pool.json").read_text(encoding="utf-8") == before


def test_main_keeps_topic_off_rows_in_pool_file(bvp, fake_main, monkeypatch):
    """topic_off 영상은 풀 파일에 원래 줄 그대로 남고 (다른 코드가 ID 로 찾음), 새 풀의 크기·후보에는 안 들어간다."""
    pool = json.loads((fake_main / "video_pool.json").read_text(encoding="utf-8"))
    gone = pool["videos"][0] | {"checked": "2026-12-01"}
    pool["videos"][0] = gone
    (fake_main / "video_pool.json").write_text(json.dumps(pool, ensure_ascii=False), encoding="utf-8")
    (fake_main / "topic_off.json").write_text(
        json.dumps({"off": {gone["zone"]: {gone["id"]: {"why": "x"}}}}), encoding="utf-8"
    )
    monkeypatch.setattr(sys, "argv", ["x", "--videos-only"])
    assert bvp.main() == 0
    out = json.loads((fake_main / "video_pool.json").read_text(encoding="utf-8"))["videos"]
    kept = [r for r in out if r["id"] == gone["id"]]
    assert kept == [gone]  # 원래 줄 그대로 (checked 날짜도 그대로)
    assert (
        sum(r["zone"] == gone["zone"] and r["id"] != gone["id"] for r in out) == 30
    )  # 실제로 쓰는 것은 목표만큼


# ── 사람이 보고 뺀 영상 ID · [live] 규칙 ──


def test_pool_exclude_ids_are_blocked_everywhere():
    from app.zone import fill
    from app.zone.video_filter import DROP_IDS, POOL_EXCLUDE_IDS

    assert (
        len(POOL_EXCLUDE_IDS) == 103
    )  # 1차 73 (tier 1 47 + tier 2 26) + 2차 21 (tier 1 14 + tier 2 7) + 3차 7 + 4차 2
    assert not POOL_EXCLUDE_IDS & KEEP_IDS and not POOL_EXCLUDE_IDS & DROP_IDS
    some = min(POOL_EXCLUDE_IDS)
    assert unfit("food", "가상 제철 밥상", "x", video_id=some) == "풀 검토 제외"
    assert unfit("travel", "가상 마을 한 바퀴", "x", video_id=some) == "풀 검토 제외"  # 어느 ZONE 이든
    assert not unfit("food", "가상 제철 밥상", "x", video_id="가짜아이디00")  # 목록에 없으면 영향 없음
    in_pool = {v.id.removeprefix("yt:") for vs in fill.youtube_pool().values() for v in vs}
    assert not in_pool & POOL_EXCLUDE_IDS  # 풀을 다시 만들어도 안 들어옴 (실제 쓰는 풀)


@pytest.mark.parametrize("zone", ["food", "travel", "memory", "culture"])
@pytest.mark.parametrize(
    "title", ["[live] 가상 공연 모음", "[LIVE] 가상 공연", "  [Live] 가상 공연", "[live]가상 공연"]
)
def test_live_title_is_excluded_in_every_zone(zone, title):
    assert unfit(zone, title, "x") == "[live] 영상"


@pytest.mark.parametrize(
    "title", ["가상 공연 [live] 모음", "가상 라이브러리 이야기", "가상 delivery 이야기", "가상 [liver] 건강"]
)
def test_live_rule_only_matches_title_start(title):
    assert unfit("culture", title, "x") != "[live] 영상"


# ── 영상 상세는 ID 단위로 캐시에서 찾음 (요청 묶음이 달라도 0단위) ──


def test_details_use_cached_videos_by_id(bvp, tmp_path, monkeypatch):
    item = lambda i: {"id": i, "snippet": {}, "contentDetails": {}, "status": {}}
    (tmp_path / "videos_a.json").write_text(
        json.dumps({"fetched": date.today().isoformat(), "data": {"items": [item("a1"), item("a2")]}}),
        encoding="utf-8",
    )
    (tmp_path / "videos_old.json").write_text(  # 30일 넘은 것은 안 씀
        json.dumps(
            {"fetched": (date.today() - timedelta(days=31)).isoformat(), "data": {"items": [item("old")]}}
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(bvp, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(bvp, "_INDEX", None)
    monkeypatch.setattr(bvp, "USE_INDEX", True)
    asked = []
    monkeypatch.setattr(
        bvp.api,
        "call",
        lambda r, **p: asked.append(p["id"]) or {"items": [item(i) for i in p["id"].split(",")]},
    )
    got = bvp.details(["a2", "a1", "old", "new1"])
    assert sorted(v["id"] for v in got) == ["a1", "a2", "new1", "old"]
    assert asked == ["old,new1"]  # 캐시에 없는 것만 한 번에
    assert bvp.details(["new1"]) and asked == ["old,new1"]  # 한 번 받은 것은 다시 안 받음
    monkeypatch.setattr(bvp, "USE_INDEX", False)  # --refresh
    bvp.details(["a1"])
    assert asked[-1] == "a1"


def test_review_file_name_can_be_chosen(bvp, tmp_path, monkeypatch):
    monkeypatch.setattr(bvp, "REVIEW_DIR", tmp_path)
    path = bvp.write_review({"food": [row(1)]}, "new_videos_round2.csv")
    assert path == tmp_path / "new_videos_round2.csv" and path.exists()


def test_details_offline_skips_ids_missing_from_cache(bvp, tmp_path, monkeypatch):
    monkeypatch.setattr(bvp, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(bvp, "_INDEX", None)
    monkeypatch.setattr(bvp, "USE_INDEX", True)
    monkeypatch.setattr(bvp, "OFFLINE", True)
    monkeypatch.setattr(bvp, "SKIPPED", Counter())
    monkeypatch.setattr(
        bvp.api, "call", lambda *a, **k: (_ for _ in ()).throw(AssertionError("API 를 부르면 안 됨"))
    )
    assert bvp.details(["x1", "x2"]) == [] and bvp.SKIPPED["영상 상세"] == 2


# ── (B) 낱말 확인: 여행·배움은 자동 제외, 음식·추억은 표시만 ──


@pytest.mark.parametrize("zone", ["travel", "culture"])
def test_missing_zone_words_exclude_in_travel_and_culture(zone):
    assert unfit(zone, "가상 아무 이야기", "x", program="", trusted=False) == "ZONE 낱말 없음"
    assert not unfit(zone, "가상 아무 이야기", "x", program="가상프로그램", trusted=False)  # 이름 있으면 믿음
    assert not unfit(zone, "가상 아무 이야기", "x", program="", trusted=True)  # 믿는 채널
    assert not unfit(zone, "가상 아무 이야기", "x")  # 인자를 안 주면 (B) 는 안 봄 (기존 호출 그대로)


@pytest.mark.parametrize(
    ("zone", "title"),
    [
        ("travel", "가상 마을 기행 이야기"),
        ("travel", "가상 트레킹 코스"),
        ("culture", "가상 혈압 관리법"),
        ("culture", "가상 교향곡 연주회"),  # 클래식 낱말은 빌드 스크립트의 클래식 판정과 같게
        ("culture", "가상 오케스트라 협주곡"),
        ("culture", "가상 걷기 식단 이야기"),
    ],
)
def test_zone_words_pass_the_automatic_check(zone, title):
    assert not unfit(zone, title, "x", program="", trusted=False)


@pytest.mark.parametrize("zone", ["food", "memory"])
def test_food_and_memory_only_flag_missing_words(zone):
    assert not unfit(zone, "가상 아무 이야기", "x", program="", trusted=False)  # 자동 제외 아님
    assert lacks_topic_words(zone, "가상 아무 이야기") == (
        zone == "food"
    )  # 표시는 음식만 (추억은 낱말 목록 없음)


def test_build_passes_program_and_trust_to_the_filter(bvp):
    assert "UCiV4_cGVt-t-j6jMQ7RCrXw" in bvp.TRUST_CHANNELS  # 믿는 채널 (제목 낱말 없이도 그 ZONE)
    new_channels = set(bvp.EXTRA_CHANNELS)
    assert new_channels and not new_channels & bvp.TRUST_CHANNELS  # 새 공식 채널은 (B) 를 거친다


# ── 여행 ZONE 의 청년·아이돌 시리즈·출연자 낱말 ──

YOUTH_WORDS = [
    "공노비",
    "자전걸",
    "나를 따르릉",
    "목슐랭",
    "고향극장",
    "무진장",
    "어서와",
    "트리플에스",
    "tripleS",
    "몬스타엑스",
    "민혁",
    "아이칠린",
    "투바투",
    "투어스",
]


@pytest.mark.parametrize("word", YOUTH_WORDS)
def test_youth_idol_words_are_excluded_in_travel_only(word):
    title = f"가상 {word} 이야기"
    assert unfit("travel", title, "x") == "주제 밖: 청년·아이돌 시리즈(여행 ZONE)"
    for zone in ("food", "memory", "culture"):
        assert off_topic(zone, title) == ""  # 음식·추억·배움은 영향 없음
        assert not unfit(zone, title, "x")


@pytest.mark.parametrize(
    "title", ["가상 TRIPLES 이야기", "가상 triples 이야기", "가상 TripleS 이야기", "가상 나를따르릉 이야기"]
)
def test_youth_idol_words_ignore_case_and_optional_space(title):
    assert off_topic("travel", title) == "청년·아이돌 시리즈(여행 ZONE)"


@pytest.mark.parametrize("title", ["가상 마을 한 바퀴 기행", "가상 바닷길 트레킹", "가상 섬 여행 이야기"])
def test_ordinary_travel_titles_are_not_hit_by_youth_words(title):
    assert off_topic("travel", title) == ""


# ── 배움 ZONE 의 직장인 브이로그 시리즈 ──


@pytest.mark.parametrize(
    "title", ["가상 쩐당로그 3화", "가상 직장인 브이로그 이야기", "가상 직장인브이로그 이야기"]
)
def test_office_vlog_words_are_excluded_in_culture_only(title):
    assert unfit("culture", title, "x") == "주제 밖: 직장인 브이로그(배움 ZONE)"
    for zone in ("food", "travel", "memory"):
        assert off_topic(zone, title) == ""  # 다른 ZONE 은 영향 없음


@pytest.mark.parametrize("title", ["가상 혈압 관리 이야기", "가상 클래식 연주 영상", "가상 직장 건강 이야기"])
def test_ordinary_culture_titles_are_not_hit_by_vlog_words(title):
    assert off_topic("culture", title) == ""
