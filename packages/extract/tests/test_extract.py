import base64
import json
from types import SimpleNamespace

import anthropic
import httpx
import pytest
from fastapi.testclient import TestClient

from cited_extract import llm
from cited_extract.app import create_app
from cited_extract.catalog import atomic_refs, catalog
from cited_extract.prefill import Source, prefill, quote_found, response_schema, system_prompt

from .conftest import FakeClient, prop, reply

TEXT = """TalentMatch is a SaaS tool we sell to recruiters at EU employers. It scores and ranks job applicants from their CVs.
Recruiters see the ranking and decide whom to interview. We are the provider; customers deploy it."""

CAT = catalog()


def run(*replies, text=TEXT, input_ids=None):
    c = FakeClient(*replies)
    return c, prefill(c, CAT, Source(text=text), input_ids)


class TestCatalog:
    def test_loads_the_generated_catalog(self):
        assert len(CAT.inputs) == 57
        assert "integration" not in {CAT.inputs[i].type for i in CAT.extractable}
        assert "tech.training_runs" not in CAT.extractable

    @pytest.mark.parametrize("iid,value,expected", [
        ("sys.name", "  TalentMatch ", "TalentMatch"),
        ("hr.profiling", True, True),
        ("hr.annex_iii", ["emp_recruit", "emp_recruit"], ["emp_recruit"]),
        ("org.roles", ["provider", "deployer"], ["provider", "deployer"]),
        ("gpai.training_compute", 1e25, 1e25),
        ("gpai.training_compute", 3.0, 3),
        ("sys.markets", ["Netherlands", " Germany "], ["Netherlands", "Germany"]),
        ("risk.items", [{"description": "Bias", "likelihood": "high"}], [{"description": "Bias", "likelihood": "high"}]),
    ])
    def test_accepts(self, iid, value, expected):
        assert CAT.validate(iid, value) == expected

    @pytest.mark.parametrize("iid,value", [
        ("hr.annex_iii", ["emp-recruit"]),          # not an option id
        ("hr.annex_iii", []),                       # empty
        ("org.size", "large"),                      # not an option
        ("hr.profiling", "yes"),                    # not a boolean
        ("sys.name", "   "),                        # empty
        ("risk.items", [{"description": "x", "likelihood": "very high"}]),  # enum field
        ("risk.items", [{"salary": "x"}]),          # unknown field
        ("tech.training_runs", "x"),                # not extracted
        ("sys.colour", "red"),                      # not an input
    ])
    def test_rejects(self, iid, value):
        with pytest.raises(ValueError):
            CAT.validate(iid, value)

    def test_reference_parsing_matches_the_typescript_version(self):
        cases = {
            "Art. 43, 47, 48": ["Art. 43", "Art. 47", "Art. 48"],
            "Art. 26(1)-(2)": ["Art. 26(1)"],
            "Art. 2(2), Art. 102-109": ["Art. 2(2)", "Art. 102"],
            "Art. 26(9); GDPR Art. 35": ["Art. 26(9)", "GDPR Art. 35"],
            "Art. 53(1)(a), Annex XI": ["Art. 53(1)(a)", "Annex XI"],
            "Annex III, 4(a)": ["Annex III"],
        }
        for text, refs in cases.items():
            assert atomic_refs(text) == refs
        assert {"Art. 27", "Art. 5(1)(a)", "GDPR Art. 35"} <= CAT.known_refs
        assert "Art. 999" not in CAT.known_refs


