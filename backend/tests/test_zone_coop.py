"""12/21: 뒤 편성 계산(warm)이 사람 요청 처리 중엔 계산 도중에 쉬는지 (coop.py)."""

import threading
import time

from app.zone import coop


def test_사람_스레드는_안_멈춤():
    gen = coop.human()
    next(gen)
    try:
        t = time.monotonic()
        coop.pause()  # 이 스레드는 뒤 계산 표시가 없음
        assert time.monotonic() - t < 0.01
    finally:
        gen.close()


def test_뒤_계산은_사람_요청이_끝날_때까지_쉼():
    gen = coop.human()
    next(gen)
    waited = []

    def bg():
        coop.background()
        t = time.monotonic()
        coop.pause()
        waited.append(time.monotonic() - t)

    th = threading.Thread(target=bg)
    th.start()
    time.sleep(0.2)
    assert not waited  # 아직 사람 요청 중 → 쉬는 중
    gen.close()  # 요청 끝
    th.join(2)
    assert waited and waited[0] >= 0.15


def test_사람_요청_없으면_뒤_계산도_바로():
    out = []

    def bg():
        coop.background()
        t = time.monotonic()
        coop.pause()
        out.append(time.monotonic() - t)

    th = threading.Thread(target=bg)
    th.start()
    th.join(2)
    assert out and out[0] < 0.05
