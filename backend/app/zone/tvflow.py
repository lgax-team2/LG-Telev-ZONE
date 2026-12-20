"""TV 화면(frontend/src/tv · 옛 frontend/legacy/zone-flow) 전용, 피그마 새 화면의 동작 (12/10 밤). tv/plan 과 같은 어르신·같은 읽기 한 번.

POST /api/zones/{viewer}/tv/make    {text, genres, series, clock, …}  말로 새 ZONE 만들기 (피그마 04.1~04.4)
                                    → 알아들은 주제 · 이름·소개(copy.json) · 그날 편성(실시간 → LG채널·유튜브 채우기)
POST /api/zones/{viewer}/tv/search  {q, genres, series, clock, …}     홈 검색 (피그마 '상단바 → 검색(음성)')
                                    → 오늘 편성표에서 제목·출연자에 그 말이 든 방송 (지금 하는 것 먼저) + 맞는 ZONE 주제

지어내지 않음: 방송은 그날 편성표·채우기 목록에 있는 것만, 이름은 copy.json. AI 는 '주제 고르기'에만 (wish.py).
DB 에 아무것도 안 씀 (tv/plan 과 같음). API 약속(openapi) 밖 (include_in_schema=False).
"""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..api.schedules import get_session
from ..settings import settings
from . import mix, topicfind, wish
from .service import Ref
from .themes import BY_KEY
from .tvplan import Screen, TvItem, TvPlanRequest, _item, _zone_items, loaded
from .voice import compact

PREVIEW = 3  # 미리보기에 보여 줄 방송 수 (피그마 04.3)
SEARCH_MAX = 6


class TvMakeRequest(TvPlanRequest):
    text: str = Field(min_length=1, max_length=200, description="어르신이 한 말 (STT 결과 그대로)")


class TvMakeResponse(BaseModel):
    heard: str
    ok: bool = Field(description="false = 주제를 못 알아들었거나 오늘 틀 방송이 없음 (say 를 읽고 다시 묻기)")
    say: str = Field(description="어르신께 보여 주고 읽어 줄 한 줄")
    kind: str = Field(
        default="", description="mix 주제 2~3개 조합 · theme 주제 하나 (그 주제 ZONE 을 앞으로)"
    )
    key: str = Field(default="", description="mix: 조합 열쇠 memory+drama (copy.json mixes) · theme: 주제 키")
    main: str = Field(default="", description="주 주제 = 먼저 말한 주제")
    parts: list[str] = []
    part_names: list[str] = Field(default=[], description="주제 짧은 이름 (주 주제 먼저), 예: 추억 · 드라마")
    name: str = ""
    intro: str = ""
    items: list[TvItem] = Field(
        default=[], description="지금부터 남은 편성 (없으면 그날 전체). 앞 3개가 미리보기"
    )
    via: str = Field(default="none", description="rule | llm | none (점검용)")


class TvSearchRequest(TvPlanRequest):
    q: str = Field(min_length=1, max_length=60, description="찾을 말 (방송 제목·출연자)")


class TvSearchResponse(BaseModel):
    q: str
    items: list[TvItem] = Field(description="지금 하는 방송 먼저, 그다음 시작 순 (끝난 방송은 뺌)")
    zones: list[str] = Field(default=[], description="그 말이 가리키는 ZONE 주제 키 (wish.topics)")
    say: str


def _llm():
    from . import voicellm

    return voicellm.get()  # 12/16: 짧은 답용 (생각 끔·effort low)


PREVIEW_MIN = 4  # 미리보기('이런 방송이 들어 있어요')가 꽉 차 보이게 최소 칸 (화면엔 3칸)


