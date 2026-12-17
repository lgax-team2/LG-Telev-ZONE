"""팀 DB(Supabase) 스키마를 로컬 SQLite 파일 하나로 통째로 내려받기 (12/16 Egress 초과 대책).

왜: AWS 서버가 ENGINE_DB_SCHEMA=a_dev 로 Supabase 를 직접 읽으면 배포·재시작마다 미리 계산(warm)이
편성표를 수백 번 읽어 무료 Egress(5.5GB/월)를 넘김. 한 번 내려받아 두고 서버는 그 파일만 읽으면
Supabase 를 다시 안 읽음 (Supabase 가 정지·읽기 전용이 돼도 시연 화면은 그대로 돎).

    uv run python -m app.zone.snapshot --schema a_dev --to data/team_snapshot.db

- 읽기 전용 접속, 표 구조는 팀 DB 를 그대로 따름 (엔진 v2 가 읽는 보강 칸·series 표 등 모두). 칸 종류는 SQLite 용 일반 종류로.
- 대상 파일이 있으면 .tmp 로 다 받은 뒤 바꿔 끼움 (받다 끊겨도 원래 파일은 그대로).
- 그 다음 backend/.env: ENGINE_DB_SCHEMA= (비움) · MYMODE_DB_PATH=<이 파일 절대 경로>.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

from sqlalchemy import JSON, Column, Engine, MetaData, Table, Text, create_engine, inspect, select
from sqlalchemy.types import TypeEngine

BATCH = 5000


def _plain(t: TypeEngine) -> TypeEngine:
    """PostgreSQL 칸 종류 → SQLite 가 만들 수 있는 일반 종류 (JSONB→JSON, 모르는 건 TEXT)."""
    name = type(t).__name__.upper()
    if "JSON" in name or "ARRAY" in name:
        return JSON()
    try:
        g = t.as_generic()
    except NotImplementedError:
        return Text()
    return JSON() if "JSON" in type(g).__name__.upper() else g


def copy_schema(src: Engine, schema: str | None, dst_path: Path) -> dict[str, int]:
    """src 의 schema 표 전부 → dst_path(SQLite). 돌려주는 것: 표별 줄 수."""
    names = inspect(src).get_table_names(schema=schema)
    meta = MetaData()
    meta.reflect(bind=src, schema=schema, only=names)
    tmp = dst_path.with_suffix(dst_path.suffix + ".tmp")
    tmp.unlink(missing_ok=True)
    dst = create_engine(f"sqlite:///{tmp}")
    out: dict[str, int] = {}
    try:
        local = MetaData()
        for t in meta.sorted_tables:
            Table(
                t.name,
                local,
                *(
                    Column(c.name, _plain(c.type), primary_key=c.primary_key, nullable=True)
                    for c in t.columns
                ),
            )
        local.create_all(dst)
        with src.connect() as s, dst.begin() as d:
            for t in meta.sorted_tables:
                lt = local.tables[t.name]
                n = 0
                res = s.execution_options(stream_results=True).execute(select(t))
                while rows := res.fetchmany(BATCH):
                    d.execute(lt.insert(), [dict(r._mapping) for r in rows])
                    n += len(rows)
                out[t.name] = n
    finally:
        dst.dispose()
    tmp.replace(dst_path)
    return out


def _team_engine() -> Engine:
    """팀 DB 읽기 전용 접속 (주소는 settings.team_db_url, 출력 안 함)."""
    from app.data.team_sync import connect
    from app.settings import settings

    if not settings.team_db_url:
        raise SystemExit("TEAM_DB_URL 이 비어 있음 (backend/.env)")
    url = settings.team_db_url
    return create_engine("postgresql+psycopg://", creator=lambda: connect(url, read_only=True))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="팀 DB 스키마 → 로컬 SQLite 한 파일")
    ap.add_argument("--schema", default=os.environ.get("ENGINE_DB_SCHEMA") or "a_dev")
    ap.add_argument("--to", default="data/team_snapshot.db")
    a = ap.parse_args(argv)
    dst = Path(a.to).resolve()
    dst.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.monotonic()
    src = _team_engine()
    try:
        got = copy_schema(src, a.schema, dst)
    finally:
        src.dispose()
    for k, v in got.items():
        print(f"  {k}: {v}줄")
    mb = dst.stat().st_size / 1e6
    print(f"완료: {a.schema} → {dst} ({mb:.1f}MB, {time.monotonic() - t0:.0f}초)")
    print("다음: backend/.env 에 ENGINE_DB_SCHEMA= (비움) / MYMODE_DB_PATH=" + str(dst))
    return 0


if __name__ == "__main__":
    sys.exit(main())
