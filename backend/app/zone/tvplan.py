"""TV 화면(frontend/src/tv · 옛 frontend/legacy/zone-flow) 전용: 처음 설정에서 고른 취향 → 팀 엔진 하루표 + ZONE 편성을 한 번에.

GET  /api/zones/{viewer}/tv/setup?date=&per=    처음 설정 2단계 '최근 재미있게 본 프로그램' 후보 (고른 장르마다, 그날 편성표에 있는 것)
GET  /api/zones/{viewer}/tv/setup/search?q=     같은 화면 '말로 찾기' (제목·출연자·장르, 시연일 앞뒤 1주 편성표, setup_search.py)
POST /api/zones/{viewer}/tv/plan           {genres: [처음 설정 장르 이름], series: [series_key], date?, clock?: "HH:MM"}
                                           → 하루표(팀 v2) · ZONE 편성 · 취향 더하기/넓히기 결과 · 조합 ZONE 편성

- 처음 설정만 마친 새 어르신(시청 기록 0, 첫날 정보 seed_prefs = 고른 장르·프로그램)을 이 요청 안에서만 만들어
  팀 v2 엔진에 그대로 넣는다. DB 에는 아무것도 안 쓴다: seniors 줄은 세션에만 올렸다가 빼고(INSERT 없음),
  팀 make_schedule 은 plan_items 를 저장하므로 부르지 않고 같은 계산(load_inputs → build_plan → make_reason)만 부른다.
- DB 는 한 번만 읽는다 (팀 DB 왕복이 느려서): load_inputs 한 번으로 하루표와 ZONE 후보를 같이 만든다.
- 확인 화면 전용이라 API 약속(contracts · openapi) 밖 (include_in_schema=False). 실제 앱은 관심사 저장 + /api/schedules · /api/zones.
"""

import datetime as dt
import hashlib
import json
import os
import random
import re
import sys
import threading
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager, contextmanager
from dataclasses import replace
from datetime import date, datetime, time, timedelta
from itertools import combinations
from pathlib import Path
from time import monotonic
from types import SimpleNamespace
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, PrivateAttr
from sqlalchemy import select
from sqlalchemy.orm import Session, make_transient_to_detached

from ..api.schedules import (
    DEMO_DATE,  # noqa: F401 — 시험·옛 호출용 (기본 날짜는 day.demo_day)
    get_session,  # 팀 하루표 API 의 DB 연결 그대로 (읽기만)
)
from ..engine.genres import genres_of
from ..engine_v2.content import program_kind
from ..engine_v2.planner import build_plan
from ..engine_v2.profile import build_profile
from ..engine_v2.reason import make_reason
from ..engine_v2.service import load_inputs
from ..models.db import Channel, LgContent, Program, Senior, WatchLog, make_session_factory
from ..settings import settings
from . import config, coop, fill, mix, setup_search, taste, trip, vmatch, ytsearch
from .contracts import ZoneTasteOption
from .day import demo_day
from .planner import Signal, Slot, build
from .reader import DayView, polite, view_of
from .service import Ref, block_item, change_of, options_of, recent_videos
from .themes import BY_KEY, FACETS, GENRE_FACETS, THEMES, facets_of, in_theme, themes_of
from .why import senior_why

# 처음 설정 1단계 장르 12개 (확인 화면 GEN 과 같은 이름·순서) → (팀 편성표 장르 칸, ZONE 주제)
# 장르 칸은 seed_prefs.genres 로 팀 엔진에 들어감. 편성표 장르 칸에 없는 취향(여행·기행 등)은 ZONE 주제로만 잡히므로,
# 프로그램을 안 고르면 그 장르 후보 맨 위 2개를 첫날 정보 series 에 대신 넣는다 (TOP_FOR_THEME_ONLY).
SETUP_GENRES: dict[str, tuple[tuple[str, ...], tuple[str, ...], tuple[str, ...]]] = {
    # 이름: (편성표 장르 칸, ZONE 주제, 2단계 후보를 고를 때 먼저 볼 제목 낱말)
    "요리·음식": (("요리",), ("food",), ("요리", "밥상", "레시피", "맛")),
    # 12/16 사용자: 음식·여행 고른 오후가 드라마·법률쇼로 → 여행 방송 편성표 장르는 대부분 다큐라 엔진에 다큐를 넘김
    "여행·기행": (("다큐",), ("travel",), ("여행", "기행", "세계")),
    "트로트·가요": (("트로트", "가요"), ("memory",), ("트로트", "트롯", "가요", "노래", "콘서트", "무대")),
    "옛 드라마·추억": (
        ("드라마", "사극"),
        ("memory", "drama"),
        ("전원일기", "대장금", "허준", "추억", "명작", "사극"),
    ),
    "동네·사람 이야기": (
        ("다큐",),
        ("travel",),
        ("동네", "마을", "고향", "시장", "이웃", "인간극장", "사람"),
    ),
    "예능": (("예능",), ("variety",), ()),
    "자연·풍경": (("다큐",), ("animal", "travel"), ("자연", "동물", "풍경", "숲", "바다", "산")),
    "전통·민속": (("국악",), ("culture", "travel"), ("국악", "전통", "민속", "역사", "유산", "명인")),
    # 12/11 사용자: 피그마 02.1 처럼 셋째 줄(스포츠·운동·동물·맛집)까지 → 12개, 내리면서 고름
    "스포츠": (("스포츠",), ("sports",), ("야구", "축구", "골프", "씨름", "배구", "농구", "스포츠", "중계")),
    "운동·건강": (("건강",), ("exercise",), ("건강", "체조", "운동", "명의", "생로병사", "걷기")),
    "동물·반려": (("다큐",), ("animal",), ("동물", "반려", "강아지", "개는", "고양이", "농장")),
    "맛집·기행": (("요리",), ("food", "travel"), ("백반", "맛집", "기행", "밥", "생생", "식객")),
    # 12/11 사용자: 로맨스도 장르 → 연애 리얼리티·인연 예능(드라마 아님). 고르면 숨김 ZONE '내가 중매 서고 싶네'(love)가 앞줄로
    "로맨스·인연": ((), ("love",), ("연애", "솔로", "신랑", "인연", "커플", "중매", "돌싱", "사랑")),
    # 12/17 사용자(통합기획안 워딩표 A8): 배움 ZONE 을 처음 설정에서 고를 수 있게
    "교양·취미": (("교양",), ("culture",), ("교양", "취미", "배우", "강좌", "원예", "공예", "서예", "그림")),
}
SETUP_PER_GENRE = 16  # 2단계 후보 (장르마다). 12/10 사용자: 여러 개 넣고 스크롤 (전엔 4)
SETUP_PER_MAX = 40
TOP_FOR_THEME_ONLY = 2
MERGE_GAP = timedelta(minutes=10)
SENIOR_PREFIX = "tvplan:"  # 이 요청 안에서만 있는 어르신 id (DB 에 없음)


class TvVideo(BaseModel):
    """이 칸에서 틀 영상 (시연 화면엔 방송 신호가 없음). 칸 제목과 같은 프로그램·같은 결일 때만 붙는다 (vmatch)."""

    id: str = Field(description="유튜브 영상 ID")
    title: str
    channel: str
    start: int = 0
    how: str = Field(
        description="program 같은 프로그램 · topic 같은 갈래(뉴스·클래식) · stand_in LG 샘플 칸에 짝 지은 영상 · search 유튜브에서 찾은 같은 프로그램 · like 같은 프로그램 영상이 없어 같은 주제 영상"
    )


class TvItem(BaseModel):
    program_id: str
    title: str
    series_key: str = ""
    channel_id: str
    channel_number: int | None = None
    start: datetime
    end: datetime
    kind: str = Field(description="pick | fill | lg (팀 v2 하루표 · ZONE 은 ZoneItem.kind 그대로)")
    reason: str = ""
    why: str = Field(
        default="",
        description="어르신께 보일 고른 이유 한 줄 (실제 근거가 있을 때만, 없으면 빈 문자열 → 이유 줄 안 그림. why.py)",
    )
    why_basis: str = Field(
        default="",
        description="근거 종류: history(본 기록) · setup(처음 설정) · channel · rule · family · zone · ''",
    )
    genres: list[str] = []
    themes: list[str] = Field(default=[], description="이 방송이 드는 ZONE 주제 (theme key)")
    changed: bool = Field(default=False, description="취향 더하기·넓히기로 새로 들어온 칸")
    # ZONE 칸 = 팀 ZONE 자동 편성(service.timeline · fill · ads) 의 ZoneItem 칸 그대로
    source: str = Field(default="live", description="live · lgch · youtube · ad")
    label: str = ""
    embed_url: str | None = None
    watch_url: str | None = None
    sample: bool = False
    video: TvVideo | None = Field(
        default=None,
        description="방송·LG 채널 칸에서 틀 영상. 유튜브·광고 칸은 embed_url 이 제 영상이라 비어 있음",
    )
    summary: str = Field(
        default="",
        description="틀 영상의 한 줄 소개 (영상 정보 카드 vidmeta, 제목·설명에 쓰인 사실만). 카드가 아직 없으면 빈 문자열",
    )
    keywords: list[str] = Field(
        default=[],
        description="한 줄 소개가 칸에 안 들어갈 때 쓸 낱말 (영상 정보 카드의 곳·음식·동물·출연자, 최대 3)",
    )
    swapped: str = Field(
        default="",
        description="맞는 영상이 없어 유튜브 영상 칸으로 바꾼 원래 칸 제목 (화면 밖 기록용, 12/11 사용자: 제목과 화면이 어긋나지 않게)",
    )


class TvTaste(BaseModel):
    direction: str
    facet: str
    say: str
    why: str
    items: list[TvItem]
    pick: TvItem | None = Field(
        default=None,
        description="07 카드 '다음에 볼 프로그램': 바뀐 실시간 칸 → LG 채널 → 실시간 순. 유튜브는 안 고름 (12/11 사용자)",
    )


class TvZone(BaseModel):
    ref: str
    key: str
    name: str
    sub: str
    items: list[TvItem] = Field(
        description="clock 부터 볼 수 있는 편성 (지금 틀 게 없으면 영상 칸으로 앞을 채움)"
    )
    deeper: TvTaste | None = None
    wider: TvTaste | None = None
    _at: datetime | None = PrivateAttr(
        default=None
    )  # 이 ZONE 을 짠 시각 (취향 더하기·넓히기를 나중에 채울 때)


class TvMix(BaseModel):
    key: str = Field(description="조합 열쇠 (copy.json mixes 키와 같음, 예: memory+travel)")
    items: list[TvItem]


class TvChannel(BaseModel):
    number: int
    channel_id: str
    name: str = Field(description="방송사 이름 (channels.name)")
    now: TvItem | None = Field(description="clock 에 방송 중 (없으면 그 채널의 다음 방송)")
    next: TvItem | None = None


class TvPlanRequest(BaseModel):
    genres: list[str] = Field(default=[], description="처음 설정 1단계에서 고른 장르 이름 (SETUP_GENRES)")
    series: list[str] = Field(default=[], description="처음 설정 2단계에서 고른 프로그램 series_key")
    date: dt.date | None = None
    clock: str | None = Field(
        default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="지금 시각 (시연일에 맞춰 씀)"
    )
    days_after: int = Field(
        default=0, ge=0, le=7, description="시연용 빨리 감기: 이만큼 써 본 뒤의 오늘 (가상 시청 기록)"
    )
    watched: list[str] = Field(
        default=[], description="시연 중 실제로 튼 방송의 series_key (빨리 감기 기록의 씨앗)"
    )
    lite: bool = Field(
        default=False,
        description="먼저 빨리: ZONE 취향 더하기·넓히기(deeper·wider)는 빼고 줌. 서버가 이어서 다 짠 답을 기억해 둠 (같은 요청을 lite 없이 다시)",
    )
    show: list[str] = Field(
        default=[],
        description='말로 취향을 밝혀 앞줄에 꺼낸 ZONE 주제 ("나 로맨스 재밌어해" → love). 숨긴 ZONE 도 맨 앞에 넣음',
    )


class TvLog(BaseModel):
    date: str
    title: str
    series_key: str
    minutes: float
    themes: list[str]


class TvPlanResponse(BaseModel):
    date: str
    lite: bool = Field(
        default=False, description="true 면 ZONE deeper·wider 가 아직 없음 (lite 없이 다시 부르면 채운 답)"
    )
    stand_in: bool = Field(
        default=False,
        description="true 면 고른 장르 하나짜리 미리 짠 대신 편성 (lite 없이 다시 부르면 고른 대로 짠 답)",
    )
    at: datetime | None
    seed: dict[str, list[str]] = Field(description="팀 엔진에 넣은 첫날 정보 (seed_prefs)")
    themes: list[str] = Field(description="고른 장르로 정한 ZONE 주제 순서 (홈 타일 순서)")
    day: list[TvItem] = Field(description="팀 v2 하루표 그날 전체")
    now_index: int | None = Field(description="day 에서 clock 에 방송 중인(없으면 다음) 칸")
    zones: list[TvZone]
    mixes: list[TvMix]
    suggest: str | None = Field(description="추천 조합 ZONE 열쇠 (09)")
    channels: list[TvChannel] = Field(description="DB 채널 번호순 + 그 시각 방송 (채널 ▲▼ · 번호로 틀기)")
    history: list[TvLog] = Field(
        default=[], description="빨리 감기로 만든 가상 시청 기록 (days_after > 0 일 때)"
    )


