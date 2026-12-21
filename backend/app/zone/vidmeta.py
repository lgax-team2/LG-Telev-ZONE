"""영상 정보 카드: 유튜브 영상 하나의 제목·설명·태그를 Claude 가 한 번 읽어 정리해 둔 것 (12/15 사용자).

왜: 제목만으로는 '전남 고흥 … 방어' 의 '방어', '이탈리아 남부의 전설' 의 '전설' 처럼 엉뚱한 낱말을 곳으로 답함.
영상 설명에는 찾아간 곳·나온 사람·부른 노래·다룬 음식이 글로 적혀 있음 → 한 번 읽혀 저장하고 My Point 답에 먼저 씀.
자막은 못 씀 (YouTube captions.download 는 영상 주인 OAuth 가 있어야 함).

- 근거는 제목·설명·태그에 **글자로 쓰인 것만**. Claude 가 낸 이름도 그 글자에 없으면 버림 (지어내기 X)
- 곳은 placename.placey 로 한 번 더 거름 (음식·생선·동물·보통 낱말 X)
- 모델: 기본 Haiku(env.ai_model), 여행 영상인데 곳이 안 나오거나 많이 걸러진 '애매한 것'만 상위 모델로 한 번 더
- 저장: video_meta.json (저장소에 커밋 → 키 없는 서버도 씀) + data/zone_video_meta.db.json (서버가 그때그때 만든 것)

한 번에 만들기 (키가 있는 PC, backend/.env 에 ANTHROPIC_API_KEY·ALLOW_PAID_LLM=true, 있으면 ZONE_YOUTUBE_API_KEY):
    cd backend && uv run python -m app.zone.vidmeta            # 데모·ZONE 영상 전부 (이미 만든 건 건너뜀)
    cd backend && uv run python -m app.zone.vidmeta --limit 5  # 몇 개만 시험
키 값은 화면·파일에 남기지 않는다.
"""

import argparse
import json
import logging
import re
import sys
import threading
import urllib.parse
from collections.abc import Callable, Iterable
from functools import lru_cache
from pathlib import Path

from . import placename as P
from .env import env

log = logging.getLogger(__name__)

HERE = Path(__file__).parent
BOOK = HERE / "video_meta.json"
LIVE = Path(__file__).resolve().parents[2] / "data" / "zone_video_meta.db.json"
API = "https://www.googleapis.com/youtube/v3/videos"
VERSION = 1
LISTS = ("places", "animals", "foods", "people", "songs")
HINTS = ("travel_plan", "recipe", "concert", "guide", "album")
DESC_MAX = 1800  # 설명 앞부분만 (뒤는 보통 구독·저작권 안내)
CAP_USD = 5.0  # 한 번 만들 때 상한

SCHEMA = {
    "type": "object",
    "properties": {
        **{k: {"type": "array", "items": {"type": "string"}} for k in LISTS},
        "summary": {"type": "string"},
        "hints": {"type": "array", "items": {"type": "string", "enum": list(HINTS)}},
    },
    "required": [*LISTS, "summary", "hints"],
    "additionalProperties": False,
}
PROMPT = """TV 영상 정보 정리. 아래 유튜브 영상의 제목·설명·태그에 **글자로 그대로 쓰여 있는 것만** 뽑아 주세요.
- places: 영상이 찾아간 곳(나라·도시·지역·섬·산·관광지). 구체적인 곳 먼저, 최대 4.
  음식·생선(방어 등)·동물·사람·프로그램 이름·'전설'·'겨울 바다' 같은 보통 낱말은 곳이 아님.
- animals: 영상에 나오는 동물 이름, 최대 4
- foods: 영상에서 다루는 음식·요리·식재료, 최대 4
- people: 출연자·진행자·내레이터·가수 이름, 최대 4
- songs: 부른 노래 제목, 최대 6
- summary: 어르신께 말로 들려줄 한 문장 (45자 안팎, '~요' 존댓말, 위 글에 있는 사실만)
- hints: 이어 쓸 기능 — travel_plan 여행 계획 · recipe 레시피 · concert 공연 일정 · guide 취미 가이드 · album 동물 앨범
없는 건 빈 목록. 짐작해서 넣지 마세요.

ZONE: {zone}
제목: {title}
채널: {channel}
태그: {tags}
설명:
{desc}"""

