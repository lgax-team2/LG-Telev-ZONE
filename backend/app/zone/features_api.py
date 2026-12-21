"""ZONE 기능 API (/api/zones/{senior_id}/features/…). 경로를 3칸 이상으로 둬서 /api/zones/{senior_id}/{ref} 와 안 겹침.

GET      …/features/who                         화면이 쓸 어르신 id (없는 id 면 DB 첫 어르신 — 시연 화면 demo1)
GET·PUT  …/features/prefs                       응원 팀·좋아하는 가수·식구 수
GET      …/features/where?program_id= | ?title=&theme=   여행 '여기 어디야' · 요리 '방송 음식' (회차 정보, 없으면 "방송 정보에 없어요")
GET      …/features/point?program_id=&title=&video=&theme=   My Point 한 장: 회차 정보 → 제목에 나온 곳·음식(pointbook) → 시연 샘플 (12/11)
GET      …/features/ask?q=&program_id= | ?q=&title=&theme=   화면 속 질문 (누구·노래·동물·줄거리·언제·채널·음식·장소, ask.py)
POST     …/features/look {q, image | video_id·t·duration, program_id | title}   화면을 보고 답하기 (scene.py)
POST     …/features/dex {image}   동식물 도감 사진 판별 (dex.py, 못 하면 unknown → 화면이 정답 순서로)
GET      …/features/culture-note?program_id=   배움 문화 탐방 노트 (방송 속 유적·전시)
GET·POST …/features/places · DELETE …/features/places/{id}   가고 싶은 곳 지도 (+ 내 폰으로 보내기 본문)
GET      …/features/outing?region=              나들이 계획 (담아 둔 곳 → 지역으로 묶어 가까운 순서, 하루 3곳)
POST     …/features/recipe                     인원수별 레시피 '일반 요리법' + 장보기 목록
POST     …/features/hobby                      취미 가이드
GET      …/features/favorites?date=&at=        추억 최애 모음 (기록 없으면 오늘 남은 추억 방송)
GET      …/features/concerts?date=&days=       좋아하는 가수 공연 일정·예매처 (KOPIS)
GET      …/features/fan-calendar?date=&days=&at=  경기 방송만('[팀:팀]')·응원 팀·시작 알림
GET      …/features/exercise?date=&at=         오늘 남은 운동 방송 + 따라 본 기록
GET      …/features/animals?date=&at=          동물: 오늘 남은 동물 방송을 제목의 동물로 묶어 보기 (12/10)
"""

import logging
import os
import re
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from ..api.schedules import get_session
from ..engine.service import SeniorNotFound
from . import coop, dex, pointbook, trip
from . import features as f
from . import reply_book as book
from .contracts import (
    AnimalsResponse,
    ConcertsResponse,
    ExerciseResponse,
    FanCalendarResponse,
    FavoritesResponse,
    FeatureAnswer,
    FeatureEpisode,
    FeaturePrefs,
    FeatureWho,
    HobbyGuide,
    HobbyRequest,
    LookRequest,
    OutingResponse,
    PlaceSaveRequest,
    PlacesResponse,
    RecipeRequest,
    RecipeResponse,
    SavedPlace,
)
from .day import demo_day

log = logging.getLogger(__name__)
router = APIRouter(
    prefix="/{senior_id}/features", tags=["zone-features"], dependencies=[Depends(coop.human)]
)  # 12/21: 처리 중엔 뒤 편성 계산이 쉼
DB = Annotated[Session, Depends(get_session)]
Day = Annotated[date | None, Query(alias="date")]


# 12/18 사용자: My Point 는 매우 빨라야 함. 장부에 없는 칸은 AI 가 5~45초 걸리므로, 이 시간 안에 못 끝나면
# "찾는 중" 으로 먼저 답하고 찾기는 뒤에서 끝내 장부에 적음 (다음 질문부터 즉시). 지어낸 답은 하지 않음.
BUDGET_S = float(os.environ.get("ZONE_REPLY_BUDGET_S", "2.0"))
_POOL = ThreadPoolExecutor(8, thread_name_prefix="zone-reply")
_inflight: dict[str, Future] = {}
_inflight_lock = threading.Lock()


