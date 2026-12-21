"""12/21: 뒤에서 미리 짜는 편성(warm·keep_warm)이 사람 요청을 굶기지 않게 하는 양보 장치.

편성 계산은 순수 파이썬이라 한 프로세스 안에서 CPU(GIL)를 나눠 씀. 배포로 서버가 다시 켜지면 warm 이
몇 분 동안 쉬지 않고 돌아, 평소 0.03초인 My Point '저기가 어디야'(features/look fast)가 5초를 넘겨
화면이 '방송 정보를 찾고 있어요'로 떨어졌음. 기존 _busy 는 편성 한 개를 다 짠 뒤에만 확인해서
편성 하나(EC2 에서 수 초~수십 초) 도중엔 양보가 없었음.

→ 사람 요청(음성·My Point)이 처리 중이면, 뒤 계산 스레드는 계산 도중 확인 지점(pause)에서 잠깐 쉼.
사람 요청 스레드는 아무것도 안 기다림 (pause 는 뒤 스레드에서만 멈춤)."""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator

MAX_WAIT_S = 15.0  # 사람 요청이 길게 걸려도(외부 AI 대기 등) 뒤 계산이 영영 멈추지 않게
_local = threading.local()
_lock = threading.Lock()
_humans = [0]


def background() -> None:
    """지금 스레드를 '뒤 계산'으로 표시 (warm·keep_warm 스레드 시작 때 부름)."""
    _local.bg = True


def pause() -> None:
    """뒤 계산 스레드에서만: 사람 요청이 처리 중이면 끝날 때까지(최대 MAX_WAIT_S) 쉼. 사람 요청 스레드는 바로 지나감."""
    if not getattr(_local, "bg", False) or not _humans[0]:
        return
    end = time.monotonic() + MAX_WAIT_S
    while _humans[0] and time.monotonic() < end:
        time.sleep(0.02)


def human() -> Iterator[None]:
    """FastAPI 의존성: 이 요청이 처리되는 동안 뒤 계산이 쉼."""
    with _lock:
        _humans[0] += 1
    try:
        yield
    finally:
        with _lock:
            _humans[0] -= 1
