"""uv run python -m bench --setup | --save NAME | --compare NAME [--keep AS] | --report A B  [--engine v1|v2]"""

import argparse
import sys


def main() -> int:
    ap = argparse.ArgumentParser(description="엔진 비교 틀")
    ap.add_argument("--setup", action="store_true", help="a_dev 스키마 만들기·복사·검증")
    ap.add_argument("--save", metavar="NAME", help="지금 엔진으로 돌려 results/NAME.json 저장")
    ap.add_argument("--compare", metavar="NAME", help="지금 엔진 vs results/NAME.json → report.html")
    ap.add_argument("--keep", metavar="AS", help="--compare 결과를 results/AS.json 으로도 저장")
    ap.add_argument("--report", nargs=2, metavar=("A", "B"), help="저장된 두 결과로 보고서만 (다시 안 돌림)")
    ap.add_argument("--out", default="report.html", help="--report 보고서 파일 이름")
    ap.add_argument("--engine", choices=["v1", "v2"], help="엔진 (기본: settings.engine_version)")
    a = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    from app.engine_v2.switch import current

    version = current(a.engine)
    if a.report:
        from .run import report_only

        return report_only(a.report[0], a.report[1], a.out)
    from . import db

    engine = db.team_engine()
    try:
        if a.setup:
            print("복사:", db.setup(engine))
            ok, lines = db.verify(engine)
            print("\n".join(lines))
            print("검증:", "public 과 같음" if ok else "다름!")
            return 0 if ok else 1
        from .run import compare, save

        if a.save:
            return save(engine, a.save, version)
        if a.compare:
            return compare(engine, a.compare, version, a.keep)
        ap.print_help()
        return 1
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
