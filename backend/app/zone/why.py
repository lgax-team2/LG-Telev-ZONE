"""칸마다 어르신께 보일 '고른 이유' 한 줄 (12/14 사용자: "내 취향 아네"를 느끼게).

지어내지 않는다: 팀 v2 점수의 실제 근거(evidence: log=본 기록 · seed=처음 설정 · graph=출연자 연결)가 있는 신호만 말한다.
근거가 없는 칸(인기 사전값·생방송 가산·LG 빈 시간)은 빈 문자열 → 화면은 이유 줄을 안 그린다.
팀 reason(관리자 확인용)은 그대로 두고 따로 만든다.
"""

from typing import Any

from ..engine.reason import ieyo

PERSONAL = ("series", "cast", "genre", "timeslot", "family")  # fresh(새 회차·생방송)는 취향 근거가 아님


def senior_why(e: Any) -> tuple[str, str]:
    """팀 하루표 칸(Entry) → (문장, 근거 종류). 근거 종류: history · setup · family · channel · rule · ''."""
    if e.kind == "fill":
        return "보시던 채널 그대로 이어서 보여 드려요", "channel"
    if e.kind == "lg":
        return "", ""
    if e.pinned:
        return "매일 챙겨 드리기로 한 " + ieyo("방송"), "rule"
    s = e.scored
    ev = getattr(s, "evidence", None) if s is not None else None
    if not ev:
        return "", ""
    grounded = [k for k in PERSONAL if k in ev and s.parts.get(k, 0) > 0]
    if not grounded:
        return "", ""
    top = max(grounded, key=lambda k: (s.parts[k], k))
    src = ev[top]
    basis = "family" if top == "family" else "setup" if src == "seed" else "history"
    if top == "series":
        if src == "seed":
            return "처음에 고르신 프로그램이라 골랐어요", basis
        return "자주 보시던 프로그램이라 골랐어요", basis
    if top == "cast" and s.top_cast:
        if src == "graph":
            return f"좋아하시는 분과 자주 나오는 {s.top_cast} 님이 나와요", basis
        return f"좋아하시는 {s.top_cast} 님이 나와서 골랐어요", basis
    if top == "genre" and s.top_genre:
        if src == "seed":
            return f"{s.top_genre} 좋아하신다고 하셔서 골랐어요", basis
        return f"{s.top_genre} 자주 보셔서 골랐어요", basis
    if top == "timeslot":
        return "이 시간에 늘 보시던 " + ieyo("방송"), basis
    if top == "family":
        return "가족이 추천한 " + ieyo("프로그램"), basis
    return "", ""