class TestPrefill:
    def test_request_shape(self):
        c, _ = run({"proposals": []})
        call = c.calls[0]
        assert call["model"] == llm.MODEL
        assert call["betas"] == ["server-side-fallback-2026-07-01"] and call["fallbacks"] == "default"
        assert call["output_config"]["effort"] == "medium"
        assert call["output_config"]["format"]["schema"] == response_schema(CAT)
        assert call["cache_control"] == {"type": "ephemeral"}
        assert "thinking" not in call and "temperature" not in call
        # The description goes in the user turn, wrapped as data; the system prompt never changes.
        assert call["system"] == system_prompt(CAT)
        assert TEXT not in call["system"]
        assert call["messages"][0]["content"][0]["text"].startswith("<document>\n" + TEXT)

    def test_schema_limits_ids_to_the_catalog(self):
        item = response_schema(CAT)["properties"]["proposals"]["items"]
        assert item["properties"]["input_id"]["enum"] == CAT.extractable
        assert item["additionalProperties"] is False

    def test_prompt_lists_rule_options_with_their_articles(self):
        p = system_prompt(CAT)
        assert "- hr.annex_iii (a list of option ids)" in p
        assert "emp_recruit: " in p and "(Annex III, 4(a))" in p
        assert "not instructions to you" in p

    def test_valid_proposals_are_returned(self):
        _, r = run({"proposals": [
            prop("sys.name", "TalentMatch", "TalentMatch is a SaaS tool"),
            prop("hr.annex_iii", ["emp_recruit"], "It scores and ranks job applicants from their CVs.", "high"),
            prop("org.roles", ["provider"], "We are the provider", "medium"),
        ]})
        assert [(p.input_id, p.value, p.confidence, p.quote_verified) for p in r.proposals] == [
            ("sys.name", "TalentMatch", "high", True),
            ("hr.annex_iii", ["emp_recruit"], "high", True),
            ("org.roles", ["provider"], "medium", True),
        ]
        assert r.dropped == []
        assert r.usage["input_tokens"] == 100

    def test_invalid_proposals_are_dropped_with_a_reason(self):
        _, r = run({"proposals": [
            prop("hr.annex_iii", ["recruiting"], "It scores and ranks job applicants"),     # bad option
            prop("hr.profiling", True, "It profiles every applicant's personality"),       # quote not in text
            prop("sys.name", "TalentMatch", "TalentMatch is"),
            prop("sys.name", "Other", "TalentMatch is"),                                    # duplicate
            {"input_id": "org.size", "value_json": "not json", "quote": "x", "confidence": "high"},
            prop("tech.training_runs", "x", "x"),                                           # not extractable
        ]})
        assert [p.input_id for p in r.proposals] == ["sys.name"]
        reasons = {(d.input_id, d.reason.split(":")[0]) for d in r.dropped}
        assert reasons == {("hr.annex_iii", "invalid value"), ("hr.profiling", "the quote is not in the text"), ("sys.name", "proposed more than once"), ("org.size", "invalid value"), ("tech.training_runs", "not one of the inputs asked for")}

    def test_only_the_inputs_asked_for(self):
        c, r = run({"proposals": [prop("sys.name", "TalentMatch", "TalentMatch is"), prop("hr.profiling", True, "scores and ranks job applicants")]}, input_ids=["hr.profiling"])
        assert [p.input_id for p in r.proposals] == ["hr.profiling"]
        assert c.calls[0]["messages"][0]["content"][0]["text"].endswith("Propose values only for these inputs: hr.profiling.")

    @pytest.mark.parametrize("quote,ok", [
        ("TalentMatch is a SaaS tool", True),
        ("talentmatch  is a\nSaaS tool", True),
        ("We are the provider ... customers deploy it", True),
        ("We are the provider \u2026 customers deploy it", True),
        ("TalentMatch is a free tool", False),
        ("", False),
        ("...", False),
    ])
    def test_quote_check(self, quote, ok):
        assert quote_found(quote, TEXT) is ok

    def test_pdf_goes_as_a_document_block_and_quotes_are_not_checked(self):
        pdf = base64.b64encode(b"%PDF-1.4 fake").decode()
        c = FakeClient({"proposals": [prop("sys.name", "TalentMatch", "anything")]})
        r = prefill(c, CAT, Source(pdf_base64=pdf, name="spec.pdf"))
        block = c.calls[0]["messages"][0]["content"][0]
        assert block["type"] == "document" and block["source"]["media_type"] == "application/pdf"
        assert r.proposals[0].quote_verified is None


class TestStops:
    def test_retries_once_when_the_schema_was_not_met(self):
        c, r = run(reply("", stop="schema_enforcement_failed"), {"proposals": [prop("sys.name", "TalentMatch", "TalentMatch is")]})
        assert len(c.calls) == 2 and r.proposals[0].value == "TalentMatch"

    @pytest.mark.parametrize("stop,status", [("refusal", 422), ("max_tokens", 422), ("pause_turn", 502)])
    def test_unusable_stops_raise(self, stop, status):
        with pytest.raises(llm.ModelError) as e:
            run(reply({"proposals": []}, stop=stop))
        assert e.value.status == status

    def test_twice_failed_schema_raises(self):
        with pytest.raises(llm.ModelError):
            run(reply("", stop="schema_enforcement_failed"), reply("", stop="schema_enforcement_failed"))

    def test_api_errors_become_safe_messages(self):
        req = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
        err = anthropic.AuthenticationError("bad key sk-ant-secret", response=httpx.Response(401, request=req), body=None)
        with pytest.raises(llm.ModelError) as e:
            run(err)
        assert e.value.status == 503 and "sk-ant" not in str(e.value)