def _guarded(request: Request, bk: str | None, make, fallback):
    """make(session) 를 새 세션으로 뒤에서 돌리고 BUDGET_S 안에 끝나면 그 답, 아니면 fallback() 답."""
    app = request.app

    def job():
        gen = app.dependency_overrides.get(get_session, get_session)()
        s = next(gen)
        try:
            out = make(s)
            book.put(bk, out.model_dump(mode="json"))
            return out
        finally:
            gen.close()

    with _inflight_lock:
        fut = _inflight.get(bk) if bk else None
        if fut is None or fut.done():
            fut = _POOL.submit(job)
            if bk:
                _inflight[bk] = fut
                fut.add_done_callback(lambda _f, k=bk: _inflight.pop(k, None))
    try:
        return fut.result(timeout=BUDGET_S)
    except FutureTimeout:
        return fallback()


def _run(fn, *args):
    try:
        return fn(*args)
    except SeniorNotFound:
        raise HTTPException(404, "없는 어르신이에요") from None
    except f.ProgramNotFound as e:
        raise HTTPException(404, f"없는 방송·장소예요: {e}") from None
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@router.get("/prefs", response_model=FeaturePrefs)
def get_prefs(senior_id: str, session: DB) -> FeaturePrefs:
    return _run(f.get_prefs, session, senior_id)


@router.put("/prefs", response_model=FeaturePrefs)
def put_prefs(senior_id: str, req: FeaturePrefs, session: DB) -> FeaturePrefs:
    return _run(f.put_prefs, session, senior_id, req)


@router.get("/who", response_model=FeatureWho)
def who(senior_id: str, session: DB) -> FeatureWho:
    return FeatureWho(**_run(f.who, session, senior_id))


Title = Annotated[str | None, Query(description="편성표 id 대신 방송 이름 (확인 화면 예시 방송)")]
Theme = Annotated[
    str, Query(description="이름으로 부를 때 주제 food·travel·culture (편성표에 없을 때 장르로 씀)")
]


def _episode(session, senior_id, program_id, title, theme, day, kinds=None):
    if program_id:
        return _run(f.episode_of, session, senior_id, program_id, kinds)
    if not title:
        raise HTTPException(422, "program_id 나 title 중 하나는 있어야 해요")
    return _run(f.episode_by_title, session, senior_id, title, theme, day or demo_day(session), kinds)


@router.get("/where", response_model=FeatureEpisode)
def where(
    senior_id: str,
    session: DB,
    request: Request,
    program_id: str | None = None,
    title: Title = None,
    theme: Theme = "",
    day: Day = None,
) -> FeatureEpisode:
    # video_id = 그 칸 영상 id (선택). 공용 API 약속(contracts/openapi)은 안 바꾸려고 이름 붙은 칸 대신 그대로 읽음
    video_id = (request.query_params.get("video_id") or "")[:40]
    _run(f._senior, session, senior_id)  # 없는 어르신이면 장부보다 먼저 404
    bk = book.key_where(title, video_id, theme, program_id)
    if (hit := book.get(bk)) is not None:  # 12/18 장부: 이미 찾은 답은 바로
        return FeatureEpisode(**hit)
    # 12/17 레드팀: 회차 정보를 처음 찾는 방송은 1분 넘게 걸려 레시피가 멈춤 → 그 칸 영상 설명에 나온 음식이 있으면 바로
    if theme == "food" and video_id:
        hit = f.video_dishes(video_id, title or "")
        if hit is not None:
            return hit
    return _guarded(
        request,
        bk,
        lambda s: _episode(s, senior_id, program_id, title, theme, day),
        lambda: FeatureEpisode(
            program_id=program_id or "",
            title=title or "",
            air_date="",
            status="none",
            say=_busy_say(title),
        ),
    )


def _busy_say(title: str | None) -> str:
    """서버가 바빠 예산 안에 못 찾음 → '잠시 뒤에' 대신 아는 것(지금 방송 제목)이라도 (12/21 사용자: 심사위원이 아무 방송에서나 물음)"""
    t = re.sub(r"^(\[[^\]]*\]\s*)+", "", title or "").strip()
    if not t:
        return "그건 지금 바로 찾지 못했어요. 한 번 더 물어봐 주시면 다시 찾아볼게요."
    return f"지금 보시는 건 ‘{t}’{f._ida(t)}. 그건 지금 바로 찾지 못했어요."


