"""The real pre-fill service with a stand-in for the Claude API, for the browser run.
Proposes answers by keyword, so the run needs no API key and costs nothing.
Usage: python fake_service.py <port> <allowed origin>"""
import json
import os
import sys
from types import SimpleNamespace

os.environ["CITED_ALLOWED_ORIGINS"] = sys.argv[2]
import uvicorn  # noqa: E402
from cited_extract.app import create_app  # noqa: E402

RULES = [("ranks job applicants", "hr.annex_iii", ["emp_recruit"]), ("We are the provider", "org.roles", ["provider"]), ("TalentMatch is", "sys.name", "TalentMatch")]


class Fake:
    def __init__(self):
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    def create(self, **kw):
        text = kw["messages"][0]["content"][-1]["text"]
        if "<scaffold>" in text:
            data = {"paragraphs": ["The deployer concludes that use may proceed once the open measures are in place (Art. 27(1)).", "Next review: [date]."]}
        else:
            data = {"proposals": [{"input_id": i, "value_json": json.dumps(v), "quote": q, "confidence": "high"} for q, i, v in RULES if q in text]}
        return SimpleNamespace(stop_reason="end_turn", model="fake-model", content=[SimpleNamespace(type="text", text=json.dumps(data))],
                               usage=SimpleNamespace(input_tokens=0, output_tokens=0, cache_read_input_tokens=0, cache_creation_input_tokens=0))


uvicorn.run(create_app(Fake()), host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
