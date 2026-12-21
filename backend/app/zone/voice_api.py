"""음성 명령 API. 폰 리모컨(또는 그 백엔드)이 '눌러서 말하기' 녹음이나 글자를 보내면 뜻을 돌려준다.

POST /api/zones/{senior_id}/voice          글자로 (STT 를 다른 곳에서 했을 때 · 시험)
POST /api/zones/{senior_id}/voice/audio    녹음 그대로 (본문 = 소리 파일, Content-Type: audio/webm 등)

이 API 는 '무슨 뜻인지'만 답한다. 실제 동작은 화면이 버튼을 눌렀을 때와 같은 길로 한다 (말·버튼이 같은 결과).
"""

import asyncio
import re
import time
from datetime import date, datetime
from datetime import time as dtime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..api.schedules import get_session
from ..engine.service import SeniorNotFound
from ..models.db import Channel, Program
from ..settings import settings
from . import channels as chtable
from . import (
    clef,
    coop,
    flowtalk,
    followup,
    program_time,
    service,
    smalltalk,
    speak,
    stt,
    voice,
    voicellm,
    web,
)
from .day import demo_day

router = APIRouter(tags=["zones"], dependencies=[Depends(coop.human)])  # 12/21: 처리 중엔 뒤 편성 계산이 쉼
DB = Annotated[Session, Depends(get_session)]
Intent = Literal[
    "zone_on",
    "more_like",
    "other_mood",
    "exclude",
    "go_back",
    "help",
    "caption",
    "where",
    "recipe",
    "volume",
    "channel",
    "home",
    "screen_back",
    "next_program",
    "other_now",
    "zone_side",
    "save",
    "share",
    "zone_like",
    # 12/10 밤: 피그마 새 화면을 말로 여는 뜻 (flowtalk.py)
    "zone_make",
    "zone_list",
    "search",
    "singer_like",
    # 12/16 사용자: 화면 암전 · 볼 거 없을 때 ZONE 제안
    "power",
    "browse",
    "schedule",
    "trip",
]
# 뜻 → 폰 리모컨 버튼 (확인 화면 TVRemote.press 값). 버튼과 같은 길로 실행
PRESS = {
    ("volume", "up"): "volUp",
    ("volume", "down"): "volDown",
    ("channel", "up"): "chUp",
    ("channel", "down"): "chDown",
    ("home", None): "home",
    ("screen_back", None): "back",
}

# 뜻 → 확인 화면에서 갈 곳 (frontend/legacy/zone-flow/README.md 의 화면 id). None = 지금 화면 그대로
SCREEN = {
    "zone_on": "s03",
    "more_like": "s08",
    "other_mood": "s08",
    "go_back": "s03",
    "where": "s10",
    "recipe": "s11",
    "next_program": "s03",
    "other_now": "s03",
    "zone_side": "s03",
    "schedule": "s05",
}


class VoiceAction(BaseModel):
    intent: Intent
    zone_ref: str | None = Field(default=None, description="zone_on 일 때 틀 ZONE (theme:trot | zone:3)")
    zone_name: str | None = None
    value: Literal["on", "off", "up", "down", "set"] | None = Field(
        default=None,
        description="caption 켜기·끄기(on|off), volume·channel 올리기·내리기(up|down), channel 번호로(set)",
    )
    number: int | None = Field(
        default=None,
        description="channel set 일 때 채널 번호 (app/zone/channels.py 시연 채널표, 확인 화면 tvChannel)",
    )
    topic: str | None = Field(
        default=None,
        description="where 의 ask = 화면 속 질문(누구·노래·동물·줄거리·언제·채널) → 들은 말 그대로 …/features/ask?q= 에 물음 (12/10)",
    )
    query: str | None = Field(
        default=None,
        description="zone_make 의 만들 말(없으면 화면이 물음) · search 의 찾을 말 · singer_like 의 가수 이름 (12/10 밤)",
    )
    press: str | None = Field(
        default=None,
        description="리모컨 버튼으로 되는 일이면 TVRemote.press 에 넣을 값 (volUp·volDown·chUp·chDown·home·back)",
    )
    count: int = Field(
        default=1, description="press 를 몇 번 누를지 (소리: 기본 2칸, 조금 1, 많이 5, 말한 숫자 최대 10)"
    )
    screen: str | None = Field(default=None, description="확인 화면에서 갈 화면 id (없으면 그대로)")
    api: str | None = Field(default=None, description="화면이 이어서 부를 우리 API (없으면 화면 안에서 처리)")
    group: str | None = Field(
        default=None,
        description="목적 5묶음 (틀기·바꾸기 · 이 방송 더 알기 · 내 편성 맞추기 · TV 조작 · 도움). 안내·온보딩용",
    )


class VoiceRequest(BaseModel):
    text: str = Field(description="들은 말 (STT 결과)")
    screen: str | None = Field(default=None, description="지금 화면 id (s03 등). '어떻게 하는 거야' 답에 씀")
    zone_ref: str | None = Field(
        default=None, description="지금 보고 있는 ZONE (있으면 '더 보여줘'가 그 ZONE 에 걸림)"
    )
    program: str | None = Field(default=None, description="지금 방송 제목 ('이 방송 빼줘' 답에 넣음)")
    pending: VoiceAction | None = Field(
        default=None, description="바로 앞 응답이 confirm 이었으면 그 actions[0] 을 그대로"
    )
    candidates: list[str] = Field(
        default_factory=list, description="화면이 아는 음성 문장 목록 (TVRemote.state().voice)"
    )
    recent: list[followup.Turn] = Field(
        default_factory=list,
        max_length=5,
        description="최근 대화 2~3턴 (이어 묻기: '거기 뭐 먹어?' 의 거기 = 앞에서 찾은 곳)",
    )
    date: str | None = None
    clock: str | None = Field(
        default=None,
        pattern=r"^([01]\d|2[0-3]):[0-5]\d$",
        description='화면의 가상 시각 HH:MM (시연용 ?clock=). "지금 몇 시야" 답에 씀. 없으면 실제 한국 시각',
    )
    at: datetime | None = Field(
        default=None,
        description="화면 편성표의 기준 시각 (tv/plan at). 번호로 틀 때 화면과 같은 기준(그 시각 이후 방송이 있는 채널)으로 판단",
    )


