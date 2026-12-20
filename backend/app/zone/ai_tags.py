"""AI 주제 표시: 편성표 방송마다 LLM 이 세부 주제(집밥·국내여행·옛가요·동물 …)를 미리 붙여 둔다 (12/18).

왜: U+ 편성표 장르는 '교양'이 40% (12/1~18 복사본 93,532편 중 37,566편)라, 장르만으로는 어느 ZONE 에 들지 모른다.
사람이 붙인 이름 목록(tags.json)은 87개뿐 → 나머지는 제목 낱말이 우연히 맞아야 ZONE 에 들어갔다.
여기서는 제목·장르·채널·소개글을 LLM(Haiku)에게 보여 주고 정해진 세부 주제 목록 안에서만 고르게 해 ai_tags.json 에 저장한다.

- 편성할 때는 LLM 을 부르지 않는다: 저장된 표를 읽기만 (속도 영향 = 사전 찾기 한 번, 결과는 lru_cache)
- 사람 목록(tags.json)이 있으면 그것이 먼저. AI 표시는 사람 목록에 없는 방송에만
- 테마의 빼기 규칙(영화 채널·not_keywords·not_genres·스포츠 대회 이름)은 AI 표시보다 먼저 적용 → AI 가 틀려도 이 규칙은 못 넘음
- 뉴스·드라마·예능·스포츠처럼 편성표 장르가 이미 정확한 주제는 AI 가 못 붙임 (AI_FACETS 밖)
- **기본 꺼짐** (12/18 사용자: 편성은 규칙·점수 엔진, AI 는 꽂을 수 있는 자리로만). backend/.env 에 ZONE_AI_TAGS=on 일 때만 씀
- 파일이 없거나 깨졌거나 꺼져 있으면 빈 표 → 예전 규칙 그대로

만들기 (유료, 사람 PC 에서): cd backend && uv run python -m app.zone.ai_tags --db data/team_snapshot.db [--limit 80] [--cap 5]
  backend/.env 에 ANTHROPIC_API_KEY · ALLOW_PAID_LLM=true 가 있어야 함. 이미 붙인 제목은 건너뜀 (--force 면 다시).
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from functools import lru_cache
from pathlib import Path

FILE = Path(__file__).parent / "ai_tags.json"

# AI 가 붙일 수 있는 세부 주제 = 장르만으로 못 가르는 것만 (themes.FACETS 와 같은 글자)
AI_FACETS: dict[str, str] = {
    "집밥": "집에서 해 먹는 요리법·반찬·밥상",
    "맛집": "식당·맛집 찾아가기, 먹방",
    "향토음식": "지역 고유 음식·제철 음식",
    "시장": "전통시장·장터 이야기",
    "국내여행": "우리나라 지역·마을·자연 여행기",
    "해외여행": "외국 여행기·세계 기행",
    "문화유산": "역사 유적·전통 문화·박물관",
    "옛드라마": "방영된 지 오래된 옛 드라마 재방송",
    "옛가요": "7080·그 시절 가요 무대",
    "옛이야기": "그 시절 생활·추억을 되돌아보는 이야기",
    "트로트": "트로트 무대·경연",
    "취미": "공예·원예·서예·그림·악기 같은 취미 배우기",
    "건강": "건강 정보·질병 예방·의학 상식",
    "클래식": "클래식 음악 공연",
    "국악": "국악·판소리 공연",
    "운동": "따라 하는 체조·요가·걷기 같은 생활 운동",
    "동물": "동물·반려동물·야생 동물",
    "연애": "연애·맞선·커플 리얼리티",
}

SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "i": {"type": "integer"},
                    "facets": {"type": "array", "items": {"type": "string", "enum": list(AI_FACETS)}},
                },
                "required": ["i", "facets"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["items"],
    "additionalProperties": False,
}

PROMPT = """TV 편성표의 방송마다, 아래 '주제 목록' 중 그 방송의 주된 내용에 해당하는 주제를 고르세요.
- 제목·장르·채널·소개글에서 분명히 드러날 때만 고르세요. 애매하면 빈 목록 [] 으로 두세요.
- 한 방송에 0~2개. 잠깐 스치는 내용(뉴스 속 날씨, 예능 속 먹는 장면)은 주된 내용이 아닙니다.
- 어린이·교육(영어·수학)·부동산·주식·종교·쇼핑 방송은 [] 입니다.
- '옛드라마'는 방영된 지 오래된 드라마의 재방송일 때만, '옛가요'는 그 시절 노래를 다루는 무대일 때만.