class TvSetupProgram(BaseModel):
    title: str
    series_key: str
    channel_id: str
    genres: list[str]
    themes: list[str]
    why: str = Field(
        default="", description="말로 찾기에서 맞은 곳 (제목 · 출연: 이름 · 장르: 이름). 후보 목록에선 빈 칸"
    )
    thumb: str = Field(
        default="",
        description="그 프로그램 공식 유튜브 영상 ID (vmatch, 같은 프로그램일 때만). 화면이 i.ytimg.com 썸네일로 카드를 채움",
    )


class TvSetupGenre(BaseModel):
    label: str
    genres: list[str]
    themes: list[str]
    programs: list[TvSetupProgram]


class TvSetupResponse(BaseModel):
    date: str
    genres: list[TvSetupGenre]


class TvSearchResponse(BaseModel):
    query: str
    words: list[str] = Field(description="말에서 군말을 걷어 낸 찾을 낱말")
    date_from: str
    date_to: str
    programs: list[TvSetupProgram]
    say: str = Field(description="TV 가 보여 주고 읽을 대답 한 줄")


# ── 처음 설정 후보 ──


def _day_programs(session: Session, day: date) -> list[Program]:
    start = datetime.combine(day, time.min)
    numbered = {c.id for c in session.scalars(select(Channel)) if c.number is not None}
    rows = session.scalars(
        select(Program)
        .where(Program.start >= start, Program.start < datetime.combine(day, time.max))
        .order_by(Program.start, Program.id)
    )
    return [p for p in rows if p.channel_id in numbered]


def _thumb(title: str, day: date, found: dict | None = None) -> str:
    """그 프로그램 자체의 공식 영상 ID: 손 목록(vmatch) → 전에 유튜브 공식 채널에서 찾아 둔 것(ytsearch 캐시).
    갈래로만 맞은 '뉴스'·'야구' 영상은 그 프로그램 그림이 아니라 뺌."""
    pick = vmatch.for_title(title, day)
    if pick and pick.how == "program":
        return pick.id
    hit = ytsearch.cached(title, found)
    return hit.id if hit else ""


SETUP_SPAN = 3  # 처음 설정 카드: 그날만으론 영상 있는 프로그램이 모자라 앞뒤 3일 편성표에서도 고름
WARM_PER_CALL = 12  # 영상 없는 후보를 뒤에서 유튜브로 찾아 두는 수 (ZONE_YOUTUBE=api 일 때만 실제로 찾음, 하루 한도는 ytsearch)


def _warm(titles: list[str]) -> None:
    """영상이 없어 빠진 후보를 뒤에서 찾아 캐시에 넣음 → 다음에 열면 그 프로그램 카드도 나옴 (응답은 안 기다림)."""
    if not titles or not ytsearch.env.real("youtube"):
        return

    def run() -> None:
        from . import vidmeta

        for t in titles:
            hit, status = ytsearch.find(t)
            if hit:
                vidmeta.ensure([{"id": hit.id, "title": hit.title, "channel": hit.channel}])
            if status in ("cap", "off", "error"):
                break

    threading.Thread(target=run, daemon=True).start()


# 12/17 사용자: 처음 설정 카드는 5~60대가 잘 아는 프로그램·심사위원이 눌러 볼 만한 것 먼저 (편성 횟수 많은 재방송 '성인가요 콘서트' 등이 앞서던 것).
# 순서는 같은 맞은 정도 안에서만 바꿈 (장르 안 맞는 걸 끌어오지 않음). 이름은 제목 안 띄어 쓴 글자에 들어 있으면 됨
FAMOUS = (
    "전국노래자랑",
    "가요무대",
    "불후의명곡",
    "미스터트롯",
    "미스트롯",
    "사랑의콜센타",
    "한국인의밥상",
    "백반기행",
    "냉장고를부탁해",
    "생생정보",
    "최고의요리비결",
    "걸어서세계속으로",
    "세계테마기행",
    "한국기행",
    "동네한바퀴",
    "나는자연인이다",
    "인간극장",
    "6시내고향",
    "TV동물농장",
    "동물의왕국",
    "전원일기",
    "대장금",
    "허준",
    "야인시대",
    "나혼자산다",
    "놀면뭐하니",
    "유퀴즈온더블럭",
    "세상에이런일이",
    "동치미",
    "이제만나러갑니다",
    "나는SOLO",
    "신랑수업",
    "생로병사의비밀",
    "명의",
    "극한직업",
    "영상앨범산",
    "국악한마당",
)


def _famous(title: str) -> int:
    t = title.replace(" ", "")
    return next((len(FAMOUS) - i for i, w in enumerate(FAMOUS) if w in t), 0)


def _candidates(
    programs: list[Program],
    label: str,
    per: int = SETUP_PER_GENRE,
    need_thumb: bool = False,
    missing: list[str] | None = None,
) -> list[TvSetupProgram]:
    """그 장르의 프로그램: 제목 낱말 > 편성표 장르 > ZONE 주제 순으로 맞는 것 먼저, 같으면 그날 여러 번 하는 것.
    need_thumb = 처음 설정 카드 (12/11 사용자: 장르 공용 그림 말고 그 프로그램 그림) → 공식 영상이 있는 프로그램만."""
    genres, keys, words = SETUP_GENRES[label]
    found: dict[str, list[Any]] = {}  # series_key → [맞은 정도, 횟수, 첫 방송]
    for p in programs:
        if setup_search.is_kids(p.title) or setup_search.NOT_SETUP.search(p.title):
            continue
        if {"뉴스", "시사"} & set(genres_of(p)):
            continue
        t = p.title.replace(" ", "")
        hit = (
            4 * any(w in t for w in words)
            + 2 * bool(set(genres_of(p)) & set(genres))
            + any(in_theme(BY_KEY[k], p) for k in keys)
        )
        if not hit:
            continue
        row = found.setdefault(p.series_key, [0, 0, p])
        row[0] = max(row[0], hit)
        row[1] += 1
    ranked = sorted(
        found.values(), key=lambda r: (-r[0], -bool(_famous(r[2].title)), -r[1], r[2].start, r[2].title)
    )
    found_yt = ytsearch.table()
    out: list[TvSetupProgram] = []
    seen: set[str] = set()  # 같은 프로그램의 시즌·스페셜은 하나만
    for _, _, p in ranked:
        if setup_search.base_title(p.title) in seen:
            continue
        thumb = _thumb(p.title, p.start.date(), found_yt)
        if need_thumb and not thumb:
            if missing is not None:
                missing.append(p.title)
            continue
        seen.add(setup_search.base_title(p.title))
        out.append(
            TvSetupProgram(
                title=p.title,
                series_key=p.series_key,
                channel_id=p.channel_id,
                genres=genres_of(p),
                themes=themes_of(p),
                thumb=thumb,
            )
        )
        if len(out) == per:
            break
    return out


def setup_candidates(session: Session, day: date, per: int = SETUP_PER_GENRE) -> TvSetupResponse:
    programs = [
        p for d in range(-SETUP_SPAN, SETUP_SPAN + 1) for p in _day_programs(session, day + timedelta(days=d))
    ]
    missing: list[str] = []
    genres = [
        TvSetupGenre(
            label=label,
            genres=list(g),
            themes=list(k),
            programs=_candidates(programs, label, per, need_thumb=True, missing=missing),
        )
        for label, (g, k, _) in SETUP_GENRES.items()
    ]
    _warm(list(dict.fromkeys(missing))[:WARM_PER_CALL])
    return TvSetupResponse(date=day.isoformat(), genres=genres)


# ── 하루표 + ZONE ──


@contextmanager
def new_senior(session: Session, senior_id: str, seed: dict[str, list[str]]) -> Iterator[Senior]:
    """처음 설정만 마친 어르신을 세션에만 올린다 (INSERT 없음). 팀 load_inputs 의 session.get 이 이 줄을 찾는다."""
    s = Senior(
        id=senior_id,
        name="처음 설정 어르신",
        age=75,
        wake_time="06:00",
        sleep_time="22:00",
        pref_source="child",
        seed_prefs=seed,
        family_picks=[],
    )
    make_transient_to_detached(s)  # '이미 저장된 줄'로 취급 → 바뀐 게 없어 flush 때 아무것도 안 씀
    session.add(s)
    try:
        yield s
    finally:
        session.expunge(s)
        session.rollback()


def seed_of(session: Session, req: TvPlanRequest, day: date) -> tuple[dict[str, list[str]], list[str]]:
    """처음 설정 → (팀 엔진 첫날 정보 seed_prefs, ZONE 주제 순서)."""
    labels = [g for g in req.genres if g in SETUP_GENRES]
    genres = list(dict.fromkeys(g for label in labels for g in SETUP_GENRES[label][0]))
    themes = list(dict.fromkeys(k for label in labels for k in SETUP_GENRES[label][1]))
    series = list(dict.fromkeys(req.series))
    theme_only = [label for label in labels if not SETUP_GENRES[label][0]]
    if theme_only and not series:
        programs = _day_programs(session, day)
        for label in theme_only:
            series += [p.series_key for p in _candidates(programs, label)[:TOP_FOR_THEME_ONLY]]
    return {"series": list(dict.fromkeys(series)), "cast": [], "genres": genres}, themes


def _item(
    p: Any, number: int | None, kind: str, reason: str, changed: bool = False, row: Any = None
) -> TvItem:
    """p = 방송(Program) 또는 LG 콘텐츠(장르·주제를 읽음). row = 시각·채널이 있는 줄 (하루표 Entry, 없으면 p)."""
    row = row or p
    return TvItem(
        program_id=getattr(row, "program_id", None) or row.id,
        title=row.title,
        series_key=getattr(p, "series_key", "") or "",
        channel_id=getattr(row, "channel_id", "") or "",
        channel_number=number,
        start=row.start,
        end=row.end,
        kind=kind,
        reason=reason,
        genres=genres_of(p),
        themes=themes_of(p),
        changed=changed,
    )


def _slot_item(s: Slot, changed: bool = False) -> TvItem:
    it = _item(s.program, s.cand.channel_number, "pick", s.why, changed)
    return it.model_copy(update={"why": s.why, "why_basis": "zone" if s.why else ""})


def _day_item(e: Any, x: Any) -> TvItem:
    why, basis = senior_why(e)
    it = _item(e.source, x.numbers.get(e.channel_id), e.kind, make_reason(e, x.profile), row=e)
    return it.model_copy(update={"why": why, "why_basis": basis})


def _no_overlap(items: list[TvItem]) -> list[TvItem]:
    """팀 v2 하루표가 같은 시각에 고른 칸(pick)과 '채널 유지'(fill) 칸을 겹쳐 내는 때가 있어(샘플 DB 에서 확인),
    화면에 한 줄로 그리려고 고른 칸을 남기고 겹친 칸을 뺀다. 엔진 결과는 그대로 두고 이 응답에서만.
    같은 채널에서 같은 프로그램이 바로 이어지면(고른 칸 뒤 '채널 유지' 칸 등) 한 칸으로 합친다."""
    out: list[TvItem] = []
    for x in sorted(items, key=lambda i: (i.start, i.kind != "pick", i.end)):
        if out and x.start < out[-1].end:
            continue
        last = out[-1] if out else None
        if (
            last
            and x.title == last.title
            and x.channel_id == last.channel_id
            and x.start - last.end <= MERGE_GAP
        ):
            out[-1] = last.model_copy(update={"end": max(last.end, x.end)})
            continue
        out.append(x)
    return out


SHORT_SLOT = timedelta(minutes=5)  # 이보다 짧은 칸(미니프로그램·예고)은 앞 칸에 붙임
SURPLUS = (
    4  # 고른 주제가 이만큼 넘게 남으면 그 칸 하나는 다른 고른 주제에 내줌 (트로트 10칸·요리 0칸 같은 쏠림)
)
MIN_PER_THEME = (
    3  # 고른 주제마다 남은 하루표에 적어도 이만큼 (12/16 사용자: 2칸은 짜 놓은 편성처럼 안 보임 → 3칸)
)
SPREAD = timedelta(hours=3)  # 같은 주제 칸끼리 이만큼은 떨어지게 (한 시간대에 몰리지 않게)
PICK_LEN = (timedelta(minutes=20), timedelta(minutes=100))
PICK_REASON = "고르신 주제의 방송이에요"
PICK_WHY = "처음에 고르신 주제라 넣었어요"
MEAL_HOURS = {"food": (11, 12, 17, 18, 19)}


def _cut_in(items: list[TvItem], c: TvItem) -> list[TvItem]:
    """c 를 하루표에 끼움: 겹친 칸은 c 앞뒤로 잘라 남기고, 잘린 조각이 너무 짧으면 c 가 덮음."""
    out: list[TvItem] = []
    start, end = c.start, c.end
    for x in items:
        if x.end <= c.start or x.start >= c.end:
            out.append(x)
            continue
        if x.start < c.start:
            if c.start - x.start >= SHORT_SLOT:
                out.append(x.model_copy(update={"end": c.start}))
            else:
                start = min(start, x.start)
        if x.end > c.end:
            if x.end - c.end >= SHORT_SLOT:
                out.append(x.model_copy(update={"start": c.end}))
            else:
                end = max(end, x.end)
    out.append(c.model_copy(update={"start": start, "end": end}))
    return sorted(out, key=lambda i: i.start)


