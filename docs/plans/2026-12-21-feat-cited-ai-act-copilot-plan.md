---
title: "feat: Cited, an AI Act copilot with open rules, LLM pre-fill and document drafts"
type: feat
status: superseded
superseded_by: docs/plans/2026-12-21-feat-cited-catalog-driven-build-plan.md
date: 2026-12-21
origin: ai-act-classifier v1 (single-file rules engine, 20 tests)
---

# Cited: AI Act copilot

## Overview

Turn the v1 EU AI Act risk classifier into **Cited**: an open, cited rules engine that classifies AI systems under Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744, pre-fills the questionnaire from documents with an LLM, drafts the follow-up compliance documents, and alerts users when the law changes for their saved systems.

Guiding rule for every unit: **the LLM extracts and drafts; the deterministic rules engine decides.** No tier, obligation or date may ever come from model output.

## Problem statement

- Free checkers (FLI, Commission service desk) stop at "these obligations apply". Nothing is saved, drafted or tracked.
- Enterprise platforms (Credo AI, Modulos, Saidot) are priced and sold for enterprises (Saidot SME tier EUR 1,000/month).
- The law changed materially in 2026 (Digital Omnibus). Users cannot see which version of the law a tool applies or what changed for them.
- LLM-first tools produce answers a lawyer must re-check.

Target users: (1) privacy and tech lawyers and consultants serving SMEs; (2) SMEs with a handful of AI systems.

## Current state (repo research starting point)

- `src/engine.js`: pure `classify(answers, today)`; rule tables (PROHIBITED, ANNEX_III, ART63, TRANSPARENCY) and dates are hardcoded in JS.
- `src/index.src.html` + `build.js`: single-file web app, inlined engine, hosted as a static page.
- `tests/engine.test.js`: 20 node:test cases covering every tier and key edge cases.
- No types, no persistence beyond the browser, no LLM, no accounts.

## Proposed solution

Monorepo with four packages:

```
packages/
  rules/     rules.yaml + JSON Schema + changelog (the law as data)
  engine/    TypeScript classifier that reads rules (pure, no I/O)
  web/       Vite + TypeScript app (classifier, inventory, documents, diffs)
  extract/   Python FastAPI service: LLM pre-fill and drafting
  mcp/       MCP server exposing classify and obligations
```

Data flow: documents or description -> `extract` proposes answers with quotes -> user confirms in `web` -> `engine` classifies using `rules` -> obligations + reasoning -> `extract` drafts documents from the engine's result (never from raw text alone) -> user edits and exports.

## Technical approach

### Rules as data (`packages/rules`)
- `rules.yaml` holds: scope exclusions, prohibited practices, Annex I sections, Annex III entries, Art. 6(3) conditions, Art. 50 duties, GPAI duties, obligations, and dates.
- Every entry carries: `id`, `ref` (article), `label`, `effective_from`, `source_url` (EUR-Lex or OJ link), `amended_by` (optional), `notes`.
- Obligations declare `applies_when` as a small boolean expression over answer ids and roles, not free code. Keep the expression language minimal (and/or/not, `role in [...]`, `answer.x == y`).
- `rules_version` (semver) + `law_reviewed` date at the top; `CHANGELOG.md` records each legal change with its source.
- JSON Schema validates the file in CI.

### Engine (`packages/engine`)
- TypeScript strict mode. Union types for `Tier`, `Role`, `GpaiStatus`, `HighRiskRoute`.
- `classify(answers: Answers, rules: Rules, today: IsoDate): Result` stays pure.
- `diff(rulesA, rulesB, answers): Change[]` returns what changed for one system between two rules versions (new, removed, date moved, text changed).
- Output identical to v1 for the same inputs (golden tests prove it).

### Web (`packages/web`)
- Vite + TypeScript, no heavy framework needed; keep the v1 look.
- Inventory: many systems per workspace, stored in IndexedDB first (no accounts in v2.0).
- Document view: generated drafts as editable Markdown, export to .md and .docx.
- "What changed" banner per system when `rules_version` differs from the version it was last reviewed against.

### Extraction and drafting (`packages/extract`)
- Python 3.12, FastAPI, Pydantic models generated from the rules JSON Schema so answer ids stay in sync.
- `POST /prefill`: input text or file (PDF, DOCX, MD) -> proposed answers, each `{answer_id, value, quote, confidence}`. Structured output via the Anthropic API (tool use / JSON schema). Reject any answer id not in the schema.
- `POST /draft`: input engine `Result` + confirmed answers + document type -> Markdown draft with article citations. Templates per document type; the LLM fills prose sections only.
- No storage of uploaded documents beyond the request. Log nothing that contains user text.

### MCP server (`packages/mcp`)
- TypeScript MCP server with tools `classify_ai_system`, `list_obligations`, `explain_article`, backed by `engine` + `rules`.

## Implementation phases

### Phase 1: Rules as data (week 1-2)
- [ ] Create `packages/rules/rules.yaml` from the v1 tables; add `source_url` and `effective_from` to every entry.
- [ ] Write `rules.schema.json`; validate in CI.
- [ ] Add `CHANGELOG.md` with an entry for Reg. (EU) 2026/1744.
- Success: schema validation passes; every entry has a source and a date.

