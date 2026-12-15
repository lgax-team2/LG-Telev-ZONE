"""부스 PC 에서 내 목소리 WAV 를 TV 탭에 주는 작은 서버 (12/15 사용자: TV 말 전부 내 목소리로).

배포 TV(AWS·Vercel)는 회사 PC 폴더의 WAV 에 닿지 못함 → 같은 PC 의 브라우저가 127.0.0.1 로 직접 받음.
  uv run python scripts/voice_local.py                      # 127.0.0.1:3901 (ZONE_TTS_WAV_DIR 폴더)
  TV 주소 끝에 ?voice=local  (한 번 열면 이 브라우저가 기억. ?voice=off 로 끔)

POST /speak {"text": …} → manifest.json 에 있는 문장이면 WAV, 없으면 204 (TV 는 원래 길: 서버 → 브라우저 목소리).
없던 문장은 queue.jsonl 에 쌓임 → voice_bake.py --watch 가 뒤에서 구움 (다음부터 내 목소리). 숫자 든 말은 안 쌓음.
https 화면에서 http://127.0.0.1 로 묻는 것은 크롬이 허용(localhost). 사설망 접근 확인(Private-Network) 머리말도 줌.
"""

from __future__ import annotations

import argparse
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from voice_bake import _env  # 같은 폴더

from app.zone.speak import ready_made, remember, sentences


def handler(folder: str):
    class H(BaseHTTPRequestHandler):
        def _cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "content-type")
            self.send_header("Access-Control-Allow-Private-Network", "true")

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_POST(self) -> None:
            try:
                n = int(self.headers.get("content-length") or 0)
                text = " ".join(str(json.loads(self.rfile.read(n) or b"{}").get("text", "")).split())[:500]
            except ValueError:
                text = ""
            data = ready_made(text, folder) if text else None
            if text and not data:
                for part in sentences(text):
                    remember(part, folder)
            self.send_response(200 if data else 204)
            self._cors()
            if data:
                self.send_header("content-type", "audio/wav")
                self.send_header("content-length", str(len(data)))
            self.end_headers()
            if data:
                self.wfile.write(data)

        def log_message(self, fmt: str, *args) -> None:
            pass

    return H


def main() -> None:
    env = _env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=env.get("ZONE_TTS_WAV_DIR", ""))
    ap.add_argument("--port", type=int, default=3901)
    a = ap.parse_args()
    if not a.dir or not (Path(a.dir) / "manifest.json").exists():
        sys.exit("WAV 폴더(manifest.json)가 없어요: --dir 또는 backend/.env 의 ZONE_TTS_WAV_DIR")
    print(f"내 목소리 WAV: {a.dir} → http://127.0.0.1:{a.port}/speak  (TV 주소에 ?voice=local)")
    ThreadingHTTPServer(("127.0.0.1", a.port), handler(a.dir)).serve_forever()


if __name__ == "__main__":
    main()