주제 목록:
{facets}

방송 (i 번호 그대로 돌려주세요):
{items}
"""

BATCH = 40
SKIP_CHANNELS = frozenset({"DOG TV"})  # 사람이 아니라 개가 보는 채널 (12/18 표본 점검에서 '동물'로 붙음)

# 편성표 장르와 안 맞는 AI 주제는 버림 (12/18 점검: 스키 중계 → '운동', 경제 뉴스 → '맛집' 같은 오답)
_EDU = ("교양", "다큐")
FACET_GENRES: dict[str, tuple[str, ...]] = {
    **dict.fromkeys(("집밥", "맛집", "향토음식", "시장"), (*_EDU, "예능", "요리", "취미")),
    **dict.fromkeys(("국내여행", "해외여행", "문화유산"), (*_EDU, "예능")),
    "옛드라마": ("드라마", "사극"),
    "옛가요": ("트로트", "예능", *_EDU),
    "트로트": ("트로트", "예능"),
    "옛이야기": _EDU,
    **dict.fromkeys(("취미", "건강"), (*_EDU, "취미", "건강")),
    **dict.fromkeys(("클래식", "국악"), (*_EDU, "트로트", "취미")),
    "운동": (*_EDU, "건강", "취미"),
    "동물": (*_EDU, "예능"),
    "연애": ("예능",),
}
ADULT_WORDS = ("19금", "49금", "성인", "에로")


def guard(title: str, genre: str, facets: list[str]) -> list[str]:
    """AI 답에 거는 규칙: 한글 제목만(외국어 방송은 오답이 많고 시니어 편성에서도 뒤로 밀림)·성인물 X·장르와 맞는 주제만."""
    if not any("가" <= ch <= "힣" for ch in title or "") or any(w in (title or "") for w in ADULT_WORDS):
        return []
    return [f for f in facets if genre in FACET_GENRES.get(f, ())]


def norm(text: str | None) -> str:
    return "".join((text or "").split()).lower()


def _enabled() -> bool:
    return os.environ.get("ZONE_AI_TAGS", "off").strip().lower() in ("on", "1", "true", "yes")


@lru_cache(maxsize=1)
def table() -> dict[str, tuple[str, ...]]:
    """norm(제목) → AI 세부 주제. 못 읽으면 빈 표 (예전 규칙 그대로)."""
    if not _enabled():
        return {}
    try:
        rows = json.loads(FILE.read_text(encoding="utf-8")).get("programs", {})
    except (OSError, ValueError, AttributeError):
        return {}
    out: dict[str, tuple[str, ...]] = {}
    for key, facets in (
        rows.items() if isinstance(rows, dict) else ()
    ):  # (검수 통과한 것만 programs 에 남아 있음)
        good = tuple(dict.fromkeys(f for f in facets or () if f in AI_FACETS))[:2]
        if good:
            out[norm(key)] = good
    return out


def facets_for(title: str | None) -> tuple[str, ...]:
    """제목 → AI 가 붙인 세부 주제 (없으면 ())."""
    return table().get(norm(title), ())


# ───────── 만들기 (오프라인, 유료) ─────────


def _rows(db: str) -> list[dict]:
    """제목마다 한 줄: 가장 흔한 장르·채널, 가장 긴 소개글 앞부분."""
    c = sqlite3.connect(db)
    q = """
      select title, genre, channel_id, coalesce(description, '')
      from programs where title is not null and title != ''
    """
    by: dict[str, dict] = {}
    for title, genre, ch, desc in c.execute(q):
        r = by.setdefault(norm(title), {"title": title, "genre": {}, "ch": {}, "desc": ""})
        r["genre"][genre] = r["genre"].get(genre, 0) + 1
        r["ch"][ch] = r["ch"].get(ch, 0) + 1
        if len(desc) > len(r["desc"]):
            r["desc"] = desc
    c.close()
    out = []
    for key, r in sorted(by.items()):
        if max(r["ch"], key=r["ch"].get) in SKIP_CHANNELS:
            continue
        out.append(
            {
                "key": key,
                "title": r["title"],
                "genre": max(r["genre"], key=r["genre"].get) or "",
                "channel": max(r["ch"], key=r["ch"].get) or "",
                "desc": " ".join(r["desc"].split())[:120],
            }
        )
    return out


def _prompt(batch: list[dict]) -> str:
    facets = "\n".join(f"- {k}: {v}" for k, v in AI_FACETS.items())
    items = "\n".join(
        json.dumps(
            {"i": i, "제목": b["title"], "장르": b["genre"], "채널": b["channel"], "소개": b["desc"]},
            ensure_ascii=False,
        )
        for i, b in enumerate(batch)
    )
    return PROMPT.format(facets=facets, items=items)


def parse(raw: str, batch: list[dict]) -> dict[str, list[str]]:
    """LLM 답 → {key: [주제]}. 목록 밖 주제·번호는 버림. 답이 깨지면 {} (그 묶음은 다음 실행 때 다시)."""
    try:
        items = json.loads(raw)["items"]
    except (ValueError, KeyError, TypeError):
        return {}
    out: dict[str, list[str]] = {}
    for it in items if isinstance(items, list) else ():
        if not isinstance(it, dict):
            continue
        i = it.get("i")
        if not isinstance(i, int) or not 0 <= i < len(batch):
            continue
        good = [f for f in it.get("facets") or [] if f in AI_FACETS]
        out[batch[i]["key"]] = list(dict.fromkeys(good))[:2]
    return out


VERIFY_PROMPT = """시니어(60~70대)용 TV 의 주제별 채널에 방송을 넣으려 합니다. 방송마다 붙은 주제가 그 방송의 '주된 내용'이 맞는지 검수하세요.
- 맞으면 ok=true. 주제와 일부만 겹치거나(예: 부동산 예능에 '국내여행', 사건 다시보기에 '옛이야기', 일상 관찰 예능에 '연애'), 
  어린이용이거나, 확신이 없으면 ok=false.
