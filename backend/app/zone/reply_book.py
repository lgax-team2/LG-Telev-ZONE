"""My Point 답 장부 (12/18 사용자: where·질문 답이 매우 빨라야 함).

왜 느렸나: 방송 한 칸을 처음 물을 때 서버가 그 자리에서 Claude(웹 검색·일반 상식)를 불러 5~45초 걸림.
두 번째부턴 0.4~1초. 시연 날짜(12/11)의 편성·영상은 고정이라 답도 고정 → 한 번 찾은 답을 장부에 적어 두고 바로 돌려줌.

- 장부(reply_book.json, 저장소에 커밋) = 시연 칸을 미리 한 번씩 물어 받아 둔 답. 키 없는 서버도 씀
- 라이브 장부(data/zone_reply_book.db.json) = 서버가 그때그때 새로 찾은 답 (심사위원이 처음 물은 것도 두 번째부턴 즉시)
- 장부에 없는 칸은 예전처럼 그 자리에서 찾음 (지어내지 않음). 오류 답·시각이 바뀌는 질문(언제·채널)은 적지 않음
- 방송 정보가 '있다/없다'는 그 시점 데이터 기준 → 편성표·영상 정보를 바꾸면 reply_book.json 을 다시 만들 것
"""

import json
import logging
import os
import re
import threading
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)
HERE = Path(__file__).parent
SEED = HERE / "reply_book.json"
LIVE = Path(__file__).resolve().parents[2] / "data" / "zone_reply_book.db.json"
SKIP_KINDS = ("when", "channel", "other")
_lock = threading.Lock()
_memo: dict[str, dict] = {}
_loaded = False


def _read(p: Path) -> dict:
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
        return d.get("answers", d) if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _load() -> None:
    global _loaded
    if _loaded:
        return
    with _lock:
        if not _loaded:
            _memo.update(_read(LIVE))
            _memo.update(_read(SEED))
            _loaded = True


def norm(s: str | None) -> str:
    return re.sub(r"\s+", "", s or "")[:120]


def key_point(title: str | None, video: str, theme: str, program_id: str | None) -> str:
    return f"point|{program_id or norm(title)}|{norm(video)}"  # 주제는 화면마다 달라 키에서 뺌


def key_where(title: str | None, video_id: str, theme: str, program_id: str | None) -> str:
    return f"where|{program_id or norm(title)}|{video_id}|{theme}"


def key_ask(title: str | None, kind: str, theme: str, program_id: str | None) -> str | None:
    if kind in SKIP_KINDS:
        return None
    return f"ask|{program_id or norm(title)}|{kind}"


def get(key: str | None) -> dict | None:
    if not key:
        return None
    _load()
    return _memo.get(key)


def put(key: str | None, data: dict[str, Any]) -> None:
    """오류·빈 답은 적지 않음. 서버가 새로 찾은 답을 라이브 장부에."""
    if not key or data.get("status") in (None, "error") or "PYTEST_CURRENT_TEST" in os.environ:
        return
    _load()
    with _lock:
        _memo[key] = data
        try:
            LIVE.parent.mkdir(parents=True, exist_ok=True)
            live = {k: v for k, v in _memo.items()}
            LIVE.write_text(json.dumps(live, ensure_ascii=False), encoding="utf-8")
        except OSError:
            log.debug("라이브 장부 못 씀", exc_info=True)
