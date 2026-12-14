"""TV 대답 WAV 를 내 목소리로 미리 굽기 (12/14). 로컬 시연 PC 전용, 저장소 밖 폴더만 씀.

대기열(폴더/queue.jsonl, speak.py 가 '처음 나온 말'을 쌓음) + --seed 파일의 문장 중 아직 없는 것만
VoiceStudio(OmniVoice) 일괄 합성 → 사용자가 고른 톤(반음 1개 ↓, 10% 빠르게)으로 다듬음 → manifest.json 에 추가.

  uv run python scripts/voice_bake.py --seed scripts/voice_seed.txt         # 한 번
  uv run python scripts/voice_bake.py --watch 120                           # 2분마다 대기열 확인 (리허설 중 켜 둠)

필요한 값 (backend/.env 또는 인자): ZONE_TTS_WAV_DIR · ZONE_VOICESTUDIO_DIR(C:\\workspace\\VoiceStudio)
· ZONE_VOICE_REF(내 녹음 WAV) · ZONE_VOICE_REF_TEXT(녹음 대본) · ZONE_FFMPEG(ffmpeg.exe). CPU 는 한 문장 1분 넘게 걸림.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SEMITONES = -1.0  # 12/14 사용자: low1-fast 가 괜찮음
SPEED = 1.1


def _env() -> dict[str, str]:
    out = dict(os.environ)
    f = Path(__file__).parents[1] / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                out.setdefault(k.strip(), v.strip())
    return out


def key(text: str) -> str:
    return re.sub(r"[\s.,!?~'\"‘’“”]", "", text)


def todo(folder: Path, seed: Path | None) -> list[str]:
    manifest = folder / "manifest.json"
    have = {key(t) for t in (json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {})}
    want: list[str] = []
    q = folder / "queue.jsonl"
    if q.exists():
        want += [json.loads(x)["text"] for x in q.read_text(encoding="utf-8").splitlines() if x.strip()]
    if seed and seed.exists():
        want += [
            x.strip()
            for x in seed.read_text(encoding="utf-8").splitlines()
            if x.strip() and not x.startswith("#")
        ]
    seen: set[str] = set()
    out = []
    for t in want:
        k = key(t)
        if k and k not in have and k not in seen and not re.search(r"\d", t):
            seen.add(k)
            out.append(t)
    return out


def tone(ffmpeg: str, src: Path, dst: Path) -> None:
    f = 2 ** (SEMITONES / 12)
    af = f"asetrate={int(24000 * f)},aresample=24000,atempo={SPEED / f:.4f}"
    subprocess.run(
        [
            ffmpeg,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(src),
            "-af",
            af,
            "-c:a",
            "pcm_s16le",
            str(dst),
        ],
        check=True,
    )


def bake(folder: Path, seed: Path | None, e: dict[str, str], batch: int = 10) -> int:
    texts = todo(folder, seed)[:batch]  # 조금씩 나눠 저장 (중간에 꺼져도 만든 건 남음)
    if not texts:
        return 0
    studio = Path(e["ZONE_VOICESTUDIO_DIR"])
    with tempfile.TemporaryDirectory() as tmp:
        lst = Path(tmp) / "list.jsonl"
        ids = {hashlib.sha1(key(t).encode()).hexdigest()[:12]: t for t in texts}
        lst.write_text(
            "\n".join(
                json.dumps(
                    {
                        "id": i,
                        "text": t,
                        "ref_audio": e["ZONE_VOICE_REF"],
                        "ref_text": e["ZONE_VOICE_REF_TEXT"],
                        "language_id": "ko",
                    },
                    ensure_ascii=False,
                )
                for i, t in ids.items()
            ),
            encoding="utf-8",
        )
        env = {
            **os.environ,
            "PATH": str(Path(e["ZONE_FFMPEG"]).parent) + os.pathsep + os.environ.get("PATH", ""),
            "PYTHONIOENCODING": "utf-8",
            "HF_HUB_DISABLE_TELEMETRY": "1",
        }
        t0 = time.time()
        subprocess.run(
            [
                str(studio / ".venv" / "Scripts" / "python.exe"),
                "-m",
                "omnivoice.cli.infer_batch",
                "--model",
                "k2-fsa/OmniVoice",
                "--test_list",
                str(lst),
                "--res_dir",
                tmp,
            ],
            cwd=studio,
            env=env,
            check=True,
            stdout=subprocess.DEVNULL,
        )
        manifest = folder / "manifest.json"
        table = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
        made = 0
        for i, t in ids.items():
            raw = Path(tmp) / f"{i}.wav"
            if raw.exists():
                tone(e["ZONE_FFMPEG"], raw, folder / f"auto-{i}.wav")
                table[t] = f"auto-{i}.wav"
                made += 1
        manifest.write_text(json.dumps(table, ensure_ascii=False, indent=2), encoding="utf-8")
    q = folder / "queue.jsonl"
    if q.exists():  # 만든 것만 대기열에서 뺌
        done = {key(t) for t in table}
        rest = [
            x
            for x in q.read_text(encoding="utf-8").splitlines()
            if x.strip() and key(json.loads(x)["text"]) not in done
        ]
        q.write_text("".join(r + "\n" for r in rest), encoding="utf-8")
    print(f"{made}/{len(texts)}개 만듦 ({int(time.time() - t0)}초)")
    return made


def main() -> None:
    e = _env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=e.get("ZONE_TTS_WAV_DIR", ""))
    ap.add_argument("--seed", type=Path)
    ap.add_argument("--watch", type=int, default=0, help="초. 0 이면 한 번만")
    ap.add_argument("--list", action="store_true", help="만들 문장만 보여 줌")
    ap.add_argument("--batch", type=int, default=10)
    a = ap.parse_args()
    if not a.dir:
        sys.exit("ZONE_TTS_WAV_DIR 가 없어요")
    folder = Path(a.dir)
    if a.list:
        print("\n".join(todo(folder, a.seed)))
        return
    for k in ("ZONE_VOICESTUDIO_DIR", "ZONE_VOICE_REF", "ZONE_VOICE_REF_TEXT", "ZONE_FFMPEG"):
        if not e.get(k):
            sys.exit(f"backend/.env 에 {k} 가 없어요")
    while True:
        while bake(folder, a.seed, e, a.batch):
            pass
        if not a.watch:
            break
        time.sleep(a.watch)


if __name__ == "__main__":
    main()
