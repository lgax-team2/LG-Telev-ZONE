"""부스 전에 배포 서버 편성을 미리 짜 두기 (12/21 사용자: 심사위원이 아무 조합이나 골라도 바로 뜨게).

처음 설정에서 고를 수 있는 장르 1개짜리 + 2개짜리 조합을 부스 시간 칸(기본 13:30·15:00 → 열쇠 12:30·15:00)마다
POST …/tv/plan {lite:true} 로 부르고, 진짜 편성(stand_in=false)이 올 때까지 기다린 뒤 다음 조합으로 (서버를 몰아붙이지 않게 하나씩).
서버는 6시간 기억 (tvplan.CACHE_SEC). 배포하면 기억이 지워지므로 마지막 배포 뒤에 돌릴 것.

    uv run python scripts/warm_plans.py                       # 배포 서버, 13:30·15:00 칸, 1·2개 조합
    uv run python scripts/warm_plans.py --clocks 13:30 --max 1 --base http://localhost:8000
"""

from __future__ import annotations

import argparse
import itertools
import json
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.zone.tvplan import SETUP_GENRES

BASE = "https://d3gg6c84ek76tu.cloudfront.net"


def post(url: str, body: dict, timeout: float) -> dict | None:
    req = urllib.request.Request(
        url, data=json.dumps(body).encode(), headers={"content-type": "application/json"}, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except Exception as e:  # noqa: BLE001 — 한 조합이 실패해도 다음 조합으로
        print(f"    ! {type(e).__name__}: {e}", flush=True)
        return None


def warm(base: str, viewer: str, genres: list[str], clock: str, wait: float) -> str:
    url = f"{base}/api/zones/{viewer}/tv/plan"
    body = {"genres": genres, "clock": clock, "lite": True}
    t0 = time.monotonic()
    while time.monotonic() - t0 < wait:
        r = post(url, body, 40)
        if r and not r.get("stand_in"):
            return f"ok {time.monotonic() - t0:.1f}s"
        time.sleep(3)
    return f"늦음 {wait:.0f}s"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--viewer", default="demo1")
    ap.add_argument("--clocks", nargs="+", default=["13:30", "15:00"])
    ap.add_argument("--max", type=int, default=2, help="조합 장르 수 상한 (1 또는 2)")
    ap.add_argument("--wait", type=float, default=90, help="조합 하나를 기다리는 최대 초")
    a = ap.parse_args()
    names = list(SETUP_GENRES)
    combos = [list(c) for n in range(1, a.max + 1) for c in itertools.combinations(names, n)]
    print(f"{len(a.clocks)}칸 × {len(combos)}조합 = {len(a.clocks) * len(combos)}개", flush=True)
    bad = 0
    for clock in a.clocks:
        for i, g in enumerate(combos, 1):
            res = warm(a.base, a.viewer, g, clock, a.wait)
            bad += not res.startswith("ok")
            print(f"[{clock} {i}/{len(combos)}] {'+'.join(g)} → {res}", flush=True)
    print(f"끝. 늦음·실패 {bad}개", flush=True)


if __name__ == "__main__":
    main()