- 주제 뜻:
{facets}

방송 (i 번호 그대로):
{items}
"""

VERIFY_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"i": {"type": "integer"}, "ok": {"type": "boolean"}},
                "required": ["i", "ok"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["items"],
    "additionalProperties": False,
}


def verify_items(rows: list[dict], book: dict) -> list[dict]:
    """검수할 (제목, 주제) 한 쌍씩. 이미 검수한 쌍은 빼고."""
    done = set(book.get("verified", [])) | set(book.get("rejected", []))
    out = []
    for r in rows:
        for f in book.get("programs", {}).get(r["key"], []):
            pair = f"{r['key']}|{f}"
            if pair not in done:
                out.append({**r, "facet": f, "pair": pair})
    return out


def parse_verify(raw: str, batch: list[dict]) -> dict[str, bool]:
    try:
        items = json.loads(raw)["items"]
    except (ValueError, KeyError, TypeError):
        return {}
    out = {}
    for it in items if isinstance(items, list) else ():
        i = it.get("i") if isinstance(it, dict) else None
        if isinstance(i, int) and 0 <= i < len(batch) and isinstance(it.get("ok"), bool):
            out[batch[i]["pair"]] = it["ok"]
    return out


def _load_book() -> dict:
    try:
        d = json.loads(FILE.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(book: dict) -> None:
    tmp = FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(book, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    tmp.replace(FILE)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="AI 주제 표시 만들기 (ai_tags.json)")
    ap.add_argument("--db", required=True, help="편성표 DB (예: data/team_snapshot.db)")
    ap.add_argument("--limit", type=int, default=0, help="몇 개만 (시험)")
    ap.add_argument("--cap", type=float, default=5.0, help="쓸 돈 상한 (달러)")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--force", action="store_true", help="이미 붙인 것도 다시")
    ap.add_argument(
        "--verify", action="store_true", help="붙인 뒤 상위 모델(Sonnet)로 한 번 더 검수해 틀린 것 빼기"
    )
    ap.add_argument("--clean", action="store_true", help="LLM 안 부르고 규칙(guard)만 다시 걸기")
    a = ap.parse_args(argv)

    from ..data.enrich.llm import ClaudeAdapter
    from ..settings import settings
    from .adapters import ZoneGate
    from .env import env

    if not a.clean and not (settings.anthropic_api_key and settings.allow_paid_llm):
        raise SystemExit("backend/.env 에 ANTHROPIC_API_KEY · ALLOW_PAID_LLM=true 가 있어야 해요.")
    book = {} if a.force else _load_book()
    done: dict[str, list[str]] = dict(book.get("programs", {})) if not a.force else {}
    checked: set[str] = set(book.get("checked", [])) if not a.force else set()
    all_rows = _rows(a.db)
    by_key = {r["key"]: r for r in all_rows}
    rows = [r for r in all_rows if r["key"] not in checked]
    if a.limit:
        rows = rows[: a.limit]
    if a.clean:
        n0 = sum(len(v) for v in done.values())
        for key in list(done):
            r = by_key.get(key)
            kept = guard(r["title"], r["genre"], done[key]) if r else []
            if kept:
                done[key] = kept
            else:
                done.pop(key)
        book["programs"] = done
        _save(book)
        print(f"규칙 다시 걸기: 주제 {n0} → {sum(len(v) for v in done.values())}개", file=sys.stderr)
        return
    gate = ZoneGate(a.cap)
    llm = ClaudeAdapter(gate, judge_model=env.ai_model)
    batches = [rows[i : i + BATCH] for i in range(0, len(rows), BATCH)]
    print(f"제목 {len(rows)}개 · 묶음 {len(batches)}개 · 모델 {env.ai_model}", file=sys.stderr)
    lock = threading.Lock()
    fails = 0

    def one(batch: list[dict]) -> None:
        nonlocal fails
        try:
            got = parse(llm.ask_json(_prompt(batch), SCHEMA), batch)
        except Exception as e:  # noqa: BLE001 — 한 묶음 실패는 다음 실행 때 다시
            print(f"  실패: {type(e).__name__} {str(e)[:120]}", file=sys.stderr)
            got = {}
        with lock:
            if not got:
                fails += 1
                return
            for key, facets in got.items():
                checked.add(key)
                r = by_key[key]
                facets = guard(r["title"], r["genre"], facets)
                if facets:
                    done[key] = facets
                else:
                    done.pop(key, None)
            book.update(
                {
                    "_설명": "LLM 이 붙인 방송 세부 주제 (app/zone/ai_tags.py). programs = norm(제목) → 주제, "
                    "checked = 물어본 제목 전부(빈 답 포함)",
                    "model": env.ai_model,
                    "made": datetime.now().isoformat(timespec="seconds"),
                    "programs": done,
                    "checked": sorted(checked),
                }
            )
            _save(book)

    with ThreadPoolExecutor(a.workers) as ex:
        list(ex.map(one, batches))
    if a.verify:
        strong = ClaudeAdapter(gate, judge_model=settings.claude_search_model)
        todo = verify_items(all_rows, book)
        vb = [todo[i : i + BATCH] for i in range(0, len(todo), BATCH)]
        print(f"검수 {len(todo)}쌍 · 묶음 {len(vb)}개 · 모델 {strong.judge_model}", file=sys.stderr)
        facets = "\n".join(f"- {k}: {v}" for k, v in AI_FACETS.items())

        def check(batch: list[dict]) -> None:
            nonlocal fails
            items = "\n".join(
                json.dumps(
                    {
                        "i": i,
                        "제목": b["title"],
                        "장르": b["genre"],
                        "채널": b["channel"],
                        "소개": b["desc"],
                        "주제": b["facet"],
                    },
                    ensure_ascii=False,
                )
                for i, b in enumerate(batch)
            )
            try:
                got = parse_verify(
                    strong.ask_json(VERIFY_PROMPT.format(facets=facets, items=items), VERIFY_SCHEMA), batch
                )
            except Exception as e:  # noqa: BLE001
                print(f"  검수 실패: {type(e).__name__} {str(e)[:120]}", file=sys.stderr)
                got = {}
            with lock:
                if not got:
                    fails += 1
                    return
                ok_list = set(book.get("verified", []))
                bad_list = set(book.get("rejected", []))
                for pair, ok in got.items():
                    (ok_list if ok else bad_list).add(pair)
                    if not ok:
                        key, f = pair.split("|", 1)
                        left = [x for x in done.get(key, []) if x != f]
                        if left:
                            done[key] = left
                        else:
                            done.pop(key, None)
                book.update({"programs": done, "verified": sorted(ok_list), "rejected": sorted(bad_list),
                             "verify_model": strong.judge_model})  # fmt: skip
                _save(book)

        with ThreadPoolExecutor(a.workers) as ex:
            list(ex.map(check, vb))
        print(
            f"검수 끝: 통과 {len(book.get('verified', []))}쌍 · 뺌 {len(book.get('rejected', []))}쌍",
            file=sys.stderr,
        )
    print(
        f"끝: 물어본 제목 {len(checked)}개 · 주제 붙은 것 {len(done)}개 · 실패 묶음 {fails}개 · "
        f"호출 {gate.calls}번 · ${gate.spent:.3f}",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
