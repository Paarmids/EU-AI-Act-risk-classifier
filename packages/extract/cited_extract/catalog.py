"""The catalog, rules and templates as the service sees them, read from the generated
JSON files the TypeScript build writes, and the Pydantic validators built from them."""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from functools import cached_property
from pathlib import Path
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, TypeAdapter, ValidationError, create_model

REPO = Path(os.environ.get("CITED_REPO", Path(__file__).resolve().parents[3]))

# Inputs the model is never asked for: connections to other systems.
NOT_EXTRACTED = {"integration"}
MAX_TEXT = 5000



def _load(rel: str) -> Any:
    return json.loads((REPO / rel).read_text("utf-8"))


@dataclass(frozen=True)
class Input:
    id: str
    type: str
    label: str
    group: str
    classifier: bool
    options: tuple[str, ...] = ()
    options_from: Optional[str] = None
    fields: tuple[str, ...] = ()
    enums: dict[str, tuple[str, ...]] = field(default_factory=dict)
    unit: Optional[str] = None


def _row_model(i: Input) -> type[BaseModel]:
    """A list row: only the catalog's fields, strings, enum fields limited to their values."""
    defs: dict[str, Any] = {}
    for f in i.fields:
        t: Any = Literal[i.enums[f]] if f in i.enums else str  # type: ignore[valid-type]
        defs[f] = (Optional[t], None)
    return create_model(f"Row_{i.id.replace('.', '_')}", __config__=ConfigDict(extra="forbid"), **defs)


def value_type(i: Input) -> Any:
    """The Pydantic type a value for this input must have. Generated from the catalog."""
    opts = Literal[i.options] if i.options else str  # type: ignore[valid-type]
    t = i.type
    if t == "boolean":
        return bool
    if t == "number":
        return float
    if t == "enum":
        return opts
    if t == "multi_enum":
        return list[opts]  # type: ignore[valid-type]
    if t == "multi_country":
        return list[str]
    if t == "list":
        return list[_row_model(i)] if i.fields else list[str]
    return str


class Catalog:
    def __init__(self) -> None:
        inputs = _load("packages/catalog/generated/inputs.json")
        self.version: str = inputs["catalog_version"]
        self.inputs: dict[str, Input] = {
            x["id"]: Input(
                id=x["id"], type=x["type"], label=x["label"], group=x["group"], classifier=x.get("classifier", False),
                options=tuple(x.get("options") or ()), options_from=x.get("options_from"),
                fields=tuple(x.get("fields") or ()), enums={k: tuple(v) for k, v in (x.get("enums") or {}).items()},
                unit=x.get("unit"),
            )
            for x in inputs["inputs"]
        }
        self.documents: dict[str, dict] = {d["id"]: d for d in _load("packages/catalog/generated/documents.json")["documents"]}
        self.templates: dict[str, dict] = {t["id"]: t for t in _load("packages/docgen/generated/templates.json")["templates"]}
        self.rules: dict = _load("packages/rules/generated/rules.json")
        self._adapters = {i.id: TypeAdapter(value_type(i)) for i in self.inputs.values() if i.type not in NOT_EXTRACTED}

    @property
    def extractable(self) -> list[str]:
        return list(self._adapters)

    def option_label(self, i: Input, option: str) -> str:
        """The rule's own label and article for options that come from rules.yaml."""
        if i.options_from and i.options_from.startswith("rules."):
            for row in self.rules.get(i.options_from[6:], []):
                if row["id"] == option:
                    return f"{row['label']} ({row['ref']})"
        return option.replace("_", " ")

    def validate(self, input_id: str, value: Any) -> Any:
        """The value in the form the workspace stores it, or ValueError. Empty values are rejected."""
        a = self._adapters.get(input_id)
        if a is None:
            raise ValueError("not an input the service fills in")
        try:
            v = a.validate_python(value, strict=True)
        except ValidationError as e:
            raise ValueError(e.errors()[0]["msg"]) from None
        i = self.inputs[input_id]
        if isinstance(v, str):
            v = v.strip()
            if not v or len(v) > MAX_TEXT:
                raise ValueError("empty or too long")
        if isinstance(v, list):
            if i.fields:
                v = [r for r in (row.model_dump(exclude_none=True) for row in v) if r]
            else:
                v = list(dict.fromkeys(x.strip() if isinstance(x, str) else x for x in v))
                v = [x for x in v if x != ""]
            if not v:
                raise ValueError("empty list")
        if i.type == "number" and float(v).is_integer():
            v = int(v)
        return v

    @cached_property
    def known_refs(self) -> set[str]:
        """References the rules know: the article registry plus every table entry's ref."""
        known = {a["ref"] for a in self.rules["articles"]}
        for t in ("prohibited", "annex_iii", "art63", "transparency"):
            for e in self.rules[t]:
                known.update(atomic_refs(e["ref"]))
        return known


# Same pattern as packages/rules/src/refs.ts; tests compare the two.
_ART = re.compile(r"(GDPR )?Art\. (\d+[a-z]?(?:\(\d+\))?(?:\([a-z]\))?)((?:, \d+(?![\d(]))*)|Annex [IVXL]+")


def atomic_refs(text: str) -> list[str]:
    out: list[str] = []
    for m in _ART.finditer(text):
        if not m.group(2):
            out.append(m.group(0))
            continue
        prefix = (m.group(1) or "") + "Art. "
        out.append(prefix + m.group(2))
        out += [prefix + n.strip() for n in (m.group(3) or "").split(",") if n.strip()]
    return out


_catalog: Optional[Catalog] = None


def catalog() -> Catalog:
    global _catalog
    if _catalog is None:
        _catalog = Catalog()
    return _catalog