class VoiceResponse(BaseModel):
    heard: str = Field(description="들은 말")
    status: Literal["do", "confirm", "guide", "retry", "cancel", "answer", "ignore"] = Field(
        description="do 바로 실행 · confirm 되물음(say 를 들려주고 답을 pending 과 함께 다시 보냄) · "
        "guide 할 수 없는 말(예시 안내) · retry 못 들음 · cancel 되물음에 '아니' · "
        "answer 명령이 아닌 일반 질문에 대답(할 일 없음, say 만 읽음. smalltalk.py) · "
        "ignore TV 에게 한 말이 아님(혼잣말·계획·남 얘기, clef.py) → 아무것도 안 하고 안 읽음"
    )
    actions: list[VoiceAction] = Field(description="할 일 (두 명령이면 2개, 말한 순서)")
    say: str = Field(description="어르신께 보여 주고 읽어 줄 한 줄 (TTS 에 그대로)")
    via: Literal["rule", "repair", "fuzzy", "llm", "answer", "none", "clef", "web"] = Field(
        description="어떻게 알았나 (점검용)"
    )
    match: str | None = Field(default=None, description="candidates 중 같은 뜻인 문장 → TVRemote.say(match)")
    examples: list[str] = Field(default_factory=list, description="guide·retry 일 때 보여 줄 예시")
    stt_ms: int | None = None
    web: bool = Field(
        default=False,
        description="true = 아는 데서 답을 못 찾아 웹 검색 중 (say='찾아볼게요'). 화면이 POST …/voice/web 로 답을 받아 바꿈",
    )


class WebRequest(BaseModel):
    text: str = Field(max_length=200, description="어르신이 한 말 (이어 묻기를 푼 말이면 푼 말)")
    program: str = Field(default="", max_length=200, description="보던 방송·영상 제목")
    recent: list[followup.Turn] = Field(default_factory=list, max_length=5)


class WebResponse(BaseModel):
    status: Literal["found", "none", "off", "cap", "error"]
    say: str = Field(description="읽어 줄 답. found 가 아니면 화면이 원래 안내로")
    sources: list[dict[str, str]] = Field(default_factory=list, description="출처 url·title (최대 3)")
    cached: bool = False
    ms: int = 0
    why: str = ""


def _zones(session: Session, senior_id: str) -> list[voice.ZoneName]:
    try:
        refs = service.my_refs(session, senior_id, everything=True)  # 숨긴 ZONE 도 말로 부르면 바로 (12/9)
    except SeniorNotFound:
        raise HTTPException(404, "없는 어르신이에요") from None
    return [voice.ZoneName(r.ref, r.name, tuple(t.key for t in r.parts)) for r in refs]


def _out(a: voice.Action, senior_id: str, zone_ref: str | None, day: str | None) -> VoiceAction:
    api = None
    if a.intent == "zone_on" and a.zone:
        api = f"GET /api/zones/{senior_id}/{a.zone.ref}"
    elif a.intent == "zone_like" and a.zone:  # 숨긴 ZONE 을 앞에 꺼내는 기존 길 (12/9)
        api = (
            f"DELETE /api/zones/{senior_id}/{a.zone.ref}"
            if a.value == "off"
            else f"POST /api/zones/{senior_id}/{a.zone.ref}/show"
        )
    elif a.intent in ("more_like", "other_mood") and zone_ref:
        direction = "deeper" if a.intent == "more_like" else "wider"
        api = f'POST /api/zones/{senior_id}/{zone_ref}/taste {{"direction": "{direction}"}}'
    return VoiceAction(
        intent=a.intent,
        zone_ref=a.zone.ref if a.zone else None,
        zone_name=a.zone.name if a.zone else None,
        value=a.value,
        press=PRESS.get((a.intent, a.value)),
        count=a.count,
        number=a.number,
        topic=a.topic
        if a.intent in ("where", "exclude")
        else None,  # 12/21: 갈래 빼기("뉴스 그만")는 화면이 topic 으로 엔진에서 뺌 (tv.ts engine.off)
        screen=SCREEN.get(a.intent),
        api=api,
        group=voice.GROUP.get(a.intent),
    )


def _flow_action(hit: flowtalk.Hit, senior_id: str) -> VoiceAction:
    api = {
        "zone_make": "POST /api/zones/{viewer}/tv/make",
        "zone_list": f"GET /api/zones/{senior_id}",
        "search": "POST /api/zones/{viewer}/tv/search",
        "singer_like": f"PUT /api/zones/{senior_id}/features/prefs",
    }[hit.intent]
    return VoiceAction(
        intent=hit.intent, query=hit.query, value=hit.value, api=api, group=flowtalk.GROUP[hit.intent]
    )


