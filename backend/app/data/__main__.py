"""실행 입구: cd backend && uv run python -m app.data --date 2026-12-01

결과: 수집 DB(backend/data/collect.db, A 내부용)의 raw_responses·src_channels·src_programs·collect_runs.
공통 DB(channels·programs) 넣기는 후보 채널 규칙과 함께 다음 이슈에서 켠다.
매일 새벽 자동으로 돌리는 방법(작업 스케줄러 / 서버 안 타이머)은 나중에 정한다.

--fake: 네트워크 없이 가짜 출처 (test 프로필이면 항상 가짜)
--interval: 요청 사이 간격(초). 사이트 부담 때문에 1초보다 줄이지 않는다
"""

import argparse
import logging
from datetime import date

from app.settings import settings

from .collect_db import init_collect_db, make_collect_engine, make_collect_session_factory
from .pipeline import run
from .sources.fake import FakeUplusSource
from .sources.http import PoliteClient
from .sources.uplus import UplusSource

MIN_INTERVAL_S = 1.0


def main() -> None:
    parser = argparse.ArgumentParser(description="하루치 U+ 편성표 수집 → 수집 DB")
    parser.add_argument("--date", type=date.fromisoformat, default=date.today())
    parser.add_argument("--fake", action="store_true", help="가짜 출처 사용 (네트워크 없음)")
    parser.add_argument("--interval", type=float, default=MIN_INTERVAL_S, help="요청 사이 간격(초), 최소 1")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(message)s")

    if args.fake or settings.profile == "test":
        uplus = FakeUplusSource()
    else:
        uplus = UplusSource(PoliteClient(interval_s=max(args.interval, MIN_INTERVAL_S)))

    def progress(i: int, total: int, ch) -> None:
        if i == 1 or i % 25 == 0 or i == total:
            print(f"  {i}/{total} {ch.name}", flush=True)

    engine = make_collect_engine()
    init_collect_db(engine)
    with make_collect_session_factory(engine)() as collect:
        r = run(args.date, collect, uplus, progress=progress)

    print(
        f"{r.day} 수집 {r.status}: 채널 {r.channels}개, 방송 {r.programs}편, "
        f"편성 없는 채널 {len(r.empty_channels)}개, 실패 채널 {len(r.failed_channels)}개 "
        f"{r.failed_channels[:20]}, {r.seconds}초, 요청 {getattr(uplus, 'requests', '?')}번"
    )


if __name__ == "__main__":
    main()