async def tv_make(session: Session, viewer: str, req: TvMakeRequest, llm=None) -> TvMakeResponse:
    keys, via = await wish.understand(req.text, llm, settings.llm_timeout_s)
    if not keys:
        return TvMakeResponse(heard=req.text, ok=False, say=wish.SAY_UNKNOWN, via=via)
    main = keys[0]
    if len(keys) == 1:
        t = BY_KEY[main]
        r = Ref(f"theme:{main}", t.name, t.sub, "theme", [t])
        kind, key, parts, name, intro = "theme", main, (main,), t.name, mix.theme_intro(main)
    else:
        parts = tuple(sorted(keys))
        kind, key = "mix", mix.mix_key(parts)
        name, intro = mix.default_name(parts, main), mix.intro_of(parts, main)
        r = Ref(f"mix:{key}", name, "", "mix", mix.themes(parts), None, main)
    with loaded(session, viewer, req) as ctx:
        screen = Screen(ctx.day, ctx.themes)  # 칸 제목과 같은 영상만 (tv/plan 과 같은 규칙)
        items = _zone_items(session, ctx.view, r, ctx.at, ctx.lg_rows, screen=screen)
        real = [x for x in items if x.source != "ad"]
        if (
            len(real) < PREVIEW_MIN and ctx.at is not None
        ):  # 12/15 사용자: 늘 2개만 → 그날 전체에서 같은 주제로 채움 (12/16: 이미 끝난 방송은 빼고)
            seen = {x.title for x in real}
            more = [
                x
                for x in _zone_items(session, ctx.view, r, None, ctx.lg_rows, screen=screen)
                if x.source != "ad" and x.end > ctx.at and x.title not in seen and not seen.add(x.title)
            ]
            items = items + more[: PREVIEW_MIN - len(real)]
        if kind == "mix" and ctx.at is not None:
            items = _every_part(session, ctx, parts, items, screen)
    names = [BY_KEY[k].short or BY_KEY[k].name for k in sorted(parts, key=lambda k: k != main)]
    if not [x for x in items if x.source != "ad"]:
        return TvMakeResponse(
            heard=req.text,
            ok=False,
            say=f"오늘은 {'·'.join(names)} 방송을 찾지 못했어요. 다른 주제로 한 번 더 말씀해 주세요.",
            via=via,
        )
    return TvMakeResponse(
        heard=req.text,
        ok=True,
        say=f"‘{name.removesuffix(' ZONE')}’ ZONE으로 모아 봤어요. 지금 시청하시겠어요?",
        kind=kind,
        key=key,
        main=main,
        parts=list(parts),
        part_names=names,
        name=name,
        intro=intro,
        items=items,
        via=via,
    )


MIX_PART_MIN = 2  # 조합 ZONE 에 주제마다 넣을 최소 칸


def _every_part(session: Session, ctx, parts: tuple[str, ...], items: list, screen) -> list:
    """12/16 사용자: '트로트랑 여행'으로 만들었는데 여행 방송만 나옴 → 조합 ZONE 은 주제마다 남은 방송을 몇 칸씩 넣음.
    그 주제 ZONE 편성(팀 ZONE 자동 편성)에서 지금 이후 칸만 가져와 시각 순으로 섞음. 겹치는 시각은 먼저 있던 칸을 둠."""
    real = [x for x in items if x.source != "ad"]
    seen = {x.title for x in real}
    out = list(items)
    for k in parts:
        have = sum(1 for x in real if k in (x.themes or []))
        if have >= MIX_PART_MIN:
            continue
        t = BY_KEY[k]
        one = Ref(f"theme:{k}", t.name, t.sub, "theme", [t])
        for x in _zone_items(session, ctx.view, one, ctx.at, ctx.lg_rows, screen=screen):
            if have >= MIX_PART_MIN:
                break
            if x.source == "ad" or x.end <= ctx.at or x.title in seen:
                continue
            hit = [y for y in out if y.source != "ad" and y.start < x.end and y.end > x.start]
            # 같은 시각 칸은 칸이 넉넉한(최소보다 많은) 다른 주제 방송이면 이 주제 방송으로 바꿈, 아니면 건너뜀
            if any(not _spare(y, k, out) for y in hit):
                continue
            out = [y for y in out if y not in hit]
            out.append(x)
            seen.add(x.title)
            have += 1
    return sorted(out, key=lambda x: x.start)


