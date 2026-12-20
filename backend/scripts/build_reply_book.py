"""My Point 답 장부 미리 채우기 (app/zone/reply_book.py).

배포 서버(또는 로컬 서버)에 시연 날짜의 모든 칸을 한 번씩 물어 받은 답을 app/zone/reply_book.json 에 적는다.
사용: uv run python scripts/build_reply_book.py [서버주소] [--workers 8]
편성표·영상 정보를 바꾼 뒤에는 다시 돌릴 것 (장부는 그 시점의 답).
"""

import argparse
import concurrent.futures as cf
import itertools
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.zone import reply_book as book

DAY, CLOCK = "2026-12-11", "13:05"
QUESTIONS = {
    "place": "저기 어디야",
    "food": "저게 무슨 음식이야",
    "who": "저 사람 누구야",
    "song": "이 노래 뭐야",
}
enc = urllib.parse.quote


def call(base, path, body=None):
    r = urllib.request.Request(
        base + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"content-type": "application/json"},
    )
    for i in range(3):  # 504·끊김은 두 번 더
        try:
            return json.load(urllib.request.urlopen(r, timeout=120))
        except Exception:
            if i == 2:
                raise
            time.sleep(3 * (i + 1))


def items_of(base, genres):
    p = call(base, "/demo1/tv/plan", {"genres": genres, "date": DAY, "clock": CLOCK})
    out = list(p.get("day") or [])
    for z in p.get("zones") or []:
        out += z.get("items") or []
        for t in (z.get("deeper"), z.get("wider")):
            if t:
                out += t.get("items") or []
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("server", nargs="?", default="https://d3gg6c84ek76tu.cloudfront.net")
    ap.add_argument("--workers", type=int, default=3, help="서버가 504 를 내면 줄일 것")
    ap.add_argument("--pairs", action="store_true", help="장르 두 개 조합까지 (칸이 많이 늘어남)")
    a = ap.parse_args()
    z = a.server.rstrip("/") + "/api/zones"
    names = [g for g in call(z, "/demo1/tv/setup").get("genres", [])] if False else None
    from app.zone.tvplan import SETUP_GENRES

    names = list(SETUP_GENRES)
    combos = [[n] for n in names] + (
        [list(c) for c in itertools.combinations(names[:5], 2)] if a.pairs else []
    )
    seen, jobs = set(), []
    for g in combos:
        try:
            its = items_of(z, g)
        except Exception as e:  # noqa: BLE001
            print("편성 실패", g, e)
            continue
        for it in its:
            v = it.get("video") or {}
            k = (it["title"], v.get("id"), it.get("program_id") if it.get("source") == "live" else None)
            if k not in seen:
                seen.add(k)
                jobs.append(it)
    print("칸", len(jobs))
    answers = {
        k: v
        for k, v in (
            json.loads(book.SEED.read_text("utf-8")).get("answers", {}) if book.SEED.exists() else {}
        ).items()
    }
    print("이미 있는 답", len(answers))

    def save():
        out = {
            "_설명": "시연 날짜(12/11) 칸의 My Point 답 장부. scripts/build_reply_book.py 로 만듦. reply_book.py 가 먼저 씀",
            "answers": answers,
        }
        book.SEED.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    def one(it):
        v = it.get("video") or {}
        live = it.get("source") == "live" and it.get("program_id")
        th = (it.get("themes") or ["culture"])[0]
        pid = str(it["program_id"]) if live else None
        t = None if live else it["title"]
        q0 = f"program_id={enc(pid)}" if live else f"title={enc(t)}&theme={th}"
        got = {}
        if book.key_where(t, "", th, pid) in answers and book.key_ask(t, "who", th, pid) in answers:
            return got
        try:
            if v.get("title"):
                d = call(z, f"/s1/features/point?{q0}&video={enc(v['title'][:300])}")
                got[book.key_point(t, v["title"][:300], th, pid)] = d
            d = call(z, f"/s1/features/where?{q0}")
            got[book.key_where(t, "", th, pid)] = d
            for kind, q in QUESTIONS.items():
                d = call(z, f"/s1/features/ask?q={enc(q)}&{q0}")
                if d.get("kind") == kind:
                    got[book.key_ask(t, kind, th, pid)] = d
        except Exception as e:  # noqa: BLE001
            print("실패", it["title"][:30], e)
        return got

    n = 0
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for got in ex.map(one, jobs):
            answers.update({k: d for k, d in got.items() if d.get("status") not in (None, "error")})
            n += 1
            if n % 10 == 0:
                save()
                print("진행", n, "/", len(jobs), "장부", len(answers), flush=True)
    save()
    print("장부", len(answers), "개 →", book.SEED)


if __name__ == "__main__":
    main()