def _same(a: voice.Action, b: voice.Action) -> bool:
    return (a.intent, a.zone.ref if a.zone else None, a.value, a.topic) == (
        b.intent,
        b.zone.ref if b.zone else None,
        b.value,
        b.topic,
    )


def _match(action: voice.Action, candidates: list[str], zones: list[voice.ZoneName]) -> str | None:
    """화면이 가진 문장 중 같은 뜻인 것. 화면 쪽 목록이 바뀌어도 그대로 맞는다."""
    for c in candidates[:30]:
        acts, _ = voice.classify(c, zones)
        if len(acts) == 1 and _same(acts[0], action):
            return c
    return None


_AIRED: list = [-1e9, set(), ""]


def _aired_ids(session: Session) -> set[str]:
    """화면 채널표(tv/plan channels 중 now 있는 것)와 같은 기준 = 시연일에 편성이 있는 채널. 그날 편성이 없으면 아무 날."""
    from datetime import timedelta

    day0 = datetime.combine(demo_day(session), datetime.min.time())
    q = select(Program.channel_id).distinct()
    got = {
        cid
        for (cid,) in session.execute(q.where(Program.end > day0, Program.start < day0 + timedelta(days=1)))
    }
    return got or {cid for (cid,) in session.execute(q)}


def _real_channels(session: Session) -> dict[int, str]:
    """셋톱에 실제로 있는 채널 = DB 채널표(번호 있고 편성이 있는 것) + LG 채널(101~). DB 에 번호가 하나도 없으면 빈 표(= 검사 안 함).

    12/15: 배포 DB 에 편성 없는 999번 칸이 있어 서버는 "돌릴게요", 화면은 "셋톱에 없는 채널" 로 엇갈림
    → 화면(편성 있는 채널만)과 같게 편성 없는 번호는 없는 채널로."""
    import time

    db = str(session.get_bind().url)
    if (
        time.monotonic() - _AIRED[0] > 600 or _AIRED[2] != db
    ):  # 편성 있는 채널 = 10분 기억 (말마다 표 전체를 훑지 않게)
        _AIRED[:] = [
            time.monotonic(),
            _aired_ids(session),
            db,
        ]
    aired = _AIRED[1]
    got = {
        n: name or cid
        for cid, n, name in session.execute(select(Channel.id, Channel.number, Channel.name))
        if n is not None and (cid in aired or not aired)
    }
    if got:
        got |= {n: st for n, st, _, _ in chtable.CHANNELS if st == "LG Channels"}
    return got


def idle_channel(session: Session, p: voice.Parsed, at: datetime) -> voice.Parsed:
    """12/15: 채널은 있는데 그 시각 뒤로 그날 방송이 없으면 화면은 틀 게 없음(tvplan.channels_at 과 같은 기준)
    → 서버도 "돌릴게요" 대신 같은 말. 서버·화면이 다른 말을 하지 않게."""
    from datetime import timedelta

    a = p.actions[0] if p.status == "do" and len(p.actions) == 1 else None
    if a is None or a.intent != "channel" or a.value != "set" or a.number is None or a.number > 100:
        return p
    ch = session.execute(select(Channel.id, Channel.name).where(Channel.number == a.number)).first()
    if ch is None:
        return p
    at = at.replace(tzinfo=None)
    day_end = datetime.combine(at.date(), datetime.min.time()) + timedelta(days=1)
    on = session.scalar(
        select(Program.id)
        .where(Program.channel_id == ch[0], Program.end > at, Program.start < day_end)
        .limit(1)
    )
    if on is not None:
        return p
    return voice.Parsed(
        "answer",
        [],
        p.via,
        f"{a.number}번 {ch[1] or ''} 채널은 지금 이후로 오늘 방송이 없어요. 다른 번호를 말씀해 주세요.".replace(
            "  ", " "
        ),
    )


def no_channel(p: voice.Parsed, real: dict[int, str]) -> voice.Parsed:
    """12/11 오후 사용자: 셋톱에 없는 번호는 지어내서 틀지 않는다 → 없다고 말하고 가까운 채널을 되묻기 ("응" 하면 그 채널)."""
    a = p.actions[0] if p.status in ("do", "confirm") and len(p.actions) == 1 else None
    if not real or a is None or a.intent != "channel" or a.value != "set" or a.number in real:
        return p
    st = voice.compact(chtable.STATION_OF.get(a.number, ""))
    same = sorted(n for n, nm in real.items() if st and voice.compact(nm).startswith(st))
    if same:  # 12/21: "EBS 보여줘" → 시연 채널표 13번이 셋톱엔 14번 EBS1 → 없다고 하지 않고 그 방송국으로
        a2 = voice.Action("channel", value="set", number=same[0], sure=a.sure)
        return voice.Parsed(
            p.status,
            [a2],
            p.via,
            f"{same[0]}번 {real[same[0]]} 채널로 돌릴게요." if a.sure else voice.question(a2),
        )
    near = min(real, key=lambda n: (abs(n - a.number), n))
    name = real[near]
    ask = voice.Action("channel", value="set", number=near, sure=False)
    return voice.Parsed(
        "confirm",
        [ask],
        p.via,
        f"{a.number}번은 지금 쓰시는 셋톱에 없는 채널이에요. 가까운 {near}번 {name} 채널을 틀어 드릴까요? "
        "보고 싶은 방송 이름을 말씀하셔도 찾아 드려요.",
    )


