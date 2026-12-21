import json
from types import SimpleNamespace

import pytest


class FakeClient:
    """Stands in for anthropic.Anthropic: records each request and returns queued replies."""

    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        if isinstance(r, SimpleNamespace):
            return r
        return reply(r)


def reply(data, stop="end_turn"):
    text = data if isinstance(data, str) else json.dumps(data)
    return SimpleNamespace(
        stop_reason=stop,
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)],
        model="claude-opus-5-6",
        usage=SimpleNamespace(input_tokens=100, output_tokens=50, cache_read_input_tokens=0, cache_creation_input_tokens=0),
    )


def prop(input_id, value, quote, confidence="high"):
    return {"input_id": input_id, "value_json": json.dumps(value), "quote": quote, "confidence": confidence}


@pytest.fixture
def fake():
    return FakeClient