def _free(items: list[TvItem], c: TvItem, chosen: set[str]) -> bool:
    """c 자리에 있던 칸을 빼도 되나: 고른 주제가 아닌 칸이거나, 고른 주제라도 하루에 넉넉히(SURPLUS) 있는 주제만."""
    hit = [x for x in items if x.start < c.end and c.start < x.end]
    count = {k: sum(1 for x in items if k in x.themes) for k in chosen}
    return bool(hit) and all(
        count[k] - sum(1 for x in hit if k in x.themes) >= SURPLUS
        for k in chosen
        if any(k in x.themes for x in hit)
    )


def ensure_themes(
    items: list[TvItem], live: list[TvItem], themes: list[str], at: datetime | None
) -> list[TvItem]:
    """고른 주제가 하루표(지금부터 남은 칸)에 MIN_PER_THEME 칸보다 적으면, 그 주제의 실시간 방송(live)을
    고른 주제가 아닌 칸(또는 넉넉한 주제 칸) 자리에 끼움. 같은 주제 칸끼리 시간이 멀리 떨어지게(SPREAD),
    같으면 식사 때(음식)·이른 시각 순."""
    chosen = set(themes)
    out = list(items)

    def ahead(x: TvItem) -> bool:
        return at is None or x.end > at

    for k in themes:
        need = MIN_PER_THEME - sum(1 for x in out if k in x.themes and ahead(x))
        if need <= 0:
            continue
        pool = [
            c
            for c in live
            if k in c.themes
            and ahead(c)
            and PICK_LEN[0] <= c.end - c.start <= PICK_LEN[1]
            and all(c.title != x.title for x in out)
        ]
        while need > 0:
            ok = [c for c in pool if _free(out, c, chosen)]
            if not ok:
                break
            mine = [x.start for x in out if k in x.themes and ahead(x)]

            def gap(c: TvItem, mine: list[datetime] = mine) -> float:
                return min((abs((c.start - t).total_seconds()) for t in mine), default=86400.0)

            c = min(
                ok,
                key=lambda c: (
                    min(gap(c), SPREAD.total_seconds()) * -1,
                    c.start.hour not in MEAL_HOURS.get(k, range(24)),
                    c.start,
                ),
            )
            out = _cut_in(out, c)
            pool = [x for x in pool if x.title != c.title]
            need -= 1
    return out


def squash_short(items: list[TvItem]) -> list[TvItem]:
    """1~2분 칸(미니프로그램·예고·짧은 끝 조각)은 바로 앞 칸에 붙임 (맨 앞이면 다음 칸에)."""
    out: list[TvItem] = []
    for x in items:
        if out and x.source != "ad" and x.end - x.start < SHORT_SLOT and x.start <= out[-1].end:
            out[-1] = out[-1].model_copy(update={"end": max(out[-1].end, x.end)})
            continue
        out.append(x)
    if len(out) > 1 and out[0].end - out[0].start < SHORT_SLOT and out[1].start <= out[0].end:
        out[1] = out[1].model_copy(update={"start": out[0].start})
        out.pop(0)
    return out


def _zone_items(
    session: Session,
    view: DayView,
    r: Ref,
    at: datetime | None,
    lg_rows: list[LgContent],
    sig: list[Signal] = (),
    changed: set[str] = frozenset(),
    screen: "Screen | None" = None,
) -> list[TvItem]:
    """팀 ZONE 자동 편성 (service.timeline 과 같은 길: 적합한 실시간 → LG채널·유튜브 채우기 → 광고).
    timeline 은 DB 에 저장된 취향 신호만 읽어서, 더하기·넓히기 미리 보기 신호를 넘기려고 같은 순서를 여기서 부름."""
    coop.pause()
    sig = list(sig)
    live = build(view, r.parts, sig, None, fit=True)
    out = []
    aired: set[str] = set()  # 오늘 앞서 나간 영상 (지금 틀 게 없을 때 다시 쓸 수 있음)
    for x in fill.compose(view, r.parts, live, lg_rows, sig, recent_videos(session, view, r, lg_rows)):
        if at is not None and (x.program.end if isinstance(x, Slot) else x.end) <= at:
            if not isinstance(x, Slot) and x.source == "youtube":
                aired.add(x.ref_id)
            continue
        if isinstance(x, Slot):
            out.append(_slot_item(x, x.program.id in changed))
            continue
        z = block_item(x)
        out.append(
            TvItem(
                program_id=z.program_id,
                title=z.title,
                series_key=f"{z.source}:{z.program_id}",
                channel_id=z.channel_id,
                start=z.start,
                end=z.end,
                kind=z.kind,
                reason=z.why or z.reason,
                themes=z.themes,
                source=z.source,
                label=z.label,
                embed_url=z.embed_url,
                watch_url=z.watch_url,
                sample=z.sample,
            )
        )
    if screen is None:
        return out
    # 유튜브 도배 상한을 먼저 지키고(12/11), 그래서 생긴 빈 시간을 LG 채널(먼저)·유튜브로 채움(12/16)
    keys = [t.key for t in r.parts]
    return cap_youtube(
        _fill_gaps(cap_youtube(_zone_play(out, r, at, screen, aired)), keys, at, screen, aired)
    )


def _zone_play(
    out: list[TvItem], r: Ref, at: datetime | None, screen: "Screen", aired: set[str]
) -> list[TvItem]:
    keys = [t.key for t in r.parts]
    out = screen.playable(out, keys, keep_live=True)
    if at is not None and (not out or out[0].start > at + FRONT_GAP):
        # 지금 볼 게 없음 (첫 칸이 한참 뒤 · 오늘 편성이 끝남) → 앞을 영상 칸으로. 안 나간 영상 먼저, 없으면 오늘 나간 영상 다시
        end = out[0].start - timedelta(seconds=config.AD_RESERVE_SEC) if out else at + FRONT_MAX
        taken = {x.program_id for x in out if x.source == "youtube"}
        taken |= {f"yt:{x.video.id}" for x in out if x.video}
        front = screen.fill(at, end, keys, set(), taken, aired, lg_first=True)
        if not front and out and out[0].source != "live":
            # 채울 영상이 더 없음 (영상이 몇 개뿐인 주제) → 뒤에 잡힌 영상·LG 채널 칸을 지금으로 당김 (언제든 틀 수 있는 것만)
            shift = out[0].start - at
            k = next((i for i, x in enumerate(out) if x.source == "live"), len(out))
            out[:k] = [x.model_copy(update={"start": x.start - shift, "end": x.end - shift}) for x in out[:k]]
        out = front + out
    return out


GAP_FILL_MIN = timedelta(minutes=15)  # ZONE 편성 칸 사이가 이보다 비면 LG 채널·유튜브로 채움


def _fill_gaps(
    out: list[TvItem], keys: list[str], at: datetime | None, screen: "Screen", aired: set[str]
) -> list[TvItem]:
    """12/16 사용자: "하루표 칸이 모자라면(여행 1~2칸) 채널플러스(LG 채널)·유튜브로 채우기" →
    ZONE 칸 사이 빈 시간(예: 10:41 다음 칸이 19:00)을 그 ZONE 주제의 LG 채널(먼저)·유튜브 칸으로. 지난 시각은 안 채움."""
    if len(out) < 1:
        return out
    taken = {x.program_id for x in out if x.source in ("youtube", "lgch")}
    taken |= {f"yt:{x.video.id}" for x in out if x.video}
    res: list[TvItem] = []
    for x, nxt in zip(out, [*out[1:], None], strict=True):
        res.append(x)
        if nxt is None:
            continue
        a = max(x.end, at) if at else x.end
        a += timedelta(seconds=config.AD_RESERVE_SEC)
        b = nxt.start - timedelta(seconds=config.AD_RESERVE_SEC)
        if b - a >= GAP_FILL_MIN:
            res += screen.fill(a, b, keys, set(), taken, aired, swapped="빈 시간", lg_first=True, most=12)
    return res


YT_MIN = 2  # 실시간·LG 채널이 거의 없는 주제도 이만큼은 유튜브로 (빈 ZONE 이 되지 않게)


def cap_youtube(items: list[TvItem]) -> list[TvItem]:
    """12/11 오후 사용자: 유튜브 도배 금지. 유튜브 칸 ≤ 실시간·LG 채널 칸의 절반 (= 전체의 1/3), 최소 YT_MIN.
    앞(지금에 가까운) 것부터 남기고, 빠진 자리 옆에 겹친 광고는 하나만."""
    others = sum(x.source in ("live", "lgch") for x in items)
    room = max(YT_MIN, others // 2)
    out: list[TvItem] = []
    for x in items:
        if (
            x.source == "youtube" and not x.swapped
        ):  # 맞는 영상이 없어 바꾼·빈 시간을 채운 칸은 셈에서 뺌 (12/16 사용자: 채우기)
            if room <= 0:
                continue
            room -= 1
        if x.source == "ad" and (not out or out[-1].source == "ad"):
            continue
        out.append(x)
    while out and out[-1].source == "ad":
        out.pop()
    return out


def taste_pick(items: list[TvItem], avoid: str = "") -> TvItem | None:
    """취향 더하기·넓히기 카드에 보일 한 칸: 그 선택으로 바뀐 실시간 칸 → LG 채널 → 실시간. 유튜브는 이유를 말할 수 없어 안 고름."""
    for ok in (
        lambda x: x.changed and x.source == "live",
        lambda x: x.changed and x.source == "lgch",
        lambda x: x.source == "lgch",
        lambda x: x.source == "live",
    ):
        hit = next((x for x in items if ok(x) and x.title != avoid), None)
        if hit:
            return hit
    return None


# ── 칸 제목 = 나오는 영상 (12/11 사용자) ──
# 방송·LG 채널 칸은 ① 같은 프로그램 영상 ② 결이 같은 영상(갈래 이름·손으로 짝 지은 것)이 있을 때만 그대로 두고 그 영상을 붙인다.
# ③ 없으면 그 칸을 유튜브 영상 칸으로 바꾼다 (제목 = 그 영상 제목). 팀 엔진·ZONE API 결과는 그대로이고 이 응답에서만.
SWAP_MIN_MIN = 4  # 이보다 짧은 자리는 안 채움 (목록에서 가장 짧은 영상이 4분쯤)
SWAP_MAX_ITEMS = 4  # 바꾼 자리 하나에 영상 최대 개수
FRONT_GAP = timedelta(minutes=5)  # ZONE 첫 칸이 이보다 뒤에 시작하면 그 앞을 영상으로 채움
FRONT_MAX = timedelta(hours=3)  # 남은 편성이 없을 때 채우는 길이
FACET_ALIAS = {"드라마": "옛드라마", "사극": "옛드라마", "가요": "옛가요"}


# 칸 장르 → 비슷한 주제 영상 목록 (fill.youtube_pool 의 키)
GENRE_THEME = {
    "뉴스": "news", "시사": "news", "경제": "news", "보도": "news", "드라마": "drama", "예능": "variety",
    "오락": "variety", "스포츠": "sports", "건강": "exercise", "운동": "exercise", "요리": "food", "음식": "food",
    "여행": "travel", "기행": "travel", "음악": "memory", "트로트": "memory", "가요": "memory", "동물": "animal",
    "교양": "culture", "다큐": "culture", "어린이": "culture", "영화": "drama",
}  # fmt: skip


# 제목에 나오는 나라·지역 (12/11 사용자: 결만 비슷하면 되지만 '이탈리아 남부' 칸에 '프랑스' 영상처럼 대놓고 다른 곳은 안 됨)
PLACES = re.compile(
    r"이탈리아|프랑스|아일랜드|영국|스페인|포르투갈|독일|스위스|오스트리아|그리스|튀르키예|터키|체코|헝가리|폴란드|러시아|노르웨이|스웨덴|핀란드|덴마크|"
    r"네덜란드|벨기에|크로아티아|아이슬란드|미국|캐나다|멕시코|쿠바|페루|브라질|아르헨티나|칠레|볼리비아|일본|중국|대만|홍콩|몽골|베트남|태국|라오스|"
    r"캄보디아|미얀마|필리핀|인도네시아|말레이시아|싱가포르|인도|네팔|부탄|스리랑카|이란|이집트|모로코|튀니지|케냐|탄자니아|남아공|에티오피아|"
    r"호주|뉴질랜드|하와이|알래스카|두바이|파리|런던|로마|도쿄|오사카|교토|홋카이도|오키나와|베이징|상하이|"
    r"서울|부산|인천|대구|대전|광주|울산|제주|강원|충북|충남|전북|전남|경북|경남|강릉|속초|여수|통영|남해|안동|경주|전주|목포|포항|거제|"
    r"지리산|설악산|한라산|울릉도|독도|섬진강|DMZ|히말라야|알프스|아마존|사하라|시베리아|안데스"
)


# 제목에 나오는 음식 (12/11 사용자: "제목은 피자인데 영상은 짜장면" 같은 것만 아니면 됨)
FOODS = re.compile(
    r"피자|파스타|스테이크|햄버거|짜장면|짬뽕|탕수육|만두|라면|국수|냉면|칼국수|우동|소바|초밥|스시|생선회|김치|된장|청국장|"
    r"비빔밥|불고기|갈비|삼겹살|족발|보쌈|치킨|닭갈비|떡볶이|순대|김밥|빈대떡|잡채|나물|곰탕|설렁탕|해장국|"
    r"감자탕|삼계탕|추어탕|매운탕|육개장|미역국|찌개|전골|게장|전복|대게|꽃게|새우|오징어|문어|낙지|고등어|갈치|조기|"
    r"한우|돼지|오리|빵|케이크|커피|카레|쌀국수|딤섬|훠궈|타코|커리|순두부|두부|젓갈|장어|과메기|홍어|막국수|떡국"
)


def places(title: str) -> set[str]:
    return set(PLACES.findall(title or ""))


def foods(title: str) -> set[str]:
    return set(FOODS.findall(title or ""))


def place_clash(slot: str, video: str) -> bool:
    """칸 제목에 곳·음식이 있는데 영상 제목엔 다른 곳·음식만 나오면 True (대놓고 다른 것)."""
    for got in (places, foods):
        a, b = got(slot), got(video)
        if a and b and not (a & b):
            return True
    return False


# 방송사 (12/16 사용자 PC 실측: 5번 SBS 칸에 MBC 뉴스) — 칸의 방송사와 영상의 방송사가 둘 다 보이는데 다르면 안 틂
BRANDS = (
    ("KBS", re.compile(r"KBS", re.IGNORECASE)),
    ("MBC", re.compile(r"MBC|옛드", re.IGNORECASE)),
    ("SBS", re.compile(r"SBS", re.IGNORECASE)),
    ("EBS", re.compile(r"EBS|골라듄", re.IGNORECASE)),
    ("JTBC", re.compile(r"JTBC", re.IGNORECASE)),
    ("TV조선", re.compile(r"TV\s?조선|TV\s?CHOSUN|TVC\b", re.IGNORECASE)),
    ("MBN", re.compile(r"MBN", re.IGNORECASE)),
    ("채널A", re.compile(r"채널\s?A|Channel\s?A", re.IGNORECASE)),
    ("YTN", re.compile(r"YTN", re.IGNORECASE)),
    ("연합뉴스", re.compile(r"연합뉴스", re.IGNORECASE)),
    ("tvN", re.compile(r"tvN", re.IGNORECASE)),
)


def brands(text: str) -> set[str]:
    return {b for b, rx in BRANDS if rx.search(text or "")}


def brand_clash(slot_channel: str, video_channel: str, video_title: str = "") -> bool:
    """칸 채널이 방송사 채널인데 영상은 다른 방송사 것만 보이면 True."""
    a = brands(slot_channel)
    b = brands(video_channel) or brands(video_title)
    return bool(a and b and not (a & b))


def _hash(t: str) -> int:
    return int(hashlib.sha256(t.encode()).hexdigest()[:8], 16)


# 채널 ▲▼ 칸의 주제를 제목으로 (편성표 장르가 '교양'·'영화' 뿐인 채널이 많음, 12/11 배포 10시 채널 158/214 칸이 주제 없음)
TOPIC_WORDS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("animal", re.compile(r"동물|애니멀|Animal|Cats|야생|DOG|펫|강아지|고양이|까투리|콩순이|톰토미|카비온|만점왕|초등|수능|파닉스")),
    ("news", re.compile(r"뉴스|NEWS|News|마켓|Market|증시|주식|투자|재테크|경제|청문회|위원회|국회|시사|사건|Insight|Source|Show|Selection")),
    ("food", re.compile(r"요리|밥|맛|미식|베이크|Bake|식당|레시피|한 끼|먹")),
    ("travel", re.compile(r"여행|기행|걷다|Exploring|오지|트립|Trip|팔도|마을|On the Way|세계")),
    ("sports", re.compile(r"낚시|피싱|골프|헌터|부대|Sport")),
    ("exercise", re.compile(r"체조|운동|요가|헬스")),
    ("memory", re.compile(r"가요|노래|트롯|트로트|힛|뮤직|음악|콜센터")),
    ("culture", re.compile(r"클래식|국악|아르떼|마티네|체임버|Hall of Fame|Exhibition|MUSEUM|CULTURE|art|바둑|장기|사이언스|숲|환경|AI|교육|상담|공감|행복|시니어|이야기|House|Body")),
)  # fmt: skip
FACET_WORDS = {
    "클래식": re.compile(r"클래식|아르떼|마티네|체임버|Hall of Fame"),
    "국악": re.compile(r"국악"),
    "취미": re.compile(r"바둑|장기|취미"),
    "건강": re.compile(r"건강|행복|시니어"),
}


