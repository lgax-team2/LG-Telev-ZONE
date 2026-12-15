"""TV 가 늘 똑같이 하는 말(정해진 문장)을 코드에서 모아 voice_seed.txt 에 더함 (12/15 사용자: TV 말 전부 내 목소리로).

  uv run python scripts/voice_sentences.py            # 새로 찾은 문장만 voice_seed.txt 끝에 더함
  uv run python scripts/voice_sentences.py --dry      # 더하지 않고 몇 개인지·무엇인지만

찾는 곳 (읽기만):
  - 백엔드 음성 대답: app/zone/ 의 voice·flowtalk·smalltalk·voice_api·ask·features 파이썬 글자 (설명글 제외)
  - TV 화면: frontend/src/tv 의 say('…') · say(`…`) (바뀌는 값 ${…} 이 든 것은 뺌)
문장 단위로 나눔(speak.sentences, TV 가 WAV 를 찾을 때와 같음). 숫자·{ } 든 말은 매번 바뀌는 말이라 안 넣음
→ 그런 말은 지금처럼 브라우저 목소리 (또는 speak.py 대기열 → voice_bake.py --watch 가 뒤에서 구움).
"""

from __future__ import annotations

import argparse
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.zone.speak import sentences

PY = ["voice.py", "flowtalk.py", "smalltalk.py", "voice_api.py", "ask.py", "features.py"]
JS_SAY = re.compile(r"""\bsay\(\s*(?:'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`)""")
HANGUL = re.compile(r"[가-힣]")
ENDS = re.compile(r"요[.?!]?$")  # TV 는 늘 ~요 (AI 에 주는 지시문 ~다 는 뺌)


def _key(text: str) -> str:
    return re.sub(r"[\s.,!?~'\"‘’“”]", "", text)


def _ok(s: str) -> bool:
    s = s.strip()
    return (
        6 <= len(s) <= 120
        and " " in s  # 낱말 하나(트로트·가요)는 말이 아님
        and HANGUL.search(s) is not None
        and (HANGUL.match(s[0]) is not None or s[:1] in "“‘\"'")
        and not re.search(r"[\d{}$%<>\\/=_|]", s)
        and ENDS.search(s) is not None
    )


def _docstrings(tree: ast.AST) -> set[int]:
    out = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.body:
            first = n.body[0]
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant):
                out.add(id(first.value))
    return out


def from_python(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    skip = _docstrings(tree)
    got = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and getattr(n.func, "attr", getattr(n.func, "id", "")) in (
            "Field",
            "warning",
            "info",
            "error",
            "HTTPException",
        ):  # 설명·기록·오류 글은 TV 가 읽는 말이 아님
            skip.update(id(a) for a in ast.walk(n) if isinstance(a, ast.Constant))
        if isinstance(
            n, (ast.JoinedStr, ast.BinOp, ast.Raise)
        ):  # f"…{이름}을 틀어 드릴게요" 조각 = 바뀌는 말
            skip.update(id(a) for a in ast.walk(n) if isinstance(a, ast.Constant))
    for n in ast.walk(tree):
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in skip:
            got.append(n.value)
    return got


def from_js(path: Path) -> list[str]:
    return [
        next(g for g in m.groups() if g is not None)
        for m in JS_SAY.finditer(path.read_text(encoding="utf-8"))
    ]


def collect() -> list[str]:
    raw: list[str] = []
    for name in PY:
        raw += from_python(ROOT / "app" / "zone" / name)
    for f in sorted((ROOT.parent / "frontend" / "src" / "tv").rglob("*.js*")):
        if ".test." not in f.name:
            raw += from_js(f)
    out, seen = [], set()
    for text in raw:
        if "\n" in text.strip() or len(text) > 300:  # 여러 줄 = AI 지시문
            continue
        for s in sentences(" ".join(text.split())):
            s = s.strip()
            if _ok(s) and _key(s) not in seen:
                seen.add(_key(s))
                out.append(s)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", default=str(ROOT / "scripts" / "voice_seed.txt"))
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    seed = Path(a.seed)
    lines = seed.read_text(encoding="utf-8").splitlines() if seed.exists() else []
    have = {_key(x) for x in lines if x.strip() and not x.startswith("#")}
    new = [s for s in collect() if _key(s) not in have]
    print(f"정해진 문장 {len(have) + len(new)}개 (새로 {len(new)}개)")
    if a.dry:
        print("\n".join(new))
        return
    if new:
        with seed.open("a", encoding="utf-8") as f:
            f.write("# 12/15 voice_sentences.py 가 코드에서 모은 문장\n" + "\n".join(new) + "\n")


if __name__ == "__main__":
    main()