def _program_time(session: Session, req: VoiceRequest):
    now = datetime.now(smalltalk.KST)
    h, m = (int(req.clock[:2]) % 24, int(req.clock[3:]) % 60) if req.clock else (now.hour, now.minute)
    at = datetime.combine(demo_day(session), dtime(h, m))
    try:
        return program_time.find(session, req.text, at, req.program)
    except Exception as e:  # noqa: BLE001 — 편성표를 못 읽으면 원래 음성 처리로
        print(f"방송 시각 찾기 실패 ({type(e).__name__}: {e})", flush=True)
        return None


async def _answer(
    session: Session, senior_id: str, req: VoiceRequest, stt_ms: int | None = None
) -> VoiceResponse:
    """12/14 Clef 2: TV 에게 한 말이 아니면(혼잣말·계획·남 얘기) 실행도 대답도 안 함 (status=ignore).
    되물음에 대한 답("응")은 늘 받음. Clef 는 원래 판단과 함께 돌려서 기다리는 시간을 늘리지 않음."""
    if req.pending is not None:
        return await _decide(session, senior_id, req, stt_ms)
    kind = voice.care(req.text)
    if kind:  # 12/20: "죽고 싶어"·"외로워"는 혼잣말처럼 들려도 늘 대답
        return VoiceResponse(heard=req.text, status="answer", actions=[], say=kind, via="rule", stt_ms=stt_ms)
    said0 = voice.canned(req.text)
    if said0:
        return VoiceResponse(
            heard=req.text, status="answer", actions=[], say=said0, via="rule", stt_ms=stt_ms
        )
    found = await asyncio.to_thread(_program_time, session, req)
    if (
        found
    ):  # 12/21 레드팀: 편성표에 있는 방송 이름으로 묻거나 틀어 달라면 편성표에서 답 (AI·웹 검색보다 먼저)
        acts = [VoiceAction(intent="channel", value="set", number=found.number)] if found.number else []
        return VoiceResponse(
            heard=req.text,
            status="do" if acts else "answer",
            actions=acts,
            say=found.say,
            via="rule",
            stt_ms=stt_ms,
        )
    said = followup.resolve(req.text, req.recent)
    followed = said != req.text
    if followed:  # 12/15 이어 묻기: '거기' → 앞에서 찾은 곳
        req = req.model_copy(update={"text": said})
    gate = asyncio.create_task(clef.ask(req.text, screen=req.screen, program=req.program))
    try:
        out = await _decide(session, senior_id, req, stt_ms, followed)
    except BaseException:
        gate.cancel()
        raise
    short = len(voice.compact(req.text)) <= 8
    if (out.status == "do" and out.via == "rule" and short) or (
        out.status in ("do", "confirm") and short and not clef.musing(req.text)
    ):  # 12/16 실측: "먹는 존"·"여기 오디야"를 Clef 가 혼잣말로 봄 → 8자 이하로 시킨 말은 Clef 로 막지 않음
        gate.cancel()  # "소리 줄여" 같은 짧은 리모컨 말은 Clef 를 기다리지 않고 그대로
        return out
    v = await gate or clef.fallback(req.text)
    if v.respond and not clef.musing(
        req.text
    ):  # 남 얘기 꼴("~켜 달라고 하더라고")은 Clef 가 '대답'이라 해도 가만히 (12/14 실측 0.785)
        return out
    via = v.via if not v.respond else "rule"  # Clef 는 '대답'인데 남 얘기 규칙이 막았으면 rule
    rescued = _not_ignore(req.text, out)
    if rescued is not None:
        return rescued
    return VoiceResponse(heard=req.text, status="ignore", actions=[], say="", via=via, stt_ms=stt_ms)


TASTE = ("zone_like", "exclude", "other_now", "other_mood", "browse")


def _not_ignore(text: str, out: VoiceResponse) -> VoiceResponse | None:
    """12/21 심사 대비: Clef 가 혼잣말로 본 말 중 그냥 넘기면 고장처럼 보이는 것.
    ① 욕 → 사과 한 줄 ② 취향·빼기 말("요리 싫어"·"뉴스 그만 나왔으면") → 실행 말고 되물음 (혼잣말이었으면 "아니" 한 마디)."""
    if voice.is_rude(text) and out.status not in ("do", "confirm"):
        return out.model_copy(update={"status": "guide", "actions": [], "say": voice.RUDE, "via": "rule"})
    if (
        out.status in ("do", "confirm")
        and len(out.actions) == 1
        and out.actions[0].intent in TASTE
        and not clef.musing(text)
    ):
        a = out.actions[0]
        ask = voice.question(voice.Action(a.intent, value=a.value, topic=a.topic, zone=_Named(a.zone_name)))
        return out.model_copy(update={"status": "confirm", "say": ask})
    return None


class _Named:
    def __init__(self, name: str | None):
        self.name = name or "ZONE"