def topic_keys(x: TvItem) -> list[str]:
    """같은 카테고리 영상을 찾을 주제 순서: 제목 낱말 → 칸 주제 → 장르."""
    keys = [k for k, r in TOPIC_WORDS if r.search(x.title)]
    keys += list(x.themes or [])
    keys += [GENRE_THEME[g] for g in (x.genres or []) if g in GENRE_THEME]
    return list(dict.fromkeys(keys))


class Screen:
    """응답 하나 안에서 칸마다 틀 영상을 정함. 같은 제목은 같은 영상, 다른 제목은 다른 영상."""

    def __init__(self, day: date, themes: list[str]):
        self.day = day
        self.themes = [
            k for k in themes if k in fill.youtube_pool()
        ]  # 바꿀 때 먼저 볼 주제 (그분이 고른 순서)
        self.used: set[str] = set()
        self.by_title: dict[str, vmatch.Pick | None] = {}
        self.turn = 0
        self.found = ytsearch.table()
        self.liked: dict[str, Any] = {}
        self.used_like: set[str] = set()

    def video(self, x: TvItem, listed: set[str] = frozenset()) -> TvVideo | None:
        """listed = 같은 목록에 이미 유튜브 칸으로 있는 영상 (한 목록에 같은 영상을 두 번 틀지 않음)."""
        if x.source in ("youtube", "ad"):
            return None
        if x.source == "lgch" or x.kind == "lg":
            pick = vmatch.for_lg(x.program_id)
        else:
            if x.title not in self.by_title:
                self.by_title[x.title] = vmatch.for_title(
                    x.title, self.day, self.used, x.channel_id
                ) or ytsearch.cached(x.title, self.found)  # 손 목록에 없으면 전에 유튜브에서 찾아 둔 것
            pick = self.by_title[x.title]
            if pick and pick.id in listed:  # 같은 프로그램이 한 목록에 두 번: 다른 회차 (12/20)
                pick = vmatch.for_title(x.title, self.day, self.used, x.channel_id) or pick
        if pick and pick.id not in listed and self.fits(x, pick):
            return TvVideo(id=pick.id, title=pick.title, channel=pick.channel, start=pick.start, how=pick.how)
        # 12/16 사용자 "영상 연결 다 매칭되게": '같은 주제' 아무 영상(how=like)은 안 붙임 — 어린이 만화에 심장병 강의,
        # 금융 뉴스에 바이올린 협주곡이 걸렸음. 맞는 영상이 없으면 None → 하루표·ZONE 은 그 자리를 LG 채널·유튜브 칸으로 바꿈
        return None

    @staticmethod
    def fits(x: TvItem, pick: vmatch.Pick) -> bool:
        """칸과 영상이 정말 같은 것인가: 곳·음식이 대놓고 다르지 않고, 방송사가 다르지 않고,
        사람이 짝 짓지 않은 목록 영상(제목에 프로그램 이름만 든 것)은 공식 방송사 채널 것만 ('무엇이든 물어보세요' 칸에 관광공사 영상)."""
        if place_clash(x.title, pick.title):
            return False
        if pick.how != "stand_in" and brand_clash(x.channel_id, pick.channel, pick.title):
            return False
        k = vmatch.known().get(pick.id)
        if pick.how == "program" and k is not None and not k.curated:
            return ytsearch.official(pick.channel, x.channel_id)
        return True

    def like(self, x: TvItem, listed: set[str] = frozenset()) -> TvVideo | None:
        """같은 프로그램 영상이 없는 칸에 같은 카테고리·같은 주제의 공식 영상 (how=like). 칸(방송 이름·채널)은 그대로, 트는 영상만.
        12/17 사용자(채널 ▲▼): "맞는 영상이 없는 곳은 같은 카테고리·같은 토픽 영상을 찾아 넣어, 사진은 절대 넣지 마".
        주제 = 제목 낱말(경제·어린이·낚시 등) → 칸의 ZONE 주제 → 장르. 그분이 고른 주제로 채우지 않음
        (12/16: 어린이 만화에 심장병 강의, 금융 뉴스에 바이올린이 걸렸던 원인). 같은 제목은 같은 영상."""
        if x.title in self.liked:
            v = self.liked[x.title]
        else:
            pool = fill.youtube_pool()
            keys = [k for k in topic_keys(x) if k in pool] or ["culture"]
            facets = set(x.genres or []) | {f for f, r in FACET_WORDS.items() if r.search(x.title)}
            v = None
            for k in dict.fromkeys(keys):
                cands = [
                    c
                    for c in pool.get(k, ())
                    if c.source == "youtube"
                    and c.embed_url
                    and c.id.removeprefix("yt:") not in listed
                    and not place_clash(x.title, c.title)
                ]
                if not places(x.title):  # 곳이 없는 칸엔 특정 곳 영상보다 곳 없는 영상 먼저
                    cands = [c for c in cands if not places(c.title)] or cands
                if cands:
                    fresh = [c for c in cands if c.id not in self.used_like] or cands
                    best = [c for c in fresh if set(c.facets) & facets] or fresh
                    v = best[_hash(x.title) % len(best)]
                    self.used_like.add(v.id)
                    break
            self.liked[x.title] = v
        if v is None:
            return None
        return TvVideo(id=v.id.removeprefix("yt:"), title=v.title, channel=v.channel, start=0, how="like")

    def fill(
        self,
        start: datetime,
        end: datetime,
        themes: list[str],
        facets: set[str],
        taken: set[str],
        aired: set[str] = frozenset(),
        swapped: str = "",
        lg_first: bool = False,
        most: int = SWAP_MAX_ITEMS,
        reuse: bool = False,
    ) -> list[TvItem]:
        """[start, end) 를 유튜브 영상 칸으로 (들어가는 것 중 긴 것부터, 최대 SWAP_MAX_ITEMS).

        themes = 이 주제 안에서만 (ZONE). 비어 있으면 그분이 고른 주제를 돌아가며 (하루표).
        facets = 원래 칸의 장르·세부 주제 (같은 결을 먼저: 트로트 칸엔 트로트 무대).
        taken = 이 목록에 이미 있는 영상(여기서 늘어남) · aired = 오늘 앞서 나간 영상(안 나간 것 다음에 씀).
        """
        pool = fill.youtube_pool()
        keys = [k for k in themes if k in pool] if themes else self.themes
        if not keys and not themes:
            keys = [t.key for t in THEMES if t.featured and t.key in pool]
        out: list[TvItem] = []
        cursor = start
        # reuse: 주제 영상이 이 목록에서 다 쓰였으면 앞서 쓴 영상을 다시 (그림만 나오는 칸 대신)
        again = False
        while keys and len(out) < most:
            room = (end - cursor).total_seconds() / 60
            if room < SWAP_MIN_MIN:
                break
            turn = 0 if themes else self.turn % len(keys)
            order = keys[turn:] + keys[:turn]
            # LG 채널 샘플은 짝 지은 영상(lg_stand_in)이 있는 것만 (없으면 까만 화면·엉뚱한 영상)
            lg = [
                v
                for v in fill.lg_samples()
                if lg_first and set(v.themes) & set(order) and vmatch.for_lg(v.id) is not None
            ]
            cands = [
                (v, i)
                for i, k in enumerate(order)
                for v in [*(x for x in lg if k in x.themes), *pool.get(k, ())]
                if v.source in ("youtube", "lgch")
                and (v.id not in taken or (again and v.id not in {o.program_id for o in out}))
                and v.minutes <= room
            ]
            if not cands and reuse and not again:
                again = True
                continue
            if not cands:
                break
            v, i = min(
                cands,
                key=lambda c: (
                    c[0].source
                    != "lgch",  # lg_first: LG 채널 먼저 (12/11 오후 사용자: 대표 추천은 실시간·LG 채널)
                    c[0].id in aired,
                    c[0].id
                    not in fill.extra_ids(),  # 12/17 사용자: 새로 더한 요리 예능·반찬 영상을 먼저 (긴 영상 우선이면 영영 안 뽑힘)
                    not (set(c[0].facets) & facets),
                    c[1],
                    -c[0].minutes,
                    c[0].id,
                ),
            )
            taken.add(v.id)
            self.turn += 1
            stop = cursor + timedelta(seconds=round(v.minutes * 60))
            out.append(
                TvItem(
                    program_id=v.id,
                    title=v.title,
                    series_key=f"{v.source}:{v.id}",
                    channel_id=v.channel,
                    start=cursor,
                    end=stop,
                    kind="fill",
                    reason="같은 주제의 영상이에요",
                    themes=[order[i]],
                    source=v.source,
                    label="LG 채널" if v.source == "lgch" else "유튜브",
                    sample=v.sample,
                    embed_url=v.embed_url,
                    watch_url=v.watch_url,
                    swapped=swapped,
                )
            )
            cursor = stop + timedelta(seconds=config.AD_RESERVE_SEC)  # 팀원 ZONE 채우기와 같은 광고 자리
        # LG 채널 칸도 틀 영상을 붙임 (그림만 나오는 칸 없음)
        out = [x.model_copy(update={"video": self.video(x)}) if x.source == "lgch" else x for x in out]
        return [x for x in out if x.source != "lgch" or x.video]

    def playable(self, items: list[TvItem], themes: list[str], keep_live: bool = False) -> list[TvItem]:
        """목록의 칸마다 영상을 붙이고, 맞는 영상이 없는 방송·LG 채널 칸은 그 자리를 유튜브 영상 칸으로 바꿈.
        themes = 바꿀 때 쓸 주제 (ZONE 은 그 ZONE 주제만, 하루표는 비워서 그분이 고른 주제).
        keep_live = ZONE (12/21 사용자 카드 '실시간 이름 + 비슷한 영상 재생'): 실시간 방송 칸은 바꾸지 않고 그대로 두고,
        시연 재생만 같은 주제 영상(how=like)으로. ZONE 이 유튜브 칸만으로 보이지 않게 (하루표는 12/16 규칙 그대로)."""
        taken = {x.program_id for x in items if x.source == "youtube"}
        listed = {x.program_id.removeprefix("yt:") for x in items if x.source == "youtube"}
        # 12/20: 짝 영상부터 전부 붙이고 나서 바꿈. 한 번에 하면 앞에서 바꾼 칸이 뒤 진짜 방송 칸의 짝 영상을 먼저 가져가
        # ('TV 동물농장' 칸이 자기 영상을 뺏겨 LG·유튜브 칸으로 바뀜)
        paired: dict[int, TvVideo] = {}
        for i, x in enumerate(items):
            if x.source in ("youtube", "ad"):
                continue
            v = self.video(x, listed)
            if v:
                listed.add(v.id)
                taken.add(f"yt:{v.id}")
                paired[i] = v
        out: list[TvItem] = []
        for i, x in enumerate(items):
            if x.source in ("youtube", "ad"):
                out.append(x)
                continue
            if i in paired:
                out.append(x.model_copy(update={"video": paired[i]}))
                continue
            # 12/16 사용자: "하루표에 (맞는 영상이) 없으면 채널플러스(LG 채널)나 유튜브로 채우는 식으로" →
            # 그 자리를 LG 채널(먼저)·유튜브 칸으로 (제목 = 나오는 영상이라 어긋날 일 없음). 채울 게 없으면 칸 그대로(그림)
            # (12/11 오후 '셋톱 방송은 그대로'를 대체. 채널 ▲▼ 는 진짜 채널이라 바꾸지 않고 그림만)
            facets = {FACET_ALIAS.get(g, g) for g in (x.genres or [])}
            keys = themes or [
                k for k in x.themes if k in self.themes
            ]  # 하루표: 칸 주제가 그분 취향이면 그것, 아니면 취향 돌아가며
            if keep_live and x.source == "live":
                like = self.fill(x.start, x.end, keys, facets, taken, swapped=x.title) or self.fill(
                    x.start, x.end, keys, facets, taken, swapped=x.title, reuse=True
                )
                g = next((y for y in like if y.source == "youtube" and y.program_id.startswith("yt:")), None)
                if g:
                    vid = g.program_id.removeprefix("yt:")
                    taken.add(g.program_id)
                    listed.add(vid)
                    out.append(
                        x.model_copy(
                            update={"video": TvVideo(id=vid, title=g.title, channel=g.label, how="like")}
                        )
                    )
                    continue
            got = self.fill(x.start, x.end, keys, facets, taken, swapped=x.title, lg_first=True)
            if not got:  # 12/17 사용자: 영상 대신 그림만 나오는 칸 X → 이 주제 영상을 다시 써서라도 채움
                got = self.fill(
                    x.start, x.end, keys, facets, taken, swapped=x.title, lg_first=True, reuse=True
                )
            if got:
                listed |= {g.program_id.removeprefix("yt:") for g in got if g.source == "youtube"}
                listed |= {g.video.id for g in got if g.video}
                out.extend(got)
            elif x.source != "lgch":  # 틀 영상이 없는 LG 채널 샘플 칸은 뺌 (지어낸 칸이라 그림만 남음)
                out.append(x)
        while out and out[0].source == "ad":  # 앞 칸이 빠져 맨 앞에 남은 광고
            out.pop(0)
        while out and out[-1].source == "ad":
            out.pop()
        return out


