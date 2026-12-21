# Changelog

## Unreleased

- MCP server (`packages/mcp`): an AI assistant can run an assessment with the same engine, with four read-only tools: `get_missing_inputs`, `classify_ai_system`, `list_applicable_documents` and `render_document`. It is one bundled file that needs only Node.

## v2.0.0 (21 Dec 2026)

Version 2 turns the single-page classifier into a catalog-driven workspace that also writes the documents a system needs. The free classifier is unchanged for its users and still runs offline.

### Classification
- The engine is rewritten in TypeScript and reads its legal tables from `packages/rules/rules.yaml`. Each entry names its source and the date it applies from, under the AI Act as amended by the Digital Omnibus (Reg. 2026/1744).
- On 49,440 combinations of answers and dates, results are identical to version 1 except for named legal fixes. Among them: no FRIA and no Art. 86 explanation for critical infrastructure (Annex III point 2), a deployer becomes the provider under Art. 25(1), and the Art. 2(4) exclusion. See `docs/solutions/legal-modelling/`.

### Workspace (`/app/`)
- An inventory of AI systems, kept in the browser. Organisation answers are asked once and shared by every system.
- The questions are generated from the input catalog. A question appears only when the classification or an applicable document needs it.
- 16 deployer and SME documents generated from the answers, in Markdown or Word. Among them are the classification report, the FRIA and its notification, the Art. 50 notices, the AI literacy plan, the DPIA link, the notices to workers and affected persons, the Art. 86 explanation and the oversight record. Every article reference comes from one registry and is checked at build time.
- A completeness meter for each document, with links to the missing questions.
- Change tracking: mark a system as reviewed and record documents as issued. You are told what changed since then, split into changes from the law or the rules and changes from your own answers. Issued documents are flagged for review with reasons, and their text is never changed.
- Optional AI pre-fill (`packages/extract`, off by default). It proposes answers from a system description, with quotes, and drafts the sections marked as drafts. Nothing is applied without a click, and the rules engine still makes every decision.
- The inventory exports as CSV or Markdown.

### Project
- 384 JavaScript tests and 60 Python tests, run in CI on every push. CI also fails if a generated file is out of date.
- A case study and a demo video in the README. `CONTRIBUTING.md` and issue forms for legal corrections.

### Not yet
- No template has been reviewed by a lawyer yet; each document says so.
- The AI pre-fill eval has not been run against the real model.
- Provider documents (Wave B), GPAI documents (Wave C) and an MCP server are planned.

## v1 (before 21 Dec 2026)

The single-page classifier with 20 tests.
