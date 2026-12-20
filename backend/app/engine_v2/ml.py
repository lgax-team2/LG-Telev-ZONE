"""학습 순위 모델(LightGBM)을 하루표 점수에 섞는 자리 (12/18).

구조 = '기록이 적을 땐 개인취향 엔진, 쌓이면 학습 모델이 이어받음'. **기본 꺼짐** (config.ML_MODE = "off", 12/18 사용자)
— 실제 여러 집 시청 기록이 생기면 다시 학습해 재 보고 켤 자리.
- 그분 기록(5분 이상 본 것)이 config.ML_MIN_LOGS 건 미만이면 아무것도 안 함 → 엔진 점수 그대로
- 넘으면: 엔진 점수 상위 config.ML_TOP_K 개만 모델이 다시 줄 세움. 점수 값 묶음은 그대로 두고 '누가 높은 값을 받나'만
  모델 순서로 바꾼 뒤(remap), 엔진 점수와 config.ML_BLEND 비율로 섞음
  → 기준점·상한·다양성·잘 시간 같은 엔진 규칙은 그대로 걸리고, 점수 분포도 거의 그대로
- 모델 파일이 없거나 깨졌거나, 계산 중 에러가 나거나, config.ML_BUDGET_MS 를 넘기면 그 즉시 엔진 점수 그대로
- 서버에는 lightgbm·numpy 가 필요 없음: 학습한 나무를 JSON(ml_model.json)으로 받아 파이썬으로 계산

모델 만들기·재기: app/engine_v2/ml_train.py (uv run --group ml …). 학습 데이터는 아직 실제 시청 기록이 없어 '가상 시청자'다.
"""

from __future__ import annotations

import json
import logging
import math
import time
from dataclasses import replace
from functools import lru_cache
from pathlib import Path
from typing import Any

from ..engine.genres import genres_of
from ..engine.preference import band_of
from . import config

log = logging.getLogger(__name__)
MODEL_FILE = Path(__file__).parent / "ml_model.json"

FEATURES = (
    "엔진 점수",
    "개인 점수",
    "집단 사전값",
    "이 시리즈 취향",
    "이 장르 취향",
    "이 시간대 시청",
    "이 시리즈를 이 시각 근처에 본 정도",
    "이 시리즈 하루 평균 횟수",
    "이 채널 시청 비율",
    "이 시간대 이 채널 시청 비율",
    "본방·생방",
    "시작 시각",
    "방송 길이",
    "기록 수",
)

STATUS: dict[str, Any] = {"used": 0, "skipped_few_logs": 0, "fallback": 0, "last_ms": 0.0, "last_error": ""}


def features(p: Any, s: Any, profile: Any) -> list[float]:
    """(방송, 엔진 Scored, 취향) → 숫자 줄. 학습(ml_train)과 서버가 이 함수 하나를 같이 씀."""
    base = profile.base
    start = p.start
    minute = start.hour * 60 + start.minute
    seen = profile.series_minutes.get(p.series_key) or ()
    near = max((math.exp(-abs(minute - m) / 60.0) for m in seen), default=0.0)
    ch = getattr(profile, "channel_share", {}) or {}
    chb = getattr(profile, "channel_band_share", {}) or {}
    prior = s.prior.value if s.prior is not None else 0.0
    return [
        float(s.score),
        float(s.personal),
        float(prior),
        float(base.series.get(p.series_key, 0.0)),
        float(max((base.genre.get(g, 0.0) for g in genres_of(p)), default=0.0)),
        float(profile.timeslot_value(start)),
        near,
        float(profile.series_per_day.get(p.series_key, 0.0)),
        float(ch.get(p.channel_id, 0.0)),
        float(chb.get((band_of(start), p.channel_id), 0.0)),
        1.0 if (p.is_new or p.is_live) else 0.0,
        minute / 60.0,
        (p.end - p.start).total_seconds() / 60.0,
        math.log1p(profile.n_logs),
    ]


# ───────── 나무 계산 (LightGBM dump_model JSON) ─────────


def _walk(node: dict, x: list[float]) -> float:
    while "leaf_value" not in node:
        v = x[node["split_feature"]]
        go_left = v <= node["threshold"] if not math.isnan(v) else node.get("default_left", True)
        node = node["left_child"] if go_left else node["right_child"]
    return node["leaf_value"]


@lru_cache(maxsize=1)
def model() -> dict | None:
    """ml_model.json → {"trees": [...], "names": [...]} . 없거나 모양이 다르면 None (엔진 점수 그대로)."""
    try:
        d = json.loads(MODEL_FILE.read_text(encoding="utf-8"))
        trees = [t["tree_structure"] for t in d["tree_info"]]
        if list(d.get("feature_names_kr") or []) != list(FEATURES):
            log.warning("ml_model.json 특징 이름이 코드와 달라 안 씀")
            return None
        return {"trees": trees, "meta": d.get("meta", {})}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def predict(x: list[float]) -> float:
    m = model()
    if m is None:
        raise RuntimeError("모델 없음")
    return sum(_walk(t, x) for t in m["trees"])


def remap(order: list[str], values: list[float]) -> dict[str, float]:
    """order = 모델이 높게 본 순서의 방송 id, values = 같은 방송들의 엔진 점수. 큰 값부터 모델 순서대로 나눠 줌."""
    return dict(zip(order, sorted(values, reverse=True), strict=True))


def apply(programs: list, profile: Any, scored: dict[str, Any]) -> dict[str, Any]:
    """score_all 끝에서 부름. 실패·지연·기록 부족이면 scored 를 그대로 돌려줌."""
    if config.ML_MODE == "off" or not scored:
        return scored
    if profile.n_logs < config.ML_MIN_LOGS:
        STATUS["skipped_few_logs"] += 1
        return scored
    t0 = time.perf_counter()
    try:
        if model() is None:
            STATUS["fallback"] += 1
            return scored
        progs = {p.id: p for p in programs}
        top = sorted(scored, key=lambda pid: (-scored[pid].score, pid))[: config.ML_TOP_K]
        budget = config.ML_BUDGET_MS / 1000.0
        ml: dict[str, float] = {}
        for pid in top:
            ml[pid] = predict(features(progs[pid], scored[pid], profile))
            if time.perf_counter() - t0 > budget:
                STATUS["fallback"] += 1
                STATUS["last_error"] = "시간 초과"
                return scored
        order = sorted(top, key=lambda pid: (-ml[pid], pid))
        new = remap(order, [scored[pid].score for pid in top])
        b = config.ML_BLEND
        out = dict(scored)
        for pid in top:
            s = scored[pid]
            out[pid] = replace(s, score=(1 - b) * s.score + b * new[pid])
        STATUS["used"] += 1
        return out
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 엔진 점수로
        STATUS["fallback"] += 1
        STATUS["last_error"] = f"{type(e).__name__}: {str(e)[:120]}"
        log.warning("ML 점수 실패 → 엔진 점수 그대로: %s", STATUS["last_error"])
        return scored
    finally:
        STATUS["last_ms"] = round((time.perf_counter() - t0) * 1000, 1)