async def _decide(
    session: Session, senior_id: str, req: VoiceRequest, stt_ms: int | None = None, followed: bool = False
) -> VoiceResponse:
    # 12/15: 배포 DB 는 멀어서 ZONE 목록 읽기가 ~1초 → 이벤트 루프에서 돌리면 연달아 말할 때 줄줄이 밀려 504.
    # DB 읽기는 스레드로 (같은 세션을 한 번에 한 스레드만 씀)
    zones = await asyncio.to_thread(_zones, session, senior_id)
    pending = None
    if req.pending:
        zone = next((z for z in zones if z.ref == req.pending.zone_ref), None)
        pending = voice.Action(
            req.pending.intent,
            zone=zone,
            value=req.pending.value,
            sure=False,
            count=req.pending.count,
            number=req.pending.number,
            topic=req.pending.topic,
        )
    hit = flowtalk.match(req.text, zones, req.pending)  # 새 ZONE 만들기 · ZONE 목록 · 찾기 · 좋아하는 가수
    if hit is not None:
        acts = [] if hit.status == "cancel" else [_flow_action(hit, senior_id)]
        return VoiceResponse(
            heard=req.text, status=hit.status, actions=acts, say=hit.say, via="rule", stt_ms=stt_ms
        )
    if pending is not None and pending.intent in flowtalk.INTENTS:
        pending = None  # 새 뜻의 되물음에 다른 말을 함 → 그 말을 새로 알아들음
    llm = (
        voicellm.get()
    )  # 12/16: 생각 끔·effort low (팀 어댑터는 Haiku 5.5 생각에 300토큰을 다 써 빈 답이 났음)
    p = await voice.understand(
        req.text,
        zones,
        pending=pending,
        screen=req.screen,
        program=req.program,
        llm=llm,
        timeout_s=settings.llm_timeout_s,
    )
    # 12/15 이어 묻기: '거기'를 앞 대상으로 바꾼 말은 지금 화면이 아니라 그 대상을 묻는 것 → 화면 찾기(where) 대신 일반 질문으로
    asks_screen = p.status == "do" and len(p.actions) == 1 and p.actions[0].intent == "where"
    generic = (
        p.say == voice.GUIDE
        or (  # 12/21: Claude 가 거절해 그 말 전용 안내가 된 날씨 질문은 전처럼 웹 검색까지
            p.via == "llm" and voice._has(r"날씨|기온|미세먼지", voice.compact(req.text))
        )
    )
    if (p.status == "guide" and generic) or (
        followed and asks_screen
    ):  # 명령이 아니었고 따로 안내할 말도 없을 때만 일반 질문으로
        now = datetime.now(smalltalk.KST)
        if req.clock:
            now = now.replace(hour=int(req.clock[:2]) % 24, minute=int(req.clock[3:]) % 60)
        p = (
            await smalltalk.answer(
                req.text,
                zones,
                llm=llm,
                now=now,
                timeout_s=settings.llm_timeout_s,
                history=followup.history(req.recent),
            )
            or p
        )
        if _to_web(req.text, p):
            p = voice.Parsed("answer", [], "web", web.SAY_LOOKING)
    p = _singer_on(req.text, p, zones)
    p = no_channel(p, await asyncio.to_thread(_real_channels, session))
    if [a.intent for a in p.actions] == ["schedule"] and re.search(r"내일|모레", req.text):
        p = voice.Parsed(
            p.status, p.actions, p.via, "내일 편성은 그날 아침에 새로 짜여요. 오늘 편성표를 보여 드릴게요."
        )
    if req.at is not None:
        p = await asyncio.to_thread(idle_channel, session, p, req.at)
    return VoiceResponse(
        heard=req.text,
        status=p.status,
        actions=[_out(a, senior_id, req.zone_ref, req.date) for a in p.actions],
        say=p.say,
        via=p.via,
        match=_match(p.actions[0], req.candidates, zones)
        if p.status == "do" and len(p.actions) == 1
        else None,
        examples=list(voice.EXAMPLES) if p.status in ("guide", "retry") else [],
        stt_ms=stt_ms,
        web=p.via == "web",
    )


def _singer_on(text: str, p: voice.Parsed, zones) -> voice.Parsed:
    """12/21 심사 대비: "임영웅 틀어줘" → 못 알아듣던 것. 가수 이름 + 틀어 달라는 말 = 추억 ZONE (그 가수 노래가 꼭 나온다고는 말하지 않음)."""
    if p.status in ("do", "confirm", "answer"):
        return p
    c = voice.compact(text)
    who = next((s for s in sorted(flowtalk.SINGERS, key=len, reverse=True) if s in c), None)
    if not who or not re.search(voice.STRONG_VERB, c) or re.search(r"좋아|싫|빼|그만|말고", c):
        return p
    zone = next((z for z in zones if z.parts == ("memory",)), None) or next(
        (z for z in zones if "memory" in z.parts), None
    )
    if zone is None:
        return p
    a = voice.Action("zone_on", zone=zone)
    return voice.Parsed(
        "do",
        [a],
        "rule",
        f"{zone.name}을 틀어 드릴게요. {who} 님 공연 일정은 “공연 보여 줘”라고 하시면 찾아 드려요.",
    )


R_ASK = re.compile(r"뭐|무엇|무슨|어디|누구|누가|언제|왜|얼마|몇|어떻게|어떤|알려|궁금")


def _to_web(text: str, p: voice.Parsed) -> bool:
    """총괄 오케스트레이터 마지막 길: 카드·화면·편성표·상식 모두 못 답한 질문만 웹으로 (켜져 있을 때).
    상식 AI 가 "잘 모르겠어요"(새 정보·확인 필요) 했거나, 아무 길도 답을 못 냈는데 묻는 말일 때."""
    if not web.enabled():
        return False
    if p.via == "llm" and p.say.startswith("그건 제가 잘 모르겠"):
        return True
    weather = voice._has(r"날씨|기온|미세먼지", voice.compact(text))
    return (
        p.status == "guide"
        and (p.say == voice.GUIDE or weather)
        and bool(R_ASK.search(voice.compact(text)) or weather)
    )