_LOCK = threading.Lock()
_PENDING: set[str] = set()
# 서버가 뒤에서 만드는 상태 (…/tv/vidmeta 로 봄): 만든 수·실패·검색으로 채운 수·멈춘 이유
STATUS: dict = {"made": 0, "failed": 0, "web": 0, "stopped": "", "running": False}


# ---------- 읽기 (네트워크 없음) ----------


@lru_cache(maxsize=1)
def _book() -> dict:
    try:
        return json.loads(BOOK.read_text(encoding="utf-8")).get("videos", {})
    except (OSError, ValueError):
        return {}


def _live() -> dict:
    try:
        return json.loads(LIVE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


_LIVE_MEMO: dict = {}


def get(video_id: str | None) -> dict | None:
    """그 영상의 정보 카드. 없으면 None."""
    if not video_id:
        return None
    hit = _book().get(video_id) or _LIVE_MEMO.get(video_id)
    if hit is None and not _LIVE_MEMO:
        _LIVE_MEMO.update(_live())
        hit = _LIVE_MEMO.get(video_id)
    return hit


def by_title(title: str) -> dict | None:
    """영상 id 를 모를 때 제목으로 (확인 화면 예시 방송 등)."""
    t = _norm(title)
    if not t:
        return None
    for d in (_book(), _LIVE_MEMO or _live()):
        for m in d.values():
            if _norm(m.get("title", "")) == t:
                return m
    return None


def place_thumb(name: str, hint: str = "", video_id: str | None = None) -> str:
    """곳 이름 → 그 곳이 나온 영상의 유튜브 썸네일 주소 (12/17 녹화: 사진 없는 곳이 '지금 보는 방송' 그림(체코)으로 나옴).
    video_id 가 그 곳이 나온 영상이면 그것, 아니면 제목 단서(hint, 줄임표 앞)가 든 영상 → 그 곳이 나온 첫 영상. 없으면 빈 글자."""
    n = name.strip()
    if not n:
        return ""
    url = "https://i.ytimg.com/vi/{}/hqdefault.jpg"
    if video_id and n in ((get(video_id) or {}).get("places") or []):
        return url.format(video_id)
    h = _norm(hint.split("…")[0])
    first = ""
    for d in (_book(), _LIVE_MEMO or _live()):
        for vid, m in d.items():
            if n not in (m.get("places") or []):
                continue
            if h and h in _norm(m.get("title", "")):
                return url.format(vid)
            first = first or vid
    return url.format(first) if first else ""


def food_hint(dish: str) -> str:
    """그 음식이 나온 영상의 한 줄 설명 (요리법 AI 가 모르는 지역 음식을 짐작 대신 설명으로 알게). 없으면 빈 글자."""
    n = dish.strip()
    for d in (_book(), _LIVE_MEMO or _live()):
        for m in d.values():
            if n and n in (m.get("foods") or []):
                return " / ".join(x for x in (m.get("title", ""), m.get("summary", "")) if x)
    return ""


def _norm(s: str) -> str:
    return re.sub(r"\s+", "", s or "")


# ---------- 만들기 ----------


def snippets(ids: list[str], key: str, opener: Callable | None = None) -> dict[str, dict]:
    """YouTube videos.list (50개씩, 1 단위/호출). {id: {title, description, tags, channel}}"""
    if opener is None:
        from ..data.sources.http import urllib_opener as opener
    out: dict[str, dict] = {}
    for i in range(0, len(ids), 50):
        q = urllib.parse.urlencode({"part": "snippet", "id": ",".join(ids[i : i + 50]), "key": key})
        try:
            items = json.loads(opener(f"{API}?{q}", {"User-Agent": "lg-zone-preview/0.1"}, 10.0)).get(
                "items", []
            )
        except (OSError, ValueError) as e:  # 키 값은 남기지 않음
            log.warning("영상 설명 받기 실패: %s", type(e).__name__)
            continue
        for it in items:
            s = it.get("snippet") or {}
            out[it.get("id", "")] = {
                "title": s.get("title", ""),
                "description": s.get("description", ""),
                "tags": s.get("tags") or [],
                "channel": s.get("channelTitle", ""),
            }
    return out


def _in(name: str, text: str) -> bool:
    return bool(name) and _norm(name) in text


# 12/21 전수 점검: 음식 칸에 들어왔던 음식 아닌 말 (레시피 버튼·"무슨 음식" 답에 '껌'·'맷돌'이 뜨던 것)
NOT_FOOD = {
    "껌",
    "빙그레",
    "맷돌",
    "산골",
    "야시장",
    "수라간",
    "이모카세",
    "음식",
    "장",
    "조",
    "무",
    "알긴산",
    "울릉도 특식 사료",
    "종이냄비 요리",
    "산지오베제",
    "독옷",
}


def clean(raw: dict, text: str) -> tuple[dict, int]:
    """Claude 답 거르기. (정리된 카드, 버린 이름 수). text = 제목+설명+태그 (띄어쓰기 없앤 것)."""
    out: dict = {}
    dropped = 0
    for k in LISTS:
        keep: list[str] = []
        for n in raw.get(k) or []:
            n = str(n).strip()
            ok = _in(n, text) and 1 <= len(n) <= 30 and n not in keep
            if ok and k == "places":
                ok = P.placey(n) or (
                    text.count(_norm(n)) >= 2 and P._ok(n) and not P.foods(n) and not P.animals(n)
                )
            elif ok and k == "foods":
                ok = P.valid(n, "food") and n not in NOT_FOOD
            elif ok and k == "people":
                ok = 2 <= len(n) <= 12
            if ok:
                keep.append(n)
            elif n:
                dropped += 1
        out[k] = keep[: 6 if k == "songs" else 4]
    out["summary"] = str(raw.get("summary") or "").strip()[:80]
    out["hints"] = [h for h in raw.get("hints") or [] if h in HINTS]
    return out, dropped


def _ask(llm, v: dict) -> dict:
    prompt = PROMPT.format(
        zone=v.get("zone", ""),
        title=v.get("title", ""),
        channel=v.get("channel", ""),
        tags=", ".join(v.get("tags") or [])[:300],
        desc=(v.get("description") or "")[:DESC_MAX] or "(설명 없음)",
    )
    return json.loads(llm.ask_json(prompt, SCHEMA))


def extract(v: dict, llm, strong=None) -> dict:
    """영상 하나 → 정보 카드. 애매하면(여행인데 곳 없음·이름 2개 이상 버림) strong 모델로 한 번 더."""
    text = _norm(" ".join([v.get("title", ""), v.get("description", ""), " ".join(v.get("tags") or [])]))
    card, dropped = clean(_ask(llm, v), text)
    model = llm.judge_model
    vague = (v.get("zone") == "travel" and not card["places"]) or dropped >= 2
    if vague and strong is not None:
        try:
            card2, dropped2 = clean(_ask(strong, v), text)
            if sum(len(card2[k]) for k in LISTS) >= sum(len(card[k]) for k in LISTS) and dropped2 <= dropped:
                card, model = card2, strong.judge_model
        except Exception as e:  # noqa: BLE001 — 상위 모델 실패면 Haiku 답 그대로
            log.warning("상위 모델 재확인 실패: %s", e)
    return {
        **card,
        "title": v.get("title", ""),
        "zone": v.get("zone", ""),
        "from": "title+description" if v.get("description") else "title",
        "model": model,
        "v": VERSION,
    }


def empty(card: dict) -> bool:
    return not card.get("summary") and not any(card.get(k) for k in LISTS)


def retry(card: dict) -> bool:
    """비어 있는데 아직 웹 검색을 안 해 본 카드 = 다시 (12/15 사용자: 빠진 것 검색해서라도 채움)."""
    return empty(card) and not card.get("web_tried") and card.get("from") != "web"


WEB_PROMPT = (
    "유튜브 영상 '{title}'(채널 {channel})이 다루는 내용을 찾아 한국어로 두세 문장으로 알려 주세요. "
    "찾아간 곳·나온 사람·음식·노래·동물 이름이 있으면 그대로 쓰고, 찾지 못하면 '찾지 못했어요'라고만 하세요."
)


def from_web(v: dict, llm) -> dict | None:
    """제목·설명으로 아무것도 못 얻은 영상: 웹 검색 → 출처가 붙은 문장만 '설명'으로 삼아 같은 규칙(글에 쓰인 것만)으로 다시 정리."""
    from .web import _grounded

    res = llm.search(WEB_PROMPT.format(title=v.get("title", ""), channel=v.get("channel", "")))
    if "찾지 못" in (res.text or "") or not res.sources:
        return None
    text = _grounded(res) or res.text
    card = extract({**v, "description": text}, llm)
    if empty(card):
        return None
    STATUS["web"] += 1
    return {**card, "from": "web", "sources": [s.uri for s in res.sources[:3]]}


def _llms(cap: float):
    from ..data.enrich.llm import ClaudeAdapter
    from ..settings import settings
    from .adapters import ZoneGate

    gate = ZoneGate(cap)
    haiku = ClaudeAdapter(gate, judge_model=env.ai_model)
    strong = ClaudeAdapter(gate, judge_model=settings.claude_search_model)
    return gate, haiku, strong


def pool_videos() -> list[dict]:
    """데모·ZONE 영상 + 유튜브로 찾아 둔 영상 (id 같은 건 한 번)."""
    seen: dict[str, dict] = {}
    for f in ("video_pool.json", "demo_videos.json"):
        d = json.loads((HERE / f).read_text(encoding="utf-8"))
        for v in d.get("videos", d) if isinstance(d, dict) else d:
            if v.get("id") and v["id"] not in seen:
                seen[v["id"]] = {
                    "id": v["id"],
                    "title": v.get("title", ""),
                    "channel": v.get("channel", ""),
                    "zone": v.get("zone", ""),
                }
    try:
        from .ytsearch import table

        for hit in table().values():
            if hit and hit.get("id") and hit["id"] not in seen:
                seen[hit["id"]] = {
                    "id": hit["id"],
                    "title": hit.get("title", ""),
                    "channel": hit.get("channel", ""),
                    "zone": "",
                }
    except Exception as e:  # noqa: BLE001 — 찾아 둔 표가 없어도 데모 영상은 그대로
        log.warning("찾아 둔 영상 표 못 읽음: %s", e)
    return list(seen.values())


def build(
    videos: Iterable[dict],
    have: dict,
    llm,
    strong=None,
    key: str = "",
    opener=None,
    save=None,
    every: int = 20,
    web_ok: bool = False,
) -> dict:
    """have 에 없는 영상만 만들어 have 에 넣음. key 가 있으면 설명·태그도 받아 같이 읽힘."""
    todo = [
        v
        for v in videos
        if v["id"] not in have or have[v["id"]].get("v") != VERSION or (web_ok and retry(have[v["id"]]))
    ]
    if key and todo:
        got = snippets([v["id"] for v in todo], key, opener)
        todo = [{**v, **{k: x for k, x in got.get(v["id"], {}).items() if x}} for v in todo]
    for i, v in enumerate(todo, 1):
        try:
            card = extract(v, llm, strong)
            if empty(card) and web_ok:  # 제목·설명만으로 아무것도 못 얻음 → 웹 검색 (출처 붙은 글만)
                card = from_web(v, llm) or {**card, "web_tried": True}
            have[v["id"]] = card
            STATUS["made"] += 1
        except Exception as e:  # noqa: BLE001 — 하나 실패해도 나머지는 계속 (상한이면 멈춤)
            if type(e).__name__ in ("CostCap", "PaidLlmDisabled"):
                print(f"멈춤: {e}", file=sys.stderr)
                STATUS["stopped"] = type(e).__name__
                break
            STATUS["failed"] += 1
            log.warning("영상 정보 실패 %s: %s", v["id"], e)
        if save and i % every == 0:
            save(have)
    if save:
        save(have)
    return have


def _save_book(have: dict) -> None:
    body = {
        "_설명": "영상 정보 카드 (vidmeta.py). 제목·설명·태그에 쓰인 것만. 만들기: uv run python -m app.zone.vidmeta",
        "videos": dict(sorted(have.items())),
    }
    BOOK.write_text(json.dumps(body, ensure_ascii=False, indent=1), encoding="utf-8")
    _book.cache_clear()


def _save_live(have: dict) -> None:
    with _LOCK:
        try:
            LIVE.parent.mkdir(parents=True, exist_ok=True)
            LIVE.write_text(json.dumps(have, ensure_ascii=False), encoding="utf-8")
        except OSError:
            pass


def can_make() -> bool:
    from ..settings import settings

    return env.real("ai") and bool(settings.anthropic_api_key) and settings.allow_paid_llm


def ensure(videos: list[dict]) -> None:
    """서버가 뒤에서: 정보 카드가 없는 영상만 만들어 둠 (응답은 안 기다림, 키·유료 스위치 없으면 아무것도 안 함)."""
    if not can_make():
        return
    with _LOCK:
        todo = [
            v
            for v in videos
            if v.get("id") and (not (c := get(v["id"])) or retry(c)) and v["id"] not in _PENDING
        ]
        _PENDING.update(v["id"] for v in todo)
    if not todo:
        return

    def run() -> None:
        try:
            _, llm, strong = _llms(env.vidmeta_cap_usd)
            key = env.youtube_api_key.get_secret_value() if env.real("youtube") else ""
            if not _LIVE_MEMO:
                _LIVE_MEMO.update(_live())
            STATUS.update(running=True, stopped="")
            build(todo, _LIVE_MEMO, llm, strong, key=key, save=_save_live, web_ok=True)
        except Exception as e:  # noqa: BLE001
            log.warning("영상 정보 뒤에서 만들기 실패: %s", e)
            STATUS["stopped"] = type(e).__name__
        finally:
            STATUS["running"] = False
            with _LOCK:
                _PENDING.difference_update(v["id"] for v in todo)

    threading.Thread(target=run, daemon=True).start()


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="영상 정보 카드 만들기 (video_meta.json)")
    ap.add_argument("--limit", type=int, default=0, help="몇 개만 (시험)")
    ap.add_argument("--cap", type=float, default=CAP_USD, help="쓸 돈 상한 (달러)")
    ap.add_argument("--force", action="store_true", help="이미 만든 것도 다시")
    a = ap.parse_args(argv)
    if not can_make():
        raise SystemExit(
            "backend/.env 에 ANTHROPIC_API_KEY·ALLOW_PAID_LLM=true·ZONE_AI=claude 가 있어야 해요."
        )
    key = env.youtube_api_key.get_secret_value()
    if not key:
        print("ZONE_YOUTUBE_API_KEY 없음 → 제목만 읽힘 (설명 없이)", file=sys.stderr)
    have = {} if a.force else dict(_book())
    vids = pool_videos()
    todo = [v for v in vids if v["id"] not in have]
    if a.limit:
        todo = todo[: a.limit]
    gate, llm, strong = _llms(a.cap)
    print(f"영상 {len(vids)}개 중 새로 {len(todo)}개 만들기", file=sys.stderr)
    build(todo, have, llm, strong, key=key, save=_save_book)
    up = sum(1 for v in have.values() if v.get("model") != env.ai_model)
    print(
        f"끝: 카드 {len(have)}개 · 호출 {gate.calls}번 · ${gate.spent:.3f} · 상위 모델로 고친 것 {up}개",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
