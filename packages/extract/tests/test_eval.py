import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "evals"))
import run  # noqa: E402

from cited_extract.catalog import REPO, catalog


def test_cases_use_only_catalog_options():
    data = json.loads((REPO / "docs/evals/prefill/cases.json").read_text())
    assert len(data["cases"]) == 30 and len(data["injection"]) == 5
    cat = catalog()
    for c in data["cases"]:
        for iid, v in c["expected"].items():
            if v not in (None, []):
                cat.validate(iid, v)


def test_score():
    s = run.score({"hr.annex_iii": ["emp_recruit"], "tr.triggers": [], "prohibited.practices": [], "org.roles": None, "hr.profiling": True},
                  {"hr.annex_iii": ["emp_recruit", "emp_manage"], "org.roles": ["provider"]})
    assert s["hr.annex_iii"] == {"tp": 1, "fp": 1, "fn": 0}
    assert s["org.roles"] == {"tp": 0, "fp": 1, "fn": 0}
    assert s["hr.profiling"] == {"tp": 0, "fp": 0, "fn": 1}
    assert s["tr.triggers"] == {"tp": 0, "fp": 0, "fn": 0}


def test_tier_bridge_uses_the_rules_engine():
    assert run.tiers([{}, {"hr.annex_iii": ["svc_credit"], "org.roles": ["deployer"]}, {"prohibited.practices": ["social_scoring"]}]) == ["minimal", "high_risk", "prohibited"]
