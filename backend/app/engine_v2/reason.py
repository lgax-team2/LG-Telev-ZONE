"""v2 고른 이유. (1단계) v1 문장 그대로."""

from ..engine.planner import Entry
from ..engine.reason import make_reason as v1_make_reason
from .profile import Profile


def make_reason(e: Entry, profile: Profile) -> str:
    return v1_make_reason(e)