@router.post("/{senior_id}/voice/web", response_model=WebResponse)
async def voice_web(senior_id: str, req: WebRequest) -> WebResponse:
    """웹 검색 답 (3~8초). 화면은 '찾아볼게요'를 먼저 보여 주고 이걸 기다림. 같은 질문은 하루 기억."""
    t0 = time.monotonic()
    got = await asyncio.to_thread(web.ask, req.text, req.program, followup.history(req.recent))
    return WebResponse(
        status=got.status,
        say=got.say,
        why=got.why,
        sources=got.sources,
        cached=got.cached,
        ms=int((time.monotonic() - t0) * 1000),
    )


@router.post("/{senior_id}/voice", response_model=VoiceResponse)
async def voice_text(senior_id: str, req: VoiceRequest, session: DB) -> VoiceResponse:
    return await _answer(session, senior_id, req)


@router.post("/{senior_id}/voice/audio", response_model=VoiceResponse)
async def voice_audio(
    senior_id: str,
    request: Request,
    session: DB,
    screen: str | None = None,
    zone_ref: str | None = None,
    program: str | None = None,
    candidates: Annotated[list[str], Query()] = [],  # noqa: B006
    day: Annotated[date | None, Query(alias="date")] = None,
) -> VoiceResponse:
    audio = await request.body()
    if not audio:
        raise HTTPException(422, "녹음이 비어 있어요")
    if len(audio) > stt.MAX_BYTES:
        raise HTTPException(413, "녹음이 너무 길어요 (한 번에 몇 초만)")
    zones = _zones(session, senior_id)
    started = time.monotonic()
    try:
        adapter = stt.make_stt(settings)
        text = await adapter.transcribe(
            audio, request.headers.get("content-type", "audio/webm"), [z.name for z in zones]
        )
    except stt.SttError:
        text = (
            ""  # STT 가 안 되면 '못 들었어요'로 (시연 중 오류 화면이 뜨지 않게). 원인은 /voice/check 로 확인
        )
    ms = int((time.monotonic() - started) * 1000)
    req = VoiceRequest(
        text=text,
        screen=screen,
        zone_ref=zone_ref,
        program=program,
        candidates=candidates,
        date=day.isoformat() if day else None,
    )
    return await _answer(session, senior_id, req, ms)


class SpeakRequest(BaseModel):
    text: str = Field(max_length=500, description="TV 가 읽을 대답 한 줄")


@router.get("/{senior_id}/voice/llm", include_in_schema=False)
async def voice_llm_status(senior_id: str, ping: bool = False) -> dict:
    """확인용: 음성 뜻 판단 Claude 가 실제로 답하는지 (키·문장은 안 보임). ?ping=1 이면 짧게 한 번 불러 봄 (유료, 몇십 토큰)."""
    if ping:
        llm = voicellm.get()
        if llm is None:
            return {"ping": "LLM 꺼짐 (LLM_PROVIDER=fake 또는 test)", **voicellm.status()}
        from ..llm.base import Message

        t0 = time.perf_counter()
        try:
            got = await asyncio.wait_for(llm.reply("이름표 하나만 답한다: ok", [Message("user", "확인")]), 5)
            ping_out = {"ping": "ok" if got else "빈 답", "ms": round((time.perf_counter() - t0) * 1000)}
        except Exception as e:  # noqa: BLE001
            ping_out = {"ping": f"실패 {type(e).__name__} {getattr(e, 'status_code', '') or ''}".strip()}
        return {**ping_out, **voicellm.status()}
    return voicellm.status()


@router.post("/{senior_id}/voice/speak", include_in_schema=False)
async def voice_speak(senior_id: str, req: SpeakRequest) -> Response:
    """12/14: TV 대답을 저장한 목소리(VoiceStudio)로 읽은 WAV. 꺼져 있거나 실패하면 204 → TV 는 브라우저 TTS (speak.py)."""
    env = speak.SpeakEnv()
    data = await speak.wav(req.text, env)
    if (
        data is None
    ):  # x-tts: off = 이 서버는 목소리 합성을 안 함 → TV 는 이후 묻지 않음 (그냥 204 = 이 문장만 없음)
        return Response(status_code=204, headers={} if env.on() or env.ready() else {"x-tts": "off"})
    return Response(content=data, media_type="audio/wav", headers={"Cache-Control": "no-store"})


