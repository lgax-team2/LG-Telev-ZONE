"""튜닝 전후 비교용 측정 (읽기 전용). bench 130개 + ZONE 4개를 같은 조건으로 재서 JSON 으로 남긴다.

    uv run python -m bench.tune_base snap                     # a_dev(읽기 전용) → bench/out/tune/a_dev.db (임시 SQLite 사본)
    uv run python -m bench.tune_base run 이름                  # 사본 위에서 bench 130개 + ZONE → bench/out/tune/이름.json
    uv run python -m bench.tune_base run 이름 --set 'FACET_SHARE_BY_ZONE={"travel":0.45}'   # 이번 실행에서만 설정 바꿔 재기
    uv run python -m bench.tune_base compare 이름A 이름B [이름C]   # 결과를 표로 (A → B → C, 첫째와의 차이)
    uv run python -m bench.tune_base snap --channels-from 파일.json --out a_dev_oldchan.db
                                                              # 채널 파생 값(foreign_*)만 옛 값으로 바꾼 사본 (원인 추적용)
    uv run python -m bench.tune_base run 이름 --snap a_dev_oldchan.db

지키는 것
- 팀 DB 는 읽기 전용 연결로 한 번 복사해 올 때만 쓴다 (`snap`). 나머지는 전부 사본(SQLite)이라 팀 DB 에 쓰지 않는다
- 결과·사본은 bench/out/tune/ (bench/.gitignore 의 out/ 라 Git 에 안 올라감). 실제 방송 제목은 결과에 넣지 않고
  숫자와 하루표 지문(편성 칸의 id·시각을 해시한 값)만 남긴다. 지문이 같으면 하루표가 똑같다는 뜻
- 사본에서만 보정: 정렬 순서(programs.id 를 팀 DB 순서로), is_rerun 0/1 → 참·거짓. 앱 코드는 안 고침
- ZONE 은 데모 어르신 s1~s3 × 두 구간(기존 비교용 12/10~13, 새 날짜 12/14~17). 12/18 은 수집일 기준 가장 먼 날짜라 뺌
"""

import argparse
import hashlib
import json
import re
import shutil
import sqlite3
import statistics as st
from datetime import date, datetime
from pathlib import Path
from typing import Any

OUT = Path(__file__).parent / "out" / "tune"
ORDER = OUT / "order.json"
SNAP_TABLES = [
    "channels", "programs", "seniors", "watch_logs", "user_rules", "lg_contents",
    "series", "people", "series_people",
]  # fmt: skip
PERIODS = {
    "기존 12/10~13": [date(2026, 12, d) for d in (10, 11, 12, 13)],
    "새 날짜 12/14~17": [date(2026, 12, d) for d in (14, 15, 16, 17)],
}
SENIORS = ["s1", "s2", "s3"]
THEMES = {"food": "음식", "travel": "여행", "memory": "추억", "culture": "배움"}
ZONE_KEYS = ["min_live", "min_lgch", "min_youtube", "min_ad", "empty", "longest", "switches_per_hour"]
BENCH_KEYS = ["적중률", "낭비분", "빈시간분", "낯선방송비율", "고유좋아할분"]
SPLITS = ["조정용", "검증용"]


# ── 사본 만들기 (팀 DB 읽기 전용) ──


def _team_ro():
    from sqlalchemy import create_engine

    from app.data.team_sync import connect
    from app.settings import settings

    def creator():
        c = connect(settings.team_db_url, read_only=True)
        c.execute("SET search_path TO a_dev")
        c.commit()
        return c

    return create_engine("postgresql+psycopg://", creator=creator, pool_pre_ping=True).execution_options(
        schema_translate_map={None: "a_dev"}
    )


def _conv(v: Any) -> Any:
    if isinstance(v, datetime):
        return f"{v:%Y-%m-%d %H:%M:%S.%f}"
    if isinstance(v, dict | list):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, bool):
        return int(v)
    return v


