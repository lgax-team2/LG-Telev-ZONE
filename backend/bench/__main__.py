"""uv run python -m bench --setup | --save NAME | --compare NAME"""

import argparse
import sys


def main() -> int:
    ap = argparse.ArgumentParser(description="엔진 비교 틀")
    ap.add_argument("--setup", action="store_true", help="a_dev 스키마 만들기·복사·검증")
    ap.add_argument("--save", metavar="NAME", help="지금 엔진으로 돌려 results/NAME.json 저장")
    ap.add_argument("--compare", metavar="NAME", help="지금 엔진 vs results/NAME.json → report.html")
    a = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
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
            return save(engine, a.save)
        if a.compare:
            return compare(engine, a.compare)
        ap.print_help()
        return 1
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