def _now_index(items: list[TvItem], at: datetime | None) -> int | None:
    if at is None or not items:
        return 0 if items else None
    for i, x in enumerate(items):
        if x.start <= at < x.end or x.start > at:
            return i
    return None


def _zone(
    session: Session,
    view: DayView,
    key: str,
    at: datetime | None,
    lg_rows: list[LgContent],
    screen: "Screen",
    tastes: bool = True,
) -> TvZone:
    t = BY_KEY[key]
    r = Ref(f"theme:{key}", t.name, t.sub, "theme", [t])
    items = _zone_items(session, view, r, at, lg_rows, screen=screen)
    if not items and at is not None:
        at = None  # 채울 영상도 없는 주제 (영상 목록이 없음) → 그날 전체
        items = _zone_items(session, view, r, at, lg_rows, screen=screen)
    out = TvZone(ref=r.ref, key=key, name=t.name, sub=t.sub, items=items)
    out._at = at  # 취향 더하기·넓히기를 나중에 채울 때 같은 시각으로 (응답엔 안 나감)
    if tastes:
        _tastes(session, view, out, lg_rows, screen)
    return out


def _tastes(session: Session, view: DayView, out: TvZone, lg_rows: list[LgContent], screen: "Screen") -> None:
    """ZONE 의 취향 더하기·넓히기 (ZONE 마다 편성을 두 번 더 짜는 일이라 가장 오래 걸림 → lite 는 뺌).
    하루표·ZONE·채널·조합을 다 짠 뒤에 불러서, lite 와 full 의 나머지 칸(영상 고름 포함)이 똑같게."""
    t = BY_KEY[out.key]
    r = Ref(f"theme:{out.key}", t.name, t.sub, "theme", [t])
    at = out._at
    now = build(view, r.parts, (), at, fit=True)
    avoid: set[str] = set()
    for opt in _taste_opts(view, r, build(view, r.parts, fit=True), at):
        sig = [Signal(opt.facet, opt.direction, view.day)]
        after = build(view, r.parts, sig, at, fit=True)
        change, changed = change_of(opt.direction, opt.facet, now, after)
        items = _zone_items(session, view, r, at, lg_rows, sig, changed, screen)
        items = _ensure_new(view, _near_facets(r, opt), items, at, avoid)
        if at is not None and not any(x.changed and x.end > at for x in items):
            items = _encore(
                items, _zone_items(session, view, r, None, lg_rows, sig, changed, screen), at, avoid
            )
        avoid |= {x.title for x in items if x.changed}  # 넓히기 카드가 더하기와 같은 방송을 보이지 않게
        taste = TvTaste(
            direction=opt.direction,
            facet=opt.facet,
            say=opt.say,
            why=change.why,
            items=items,
            pick=taste_pick(items),
        )
        setattr(out, opt.direction, taste)
    d, w = out.deeper, out.wider
    if d and w and d.pick and w.pick and d.pick.title == w.pick.title:
        w.pick = taste_pick(w.items, d.pick.title)  # 두 카드가 같은 방송이면 넓히기는 다른 것 (12/11 사용자)


def _taste_opts(view: DayView, r: Ref, slots: list, at: datetime | None) -> list[ZoneTasteOption]:
    """12/17 사용자: 취향 카드 두 칸은 고르면 바로 트는 방송이라 둘 다 비면 안 됨.
    팀 규칙(options_of)이 그날 방송이 적어 더하기·넓히기를 못 고르면, 앞으로 남은 방송이 있는 세부 주제로 채움
    (더하기 = 이 ZONE 주제 → 넓히기 = 이웃 주제 → 그 밖에 남은 방송이 가장 많은 주제, 뉴스 같은 장르 이름 주제는 뺌)."""
    opts = list(options_of(view, r, slots))
    if at is None:
        return opts
    left: dict[str, list[str]] = {}
    for c in view.cands:
        p = c.program
        if p.start > at and c.channel_number is not None:
            for f in facets_of(p):
                if p.title not in left.setdefault(f, []):
                    left[f].append(p.title)
    have = {o.direction: o.facet for o in opts}
    own = [f for t in r.parts for f in t.facets]
    deeper = have.get("deeper") or next((f for f in own if left.get(f)), None)
    if deeper is None:
        return opts

    def opt(direction: str, facet: str) -> ZoneTasteOption:
        return ZoneTasteOption(
            direction=direction, facet=facet, say=FACETS[facet]["say"], examples=left.get(facet, [])[:3]
        )

    if "deeper" not in have:
        opts.insert(0, opt("deeper", deeper))
    if "wider" not in have:
        near = [f for f in FACETS.get(deeper, {}).get("wider", ()) if f != deeper and left.get(f)]
        rest = sorted(
            (f for f in left if f != deeper and f not in own and f not in GENRE_FACETS and f in FACETS),
            key=lambda f: (-len(left[f]), f),
        )
        w = (near or rest or [None])[0]
        if w:
            opts.append(opt("wider", w))
    return opts


def _encore(items: list[TvItem], whole: list[TvItem], at: datetime, avoid: set[str]) -> list[TvItem]:
    """12/18 사용자: ZONE 편성이 지금 칸에서 끝나 더 넣을 칸이 없으면(밤늦게) 취향 카드가 비어 빈 기능처럼 보임
    → 오늘 앞서 나간 같은 주제 LG 채널·유튜브 영상(다시 틀 수 있는 것)을 마지막 칸 뒤에 새 칸으로 붙임. 실시간 방송은 다시 안 씀."""
    have = {x.title for x in items} | set(avoid)
    old = next((y for y in whole if y.source in ("lgch", "youtube") and y.title not in have), None)
    if old is None:
        return items
    start = max([at, *(x.end for x in items)])
    new = old.model_copy(update={"start": start, "end": start + (old.end - old.start), "changed": True})
    return [*items, new]


TASTE_NEW_MIN = 2  # 취향 더하기·넓히기를 골랐을 때 앞으로 새로 들어오는 최소 칸


def _near_facets(r: Ref, opt: ZoneTasteOption) -> tuple[str, ...]:
    """고른 세부 주제 → 방송이 모자랄 때 차례로 볼 주제. 더하기 = 이 ZONE 의 다른 주제, 넓히기 = 이웃 주제 → ZONE 밖 주제."""
    own = tuple(f for t in r.parts for f in t.facets)
    if opt.direction == "deeper":
        return (opt.facet, *own)
    near = tuple(FACETS.get(opt.facet, {}).get("wider", ()))
    rest = tuple(f for f in FACETS if f not in own and f not in GENRE_FACETS)
    return tuple(f for f in (opt.facet, *near, *rest) if f not in own or f == opt.facet)


def _ensure_new(
    view: DayView,
    facets: tuple[str, ...],
    items: list[TvItem],
    at: datetime | None,
    avoid: set[str] = frozenset(),
) -> list[TvItem]:
    """12/17 사용자: 취향 키우기에서 고르면 '고른 쪽과 관련된 방송'이 편성에 실제로 들어와 보여야 함.
    팀 엔진 신호만으로 앞으로의 칸이 안 바뀌면(이미 그 세부 주제가 1위라 더하기가 그대로인 경우 등),
    그날 남은 방송 중 그 세부 주제(없으면 facets 다음 주제) 방송을 겹치는 칸 대신 넣고 바뀜 표시. 지금 방송 칸은 그대로.
    avoid = 다른 카드(더하기)가 이미 넣은 방송 → 세지도 넣지도 않음."""
    if at is None:
        return items
    fresh = [x for x in items if x.changed and x.end > at and x.title not in avoid]
    have = {x.title for x in items} | set(avoid)
    out = list(items)
    # 12/17 사용자: 고르면 바뀐 방송이 바로 틀어져야 함 → 지금 다른 채널에서 하는 그 주제 방송이 있으면 지금 칸을 그걸로 (채널 전환)
    if not any(x.changed and x.start <= at < x.end for x in out):
        now = next(
            (
                c
                for f in dict.fromkeys(facets)
                for c in view.cands
                if c.program.start <= at < c.program.end
                and c.channel_number is not None
                and c.program.title not in have
                and f in facets_of(c.program)
            ),
            None,
        )
        if now:
            p = now.program
            hit = [
                y for y in out if y.source != "ad" and y.start < p.end and y.end > p.start and not y.changed
            ]
            new = _item(p, now.channel_number, "pick", "", True)
            out = [y for y in out if y not in hit] + [new]
            fresh.append(new)
            have.add(p.title)
    if len(fresh) >= TASTE_NEW_MIN:
        return sorted(out, key=lambda x: x.start)
    for f in dict.fromkeys(facets):
        for c in view.cands:
            if len(fresh) >= TASTE_NEW_MIN:
                break
            p = c.program
            if p.start <= at or p.title in have or c.channel_number is None or f not in facets_of(p):
                continue
            hit = [y for y in out if y.source != "ad" and y.start < p.end and y.end > p.start]
            if any(y.start <= at or (y.changed and y.end > at) for y in hit):
                continue  # 지금 방송·이미 바뀐 칸과 겹치면 건너뜀
            new = _item(p, c.channel_number, "pick", "", True)
            out = [y for y in out if y not in hit] + [new]
            fresh.append(new)
            have.add(p.title)
        if fresh:
            break  # 앞 주제에서 하나라도 찾으면 거기까지 (고른 쪽과 가까운 방송만)
    if not fresh:
        # 12/18 사용자: 밤늦게 남은 실시간 방송이 없으면 카드가 '더 넣을 게 없어요'로 비어 빈 기능처럼 보임
        # → 이 ZONE 편성의 다음 칸(같은 주제 LG 채널·유튜브)을 새 칸으로 올려 카드·편성에 보임 (지금 칸·광고·다른 카드 것 빼고)
        nxt = next(
            (
                y
                for y in sorted(out, key=lambda x: x.start)
                if y.start >= at and y.source != "ad" and y.title not in avoid
            ),
            None,
        )
        if nxt is not None:
            out = [y.model_copy(update={"changed": True}) if y is nxt else y for y in out]
    return sorted(out, key=lambda x: x.start)