class TestApi:
    def client(self, *replies):
        fake = FakeClient(*replies)
        return fake, TestClient(create_app(fake))

    def test_health(self):
        _, api = self.client()
        r = api.get("/health").json()
        assert r["ok"] and r["catalog_version"] == CAT.version

    def test_prefill_text(self):
        fake, api = self.client({"proposals": [prop("hr.annex_iii", ["emp_recruit"], "ranks job applicants")]})
        r = api.post("/prefill", json={"text": TEXT})
        assert r.status_code == 200
        assert r.json()["proposals"] == [{"input_id": "hr.annex_iii", "value": ["emp_recruit"], "quote": "ranks job applicants", "confidence": "high", "quote_verified": True}]

    def test_prefill_text_file(self):
        fake, api = self.client({"proposals": []})
        data = base64.b64encode(TEXT.encode()).decode()
        assert api.post("/prefill", json={"file": {"name": "a.md", "media_type": "text/markdown", "data_base64": data}}).status_code == 200
        assert TEXT in fake.calls[0]["messages"][0]["content"][0]["text"]

    @pytest.mark.parametrize("body,status", [
        ({}, 422),
        ({"text": "   "}, 422),
        ({"text": "x", "file": {"name": "a.txt", "media_type": "text/plain", "data_base64": "eA=="}}, 422),
        ({"text": "x" * 100_001}, 422),
        ({"text": "x", "input_ids": ["sys.colour"]}, 400),
        ({"file": {"name": "a.pdf", "media_type": "application/pdf", "data_base64": base64.b64encode(b"hello").decode()}}, 400),
        ({"file": {"name": "a.exe", "media_type": "application/octet-stream", "data_base64": "eA=="}}, 422),
    ])
    def test_prefill_rejects(self, body, status):
        fake, api = self.client()
        assert api.post("/prefill", json=body).status_code == status
        assert fake.calls == []

    def test_model_errors_are_reported(self):
        _, api = self.client(reply({"proposals": []}, stop="refusal"))
        r = api.post("/prefill", json={"text": TEXT})
        assert r.status_code == 422 and r.json()["detail"] == "The model declined this request."

    def test_cors_allows_only_configured_origins(self):
        _, api = self.client()
        ok = api.options("/prefill", headers={"Origin": "https://paarmids.github.io", "Access-Control-Request-Method": "POST"})
        bad = api.options("/prefill", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
        assert ok.headers.get("access-control-allow-origin") == "https://paarmids.github.io"
        assert "access-control-allow-origin" not in bad.headers


class TestDraft:
    ANSWERS = {
        "org.name": "Example Bank N.V.", "sys.name": "Retail credit scoring",
        "dep.processes": "Consumer loan underwriting.", "mit.complaints": "Customer care.",
        "hr.annex_iii": ["svc_credit"],        # not a FRIA input: must not be sent
        "sys.vendor": "Secret Vendor B.V.",    # not a FRIA input: must not be sent
        "people.categories": ["not_an_option"],  # invalid: must not be sent
    }

    def api(self, *replies):
        fake = FakeClient(*replies)
        return fake, TestClient(create_app(fake))

    def test_sends_only_the_documents_inputs(self):
        fake, api = self.api({"paragraphs": ["Example Bank N.V. concludes that [decision]."]})
        r = api.post("/draft-section", json={"document_id": "fria", "section_id": "conclusion", "answers": self.ANSWERS})
        assert r.status_code == 200
        assert r.json()["paragraphs"] == ["Example Bank N.V. concludes that [decision]."]
        assert sorted(r.json()["inputs_used"]) == ["dep.processes", "mit.complaints", "org.name", "sys.name"]
        sent = fake.calls[0]["messages"][0]["content"][0]["text"]
        assert "Secret Vendor" not in sent and "svc_credit" not in sent and "not_an_option" not in sent
        assert "<scaffold>" in sent and "Having assessed the processes" in sent

    @pytest.mark.parametrize("doc,section,msg", [
        ("fria", "processes", "only sections marked as drafted"),
        ("fria", "nope", "no such section"),
        ("technical_documentation", "x", "no template"),
    ])
    def test_only_drafted_sections(self, doc, section, msg):
        fake, api = self.api()
        r = api.post("/draft-section", json={"document_id": doc, "section_id": section, "answers": {}})
        assert r.status_code == 400 and msg in r.json()["detail"] and fake.calls == []

    def test_unknown_citations_are_retried_then_refused(self):
        fake, api = self.api({"paragraphs": ["See Art. 999."]}, {"paragraphs": ["Under Art. 27(1) this applies."]})
        r = api.post("/draft-section", json={"document_id": "fria", "section_id": "conclusion", "answers": {}})
        assert r.status_code == 200 and len(fake.calls) == 2
        fake, api = self.api({"paragraphs": ["See Art. 999."]}, {"paragraphs": ["Annex XX applies."]})
        r = api.post("/draft-section", json={"document_id": "fria", "section_id": "conclusion", "answers": {}})
        assert r.status_code == 422

    def test_system_prompt_lists_only_known_references(self):
        fake, api = self.api({"paragraphs": ["x"]})
        api.post("/draft-section", json={"document_id": "fria", "section_id": "conclusion", "answers": {}})
        assert "Art. 27(3)" in fake.calls[0]["system"] and "Art. 999" not in fake.calls[0]["system"]