def snapshot(out_name: str, channels_from: str | None) -> dict[str, Any]:
    """a_dev 를 읽기 전용으로 읽어 SQLite 사본을 만든다. 돌려주는 값 = 데이터 지문 (건수·해시)."""
    from sqlalchemy import create_engine, text

    import app.zone.models  # noqa: F401  (ZONE 표 정의)
    from app.data.team_sync import HASH_COLUMNS, table_hash
    from app.models.db import Base

    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / out_name
    path.unlink(missing_ok=True)
    Base.metadata.create_all(create_engine(f"sqlite:///{path.as_posix()}"))
    lite = sqlite3.connect(path)
    finger: dict[str, Any] = {}
    with _team_ro().connect() as c:
        if c.execute(text("show transaction_read_only")).scalar() != "on":
            raise SystemExit("팀 DB 연결이 읽기 전용이 아님 → 중단")
        ids = [r[0] for r in c.execute(text("select id from a_dev.programs order by id"))]
        ORDER.write_text(json.dumps(ids, ensure_ascii=False), encoding="utf-8")
        rank = {v: i for i, v in enumerate(ids)}
        lite.create_collation(
            "pg", lambda a, b: (rank.get(a, -1) > rank.get(b, -1)) - (rank.get(a, -1) < rank.get(b, -1))
        )
        sql = lite.execute("select sql from sqlite_master where name='programs' and type='table'").fetchone()[
            0
        ]
        new, n = re.subn(r"(\bid\s+VARCHAR)", r"\1 COLLATE pg", sql, count=1)
        if n != 1:
            raise SystemExit("programs 표 정의에서 id 칸을 못 찾음")
        lite.execute("drop table programs")
        lite.execute(new)
        for t in SNAP_TABLES:
            q = "select column_name from information_schema.columns where table_schema='a_dev' and table_name=:t order by ordinal_position"
            cols = [r[0] for r in c.execute(text(q), {"t": t})]
            have = {r[1] for r in lite.execute(f'pragma table_info("{t}")')}
            if not have:
                lite.execute(f'create table "{t}" (' + ", ".join(f'"{x}"' for x in cols) + ")")
            for x in cols:
                if have and x not in have:
                    lite.execute(f'alter table "{t}" add column "{x}"')
            names = ", ".join(f'"{x}"' for x in cols)
            rows = c.execute(text(f'select {names} from a_dev."{t}"'))
            total = 0
            while batch := rows.fetchmany(5000):
                lite.executemany(
                    f'insert into "{t}" ({names}) values ({",".join("?" * len(cols))})',
                    [[_conv(v) for v in r] for r in batch],
                )
                total += len(batch)
            finger[f"행수:{t}"] = total
        for t, cols in HASH_COLUMNS.items():
            rows = c.execute(text(f"select {', '.join(cols)} from a_dev.{t}")).all()
            finger[f"해시:{t}"] = table_hash(rows)[1]
        finger["날짜별"] = {
            str(d): n
            for d, n in c.execute(
                text("select start::date, count(*) from a_dev.programs group by 1 order by 1")
            )
        }
    if channels_from:  # 옛 채널 파생 값으로 되돌린 사본
        old = json.loads(Path(channels_from).read_text(encoding="utf-8"))["channels"]
        for cid, cat, foreign, kids, share, matched in old:
            lite.execute(
                "update channels set category=?, is_foreign=?, is_kids=?, foreign_share=?, foreign_matched=? where id=?",
                (cat, foreign, kids, share, matched, cid),
            )
        finger["채널 파생 값"] = f"{Path(channels_from).name} 의 옛 값으로 교체 ({len(old)}행)"
    lite.commit()
    lite.close()
    finger["사본"] = out_name
    return finger


# ── 사본 위에서 엔진 돌리기 ──


def _sqlite_engine(path: Path, bench: bool):
    from sqlalchemy import create_engine, event

    from app.models.db import make_engine

    rank = {v: i for i, v in enumerate(json.loads(ORDER.read_text(encoding="utf-8")))}

    def collate(c):
        c.create_collation(
            "pg", lambda a, b: (rank.get(a, -1) > rank.get(b, -1)) - (rank.get(a, -1) < rank.get(b, -1))
        )

    if not bench:  # 읽기 전용
        e = create_engine(f"sqlite:///file:{path.as_posix()}?mode=ro&uri=true")
        event.listen(e, "connect", lambda c, _r: collate(c))
        return e
    e = make_engine(str(path))

    def on_connect(c, _r):
        c.isolation_level = (
            None  # 하루표마다 BEGIN/ROLLBACK 을 우리가 직접 (가상 시청자는 되돌려 사본도 그대로)
        )
        collate(c)

    event.listen(e, "connect", on_connect)
    event.listen(e, "begin", lambda conn: conn.exec_driver_sql("BEGIN"))
    return e


