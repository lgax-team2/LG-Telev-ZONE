"""팀 DB → 로컬 SQLite 내려받기 (app.zone.snapshot): 표·줄·보강 칸·JSON 값이 그대로 옮겨지는지."""

import json

from sqlalchemy import create_engine, select, text

from app.api.schedules import check_db
from app.models.db import Program, make_engine, make_session_factory
from app.zone import snapshot


def test_copy_schema_keeps_tables_rows_and_extra_columns(tmp_path):
    src = make_engine(tmp_path / "src.db")
    check_db(src)  # 표 + 샘플
    with src.begin() as c:
        c.execute(text("alter table programs add column cast_roles JSON"))
        c.execute(text("""update programs set cast_roles = '{"홍길동": "host"}'"""))
        c.execute(text("create table series (series_key varchar primary key, origin_country varchar)"))
        c.execute(text("insert into series values ('k1', 'KR')"))
    want = {}
    with src.connect() as c:
        for (name,) in c.execute(text("select name from sqlite_master where type='table'")):
            want[name] = c.execute(text(f'select count(*) from "{name}"')).scalar()

    dst = tmp_path / "snap.db"
    got = snapshot.copy_schema(src, None, dst)
    src.dispose()

    assert got == want
    assert got["programs"] > 0
    assert not dst.with_suffix(".db.tmp").exists()
    eng = make_engine(dst)
    check_db(eng)  # 서버가 여는 그대로: 옛 구조 아님·샘플 다시 안 넣음
    with make_session_factory(eng)() as s:
        p = s.scalars(select(Program).order_by(Program.id)).first()
        assert isinstance(p.genres, list)
        assert json.loads(s.execute(text("select cast_roles from programs limit 1")).scalar()) == {
            "홍길동": "host"
        }
        assert s.execute(text("select count(*) from series")).scalar() == 1
    eng.dispose()


def test_plain_maps_postgres_types():
    from sqlalchemy import JSON, DateTime, Text
    from sqlalchemy.dialects import postgresql as pg

    e = create_engine("sqlite://")
    for t in (pg.JSONB(), pg.ARRAY(pg.TEXT()), pg.TIMESTAMP(), pg.TEXT(), pg.UUID()):
        assert snapshot._plain(t).compile(dialect=e.dialect)
    assert isinstance(snapshot._plain(pg.JSONB()), JSON)
    assert isinstance(snapshot._plain(pg.TIMESTAMP()), DateTime)
    assert isinstance(snapshot._plain(pg.TEXT()), Text)
