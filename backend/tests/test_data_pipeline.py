"""데이터 수집 pipeline: 가짜 U+(실제 응답과 같은 모양, 값은 가상, 네트워크 없음) → 수집 DB."""

from datetime import date, datetime

import pytest
from sqlalchemy import func, select

from app.data.collect_db import (
    CollectRun,
    RawResponse,
    SrcChannel,
    SrcProgram,
    init_collect_db,
    make_collect_engine,
    make_collect_session_factory,
)
from app.data.pipeline import run
from app.data.raw_store import load_raw
from app.data.sources import SourceError
from app.data.sources.fake import FakeUplusSource

DAY = date(2026, 12, 1)


@pytest.fixture
def collect():
    engine = make_collect_engine(":memory:")
    init_collect_db(engine)
    with make_collect_session_factory(engine)() as s:
        yield s


def count(s, model):
    return s.scalar(select(func.count()).select_from(model))


def test_pipeline_saves_channels_and_programs_and_keeps_going_after_failure(collect):
    r = run(DAY, collect, FakeUplusSource())

    # 채널 4개 중 9003 은 실패, 9004 는 편성 없음 → 일부 실패(partial)
    assert (r.status, r.channels, r.failed_channels, r.empty_channels) == ("partial", 4, ["9003"], ["9004"])
    # 9001: 7편 중 '방송 시간이 아닙니다' 1편 빼고 6편, 9002: 2편
    assert r.programs == 8 == count(collect, SrcProgram)

    ch = collect.scalar(select(SrcChannel).where(SrcChannel.src_id == "9002"))
    assert (ch.source, ch.number, ch.name, ch.genre, ch.is_candidate) == (
        "uplus",
        5,
        "지역 가상방송",
        "지상파/종편",
        False,
    )

    p = collect.scalar(select(SrcProgram).where(SrcProgram.start == datetime(2026, 12, 1, 20, 0)))
    assert (p.title, p.episode, p.rating, p.genre, p.end) == ("가상 일일극 별빛 마을", 12, "12세", "03", None)
    first = collect.scalar(select(SrcProgram).where(SrcProgram.start == datetime(2026, 12, 1, 0, 20)))
    assert first.title == "가상 특집 나의 이웃"
    assert first.extra == {"part": 3, "rerun": True, "resolution": "HD"}

    run_row = collect.get(CollectRun, r.run_id)
    assert (run_row.status, run_row.used) == ("partial", "uplus")
    assert run_row.counts["failed_channels"] == ["9003"]
    assert run_row.finished_at is not None


def test_raw_channel_list_saved_once_and_removed_from_schedule_raw(collect):
    run(DAY, collect, FakeUplusSource())

    ch_raw = load_raw(collect, "uplus", "2026-12-01", kind="channels")
    assert set(ch_raw) == {"brdCntrTvChnlIDtoList", "brdGnreDtoList"}
    sch_raw = load_raw(collect, "uplus", "2026-12-01:9001", kind="schedule")
    assert "brdCntrTvChnlIDtoList" not in sch_raw and "brdGnreDtoList" not in sch_raw
    assert len(sch_raw["brdCntTvSchIDtoList"]) == 7  # 원본은 다듬기 전 그대로 (안내 항목 포함)
    # 채널 목록 1 + 성공한 채널 3 (실패한 9003 은 원본 없음)
    assert count(collect, RawResponse) == 4


def test_running_twice_overwrites_instead_of_duplicating(collect):
    run(DAY, collect, FakeUplusSource())
    run(DAY, collect, FakeUplusSource())

    assert count(collect, SrcChannel) == 4
    assert count(collect, SrcProgram) == 8
    assert count(collect, RawResponse) == 4  # 채널 목록 1 + 채널 3, 덮어써서 그대로
    assert count(collect, CollectRun) == 2  # 실행 기록은 쌓임


def test_channel_list_failure_is_recorded(collect):
    src = FakeUplusSource()
    src.client.opener = lambda url, headers, timeout: (_ for _ in ()).throw(OSError("가짜 연결 실패"))
    with pytest.raises(SourceError):
        run(DAY, collect, src)
    row = collect.scalars(select(CollectRun)).one()
    assert row.status == "failed"
    assert "채널 목록 실패" in row.error