def _patch_bool_rerun() -> None:
    """SQLite 는 is_rerun 을 0/1 로 줘서 엔진의 `is False` 판정이 틀어짐 → 사본에서만 참·거짓으로."""
    from dataclasses import replace

    from app.engine_v2 import extra as ex
    from app.engine_v2 import service

    orig = ex.load_extra

    def load_extra(session, day_start):
        x = orig(session, day_start)
        for k, p in list(x.programs.items()):
            if isinstance(p.is_rerun, int):
                x.programs[k] = replace(p, is_rerun=bool(p.is_rerun))
        return x

    service.load_extra = load_extra
    ex.load_extra = load_extra


def _fp(parts: list[Any]) -> str:
    return hashlib.md5(json.dumps(parts, ensure_ascii=False, default=str).encode()).hexdigest()[:10]


def _bench_programs(engine) -> dict[date, list]:
    """bench 시뮬레이터용 편성 (run.load_programs 와 같은 식, 사본의 글자 칸을 값으로 풀어서)."""
    from collections import defaultdict

    from sqlalchemy import text

    from .sim import Prog

    out: dict[date, list] = defaultdict(list)
    q = (
        'select p.id, p.channel_id, p.title, p.series_key, p.genre, p.genres, p.start, p."end", p."cast", '
        "p.rating, c.category, c.is_foreign, c.is_kids, p.episode "
        "from programs p left join channels c on c.id = p.channel_id order by p.start, p.id"
    )
    js = lambda v: tuple(json.loads(v)) if isinstance(v, str) else tuple(v or ())
    with engine.connect() as c:
        for r in c.execute(text(q)):
            p = Prog(
                r[0], r[1], r[2], r[3], r[4], js(r[5]), datetime.fromisoformat(r[6]), datetime.fromisoformat(r[7]),
                js(r[8]), r[9], r[10], bool(r[11]), bool(r[12]), r[13],
            )  # fmt: skip
            out[p.start.date()].append(p)
    return out


def run_bench(snap: Path, work: Path) -> dict[str, Any]:
    from . import run, store

    shutil.copy(snap, work)
    eng = _sqlite_engine(work, bench=True)
    ro = None

    def fetch(table, name, engine=None):  # 가상 시청자·기준 결과가 로컬 파일에 없을 때만 (읽기 전용)
        nonlocal ro
        ro = ro or _team_ro()
        return _orig_fetch(table, name, ro)

    _orig_fetch = store.fetch
    store.fetch = fetch
    run.load_programs = lambda _e: _bench_programs(eng)
    res = run.execute(eng, "v2")
    out: dict[str, Any] = {"git": {k: res[k] for k in ("commit", "branch", "dirty")}, "splits": {}, "fp": {}}
    for split in SPLITS:
        rows = [r["metrics"] for r in res["runs"] if r["split"] == split]
        out["splits"][split] = {"n": len(rows)} | {
            k: round(st.mean(x[k] for x in rows if x.get(k) is not None), 4) for k in BENCH_KEYS
        }
    for r in res["runs"]:
        out["fp"][r["key"]] = _fp([[i["program_id"], i["start"], i["kind"]] for i in r["items"]])
    base = run._read("baseline")
    if base:
        out["baseline"] = {
            split: {
                k: round(st.mean(x["metrics"][k] for x in base["runs"] if x["split"] == split), 4)
                for k in BENCH_KEYS
            }
            for split in SPLITS
        }
    eng.dispose()
    work.unlink(missing_ok=True)
    return out


def _facet_stats(items, view, lookup) -> tuple[float, int, int]:
    """한 편성표의 다양성: (하루 최다 세부 주제 비중, 서로 다른 세부 주제 수, 그중 15분 이상 나온 수). 광고는 뺌."""
    minutes: dict[str, float] = {}
    for i in items:
        if i.source == "ad":
            continue
        m = (min(i.end, view.sleep) - max(i.start, view.wake)).total_seconds() / 60
        if m <= 0:
            continue
        for f in lookup(i):
            minutes[f] = minutes.get(f, 0.0) + m
    awake = (view.sleep - view.wake).total_seconds() / 60
    top = max(minutes.values(), default=0.0) / awake
    return top, len(minutes), sum(v >= 15 for v in minutes.values())