def channels_at(session: Session, programs: list[Program], at: datetime | None) -> list[TvChannel]:
    """DB 채널(번호 있는 것)마다 그 시각 방송·다음 방송. 시각이 없으면 그날 첫 방송."""
    by: dict[str, list[Program]] = {}
    for p in programs:
        by.setdefault(p.channel_id, []).append(p)
    out = []
    for c in session.scalars(
        select(Channel).where(Channel.number.is_not(None)).order_by(Channel.number, Channel.id)
    ):
        ps = sorted(by.get(c.id, []), key=lambda p: p.start)
        i = next((k for k, p in enumerate(ps) if at is None or p.end > at), None)
        now = ps[i] if i is not None else None
        nxt = ps[i + 1] if i is not None and i + 1 < len(ps) else None
        out.append(
            TvChannel(
                number=c.number,
                channel_id=c.id,
                name=c.name or c.id,
                now=_item(now, c.number, "live", "") if now else None,
                next=_item(nxt, c.number, "live", "") if nxt else None,
            )
        )
    return out


def _suggest(themes: list[str], zones: list[TvZone]) -> str:
    """09 추천 조합: 고른 주제 중 조합 재료 앞 두 개. 하나면 남은 편성이 가장 많은 기본 ZONE 과. 없으면 추억+여행(시안)."""
    picked = [k for k in themes if k in mix.MIX_KEYS]
    if len(picked) >= 2:
        return mix.mix_key(picked[:2])
    if picked:
        rest = [z for z in zones if z.key != picked[0] and BY_KEY[z.key].featured]
        partner = max(rest, key=lambda z: len(z.items)).key if rest else "travel"
        return mix.mix_key([picked[0], partner])
    return "memory+travel"


# ── 시연용 빨리 감기 (12/10 사용자): 고른 취향 + 방금 본 방송을 씨앗으로 며칠치 가상 시청 기록 ──
# LLM·미리 만든 고정 데이터가 아니라 규칙으로 즉석 생성. 같은 입력이면 같은 기록 (씨앗 고정).
# 그날(시연일) 실제 편성을 하루 전·이틀 전… 으로 옮겨 '그 방송을 그때 봤다'로 만든다 (DB 에 다른 날 편성이 없어도 됨).
# 기록은 메모리에만 두고 팀 load_inputs 와 같은 식(build_profile)으로 취향을 다시 계산 → DB 에 안 씀.
FF_TASTE_PER_DAY = 4  # 고른 취향 방송 (25~55분)
FF_OTHER_PER_DAY = 1  # 다른 장르 맛보기 (8~20분)
# 가상 기록에 안 넣는 학습·외국어 방송 (팀 엔진 KIDS_EDU_WORDS 에 없는 것 보충)
STUDY = re.compile(r"EBSe|EBS ?English|중학|고등|수능|특강|강의|파닉스|영어|회화|일본어|중국어")
# EBS 어린이 만화·인형극 (편성표 장르가 '교양'이라 팀 엔진 낱말 거름을 지나감. 12/11 배포 실측: 번개맨·파이어로보Z·미니특공대).
# 다른 채널의 'VJ특공대' 같은 어른 방송이 걸리지 않게 EBS 채널에서만 봄
KIDS_EBS = re.compile(
    r"특공대|수호대|탐험대|로보|번개맨|공주|티니핑|또봇|캐치|요정|동화|만화|애니|딩동댕|보니하니|뚝딱|꼬마|다이노|코코|모여라|펭수|포텐|만점왕"
)


def _fits(p: Program, seed: dict[str, list[str]], themes: list[str]) -> bool:
    if p.series_key in seed["series"] or set(genres_of(p)) & set(seed["genres"]):
        return True
    return any(in_theme(BY_KEY[k], p) for k in themes if k in BY_KEY)


def _unfit(p: Program, extra: Any = None) -> bool:
    """어린이·학습·외국어·성인 방송 (팀 엔진 판정 + 처음 설정과 같은 어린이 규칙)."""
    return bool(program_kind(p, extra)) or _kids(p)


def _kids(p: Program) -> bool:
    """어린이·학생 방송 (처음 설정 어린이 규칙 + 학습 + EBS 만화)."""
    ebs = (p.channel_id or "").upper().startswith("EBS")
    return (
        setup_search.is_kids(p.title)
        or bool(STUDY.search(p.title))
        or (ebs and bool(KIDS_EBS.search(p.title)))
    )


def fake_history(
    programs: list[Program],
    senior_id: str,
    seed: dict[str, list[str]],
    themes: list[str],
    watched: list[str],
    days: int,
    day: date,
    rnd: random.Random,
    extra: Any = None,
) -> list[WatchLog]:
    wake, sleep = datetime.combine(day, time(6)), datetime.combine(day, time(22))
    # 12/11 사용자: 빨리 감기 뒤 하루표에 TV 유치원·EBSe 초등 같은 어린이·학습·외국어 방송이 '새로' 들어감.
    # 원인 = 가상 기록이 그런 방송을 5분 넘게 '본' 것으로 남겨 팀 엔진의 부적합 거름(unfit_ok)이 풀림 → 가상 기록에서 뺌
    pool = [p for p in programs if wake <= p.start < sleep and p.end > p.start and not _unfit(p, extra)]
    fits = {p.id: _fits(p, seed, themes) for p in pool}
    taste_pool = [p for p in pool if fits[p.id]]
    other = [p for p in pool if not fits[p.id]]
    first: dict[str, Program] = {}
    for p in pool:
        first.setdefault(p.series_key, p)
    logs: list[WatchLog] = []
    for k in range(days, 0, -1):
        taken: list[tuple[Program, float]] = []

        def take(p: Program, lo: float, hi: float, taken=taken) -> None:
            if any(p.start < q.end and q.start < p.end for q, _ in taken):
                return
            mins = (p.end - p.start).total_seconds() / 60
            taken.append((p, round(min(mins, rnd.uniform(lo, hi)), 1)))

        for key in watched:  # 시연 중 직접 튼 방송 = 매일 챙겨 봄
            if key in first:
                take(first[key], 40, 60)
        for key in seed["series"]:  # 처음 설정에서 고른 프로그램 = 사흘 중 이틀꼴
            if key in first and rnd.random() < 0.7:
                take(first[key], 30, 55)
        goal = len(taken) + FF_TASTE_PER_DAY
        for p in rnd.sample(taste_pool, min(len(taste_pool), FF_TASTE_PER_DAY * 3)):
            if len(taken) >= goal:
                break
            take(p, 25, 55)
        for p in rnd.sample(other, min(len(other), FF_OTHER_PER_DAY * 3))[:FF_OTHER_PER_DAY]:
            take(p, 8, 20)
        for p, mins in sorted(taken, key=lambda t: t[0].start):
            logs.append(
                WatchLog(
                    senior_id=senior_id,
                    channel_id=p.channel_id,
                    series_key=p.series_key,
                    genre=p.genre,
                    genres=genres_of(p),
                    cast=list(p.cast or []),
                    started_at=p.start - timedelta(days=k),
                    watched_min=mins,
                    feedback="none",
                    how_started="chosen",
                    cancelled=False,
                )
            )
    return logs


@contextmanager
def loaded(session: Session, viewer: str, req: TvPlanRequest) -> Iterator[SimpleNamespace]:
    """처음 설정 어르신을 세션에만 올리고 팀 엔진 입력을 한 번 읽음 (tv/plan · tv/make · tv/search 가 같이 씀).
    돌려주는 것: x(팀 load_inputs) · view(ZONE 후보) · day · at · seed · themes · history · lg_rows."""
    day = req.date or demo_day(session)
    at = datetime.combine(day, time.fromisoformat(req.clock)) if req.clock else None
    seed, themes = seed_of(session, req, day)
    with new_senior(session, SENIOR_PREFIX + viewer, seed) as senior:
        coop.pause()
        x = polite(load_inputs(session, senior.id, day))
        coop.pause()
        history: list[WatchLog] = []
        if req.days_after:
            key = json.dumps(
                [sorted(req.genres), req.series, req.watched, req.days_after], ensure_ascii=False
            )
            rnd = random.Random(hashlib.sha256(key.encode()).hexdigest())
            history = fake_history(
                x.programs, senior.id, seed, themes, req.watched, req.days_after, day, rnd, x.extra
            )
            # 팀 load_inputs 와 같은 식으로 취향만 다시 (기록을 DB 에 넣지 않고)
            profile = build_profile(history, x.senior, day, x.extra.channels, x.extra.links)
            x = replace(x, logs=history, profile=profile)
        view = view_of(session, x, day)
        lg_rows = list(
            session.scalars(select(LgContent).order_by(LgContent.id))
        )  # service.timeline 과 같은 목록
        yield SimpleNamespace(
            x=x, view=view, day=day, at=at, seed=seed, themes=themes, history=history, lg_rows=lg_rows
        )


def tv_plan(session: Session, viewer: str, req: TvPlanRequest, on_lite=None) -> TvPlanResponse:
    """on_lite: full 을 짤 때 취향 더하기·넓히기(가장 오래 걸림) 전에 lite 답을 먼저 넘겨받을 곳
    (12/15: 처음 고른 조합이 대신 편성으로 11초 머물던 것 → 고른 대로 짠 lite 를 2초 안에 기억해 둠)."""
    with loaded(session, viewer, req) as ctx:
        x, view, day, at = ctx.x, ctx.view, ctx.day, ctx.at
        seed, themes, history, lg_rows = ctx.seed, ctx.themes, ctx.history, ctx.lg_rows
        # 12/11 사용자: 빨리 감기 뒤 어린이·학습 방송이 '새로' 들어감 → 하루표 후보에서만 뺌 (채널 ▲▼ 편성표는 그대로)
        progs = [p for p in x.programs if not _kids(p)]
        coop.pause()
        entries = build_plan(progs, x.lg, x.senior, x.profile, x.rules, day, x.extra)
        coop.pause()
        day_items = [_day_item(e, x) for e in entries]
        day_items = _no_overlap(day_items)
        # 12/16 2차 점검: 음식을 1순위로 골랐는데 하루표에 요리 0칸 / 1~2분 칸(미니프로그램) → 우리 응답에서만 고침 (엔진 그대로)
        live = [
            _item(p, x.numbers.get(p.channel_id), "pick", PICK_REASON).model_copy(
                update={"why": PICK_WHY, "why_basis": "setup"}
            )
            for p in progs
            if set(themes_of(p)) & set(themes)
        ]
        day_items = squash_short(ensure_themes(day_items, live, themes, at))
        order = themes + [t.key for t in THEMES if t.featured and t.key not in themes]
        screen = Screen(day, themes)
        day_items = screen.playable(day_items, [])  # 맞는 영상이 없는 칸은 그분이 고른 주제의 영상 칸으로
        day_items = cap_youtube(
            _fill_gaps(day_items, themes, at, screen, set())
        )  # 12/18: 하루표 중간 15분↑ 빈 시간도 LG 채널·유튜브로 (21분 비던 것)
        shown = list(dict.fromkeys(k for k in req.show if k in BY_KEY))  # 꺼낸 것 맨 앞 (모르는 이름은 버림)
        if history:  # 써 본 뒤엔 ZONE 순서 = 요즘 본 무게 (service.ordered 와 같은 taste.by_theme)
            w = taste.by_theme(view.logs, day)
            order = sorted(order, key=lambda k: (-round(w.get(k, 0.0), 6), order.index(k)))
        order = shown + [k for k in order if k not in shown]
        zones = [_zone(session, view, k, at, lg_rows, screen, tastes=False) for k in order]
        channels = channels_at(session, x.programs, at)
        for c in (
            channels
        ):  # 채널 ▲▼ · 번호로 틀기: 같은 프로그램 영상, 없으면 같은 카테고리·주제 영상 (12/17 사용자: 사진 X)
            c.now = c.now and c.now.model_copy(update={"video": screen.video(c.now) or screen.like(c.now)})
            c.next = c.next and c.next.model_copy(
                update={"video": screen.video(c.next) or screen.like(c.next)}
            )

        def _mixes() -> list:
            mixes = []
            for parts in combinations(mix.MIX_KEYS, 2):
                slots = build(view, mix.themes(tuple(sorted(parts))), (), at) or build(
                    view, mix.themes(parts)
                )
                mixes.append(
                    TvMix(
                        key=mix.mix_key(parts),
                        items=screen.playable([_slot_item(s) for s in slots], list(parts)),
                    )
                )  # 조합 제안은 실시간만 (맞는 영상이 없는 칸은 그 주제 영상 칸으로)
            return mixes

        suggest = _suggest(themes, zones)
        if history:
            got = mix.suggest(view, set(), {}, at)
            suggest = mix.mix_key(got.parts) if got else suggest
        titles = {p.series_key: p.title for p in x.programs}  # 세션을 닫기 전에 (닫으면 다시 읽음)
        # 12/21 레드팀: EC2 에서 고른 대로 짠 첫 편성이 8~19초 → 조합 제안(mixes, 처음 화면에선 안 씀)은 full 에서만 짬
        mixes: list = []
        if not req.lite:
            if on_lite is not None:
                lite_zones = [z.model_copy(deep=True) for z in zones]
                on_lite(
                    _response(
                        True,
                        day,
                        at,
                        seed,
                        order,
                        day_items,
                        lite_zones,
                        mixes,
                        suggest,
                        channels,
                        history,
                        titles,
                    )
                )
            mixes = _mixes()
            for z in zones:
                _tastes(session, view, z, lg_rows, screen)
    return _response(
        req.lite, day, at, seed, order, day_items, zones, mixes, suggest, channels, history, titles
    )