def _spare(y, k: str, out: list) -> bool:
    ks = [j for j in (y.themes or []) if j != k]
    return (
        bool(ks)
        and k not in (y.themes or [])
        and all(sum(1 for z in out if z.source != "ad" and j in (z.themes or [])) > MIX_PART_MIN for j in ks)
    )


def tv_search(session: Session, viewer: str, req: TvSearchRequest) -> TvSearchResponse:
    q = compact(req.q)
    zones = wish.topics(req.q)
    if len(q) < 2:
        return TvSearchResponse(q=req.q, items=[], zones=zones, say="찾으실 방송 이름을 말씀해 주세요.")
    core = topicfind.core_of(
        req.q
    )  # "축구 관련 영상" → 축구 (제목엔 '관련 영상'이 없으니 남는 낱말로도 찾음)
    words = [q] if not core or core == q else [q, core]
    with loaded(session, viewer, req) as ctx:
        at = ctx.at
        hits = [
            p
            for p in ctx.x.programs
            if (at is None or p.end > at)
            and ctx.x.numbers.get(p.channel_id) is not None
            and any(w in compact(p.title) or any(w in compact(c) for c in (p.cast or [])) for w in words)
        ]
        hits.sort(key=lambda p: (not (at is not None and p.start <= at), p.start, p.title))
        seen: set[str] = set()
        items = []
        for p in hits:  # 같은 프로그램 재방은 가장 이른 한 번만
            if p.series_key in seen:
                continue
            seen.add(p.series_key)
            items.append(_item(p, ctx.x.numbers.get(p.channel_id), "live", ""))
            if len(items) == SEARCH_MAX:
                break
        how = ""
        if (
            not items
        ):  # 제목에 없는 주제·장르형 말 ("축구 관련 영상") → 같은 주제 방송·LG 채널·유튜브 영상 (topicfind)
            items, how = topicfind.find(ctx, req.q, zones)
    if how:
        label = req.q.strip() if core == q else core or req.q  # 말한 그대로 (띄어쓰기 살림)
        if how in ("exact", "word"):
            say = f"‘{label}’ 볼거리 {len(items)}개를 찾았어요."
        elif how == "topic":
            name = topicfind.TOPIC_NOUN.get(zones[0], BY_KEY[zones[0]].short or BY_KEY[zones[0]].name)
            say = f"‘{label}’ 방송은 오늘 없어서, 같은 {name} 볼거리 {len(items)}개를 골라 봤어요."
        elif zones:
            say = f"‘{label}’ 볼거리를 못 찾았어요. {BY_KEY[zones[0]].name.removesuffix(' ZONE')} ZONE을 열어 드릴까요?"
        else:
            say = (
                f"‘{label}’ 영상은 못 찾았어요. 요리·여행·동물·노래·운동처럼 보고 싶은 주제로 말씀해 주세요."
            )
        return TvSearchResponse(q=req.q, items=items, zones=zones, say=say)
    say = f"오늘 편성표에서 ‘{core or req.q}’ 방송 {len(items)}개를 찾았어요."
    return TvSearchResponse(q=req.q, items=items, zones=zones, say=say)


router = APIRouter()
DB = Annotated[Session, Depends(get_session)]


@router.post("/{viewer}/tv/make", response_model=TvMakeResponse, include_in_schema=False)
async def post_make(viewer: str, req: TvMakeRequest, session: DB) -> TvMakeResponse:
    return await tv_make(session, viewer, req, _llm())


@router.post("/{viewer}/tv/search", response_model=TvSearchResponse, include_in_schema=False)
def post_search(viewer: str, req: TvSearchRequest, session: DB) -> TvSearchResponse:
    return tv_search(session, viewer, req)
