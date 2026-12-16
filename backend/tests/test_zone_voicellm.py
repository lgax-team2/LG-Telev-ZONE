"""음성 뜻 판단 Claude 설정 (12/16): 생각 끔·effort low·짧은 답, 거절(400)이면 생각 설정 없이 다시."""

import asyncio
from types import SimpleNamespace

from app.llm.base import Message
from app.zone.voicellm import MAX_TOKENS, VoiceLLM


class Boom(Exception):
    def __init__(self, code):
        self.status_code = code


class FakeClient:
    def __init__(self, fail_disabled=None, text="zone_on:food"):
        self.calls, self.fail_disabled, self.text = [], fail_disabled, text
        self.messages = self

    async def create(self, **kw):
        self.calls.append(kw)
        if "thinking" in kw and self.fail_disabled:
            raise Boom(self.fail_disabled)
        block = SimpleNamespace(type="text", text=self.text)
        return SimpleNamespace(content=[block] if self.text else [], stop_reason="end_turn")


def run(llm):
    return asyncio.run(llm.reply("sys", [Message("user", "요리 틀어줘")]))


def test_sends_thinking_off_low_effort_short():
    c = FakeClient()
    assert run(VoiceLLM("k", "claude-haiku-5-5", client=c)) == "zone_on:food"
    kw = c.calls[0]
    assert kw["thinking"] == {"type": "disabled"}
    assert kw["output_config"] == {"effort": "low"}
    assert kw["max_tokens"] == MAX_TOKENS


def test_rejected_disabled_falls_back_once_then_stays_plain():
    c = FakeClient(fail_disabled=400)
    llm = VoiceLLM("k", "m", client=c)
    assert run(llm) == "zone_on:food" and llm.plain
    run(llm)
    assert ["thinking" in k for k in c.calls] == [True, False, False]


def test_other_errors_raise_and_are_noted():
    llm = VoiceLLM("k", "m", client=FakeClient(fail_disabled=401))
    try:
        run(llm)
        raise AssertionError("401 은 그대로 올라와야 함")
    except Boom:
        pass
    assert llm.fails == 1 and llm.recent[-1]["why"] == "Boom 401"


def test_empty_answer_noted_with_stop_reason():
    llm = VoiceLLM("k", "m", client=FakeClient(text=""))
    assert run(llm) == ""
    assert llm.fails == 1 and "빈 답" in llm.recent[-1]["why"]