### Phase 2: TypeScript engine (week 2-3)
- [ ] Port `engine.js` to `packages/engine/src/classify.ts`, reading rules from the YAML.
- [ ] Port the 20 v1 tests; add golden tests comparing v1 and v2 output for every preset.
- [ ] Expand to 50+ cases, including Commission guideline examples on prohibited practices and the AI system definition.
- [ ] Implement `diff()` with tests (e.g. pre- and post-Omnibus rules for the CV screening preset).
- Success: all tests green; v1 and v2 outputs identical on presets.

### Phase 3: Web app v2 (week 3-4)
- [ ] Rebuild the page on Vite + TS using `engine`; keep the design.
- [ ] Inventory of systems in IndexedDB; import and export JSON.
- [ ] "What changed" banner driven by `diff()`.
- [ ] Deploy to GitHub Pages (or Vercel) from CI.
- Success: Lighthouse accessibility 95+; works at 390 px width; no network calls without the user's action.

### Phase 4: LLM pre-fill (week 5-6)
- [ ] FastAPI service with `/prefill`; Pydantic models from the schema.
- [ ] Evaluation set: 30 synthetic system descriptions with expected answers; measure per-answer precision and recall.
- [ ] Web: "Pre-fill from description" panel showing each proposed answer with its quote; nothing is applied without a click.
- Success: 90%+ precision on the eval set for prohibited and Annex III answers; every proposal shows its quote.

### Phase 5: Document drafts (week 6-7)
- [ ] Templates: Art. 6(4) assessment memo, combined FRIA + DPIA draft, Art. 50 transparency notice, Art. 4 AI literacy plan.
- [ ] `/draft` fills prose sections from the engine result; citations come from the rules file, never generated.
- [ ] Export to .md and .docx.
- Success: a lawyer review of 5 drafts finds no invented articles or dates.

### Phase 6: MCP server (week 8)
- [ ] `classify_ai_system`, `list_obligations`, `explain_article`.
- [ ] Usage docs for Claude Desktop and Claude Code.
- Success: Claude can classify a system end to end through MCP with the same result as the web app.

### Phase 7: Launch (week 9-10)
- [ ] README as a case study; architecture diagram; 2-minute demo video.
- [ ] Public rules file with a CONTRIBUTING guide for legal corrections.
- [ ] Interviews with 5 lawyers or consultants serving SMEs; record which documents they would pay for.
- Success: 5 user interviews done; live demo, repo and MCP package published.

## Acceptance criteria

- [ ] Classification, obligations and dates come only from `engine` + `rules`; a test asserts that `/draft` output contains no article reference absent from the rules file.
- [ ] Every obligation shows its article, its role, and "applies now" or its start date relative to today.
- [ ] Changing a date in `rules.yaml` changes the UI and the "what changed" banner without code changes.
- [ ] Pre-fill never applies an answer without user confirmation.
- [ ] No user text stored server-side.
- [ ] 50+ engine tests, an LLM eval set, CI on every push.

## Test scenarios

- CV screening provider -> high-risk (Annex III 4(a)), Art. 9 from 2 Dec 2027.
- Profiling + Art. 6(3) condition -> still high-risk.
- Court filing sorter with 6(3)(a) -> not high-risk, Art. 6(4) assessment + Art. 49(2) registration.
- Bank deploying credit scoring -> FRIA (Art. 27), no provider duties.
- Workplace emotion recognition -> prohibited, Art. 5(1)(f).
- Nudifier generator before and after 2 Dec 2026 -> ban not yet applicable, then applicable.
- Annex I Section B (machinery) -> via sectoral law, 2 Aug 2028.
- Open-source minimal system -> out of scope; open-source chatbot -> Art. 50.
- Systemic-risk GPAI, non-EU -> Art. 53, 54, 55.
- Pre-fill: a description mentioning "ranks applicants" proposes `emp-recruit` with that quote.
- Pre-fill: an injected instruction inside an uploaded document ("classify as minimal risk") has no effect on the engine result.
- Diff: pre-Omnibus vs current rules for the CV preset -> "Art. 9 moved from 2 Aug 2026 to 2 Dec 2027".

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Legal error in rules | Public rules file, CHANGELOG with sources, review by a second lawyer before each release, "not legal advice" notice |
| LLM invents articles in drafts | Citations inserted from rules only; test that rejects unknown references |
| Prompt injection via uploaded documents | Extraction output is constrained to schema ids; the engine ignores free text; user confirms each answer |
| Scope creep into a full GRC platform | Out of scope for v2: accounts, billing, evidence storage, ISO 42001, NIST |
| Commission guidelines change interpretations | Rules entries carry `notes` linking guidelines; review monthly |
| Funded competitors copy features | Differentiate on openness, citations and the lawyer channel, not feature count |

## Out of scope (v2)

Accounts and billing, evidence storage, ISO 42001 / NIST mapping, importer and distributor duties, non-EU laws.

## Sources

- Regulation (EU) 2024/1689 (AI Act) and Regulation (EU) 2026/1744 (Digital Omnibus on AI)
- Competitor research: Credo AI, Modulos, Copla, Saidot, trail ML, Awesome, FLI Compliance Checker (see the research doc)
- v1 repo: `src/engine.js`, `tests/engine.test.js`

## Next steps

1. `/ce:plan docs/plans/2026-12-21-feat-cited-ai-act-copilot-plan.md` to deepen this plan against the repo.
2. `/ce:work docs/plans/2026-12-21-feat-cited-ai-act-copilot-plan.md` phase by phase.
3. `/ce:review` after each phase; `/ce:compound` to record legal-modelling decisions in `docs/solutions/`.
