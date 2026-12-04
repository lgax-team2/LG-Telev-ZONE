"""팀 DB 개인 스키마(a_dev) 준비·검증. 접속은 app.models.db.make_engine("team:...") (= team_sync.connect) 그대로."""

from sqlalchemy import Engine, text

from app.data.team_sync import HASH_COLUMNS, table_hash
from app.models.db import Base, make_engine
from app.settings import settings

COMMON_TABLES = ["channels", "programs", "seniors", "watch_logs", "user_rules", "lg_contents", "plan_items"]


def schema_name() -> str:
    return settings.engine_db_schema or "a_dev"


def team_engine() -> Engine:
    return make_engine(f"team:{schema_name()}")


def _q(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def setup(engine: Engine) -> dict[str, int]:
    """스키마·표를 만들고(main 모델 구조), 빈 표만 public 에서 복사한다. 표별로 복사한 행 수."""
    schema = schema_name()
    copied: dict[str, int] = {}
    with engine.begin() as c:
        c.execute(text(f"create schema if not exists {_q(schema)}"))
    Base.metadata.create_all(engine)  # schema_translate_map 으로 a_dev 에 만들어짐 (있으면 그대로)
    with engine.begin() as c:
        for name in COMMON_TABLES:
            table = Base.metadata.tables[name]
            public_cols = {
                r[0]
                for r in c.execute(
                    text(
                        "select column_name from information_schema.columns "
                        "where table_schema = 'public' and table_name = :t"
                    ),
                    {"t": name},
                )
            }
            cols = [col.name for col in table.columns if col.name in public_cols]
            missing = [col.name for col in table.columns if col.name not in public_cols]
            if missing:
                raise RuntimeError(f"public.{name} 에 main 모델 칸이 없음: {missing}")
            have = c.execute(text(f"select count(*) from {_q(schema)}.{_q(name)}")).scalar_one()
            if have:
                copied[name] = 0  # 이미 있음 → 그대로 (데이터 고정)
                continue
            col_sql = ", ".join(_q(x) for x in cols)
            n = c.execute(
                text(
                    f"insert into {_q(schema)}.{_q(name)} ({col_sql}) select {col_sql} from public.{_q(name)}"
                )
            ).rowcount
            copied[name] = n
            if "id" in table.c and table.c.id.autoincrement is True:  # 번호표를 다음 번호로
                c.execute(
                    text(
                        f"select setval(pg_get_serial_sequence('{schema}.{name}', 'id'), "
                        f"coalesce((select max(id) from {_q(schema)}.{_q(name)}), 0) + 1, false)"
                    )
                )
    return copied


def verify(engine: Engine) -> tuple[bool, list[str]]:
    """a_dev 와 public 의 channels·programs·seniors 해시, programs 날짜별 행 수가 같은가."""
    schema = schema_name()
    lines, same = [], True
    with engine.connect() as c:
        for name, cols in HASH_COLUMNS.items():
            col_sql = ", ".join(_q(x) for x in cols)
            a = table_hash(c.execute(text(f"select {col_sql} from {_q(schema)}.{_q(name)}")).all())
            b = table_hash(c.execute(text(f"select {col_sql} from public.{_q(name)}")).all())
            same &= a == b
            lines.append(
                f"{name}: {schema} {a[0]}행 {a[1]} | public {b[0]}행 {b[1]} | {'일치' if a == b else '다름'}"
            )
        q = "select start::date, count(*) from {}.programs group by 1 order by 1"
        da = {str(d): n for d, n in c.execute(text(q.format(_q(schema)))).all()}
        dp = {str(d): n for d, n in c.execute(text(q.format("public"))).all()}
        same &= da == dp
        lines.append(f"programs 날짜별: {schema} {da} | public {'같음' if da == dp else dp}")
        for name in COMMON_TABLES:
            n = c.execute(text(f"select count(*) from {_q(schema)}.{_q(name)}")).scalar_one()
            lines.append(f"  {schema}.{name}: {n}행")
    return same, lines