def run_zone(snap: Path) -> dict[str, Any]:
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from app.models.db import LgContent, Program
    from app.zone import eval as zone_eval
    from app.zone import fill, service
    from app.zone.reader import read_day
    from app.zone.themes import BY_KEY, facets_of

    out: dict[str, Any] = {"periods": {}, "fp": {}}
    with Session(_sqlite_engine(snap, bench=False)) as s:
        lg_rows = list(s.scalars(select(LgContent).order_by(LgContent.id)))
        prog_facets: dict[str, tuple[str, ...]] = {}
        for label, days in PERIODS.items():
            res = {t: [] for t in THEMES}
            div = {t: [] for t in THEMES}
            vids = {(sid, t): [] for sid in SENIORS for t in THEMES}
            diff = {t: [] for t in THEMES}
            for d in days:
                per = {t: [] for t in THEMES}
                for sid in SENIORS:
                    view = read_day(s, sid, d)
                    for t in THEMES:
                        ref = service.Ref(f"theme:{t}", t, "", "theme", [BY_KEY[t]])
                        items = service.timeline(s, view, ref, None)
                        res[t].append(zone_eval.schedule_metrics(items, view.wake, view.sleep, [t]))
                        video_facets = {v.id: v.facets for v in fill.candidates(ref.parts, lg_rows)}

                        def lookup(i, video_facets=video_facets):
                            if i.source == "live":
                                if i.program_id not in prog_facets:
                                    prog_facets[i.program_id] = facets_of(s.get(Program, i.program_id))
                                return prog_facets[i.program_id]
                            return video_facets.get(i.program_id, ())

                        div[t].append(_facet_stats(items, view, lookup))
                        vids[(sid, t)].append(
                            {i.program_id for i in items if i.source in ("youtube", "lgch")}
                        )
                        per[t].append({i.program_id for i in items if i.source != "ad"})
                        out["fp"][f"{t}|{sid}|{d}"] = _fp([[i.program_id, i.start, i.source] for i in items])
                for t in THEMES:
                    diff[t].append(zone_eval.difference(per[t]))
            out["periods"][label] = {
                t: {k: round(st.mean(m[k] for m in res[t]), 3) for k in ZONE_KEYS}
                | {
                    "empty_max": round(max(m["empty"] for m in res[t]), 1),
                    "diff": round(st.mean(v for v in diff[t] if v is not None), 4),
                    "repeats": round(st.mean(zone_eval.repeats(vids[(sid, t)]) for sid in SENIORS), 3),
                    "top_facet_mean": round(st.mean(x[0] for x in div[t]), 4),
                    "top_facet_max": round(max(x[0] for x in div[t]), 4),
                    "facets_mean": round(st.mean(x[1] for x in div[t]), 2),
                    "facets15_mean": round(st.mean(x[2] for x in div[t]), 2),
                }
                for t in THEMES
            }
    return out


def apply_overrides(items: list[str]) -> dict[str, Any]:
    """`KEY=값` 을 이번 실행에서만 적용 (ZONE 설정 app.zone.config 먼저, 없으면 엔진 v2 설정). 값은 파이썬 글자 그대로."""
    import ast

    from app.engine_v2 import config as v2config
    from app.zone import config as zone_config

    done: dict[str, Any] = {}
    for item in items:
        key, _, raw = item.partition("=")
        mod = zone_config if hasattr(zone_config, key) else v2config if hasattr(v2config, key) else None
        if mod is None:
            raise SystemExit(f"없는 설정이에요: {key}")
        done[key] = ast.literal_eval(raw)
        setattr(mod, key, done[key])
    return done


def run_all(name: str, snap_name: str, overrides: list[str] | None = None) -> Path:
    snap = OUT / snap_name
    if not snap.exists():
        raise SystemExit(f"사본이 없어요: {snap} → 먼저 `snap`")
    _patch_bool_rerun()
    from . import run as bench_run

    applied = apply_overrides(overrides or [])
    result: dict[str, Any] = {
        "made_at": datetime.now().isoformat(timespec="seconds"),
        "snap": snap_name,
        "overrides": applied,
        "bench": run_bench(snap, OUT / f"_work_{name}.db"),
        "zone": run_zone(snap),
    }
    result["git"] = bench_run.git_state()
    path = OUT / f"{name}.json"
    path.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    return path


# ── 표로 보기 ──


def _load(name: str) -> dict[str, Any]:
    return json.loads((OUT / f"{name}.json").read_text(encoding="utf-8"))


