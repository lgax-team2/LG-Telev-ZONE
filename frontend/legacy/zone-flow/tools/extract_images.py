"""확인 화면(zone-flow)에 글자로 박힌 사진(data:image base64)을 img/*.webp 파일로 빼고, 그 자리를 'img/이름.webp' 로 바꾼다.

왜: index.html(6MB)·pics.js(4.6MB)의 93%가 사진 글자라 TV 가 열 때마다 10MB 를 받음.
    파일로 빼면 처음 받는 양이 ~0.5MB 가 되고, 사진은 그 화면이 쓸 때만·한 번만 받음(브라우저 캐시).

쓰는 법 (frontend/preview/zone-flow 에서):
    python3 tools/extract_images.py          # 고치고 결과 요약
    python3 tools/extract_images.py --check  # 박힌 사진이 남았으면 실패 (CI 용, 파일은 안 고침)

- 새 사진을 data URI 로 넣어도 이 스크립트를 한 번 돌리면 됨 (여러 번 돌려도 같은 결과).
- 이름 = <묶음>-<키>.webp (예: const FIG = {"amalfi": ...} → img/fig-amalfi.webp).
- img/*.jpg 도 webp 로 바꾸고 index.html 의 `img/${k}.jpg` 를 `.webp` 로 고침.
- 크기: 가로 최대 1920(TV 화면), WebP 품질 80 에서 시작해 100KB 이하가 될 때까지 낮춤(최저 50, 그래도 크면 가로 1280 까지 줄임).
"""

from __future__ import annotations

import base64
import io
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
IMG = HERE.parents[1] / "zone-tv" / "public" / "img"  # 12/14: 사진은 React 판(zone-tv/public/img)으로 옮김. 옛 화면도 서버가 img/ 를 여기로 이음
FILES = ["index.html", "pics.js"]
MAX_W = 1920
MIN_W = 1280
TARGET = 100 * 1024

URI = re.compile(r'(?P<q>"?)(?P<key>[A-Za-z0-9_]+)(?P=q)\s*:\s*"data:image/(?:jpeg|jpg|png|webp);base64,(?P<b64>[A-Za-z0-9+/=]+)"')
GROUP = re.compile(r"(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\{|window\.([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\{")


def to_webp(im) -> bytes:
    from PIL import Image  # --check 는 Pillow 없이도 돌게 여기서 부름

    if im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
    if im.width > MAX_W:
        im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
    q = 80
    while True:
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() <= TARGET:
            return buf.getvalue()
        if q > 50:
            q -= 5
        elif im.width > MIN_W:  # 품질을 더 낮추는 대신 크기를 줄임 (TV 에서 1280 이상이면 차이가 거의 안 보임)
            w = max(MIN_W, round(im.width * 0.85))
            im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        else:
            return buf.getvalue()


def _open(src):
    from PIL import Image

    return Image.open(src)


def group_of(text: str, pos: int) -> str:
    last = None
    for m in GROUP.finditer(text, 0, pos):
        last = m
    name = (last.group(1) or last.group(2)) if last else "pic"
    return {"GEN_PICS": "gen"}.get(name, name).lower()


def extract(path: Path, check: bool) -> tuple[int, int]:
    text = path.read_text(encoding="utf-8")
    found = list(URI.finditer(text))
    if check or not found:
        return len(found), 0
    out, last, saved = [], 0, 0
    for m in found:
        name = f"{group_of(text, m.start())}-{m['key'].lower()}.webp"
        data = to_webp(_open(io.BytesIO(base64.b64decode(m["b64"]))))
        (IMG / name).write_bytes(data)
        saved += len(m["b64"]) - len(data)
        out += [text[last : m.start()], f'{m["q"]}{m["key"]}{m["q"]}: "img/{name}"']
        last = m.end()
    out.append(text[last:])
    path.write_text("".join(out), encoding="utf-8")
    return len(found), saved


def jpgs(check: bool) -> int:
    files = sorted(IMG.glob("*.jpg"))
    if check:
        return len(files)
    for f in files:
        f.with_suffix(".webp").write_bytes(to_webp(_open(f)))
        f.unlink()
    index = HERE / "index.html"
    index.write_text(index.read_text(encoding="utf-8").replace("`img/${k}.jpg`", "`img/${k}.webp`"), encoding="utf-8")
    return len(files)


def main() -> int:
    check = "--check" in sys.argv
    IMG.mkdir(exist_ok=True)
    left = 0
    for name in FILES:
        n, saved = extract(HERE / name, check)
        left += n
        print(f"{name}: 박힌 사진 {n}장" + ("" if check else f" → 파일로 뺌, {saved // 1024}KB 줄임"))
    n = jpgs(check)
    left += n
    print(f"img/*.jpg: {n}장" + ("" if check else " → webp"))
    if check and left:
        print("::error::확인 화면에 박힌 사진이 있어요. frontend/preview/zone-flow 에서 python3 tools/extract_images.py 를 돌리고 커밋하세요")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