# 12/16 사용자: 내 목소리 WAV 가 없는 말(그때그때 만든 답)도 최대한 내 목소리와 비슷하게.
# TV 와 같은 주소에서 열어야 이 브라우저(localStorage)에 저장돼 TV 가 씀 (frontend/src/tv/lib/speech.ts)
_TUNE_SAMPLES = (
    "가격은 파는 곳과 때마다 달라서 제가 정확히 알려 드리기 어려워요.",
    "제가 한번 찾아볼게요. 잠시만요.",
    "LG 버디로 내 폰에 보내 드릴게요.",
)
_TUNE_PAGE = """<!doctype html><meta charset="utf-8"><title>목소리 맞추기</title>
<style>body{font:22px sans-serif;max-width:900px;margin:30px auto;line-height:1.6}button,select{font:inherit;padding:6px 14px;margin:4px}
input[type=range]{width:380px}.row{margin:14px 0}</style>
<h2>TV 목소리 맞추기</h2>
<p>① 내 목소리 듣기 → ② 브라우저 목소리를 고르고 높낮이·빠르기를 맞춤 → ③ 저장. 이 브라우저로 여는 TV 가 이 값을 씀.<br>
남자 목소리(InJoon 등)는 보통 엣지(Edge)에만 있음.</p>
<div class=row>문장 <select id=s>__OPTS__</select></div>
<div class=row><button id=me>① 내 목소리 듣기</button><span id=meinfo></span></div>
<div class=row>목소리 <select id=v></select></div>
<div class=row>높낮이 <input id=p type=range min=0.3 max=1.5 step=0.05> <b id=pv></b></div>
<div class=row>빠르기 <input id=r type=range min=0.6 max=1.5 step=0.05> <b id=rv></b></div>
<div class=row><button id=br>② 브라우저 목소리 듣기</button> <button id=sv>③ 저장</button> <button id=rs>처음값</button> <b id=ok></b></div>
<script>
const S=speechSynthesis,$=i=>document.getElementById(i),LS=localStorage;let vs=[];
function load(){vs=S.getVoices().filter(v=>/^ko/i.test(v.lang));const male=/injoon|hyunsu|bongjin|gookmin|male|남/i;
 vs.sort((a,b)=>(male.test(b.name)-male.test(a.name)));$('v').innerHTML=vs.map(v=>`<option>${v.name}</option>`).join('')||'<option>한국어 목소리 없음</option>';
 if(LS.tvVoiceName)$('v').value=LS.tvVoiceName}
load();S.onvoiceschanged=load;
$('p').value=LS.tvVoicePitch||0.9;$('r').value=LS.tvVoiceRate||1.0;
const show=()=>{$('pv').textContent=$('p').value;$('rv').textContent=$('r').value};show();$('p').oninput=$('r').oninput=show;
$('me').onclick=async()=>{const r=await fetch('../voice/speak',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:$('s').value})});
 if(r.status!==200){$('meinfo').textContent=' (서버에 이 문장 내 목소리 없음)';return}$('meinfo').textContent='';new Audio(URL.createObjectURL(await r.blob())).play()};
$('br').onclick=()=>{S.cancel();const u=new SpeechSynthesisUtterance($('s').value),v=vs.find(x=>x.name===$('v').value);if(v){u.voice=v;u.lang=v.lang}
 u.pitch=+$('p').value;u.rate=+$('r').value;S.speak(u)};
$('sv').onclick=()=>{LS.tvVoiceName=$('v').value;LS.tvVoicePitch=$('p').value;LS.tvVoiceRate=$('r').value;$('ok').textContent='저장했어요. TV 를 새로고침하세요.'};
$('rs').onclick=()=>{['tvVoiceName','tvVoicePitch','tvVoiceRate'].forEach(k=>LS.removeItem(k));$('p').value=0.9;$('r').value=1.0;show();$('ok').textContent='처음값으로'};
</script>"""


@router.get("/{senior_id}/voice/tune", response_class=HTMLResponse, include_in_schema=False)
def voice_tune_page(senior_id: str) -> HTMLResponse:
    """목소리 맞추기: 내 목소리 WAV 와 브라우저 목소리를 번갈아 듣고 목소리·높낮이·빠르기를 저장."""
    opts = "".join(f"<option>{t}</option>" for t in _TUNE_SAMPLES)
    return HTMLResponse(_TUNE_PAGE.replace("__OPTS__", opts))


# ── 시험 화면 (개발용, 명세에 안 실음) ──
# 같은 주소(localhost:8000)에서 두 화면을 열면 브라우저끼리 바로 이어진다 (BroadcastChannel "tv-remote").
_FRONT = Path(__file__).parents[3] / "frontend"
_PREVIEW = _FRONT / "preview" / "zone-flow"  # 시험 화면들 + 시연용 대체 영상 목록(demo-videos.js)
_LEGACY = (
    _FRONT / "legacy" / "zone-flow"
)  # 옛 한 파일 TV 화면 (12/14 React 판으로 바뀌어 비상용·비교 기준으로만)
_IMG = _FRONT / "public" / "img"  # TV 사진 (새 화면·옛 화면이 같이 씀)


@router.get("/{senior_id}/voice/test", response_class=HTMLResponse, include_in_schema=False)
def voice_test_page(senior_id: str) -> HTMLResponse:
    """눌러서 말하기 시험 화면: 녹음 → /voice/audio → 들은 말·뜻·답 표시 → 같은 브라우저의 TV 확인 화면으로 전달."""
    page = (_PREVIEW / "voice-test.html").read_text(encoding="utf-8")
    return HTMLResponse(page.replace("__SENIOR__", senior_id))


# TV 화면 빌드본 (frontend 에서 pnpm build → dist/, 화면 코드는 frontend/src/tv). 배포 때 GitHub Actions 가 빌드해서 EC2 에 올림
_ZONE_TV = _FRONT / "dist"


@router.get("/{senior_id}/voice/tv", response_class=HTMLResponse, include_in_schema=False)
def voice_tv_page(senior_id: str) -> HTMLResponse:
    """TV 화면. React 판 빌드본(frontend/dist)이 있으면 그것, 없으면 옛 확인 화면(/voice/tv-old 와 같음).

    React 판은 이 주소(/api/zones/{id}/voice/tv)로 열렸을 때만 진짜 서버를 부른다 (frontend/src/tv/state/server.js)."""
    page = _ZONE_TV / "index.html"
    if page.is_file():
        return HTMLResponse(page.read_text(encoding="utf-8"), headers={"Cache-Control": "no-cache"})
    return HTMLResponse(_with_videos(_LEGACY / "index.html"))


@router.get("/{senior_id}/voice/tv-old", response_class=HTMLResponse, include_in_schema=False)
def voice_tv_old_page(senior_id: str) -> HTMLResponse:
    """옛 TV 확인 화면(frontend/legacy/zone-flow/index.html, 한 파일). React 판에 문제가 있을 때 비상용."""
    return HTMLResponse(_with_videos(_LEGACY / "index.html"))