def show(results: list[dict[str, Any]], names: list[str] | None = None) -> str:
    """결과 1개면 그 값, 2개 이상이면 `첫째 → 둘째 (첫째와의 차이) → 셋째 (…)`."""
    lines = []

    def cell(vals: list[float]) -> str:
        parts = [f"{vals[0]:g}"]
        parts += [f"{v:g} ({v - vals[0]:+.3g})" if v != vals[0] else f"{v:g}" for v in vals[1:]]
        return " → ".join(parts)

    if names:
        lines.append("비교: " + " → ".join(names))
        for n, r in zip(names, results, strict=True):
            lines.append(f"  {n}: 설정 바꿈 {r.get('overrides') or '없음'}")
    lines.append("## bench 130개 (v2)")
    lines.append("분할 | " + " | ".join(BENCH_KEYS))
    for split in SPLITS:
        vs = [r["bench"]["splits"][split] for r in results]
        lines.append(f"{split} | " + " | ".join(cell([v[k] for v in vs]) for k in BENCH_KEYS))
    if len(results) > 1:
        for n, r in zip((names or [])[1:], results[1:], strict=False):
            same = sum(
                results[0]["bench"]["fp"][k] == r["bench"]["fp"].get(k) for k in results[0]["bench"]["fp"]
            )
            lines.append(f"하루표가 첫째와 똑같은 시나리오 ({n}): {same} / {len(results[0]['bench']['fp'])}")
    lines.append("")
    lines.append("## ZONE 지표 (s1~s3 평균)")
    cols = [*ZONE_KEYS, "empty_max", "diff", "repeats"]
    lines.append("구간 | ZONE | " + " | ".join(cols))
    for label in results[0]["zone"]["periods"]:
        for t, ko in THEMES.items():
            vs = [r["zone"]["periods"][label][t] for r in results]
            lines.append(f"{label} | {ko} | " + " | ".join(cell([v[k] for v in vs]) for k in cols))
    lines.append("")
    lines.append("## ZONE 다양성 (편성표마다: 하루 최다 세부 주제 비중 · 서로 다른 세부 주제 수)")
    dcols = ["top_facet_mean", "top_facet_max", "facets_mean", "facets15_mean"]
    lines.append("구간 | ZONE | 최다 비중 평균 | 최다 비중 최댓값 | 세부 주제 수 평균 | 15분 이상인 수 평균")
    for label in results[0]["zone"]["periods"]:
        for t, ko in THEMES.items():
            vs = [r["zone"]["periods"][label][t] for r in results]
            lines.append(f"{label} | {ko} | " + " | ".join(cell([v[k] for v in vs]) for k in dcols))
    if len(results) > 1:
        for n, r in zip((names or [])[1:], results[1:], strict=False):
            diffs = [
                k for k in results[0]["zone"]["fp"] if results[0]["zone"]["fp"][k] != r["zone"]["fp"].get(k)
            ]
            by_zone = {ko: sum(k.startswith(t + "|") for k in diffs) for t, ko in THEMES.items()}
            lines.append(
                f"첫째와 편성이 달라진 (ZONE·어르신·날짜) 수 ({n}): {len(diffs)} / {len(results[0]['zone']['fp'])} {by_zone}"
            )
    return "\n".join(lines)


def main() -> int:
    import sys

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="튜닝 전후 측정 (읽기 전용, 사본 위에서)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("snap", help="a_dev → 임시 SQLite 사본")
    p.add_argument("--out", default="a_dev.db")
    p.add_argument("--channels-from", help="채널 파생 값을 이 파일(JSON, channels 목록)의 옛 값으로")
    p = sub.add_parser("run", help="bench 130개 + ZONE 측정 → 이름.json")
    p.add_argument("name")
    p.add_argument("--snap", default="a_dev.db")
    p.add_argument(
        "--set",
        action="append",
        default=[],
        metavar="KEY=VALUE",
        help="이번 실행에서만 설정을 바꿈 (여러 번 가능)",
    )
    p = sub.add_parser("compare", help="결과 표 (하나면 그 값, 둘 이상이면 A → B → C)")
    p.add_argument("names", nargs="+")
    a = ap.parse_args()
    if a.cmd == "snap":
        print(json.dumps(snapshot(a.out, a.channels_from), ensure_ascii=False, indent=1))
    elif a.cmd == "run":
        print(f"저장: {run_all(a.name, a.snap, a.set)}")
        print(show([_load(a.name)], [a.name]))
    else:
        print(show([_load(n) for n in a.names], a.names))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