def _response(
    lite, day, at, seed, order, day_items, zones, mixes, suggest, channels, history, titles
) -> TvPlanResponse:
    return TvPlanResponse(
        date=day.isoformat(),
        lite=lite,
        at=at,
        seed=seed,
        themes=order,
        day=day_items,
        now_index=_now_index(day_items, at),
        zones=zones,
        mixes=mixes,
        suggest=suggest,
        channels=channels,
        history=[
            TvLog(
                date=lg.started_at.date().isoformat(),
                title=titles.get(lg.series_key, lg.series_key),
                series_key=lg.series_key,
                minutes=lg.watched_min,
                themes=themes_of(
                    SimpleNamespace(title=titles.get(lg.series_key, ""), genre=lg.genre, genres=lg.genres)
                ),
            )
            for lg in history
        ],
    )


# 12/14 사용자: 첫 진입 기다림은 몇 초 안. 서버가 막 켜졌어도 → 장르 하나짜리 편성을 '대신 편성'으로 바로 주고
# 고른 취향 편성은 뒤에서 짜 바꿔 끼움. 대신 편성은 파일로 남겨 다음에 켤 때 바로 씀 (5분 열쇠와 상관없이 날짜·데이터가 같으면).
WARM_ORDER = [  # 많이 고를 순서 (처음 설정 화면 순 = 앞줄 기본 ZONE 먼저, 실제 고른 횟수 자료는 아직 없음)
    "요리·음식", "여행·기행", "트로트·가요", "옛 드라마·추억", "동물·반려", "자연·풍경", "예능",
    "동네·사람 이야기", "맛집·기행", "전통·민속", "운동·건강", "스포츠", "로맨스·인연", "교양·취미",
]  # fmt: skip
_stand: dict[str, TvPlanResponse] = {}  # "날짜|장르" → 그 장르만 고른 편성 (시각 상관없이 대신 편성으로)
_busy = [0]  # 지금 처리 중인 편성 요청 수 (미리 계산은 이게 0일 때만 → 사람 요청이 먼저)


def _stand_key(day, genres: list[str]) -> str:
    """대신 편성 열쇠: 날짜|장르들(WARM_ORDER 순으로 정렬해 고른 순서와 상관없이 같게)."""
    order = {g: i for i, g in enumerate(WARM_ORDER)}
    return f"{day}|" + "+".join(sorted(set(genres), key=lambda g: (order.get(g, 99), g)))


def _stand_for(day, genres: list[str]) -> TvPlanResponse | None:
    """고른 장르에 가장 가까운 대신 편성: 같은 조합 → 그 안의 두 장르 → 한 장르."""
    gs = list(dict.fromkeys(genres))
    for n in (len(gs), 2, 1):
        if n > len(gs) or n < 1:
            continue
        for sub in combinations(gs, n):
            hit = _stand.get(_stand_key(day, list(sub)))
            if hit is not None:
                return hit
    return None


def _warm_file() -> Path:
    return Path(os.environ.get("ZONE_WARM_FILE") or Path.home() / ".cache" / "telev-zone" / "warm.pkl")


def _warm_sig(session: Session, day: date) -> str:
    """파일을 다시 써도 되는가: DB 주소·시연일·ZONE 코드·영상 목록이 같아야 함."""
    h = hashlib.sha256(f"{session.get_bind().url}|{day}|{SETUP_PER_GENRE}".encode())
    here = Path(__file__).parent
    for f in sorted([*here.glob("*.py"), *here.glob("*.json")]):
        h.update(f.read_bytes())
    return h.hexdigest()


def _warm_load(session: Session, sig: str, day: date) -> bool:
    import pickle

    f = _warm_file()
    try:
        got = pickle.loads(f.read_bytes())
    except (OSError, EOFError, pickle.UnpicklingError, AttributeError, ImportError, TypeError):
        return False
    if got.get("sig") != sig:
        return False
    _stand.update(got.get("stand", {}))
    if got.get("setup") is not None:
        with _memo_lock:
            _memo[_memo_key(session, f"setup|{day}|{SETUP_PER_GENRE}")] = (monotonic(), got["setup"])
    return True


def _warm_save(session: Session, sig: str, day: date) -> None:
    import pickle

    f = _warm_file()
    try:
        f.parent.mkdir(parents=True, exist_ok=True)
        setup = _peek(session, f"setup|{day}|{SETUP_PER_GENRE}")
        tmp = f.with_suffix(".tmp")
        tmp.write_bytes(pickle.dumps({"sig": sig, "stand": dict(_stand), "setup": setup}))
        tmp.replace(f)
    except OSError as e:
        print(f"미리 계산 파일 저장 못 함 ({e})", flush=True)


def warm(open_db=get_session, genres: list[str] | None = None) -> None:
    """서버 켤 때 뒤에서 미리 계산: 파일이 있으면 그걸 먼저 올림(바로 씀) → 처음 설정 후보 → 장르 하나짜리 편성(WARM_ORDER 순).
    사람 요청이 처리 중이면 기다렸다가 계산 (CPU 를 뺏지 않게). 하나 끝날 때마다 파일에 남김."""
    from zoneinfo import ZoneInfo

    t0 = monotonic()
    gen = open_db()
    try:
        session = next(gen)
        day = demo_day(session)
        sig = _warm_sig(session, day)
        if _warm_load(session, sig, day):
            print(f"미리 계산 파일 올림: 대신 편성 {len(_stand)}개 ({monotonic() - t0:.1f}초)", flush=True)
        _memoized(session, f"setup|{day}|{SETUP_PER_GENRE}", lambda: setup_candidates(session, day))
        _warm_save(session, sig, day)
        for g in WARM_ORDER if genres is None else genres:
            while _busy[0]:
                threading.Event().wait(0.2)
            now = datetime.now(ZoneInfo("Asia/Seoul"))
            clock = f"{now.hour:02d}:{now.minute:02d}"
            req = TvPlanRequest(genres=[g], clock=clock, date=day)
            key = f"plan|demo1|{req.model_dump_json(exclude={'clock', 'lite'})}|{_clock_slot(clock)}"
            _stand[_stand_key(day, [g])] = _memoized(session, key, lambda r=req: tv_plan(session, "demo1", r))
            _warm_save(session, sig, day)
            if (
                g == WARM_ORDER[1]
            ):  # 첫 장르들 다음엔 기능 화면(추억·배움·동물·운동) 묶음도 미리 (12/15 사용자: 불러오는 중 없이)
                from . import features

                sid = features.who(session, "demo1")["senior_id"]
                features.warm_features(session, sid, day)
                try:  # 07.1 예시 칸 포지타노 여행 일정 (AI 처음 약 10초 → 미리)
                    trip.plan(trip.TripRequest(place="포지타노", region="이탈리아"))
                except Exception as e:  # noqa: BLE001
                    print(f"여행 일정 미리 실패 ({type(e).__name__})", flush=True)
        from . import vidmeta

        vidmeta.ensure(
            vidmeta.pool_videos()
        )  # 영상 정보 카드가 없는 영상만 뒤에서 (키·유료 스위치 있을 때만)
        trip.ensure_book(
            trip.card_places()
        )  # 여행 사전: 카드에 나온 곳마다 웹 검색 확인 2일 일정 (없는 곳만)
        # 12/15: 장르 두 개 조합도 대신 편성으로 미리 (처음 고른 조합이 10~14초 → 고른 두 장르가 다 들어간 편성이 바로)
        if genres is None:
            for pair in combinations(WARM_ORDER, 2):
                if _stand_key(day, list(pair)) in _stand:
                    continue
                while _busy[0]:
                    threading.Event().wait(0.2)
                now = datetime.now(ZoneInfo("Asia/Seoul"))
                req = TvPlanRequest(genres=list(pair), clock=f"{now.hour:02d}:{now.minute:02d}", date=day)
                _stand[_stand_key(day, list(pair))] = tv_plan(session, "demo1", req)
                _warm_save(session, sig, day)
    finally:
        gen.close()
    print(f"미리 계산 끝: 처음 설정 후보 + 장르 {len(_stand)}개 ({monotonic() - t0:.1f}초)", flush=True)


@asynccontextmanager
async def _lifespan(_app: object) -> AsyncIterator[None]:
    if settings.profile != "test" and "pytest" not in sys.modules and os.environ.get("ZONE_WARM", "1") != "0":

        def run() -> None:
            from . import day as zday

            coop.background()
            done = None
            while True:  # 편성표 날짜가 바뀌면(새 날 수집·자정) 그 날로 다시 미리 계산
                try:
                    gen = get_session()
                    try:
                        now = zday.demo_day(next(gen))
                    finally:
                        gen.close()
                    if now != done:
                        warm()
                        done = now
                except Exception as e:  # noqa: BLE001 — 미리 계산 실패해도 서버는 그대로 (첫 요청이 계산)
                    print(f"미리 계산 실패 ({type(e).__name__}: {e})", flush=True)
                threading.Event().wait(zday.CHECK_SEC)

        def keep_warm() -> None:
            coop.background()
            threading.Event().wait(60)  # 켤 때 대신 편성(warm)이 먼저
            while True:
                try:
                    rewarm_recent()
                    warm_slots()
                except Exception as e:  # noqa: BLE001
                    print(f"최근 취향 다시 짜기 실패 ({type(e).__name__}: {e})", flush=True)
                threading.Event().wait(REWARM_SEC)

        threading.Thread(target=run, daemon=True).start()  # 서버 켜기는 안 기다림
        threading.Thread(target=keep_warm, daemon=True).start()
    yield


router = APIRouter(lifespan=_lifespan)
DB = Annotated[Session, Depends(get_session)]

# 12/14 사용자: 서버를 쓰는 화면은 상용 서비스처럼 기다림이 없어야 함 → 같은 요청은 잠깐 기억해 둔 답을 바로 줌.
# 처음 설정 후보(하루 고정)·하루표(같은 취향·같은 5분)는 저장 없이 계산만 하는 답이라 다시 계산할 필요가 없다. DB 주소도 열쇠에 넣음(시험 DB 끼리 안 섞임)
# 12/21 사용자(부스 13:30~16:20, 심사위원이 아무 조합이나 고름): 칸을 2시간 반으로 넓혀 부스 시간 = 열쇠 두 개(12:30·15:00 칸).
# 배포 뒤 스크립트(scripts/warm_plans.py)로 두 칸 × 조합 105개를 미리 짜 두면 6시간 기억 (30분 칸·1시간이면 부스 중에 계속 식음)
CACHE_SEC = 6 * 3600
SLOT_MIN = 150
MEMO_MAX = 600
_memo: dict[str, tuple[float, Any]] = {}
_memo_lock = threading.Lock()


_inflight: dict[str, threading.Event] = {}


def _memo_key(session: Session, key: str) -> str:
    return f"{session.get_bind().url}|{key}"


def _peek(session: Session, key: str):
    import time as _t

    with _memo_lock:
        hit = _memo.get(_memo_key(session, key))
    return hit[1] if hit and _t.monotonic() - hit[0] < CACHE_SEC else None


def _memoized(session: Session, key: str, make):
    """기억한 답이 있으면 바로. 같은 계산이 이미 돌고 있으면 두 번 하지 않고 그 답을 기다림."""
    import time as _t

    k = _memo_key(session, key)
    while True:
        with _memo_lock:
            hit = _memo.get(k)
            if hit and _t.monotonic() - hit[0] < CACHE_SEC:
                return hit[1]
            running = _inflight.get(k)
            if running is None:
                done = _inflight[k] = threading.Event()
                break
        running.wait(60)
        with _memo_lock:
            if _inflight.get(k) is running:  # 기다려도 안 끝남 → 직접 계산
                done = _inflight[k] = threading.Event()
                break
    try:
        out = make()
        with _memo_lock:
            _memo[k] = (_t.monotonic(), out)
            _trim_memo()
        return out
    finally:
        with _memo_lock:
            if _inflight.get(k) is done:
                del _inflight[k]
        done.set()


