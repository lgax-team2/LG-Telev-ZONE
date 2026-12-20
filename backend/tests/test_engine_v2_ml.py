"""학습 순위 모델 자리(engine_v2/ml.py): 기록 적으면·모델 없으면·에러·시간 초과면 엔진 점수 그대로, 쓰면 상위 후보 순서만 바꿈."""

import json
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest

from app.engine_v2 import config, ml

DEFAULT_MODE = config.ML_MODE  # 고치기 전 기본값 (아래 fixture 가 시험 동안 켬)


@dataclass
class S:  # Scored 와 같은 칸만
    score: float
    personal: float = 0.0
    prior: object = None
    parts: dict = field(default_factory=dict)


def _profile(n_logs=50, ch=None):
    base = SimpleNamespace(series={}, genre={})
    return SimpleNamespace(
        base=base,
        n_logs=n_logs,
        series_minutes={},
        series_per_day={},
        channel_share=ch or {},
        channel_band_share={},
        timeslot_value=lambda _dt: 0.0,
    )


def _progs():
    t = datetime(2026, 12, 11, 20, 0)
    return [
        SimpleNamespace(
            id=f"p{i}",
            series_key=f"s{i}",
            channel_id=f"c{i}",
            start=t,
            end=t + timedelta(minutes=60),
            genre="교양",
            genres=["교양"],
            is_new=False,
            is_live=False,
        )
        for i in range(4)
    ]


def _write_model(tmp_path, monkeypatch):
    """채널 시청 비율(특징 8)이 0.5 넘으면 +1 인 나무 하나."""
    tree = {
        "split_feature": ml.FEATURES.index("이 채널 시청 비율"),
        "threshold": 0.5,
        "default_left": True,
        "left_child": {"leaf_value": 0.0},
        "right_child": {"leaf_value": 1.0},
    }
    f = tmp_path / "m.json"
    f.write_text(json.dumps({"tree_info": [{"tree_structure": tree}], "feature_names_kr": list(ml.FEATURES)}))
    monkeypatch.setattr(ml, "MODEL_FILE", f)
    ml.model.cache_clear()
    return f


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    monkeypatch.setattr(config, "ML_MODE", "on")
    ml.model.cache_clear()
    yield
    ml.model.cache_clear()


def _scored():
    return {"p0": S(0.9), "p1": S(0.7), "p2": S(0.5), "p3": S(0.3)}


def test_model_moves_habit_channel_up_and_keeps_values(tmp_path, monkeypatch):
    _write_model(tmp_path, monkeypatch)
    monkeypatch.setattr(config, "ML_BLEND", 1.0)
    out = ml.apply(_progs(), _profile(ch={"c3": 0.8}), _scored())
    assert out["p3"].score == 0.9  # 늘 보던 채널 방송이 1등 값을 받음
    assert sorted(s.score for s in out.values()) == [0.3, 0.5, 0.7, 0.9]  # 점수 값 묶음은 그대로


def test_blend(tmp_path, monkeypatch):
    _write_model(tmp_path, monkeypatch)
    monkeypatch.setattr(config, "ML_BLEND", 0.5)
    out = ml.apply(_progs(), _profile(ch={"c3": 0.8}), _scored())
    assert out["p3"].score == pytest.approx(0.5 * 0.3 + 0.5 * 0.9)


def test_few_logs_no_model_off_error_timeout_keep_engine(tmp_path, monkeypatch):
    sc = _scored()
    monkeypatch.setattr(ml, "MODEL_FILE", tmp_path / "없음.json")
    assert ml.apply(_progs(), _profile(), sc) is sc  # 모델 파일 없음
    _write_model(tmp_path, monkeypatch)
    assert ml.apply(_progs(), _profile(n_logs=config.ML_MIN_LOGS - 1), sc) is sc  # 기록 부족
    monkeypatch.setattr(config, "ML_MODE", "off")
    assert ml.apply(_progs(), _profile(), sc) is sc
    monkeypatch.setattr(config, "ML_MODE", "on")
    monkeypatch.setattr(config, "ML_BUDGET_MS", -1)
    assert ml.apply(_progs(), _profile(), sc) is sc  # 시간 초과
    monkeypatch.setattr(config, "ML_BUDGET_MS", 150)
    assert ml.apply(_progs()[:1], _profile(), sc) is sc  # 후보에 없는 방송 (에러) → 그대로


def test_wrong_feature_names_not_used(tmp_path, monkeypatch):
    f = _write_model(tmp_path, monkeypatch)
    d = json.loads(f.read_text())
    d["feature_names_kr"] = ["다른 것"]
    f.write_text(json.dumps(d))
    ml.model.cache_clear()
    sc = _scored()
    assert ml.apply(_progs(), _profile(), sc) is sc


def test_shipped_model_loads():
    """저장소에 들어 있는 모델 파일은 지금 코드의 특징과 맞아야 함."""
    if not ml.MODEL_FILE.exists():
        pytest.skip("모델 파일 없음")
    assert ml.model() is not None


def test_default_off():
    """12/18 사용자: 학습 모델은 기본 꺼짐 (편성 = 규칙·점수 엔진)."""
    assert DEFAULT_MODE == "off"