@router.get("/point", response_model=FeatureEpisode)
def point(
    senior_id: str,
    session: DB,
    request: Request,
    program_id: str | None = None,
    title: Annotated[str, Query(max_length=300, description="칸 제목 (편성표 밖 칸이면 이것만)")] = "",
    video: Annotated[str, Query(max_length=300, description="지금 나오는 영상 제목 (있으면 먼저 봄)")] = "",
    theme: Theme = "",
) -> FeatureEpisode:
    """My Point 한 장: 회차 정보 → 제목에 나온 곳·음식 → 표시 붙은 시연 샘플 순. 저장 안 함."""
    if not (program_id or title or video):
        raise HTTPException(422, "program_id·title·video 중 하나는 있어야 해요")
    _run(f._senior, session, senior_id)
    bk = book.key_point(title, video, theme, program_id)
    if (hit := book.get(bk)) is not None:  # 12/18 장부
        return FeatureEpisode(**hit)
    return _guarded(
        request,
        bk,
        lambda s: _run(f.point, s, senior_id, program_id, title, video, theme),
        lambda: FeatureEpisode(
            program_id=program_id or "",
            title=title or video[:40],
            air_date="",
            status="none",
            say=_busy_say(title),
        ),
    )


@router.get("/ask", response_model=FeatureAnswer)
def ask(
    senior_id: str,
    session: DB,
    request: Request,
    q: Annotated[
        str, Query(min_length=1, max_length=200, description="어르신이 한 질문 (받아쓴 글자 그대로)")
    ],
    program_id: str | None = None,
    title: Title = None,
    theme: Theme = "",
    day: Day = None,
) -> FeatureAnswer:
    """화면 속 질문 하나 (누구·노래·동물·줄거리·언제·채널·음식·장소). 편성표 사실 → 회차 정보 → 회차 웹 검색 순, 못 찾으면 그렇다고 답함."""
    from . import ask as ask_mod

    _run(f._senior, session, senior_id)
    bk = book.key_ask(title, ask_mod.kind_of(q), theme, program_id)
    if (
        hit := book.get(bk)
    ) is not None:  # 12/18 장부: 같은 방송·같은 종류 질문은 바로 (들은 말만 바꿔 돌려줌)
        return FeatureAnswer(**{**hit, "question": q})
    if not program_id and not title:
        raise HTTPException(422, "program_id 나 title 중 하나는 있어야 해요")
    kind = ask_mod.kind_of(q)

    def make(s):
        if program_id:
            return _run(f.ask_of, s, senior_id, program_id, q)
        return _run(f.ask_by_title, s, senior_id, title, theme, day or demo_day(s), q)

    return _guarded(
        request,
        bk or f"ask-live|{program_id or title}|{ask_mod.compact(q)}",
        make,
        lambda: FeatureAnswer(
            program_id=program_id or "",
            title=title or "",
            air_date="",
            question=q,
            kind=kind,
            status="none",
            say=_busy_say(title),
        ),
    )


@router.post("/look", response_model=FeatureAnswer)
def look(senior_id: str, req: LookRequest, session: DB, day: Day = None) -> FeatureAnswer:
    """화면 보고 답하기: 지금 화면 한 장(image) 또는 유튜브 영상 장면(video_id·t)을 이미지 AI 가 보고 답함.
    언제·채널 질문, 화면 없음, 보고도 모름 → /ask 와 같은 답 (scene.py)."""
    return _run(f.look, session, senior_id, req, day or demo_day(session))


@router.post("/dex", response_model=dex.DexResult)
def dex_identify(senior_id: str, req: dex.DexRequest) -> dex.DexResult:
    """동식물 도감: 폰 사진 → 도감 칸(match)·새 종(new)·동물·꽃 아님(none). 못 하면 unknown (화면이 정답 순서로)."""
    return dex.identify(req)


@router.get("/culture-note", response_model=FeatureEpisode)
def culture_note(
    senior_id: str,
    session: DB,
    program_id: str | None = None,
    title: Title = None,
    theme: Theme = "culture",
    day: Day = None,
) -> FeatureEpisode:
    return _episode(session, senior_id, program_id, title, theme, day, f.CULTURE_KINDS)