_ASSET_NAME = re.compile(r"[\w-]+\.(js|css|png|jpg|svg|webp|woff2)")
_ASSET_TYPE = {
    "js": "text/javascript; charset=utf-8",
    "css": "text/css; charset=utf-8",
    "png": "image/png",
    "jpg": "image/jpeg",
    "svg": "image/svg+xml",
    "webp": "image/webp",
    "woff2": "font/woff2",
}


@router.get("/{senior_id}/voice/assets/{name}", include_in_schema=False)
def voice_tv_asset(senior_id: str, name: str) -> FileResponse:
    """React 판이 './assets/이름' 으로 부르는 파일(코드·스타일·그림). 이름에 해시가 붙어 있어 오래 캐시해도 됨."""
    m = _ASSET_NAME.fullmatch(name)
    path = _ZONE_TV / "assets" / name
    if not m or not path.is_file():
        raise HTTPException(status_code=404, detail="no asset")
    return FileResponse(
        path,
        media_type=_ASSET_TYPE[m.group(1)],
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.get("/{senior_id}/voice/favicon.svg", include_in_schema=False)
def voice_tv_favicon(senior_id: str) -> FileResponse:
    """TV 화면 탭 아이콘 (frontend/public/favicon.svg)."""
    return FileResponse(_FRONT / "public" / "favicon.svg", media_type="image/svg+xml")


_IMG_NAME = re.compile(r"[a-z0-9_-]+\.(jpg|webp)")
_IMG_TYPE = {"jpg": "image/jpeg", "webp": "image/webp"}


@router.get("/{senior_id}/voice/img/{name}", include_in_schema=False)
def voice_tv_image(senior_id: str, name: str) -> FileResponse:
    """TV 사진(frontend/public/img/*.webp). React 판·옛 화면이 'img/이름.webp' 로 부르면 이 주소가 됨 (Vercel 은 같은 폴더에서 바로 내줌)."""
    path = _IMG / name
    m = _IMG_NAME.fullmatch(name)
    if not m or not path.is_file():
        raise HTTPException(status_code=404, detail="no image")
    return FileResponse(
        path, media_type=_IMG_TYPE[m.group(1)], headers={"Cache-Control": "public, max-age=86400"}
    )


def _with_videos(path: Path) -> str:
    """화면이 옆 파일(demo-videos.js = 시연용 대체 영상 목록, pics.js = 예시 그림, flows.js = 옛 화면 동작)을 부르는 줄을 파일 내용으로 바꿔 한 장으로 내줌.

    옆 파일은 그 화면 폴더에서 먼저 찾고, 없으면 preview/zone-flow (demo-videos.js 는 거기 하나만 둠)."""
    page = path.read_text(encoding="utf-8")
    for side in ("demo-videos.js", "pics.js", "flows.js"):
        tag = f'<script src="{side}"></script>'
        if tag in page:
            src = path.parent / side if (path.parent / side).is_file() else _PREVIEW / side
            page = page.replace(tag, f"<script>\n{src.read_text(encoding='utf-8')}</script>")
    return page


@router.get("/{senior_id}/voice/video-check", response_class=HTMLResponse, include_in_schema=False)
def video_check_page(senior_id: str) -> HTMLResponse:
    """시연용 대체 영상 점검 화면: 목록의 영상을 유튜브에서 하나씩 틀어 보고 막힌 영상을 찾음 (localhost 라 재생됨)."""
    return HTMLResponse(_with_videos(_PREVIEW / "video-check.html"))


# 폰 리모컨 화면(코드 frontend/src/remote)은 TV 화면과 같은 빌드본 frontend/dist 의 remote.html. 옆 파일은 /voice/assets/
_PHONE_HERE = """<script>(function(){var q=new URLSearchParams(location.search);if(q.get("server"))return;
q.set("server",(location.protocol==="https:"?"wss://":"ws://")+location.host+"/api/zones/relay");
history.replaceState(null,"",location.pathname+"?"+q.toString());})();</script>"""


@router.get("/{senior_id}/voice/phone", response_class=HTMLResponse, include_in_schema=False)
def voice_phone_page(senior_id: str) -> HTMLResponse:
    """말하기·받은 글·사진 보내기가 되는 폰 리모컨 (frontend 빌드본 dist/remote.html, 코드 frontend/src/remote).

    TV 화면(/voice/tv)과 같은 ?room= 으로 열면 같은 방. 이 서버의 중계(/api/zones/relay)에 붙는다."""
    page = _ZONE_TV / "remote.html"
    if not page.is_file():
        raise HTTPException(status_code=404, detail="폰 리모컨 빌드본 없음: frontend 에서 pnpm build")
    html = page.read_text(encoding="utf-8")
    return HTMLResponse(
        html.replace("<head>", "<head>\n    " + _PHONE_HERE, 1), headers={"Cache-Control": "no-cache"}
    )


@router.get("/{senior_id}/voice/remote", response_class=HTMLResponse, include_in_schema=False)
def voice_remote_page(senior_id: str) -> HTMLResponse:
    """폰 리모컨 시험 화면: 같은 서버 예비 중계(/api/zones/relay)로 TV 확인 화면(/voice/tv)에 버튼을 보냄. 다른 기기(폰)에서도 됨."""
    return HTMLResponse((_PREVIEW / "remote.html").read_text(encoding="utf-8"))