def _trim_memo() -> None:
    """기억이 넘치면 오래된 것부터 4분의 1을 버림 (_memo_lock 안에서 부름. 예전엔 통째로 비워 미리 짠 편성까지 날아감)."""
    if len(_memo) > MEMO_MAX:
        for k in sorted(_memo, key=lambda x: _memo[x][0])[: MEMO_MAX // 4]:
            del _memo[k]


def _remember(session: Session, key: str, out) -> None:
    import time as _t

    with _memo_lock:
        _memo[_memo_key(session, key)] = (_t.monotonic(), out)
        _trim_memo()


def _later(session: Session, key: str, make) -> None:
    """응답을 보낸 뒤 뒤에서 계산해 기억해 둠 (자기 세션으로, 요청 세션은 곧 닫힘)."""
    if _peek(session, key) is not None:
        return
    factory = make_session_factory(session.get_bind())

    def run() -> None:
        try:
            with factory() as s:
                _memoized(s, key, lambda: make(s))
        except Exception as e:  # noqa: BLE001 — 뒤 계산 실패는 다음 요청이 다시 계산
            print(f"tv/plan 뒤 계산 실패 ({type(e).__name__}: {e})", flush=True)

    threading.Thread(target=run, daemon=True).start()


def _clock_slot(clock: str | None) -> str:
    """하루표 열쇠의 시각: SLOT_MIN 분 단위, 0시부터 셈 (같은 칸 안이면 같은 편성).
    12/21 레드팀: 5분 열쇠라 미리 짠 편성이 금방 버려져 첫 편성이 8~19초 → 30분으로 넓히고 다음 칸을 미리 짬.
    화면(eng.ts)이 받은 편성의 지금 칸을 TV 시각으로 다시 자르므로 30분 안의 차이는 화면에 안 보임."""
    if not clock:
        now = datetime.now()
        clock = f"{now.hour:02d}:{now.minute:02d}"
    h, m = clock.split(":")
    t = (int(h) * 60 + int(m)) // SLOT_MIN * SLOT_MIN
    return f"{t // 60:02d}:{t % 60:02d}"


@router.get("/{viewer}/tv/setup", response_model=TvSetupResponse, include_in_schema=False)
def get_setup(
    viewer: str,
    session: DB,
    day: Annotated[date | None, Query(alias="date")] = None,
    per: Annotated[int, Query(ge=1, le=SETUP_PER_MAX)] = SETUP_PER_GENRE,
) -> TvSetupResponse:
    d = day or demo_day(session)
    return _memoized(session, f"setup|{d}|{per}", lambda: setup_candidates(session, d, per))


def search_setup(session: Session, q: str, day: date) -> TvSearchResponse:
    words = setup_search.words_of(q)
    labels = {label: g for label, (g, _, _) in SETUP_GENRES.items()}
    found = setup_search.search(setup_search.pool(session, day), words, labels) if words else []
    span = timedelta(days=setup_search.SEARCH_DAYS)
    said = " ".join(words)
    if not words:
        reply = "찾을 프로그램 이름이나 출연자를 말씀해 주세요. 예: “동물농장”, “임영웅 나오는 거”"
    elif found:
        reply = f"‘{said}’ 프로그램을 {len(found)}개 찾았어요. 보신 걸 골라 주세요."
    else:
        reply = f"편성표에서 ‘{said}’ 프로그램을 못 찾았어요. 다른 이름으로 말씀해 보세요."
    return TvSearchResponse(
        query=q,
        words=words,
        date_from=(day - span).isoformat(),
        date_to=(day + span).isoformat(),
        programs=[
            TvSetupProgram(
                title=r.title,
                series_key=r.series_key,
                channel_id=r.channel_id,
                genres=r.genres,
                themes=r.themes,
                why=why,
                thumb=_thumb(r.title, day),
            )
            for r, why in found
        ],
        say=reply,
    )


@router.get("/{viewer}/tv/setup/search", response_model=TvSearchResponse, include_in_schema=False)
def get_setup_search(
    viewer: str,
    session: DB,
    q: Annotated[str, Query(max_length=100)] = "",
    day: Annotated[date | None, Query(alias="date")] = None,
) -> TvSearchResponse:
    return search_setup(session, q, day or demo_day(session))


def _with_summary(r: TvPlanResponse) -> TvPlanResponse:
    """칸마다 영상 정보 카드의 한 줄 소개 (12/15 팀원: 취향 더하기·넓히기 카드에 시간 대신 한 줄 소개).
    기억해 둔 편성에도 새로 만든 카드가 보이게 응답 직전에 붙임 (밀리초)."""
    from . import vidmeta

    def fill(items: list[TvItem]) -> None:
        for x in items:
            vid = (
                x.video.id
                if x.video
                else (re.search(r"embed/([\w-]{11})", x.embed_url or "") or [None, None])[1]
            )
            meta = vidmeta.get(vid) if vid else None
            if meta:
                x.summary = meta.get("summary", "")
                kw = [w for k in ("places", "foods", "animals", "people") for w in meta.get(k) or []]
                x.keywords = list(dict.fromkeys(kw))[:3]

    fill(r.day)
    for z in r.zones:
        fill(z.items)
        for t in (z.deeper, z.wider):
            if t is not None:
                fill(t.items)
    return r


# 12/20 사용자: 한 번 20~30초 걸려 짠 취향 조합은 새로고침하고 다시 골라도 바로 나오게.
# 서버가 기억하는 편성은 5분 단위 시각이 열쇠라 5분이 지나면 같은 취향도 처음부터 다시 짰음 → 최근 고른 취향은 뒤에서 새 시각으로 미리 다시 짜 둠
RECENT_MAX, RECENT_KEEP_SEC, REWARM_SEC = 12, 3 * 3600, 240
_recent: dict[str, tuple[str, TvPlanRequest, float]] = {}


def _seen_plan(viewer: str, req: TvPlanRequest) -> None:
    if not req.genres or req.days_after or req.watched:  # 빈 취향·시연용 빨리 감기는 다시 짜 두지 않음
        return
    base = req.model_copy(update={"clock": None, "lite": False})
    k = f"{viewer}|{base.model_dump_json(exclude={'clock', 'lite'})}"
    with _memo_lock:
        _recent[k] = (viewer, base, monotonic())
        for old in sorted(_recent, key=lambda x: _recent[x][2])[: max(0, len(_recent) - RECENT_MAX)]:
            del _recent[old]


def rewarm_recent(open_db=get_session) -> int:
    """최근 고른 취향 조합을 지금 시각 열쇠로 미리 짜 둠 (사람 요청이 처리 중이면 기다림). 짠 개수를 돌려줌."""
    with _memo_lock:
        todo = [(v, r) for v, r, t in _recent.values() if monotonic() - t < RECENT_KEEP_SEC]
    n = 0
    gen = open_db()
    try:
        session = next(gen)
        for viewer, base in todo:
            while _busy[0]:
                threading.Event().wait(0.2)
            now = datetime.now()
            req = base.model_copy(update={"clock": f"{now.hour:02d}:{now.minute:02d}"})
            key = f"plan|{viewer}|{req.model_dump_json(exclude={'clock', 'lite'})}|{_clock_slot(req.clock)}"
            if _peek(session, key) is not None:
                continue
            lite = req.model_copy(update={"lite": True})
            _memoized(session, "lite" + key, lambda r=lite, v=viewer: tv_plan(session, v, r))
            _memoized(session, key, lambda r=req, v=viewer: tv_plan(session, v, r))
            n += 1
    finally:
        gen.close()
    return n


def _slot_clocks(now: datetime | None = None) -> list[str]:
    """미리 짤 시각: 지금 30분 칸, 그리고 칸의 절반이 지났으면 다음 칸 (사람이 다음 칸에 오기 전에 다 짜 둠)."""
    now = now or datetime.now()
    mins = now.hour * 60 + now.minute
    start = now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(
        minutes=mins // SLOT_MIN * SLOT_MIN
    )
    out = [start]
    if mins % SLOT_MIN >= SLOT_MIN // 2:
        out.append(start + timedelta(minutes=SLOT_MIN))
    return [f"{t.hour:02d}:{t.minute:02d}" for t in out if t.date() == now.date()]


def warm_slots(open_db=get_session, viewer: str = "demo1", genres: list[str] | None = None) -> int:
    """12/21 레드팀(부스 기다림 0): 장르 하나짜리 고른 편성을 지금·다음 30분 칸 열쇠로 미리 짜 둠.
    사람 요청이 처리 중이면 기다림. 짠 개수를 돌려줌."""
    n = 0
    gen = open_db()
    try:
        session = next(gen)
        day = demo_day(session)
        for clock in _slot_clocks():
            for g in genres or WARM_ORDER:
                while _busy[0]:
                    threading.Event().wait(0.2)
                req = TvPlanRequest(genres=[g], clock=clock, date=day)
                key = f"plan|{viewer}|{req.model_dump_json(exclude={'clock', 'lite'})}|{_clock_slot(clock)}"
                if _peek(session, key) is not None:
                    continue
                _memoized(
                    session,
                    key,
                    lambda r=req, k=key: tv_plan(
                        session, viewer, r, on_lite=lambda x: _remember(session, "lite" + k, x)
                    ),
                )
                n += 1
    finally:
        gen.close()
    return n


@router.post("/{viewer}/tv/plan", response_model=TvPlanResponse, include_in_schema=False)
def post_plan(viewer: str, req: TvPlanRequest, session: DB) -> TvPlanResponse:
    bad = [g for g in req.genres if g not in SETUP_GENRES]
    if bad:
        raise HTTPException(422, f"모르는 장르예요: {', '.join(bad)}")
    # 12/21: 누른 순서가 달라도 같은 취향이면 같은 열쇠 (미리 짜 둔 편성을 그대로 씀, scripts/warm_plans.py)
    order = list(SETUP_GENRES)
    req = req.model_copy(update={"genres": sorted(dict.fromkeys(req.genres), key=order.index)})
    if (
        req.date is None
    ):  # 날짜를 안 주면 편성표에 들어온 최근 날 (오늘, 없으면 그 전날). 날짜가 열쇠에 들어가 날이 바뀌면 새로 짬
        req = req.model_copy(update={"date": demo_day(session)})
    key = f"plan|{viewer}|{req.model_dump_json(exclude={'clock', 'lite'})}|{_clock_slot(req.clock)}"
    _seen_plan(viewer, req)
    with _memo_lock:
        _busy[0] += 1
    try:
        return _with_summary(_plan(viewer, req, session, key))
    finally:
        with _memo_lock:
            _busy[0] -= 1


def _plan(viewer: str, req: TvPlanRequest, session: Session, key: str) -> TvPlanResponse:
    if not req.lite:
        return _memoized(session, key, lambda: tv_plan(session, viewer, req))
    full = _peek(session, key)
    if full is not None:  # 다 짠 답이 이미 있으면 그걸
        return full
    whole = req.model_copy(update={"lite": False})
    if _peek(session, "lite" + key) is None:
        stand = _stand_for(req.date, req.genres)
        if (
            stand is not None
        ):  # 아직 안 짠 취향 → 고른 장르 하나짜리 편성을 바로 주고, 고른 대로 짠 편성은 뒤에서 (화면이 lite 를 다시 불러 바꿈)
            _later(
                session,
                key,
                lambda s: tv_plan(s, viewer, whole, on_lite=lambda r: _remember(s, "lite" + key, r)),
            )
            return stand.model_copy(update={"lite": True, "stand_in": True})
    out = _memoized(session, "lite" + key, lambda: tv_plan(session, viewer, req))
    _later(session, key, lambda s: tv_plan(s, viewer, whole))
    return out


@router.get("/{viewer}/tv/vidmeta", include_in_schema=False)
def vidmeta_status(viewer: str) -> dict:
    """영상 정보 카드 현황: 영상 수·카드 있음·비어 있음·웹으로 채움·뒤에서 만드는 상태 (12/15)."""
    from . import vidmeta

    pool = vidmeta.pool_videos()
    cards = [vidmeta.get(v["id"]) for v in pool]
    have = [c for c in cards if c]
    return {
        "videos": len(pool),
        "cards": len(have),
        "missing": len(pool) - len(have),
        "empty": sum(1 for c in have if vidmeta.empty(c)),
        "with_summary": sum(1 for c in have if c.get("summary")),
        "from": {
            k: sum(1 for c in have if c.get("from") == k) for k in ("title", "title+description", "web")
        },
        "status": vidmeta.STATUS,
        "can_make": vidmeta.can_make(),
    }


@router.get("/{viewer}/tv/vidmeta/cards", include_in_schema=False)
def vidmeta_cards(viewer: str) -> dict:
    """저장소에 커밋할 카드 전부 (video_meta.json 모양)."""
    from . import vidmeta

    out = {v["id"]: c for v in vidmeta.pool_videos() if (c := vidmeta.get(v["id"]))}
    return {
        "_설명": "영상 정보 카드 (vidmeta.py). 제목·설명·태그(없으면 웹 검색 출처 글)에 쓰인 것만.",
        "videos": dict(sorted(out.items())),
    }


@router.get("/{viewer}/tv/tripbook", include_in_schema=False)
def tripbook_status(viewer: str) -> dict:
    """여행 사전 현황 (12/15): 카드 속 곳 수·사전에 있는 수·뒤에서 만드는 상태."""
    places = trip.card_places()
    return {
        "places": len(places),
        "in_book": sum(1 for p in places if trip.book_get(p)),
        "book_total": len(trip.dump()["places"]),
        "status": trip.STATUS,
    }


@router.get("/{viewer}/tv/tripbook/dump", include_in_schema=False)
def tripbook_dump(viewer: str) -> dict:
    """저장소에 커밋할 여행 사전 (trip_book.json 모양)."""
    return trip.dump()


class TvFindResponse(BaseModel):
    title: str
    status: str = Field(description="cached · found · none · off(찾기 꺼짐) · cap(오늘 한도) · error")
    video: TvVideo | None = None


@router.get("/{viewer}/tv/find", response_model=TvFindResponse, include_in_schema=False)
def get_find(
    viewer: str,
    title: Annotated[str, Query(min_length=1, max_length=120)],
    channel: Annotated[str, Query(max_length=40)] = "",
) -> TvFindResponse:
    """틀 영상이 없는 칸을 틀었을 때 화면이 부름: 그 프로그램 영상을 유튜브 공식 채널에서 찾아 봄 (ytsearch.py).
    못 찾으면 video 없음 → 화면은 방송 이름·그림 그대로 (다른 영상으로 메우지 않음)."""
    pick, status = ytsearch.find(title, own=channel)
    if pick and brand_clash(channel, pick.channel, pick.title):  # 12/16: SBS 칸에 MBC 영상 금지
        pick, status = None, "none"
    video = pick and TvVideo(
        id=pick.id, title=pick.title, channel=pick.channel, start=pick.start, how=pick.how
    )
    return TvFindResponse(title=title, status=status, video=video)