@router.get("/places", response_model=PlacesResponse)
def places(senior_id: str, session: DB) -> PlacesResponse:
    return _run(f.places, session, senior_id)


@router.get("/outing", response_model=OutingResponse)
def outing(senior_id: str, session: DB, region: Annotated[str | None, Query()] = None) -> OutingResponse:
    """나들이 계획: 담아 둔 곳을 한 지역으로 묶어 가까운 순서로 3곳까지 (AI 안 씀, 여는 시간은 만들지 않음)."""
    return _run(f.outing, session, senior_id, region)


@router.post("/places", response_model=SavedPlace, status_code=201)
def save_place(senior_id: str, req: PlaceSaveRequest, session: DB, bg: BackgroundTasks) -> SavedPlace:
    saved = _run(f.save_place, session, senior_id, req)
    # 저장하는 순간 그곳 2일 일정을 뒤에서 미리 짜 둠 → 계획 누르면 바로 (어느 곳이든 같은 규칙)
    bg.add_task(_trip_warm, saved.name, saved.region)
    return saved


def _trip_warm(place: str, region: str) -> None:
    try:
        trip.plan(trip.TripRequest(place=place, region=region))
    except Exception:  # 미리 짜기 실패는 계획 누를 때 다시
        log.debug("trip warm 실패: %s", place, exc_info=True)


@router.delete("/places/{place_id}", status_code=204)
def delete_place(senior_id: str, place_id: int, session: DB) -> Response:
    _run(f.delete_place, session, senior_id, place_id)
    return Response(status_code=204)


@router.post("/recipe", response_model=RecipeResponse)
def recipe(senior_id: str, req: RecipeRequest, session: DB) -> RecipeResponse:
    return _run(f.recipe, session, senior_id, req)


@router.post("/trip", response_model=trip.TripResponse, include_in_schema=False)
def trip_plan(senior_id: str, req: trip.TripRequest) -> trip.TripResponse:
    """여행 계획 2일 (DAY 1·2, 하루 3칸). AI 가 꺼져 있거나 실패해도 같은 모양 기본 일정으로 채움."""
    try:
        out = trip.plan(req)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    image, credit = pointbook.place_photo(req.place, req.region)
    return out.model_copy(update={"image": image, "image_credit": credit})


@router.post("/hobby", response_model=HobbyGuide)
def hobby(senior_id: str, req: HobbyRequest, session: DB) -> HobbyGuide:
    return _run(f.hobby, session, senior_id, req.topic, req.video_id)


@router.get("/favorites", response_model=FavoritesResponse)
def favorites(senior_id: str, session: DB, day: Day = None, at: datetime | None = None) -> FavoritesResponse:
    return _run(f.favorites, session, senior_id, day or (at.date() if at else demo_day(session)), at)


@router.get("/concerts", response_model=ConcertsResponse)
def concerts(
    senior_id: str, session: DB, day: Day = None, days: Annotated[int, Query(ge=1, le=31)] = 31
) -> ConcertsResponse:
    return _run(f.concerts, session, senior_id, day or f.concert_today(), days)


@router.get("/fan-calendar", response_model=FanCalendarResponse)
def fan_calendar(
    senior_id: str,
    session: DB,
    day: Day = None,
    days: Annotated[int, Query(ge=1, le=14)] = 7,
    at: datetime | None = None,
) -> FanCalendarResponse:
    """경기 방송만(제목 앞 '[팀:팀]'), at 뒤 것만."""
    return _run(f.fan_calendar, session, senior_id, day or (at.date() if at else demo_day(session)), days, at)


@router.get("/animals", response_model=AnimalsResponse)
def animals(senior_id: str, session: DB, day: Day = None, at: datetime | None = None) -> AnimalsResponse:
    """동물 ZONE: 오늘 남은 동물 방송을 제목에 적힌 동물로 묶어 보기 (편성표 사실만)."""
    return _run(f.animals, session, senior_id, day or (at.date() if at else demo_day(session)), at)


@router.get("/exercise", response_model=ExerciseResponse)
def exercise(senior_id: str, session: DB, day: Day = None, at: datetime | None = None) -> ExerciseResponse:
    return _run(f.exercise, session, senior_id, day or (at.date() if at else demo_day(session)), at)
