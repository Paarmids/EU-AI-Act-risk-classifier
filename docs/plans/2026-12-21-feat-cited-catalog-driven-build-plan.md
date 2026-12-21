---
title: "feat: Cited v2, catalog-driven AI Act compliance copilot"
type: feat
status: active
date: 2026-12-21
deepened: 2026-12-21
supersedes: docs/plans/2026-12-21-feat-cited-ai-act-copilot-plan.md
inputs:
  - docs/catalog/inputs.yaml      # 57 inputs in 15 groups, each asked once
  - docs/catalog/documents.yaml   # 37 documents: wave A 16, B 11, C 4, later 6
---

# Cited v2: catalog-driven build

## Overview

Build Cited around two data files instead of hand-coded screens:

- `docs/catalog/inputs.yaml`: every input that the AI Act, the Commission templates (FRIA draft, GPAI training-content summary) and the funded competitors (Credo AI, Saidot, trail, Modulos, Copla, Awesome, FLI and Commission checkers) ask for, normalised into 57 fields in 15 groups.
- `docs/catalog/documents.yaml`: 37 documents with legal basis, author role, when each applies, the input ids each needs, and a build wave.

**Core promise: ask each question once, reuse it everywhere.** Counted from the catalog (globs expanded): `sys.name` feeds 20 documents, `org.name` 16, `sys.intended_purpose` 13.

Non-negotiable rule carried from v1: **the LLM extracts and drafts; the rules engine decides.** Tiers, obligations, dates, document applicability and article citations never come from model output.

## Repo research (what exists today)

Checked against the repo on 2026-12-21.

| File | What it is | Consequence for the plan |
| --- | --- | --- |
| `src/engine.js` (337 lines) | Pure `classify(answers, today)` in a UMD wrapper. Rule tables `PROHIBITED`, `ANNEX_III`, `ART63`, `TRANSPARENCY` and the date map `D` are JS constants. Answer keys are camelCase (`annexIII`, `transparency`, `role: provider\|deployer\|both`). | Phase 2 moves the tables to `rules.yaml` and re-keys answers to catalog ids. Ids do not match today (see "Id mismatches"). |
| `tests/engine.test.js` | 20 `node:test` tests, all passing on Node 22. No dependencies. | These become the golden baseline. Keep them running unchanged against the v1 adapter until the end of Phase 2. |
| `src/index.src.html` + `build.js` | Hand-written form, 6 `PRESETS` (line 258), state saved through `window.claude.hot`, not `localStorage`. `build.js` inlines the engine into one `index.html`. | On GitHub Pages saved state is lost today. The single-file free classifier is the funnel: keep a build target that still produces one self-contained `index.html`. |
| `package.json` | No dependencies, `engines: node >=18`. | Phase 0 adds the toolchain and raises the floor to Node 22. |
| (none) | Not a git repository; no CI; not on GitHub. | Phase 0 creates the repo and CI. The plan's "CI on every push" needs this first. |

Phase 0 moved `src/engine.js` and `tests/` to `packages/engine/`. Phase 2 replaced the engine with `packages/engine/src/engine.ts`, froze v1 as `packages/engine/legacy/engine.v1.cjs`, and moved the page to `packages/classic/`. The paths in this table are as they were before.

### Catalog checks (scripted)

- 57 inputs, 15 groups, no duplicate ids, every document input reference resolves. Wave counts match the plan.
- Four inputs are not used by any document: `org.eu_established`, `org.public_role`, `org.modifications`, `people.workers_affected`. The first two are used by the classifier, the fourth only in an `applies_when`. **`org.modifications` (Art. 25(1)) is used by nothing, not even the engine.**
- `applies_when` mixes six namespaces with no grammar: `always`, `in_scope`, `result.*`, `role.*`, `tr.<option>` (an option of `tr.triggers`, not an input id), `documents.fria`, bare `annex_iii` (the input is `hr.annex_iii`) and engine ids with hyphens (`svc-credit`). `priv.personal_data != none` is ambiguous on a multi-select.
- Document `inputs` do not say which are required, so the completeness meter (required filled / required) cannot be computed.
- Inputs have no "ask only if" condition, so the wizard cannot hide `hr.third_party_assessment` when there is no Annex I product. Counted for the chatbot preset: 15 classifier inputs, 20 with its Wave A documents, 30 once the AI inventory pulls in all `sys.*`. **The plan's "about 12 questions" is not reachable** without the schema additions in Phase 1. A realistic target is about 16.

### Id mismatches between catalog and engine

| Input | Catalog | Engine |
| --- | --- | --- |
| `prohibited.practices` | `social_scoring`, `emotion_work_education`, `realtime_rbi` ... | `socialScoring`, `emotionWork`, `realtimeRBI` ... |
| `tr.triggers` | `synthetic_content`, `emotion_or_biometric`, `public_interest_text` | `synthetic`, `emotionBio`, `publicText` |
| `hr.art63_conditions` | `narrow_procedural`, `improves_human_result`, `detects_patterns` | `narrow`, `improve`, `patterns` |
| `hr.annex_i` | `section_a`, `section_b` | `A`, `B` |
| `gpai.status` | `gpai_open_source` | `gpai-os` |
| `scope.exclusion` | `open_source`, plus `third_country_law_enforcement` | `opensource`; no Art. 2(4) branch |
| `org.roles` | multi-select of 6 roles | `provider \| deployer \| both` |
| `org.size` | `sme \| small_midcap \| other` | boolean `sme` |

**Decision:** catalog ids (snake_case) are canonical everywhere, including `rules.yaml`. The only place v1 ids survive is `packages/engine/src/v1-adapter.ts`, used by the golden tests and to load old JSON exports.

### Legal points surfaced while mapping (verify; you are the lawyer)

1. **Art. 27 and Art. 86 exclude Annex III point 2 (critical infrastructure).** The engine requires a FRIA from every public-body deployer of an Annex III system and an Art. 86 explanation for every Annex III system, including point 2. The `fria` `applies_when` copies the same gap. Fix in Phase 2 with a test.
2. **Art. 26(7) covers any high-risk system used at the workplace,** not only Annex III point 4. The engine only adds it for `emp-*` use cases; the catalog uses `people.workers_affected`. They will disagree (e.g. an emotion-recognition or critical-infrastructure system used on staff). Pick one rule; the catalog's is closer to the text.
3. **Art. 25(1) role change** (`org.modifications`): a deployer that rebrands, substantially modifies or repurposes a system becomes its provider. The engine only prints a note. Phase 2 should apply it: any modification adds `provider` to the effective roles.
4. **Importers, distributors, product manufacturers, authorised representatives** are options in `org.roles` but the engine has no duties for them (README "Limits" says so). For v2: keep the options, emit a "not covered yet" note citing Art. 23, 24, 25(3), and do not render documents for them.
5. **Prohibited systems:** the catalog would still render notices (e.g. `notice_emotion_biometric` if that trigger is also ticked). Rule: when the tier is `prohibited` or `out-of-scope`, only `classification_report` and the inventory entry apply.

## Proposed solution

### Architecture

```
docs/catalog/inputs.yaml ─┐
docs/catalog/documents.yaml ─┼─> packages/catalog  schemas, loader, YAML -> JSON at build time
packages/rules/rules.yaml ─┘
            │
            ├─> packages/engine    TS: classify(), applicableDocuments(), completeness(), v1-adapter
            ├─> packages/web       Vite + TS: intake GENERATED from inputs.json, inventory,
            │                      document workspace, completeness meters
            ├─> packages/classic   the existing single-file free classifier, now built from engine + rules JSON
            ├─> packages/docgen    TS: template renderer (Markdown, DOCX), citations from rules only
            ├─> packages/extract   Python FastAPI: /prefill, /draft-section (LLM)   [Phase 5]
            └─> packages/mcp       MCP tools: classify, list_documents, get_missing_inputs [Phase 8]
```

Tooling (default, change in Phase 0 if you prefer): npm workspaces, TypeScript, Vitest, `ajv` for JSON Schema, `yaml` for parsing at build time only. The browser never parses YAML; it loads compiled JSON, so `packages/classic` stays dependency-free at runtime.

### Key mechanisms

1. **Generated intake.** The wizard renders from `inputs.json`. An input is shown only if (a) the classifier or an applicable document needs it and (b) its `ask_when` holds. Organisation-scoped inputs are asked once per workspace, system-scoped inputs once per system.
2. **Applicability from obligations, not a second rulebook.** Most Wave A and B documents exist because the engine emits a specific obligation. Those documents declare `triggered_by: ["Art. 27"]` and apply exactly when `classify()` emits an obligation with that `ref` for the user's role. Only documents with no obligation behind them (`ai_inventory`, `dpia_linked`, `vendor_questionnaire`, `model_card`) keep an `applies_when`. This removes the risk of the engine saying "FRIA required" while the document list says otherwise.
3. **A small, fixed `applies_when` grammar** for the remainder (full spec: `packages/catalog/README.md`): `always`; `answers.<input_id> <op> <value>` with ops `=`, `!=`, `in [..]`, `includes`, `includes_any [..]`, `is_empty`; `result.<field>`; `role.<role>`; combined with `and`, `or`, `not`, parentheses. A hand-written parser (about 100 lines, no `eval`), with a test per operator.
4. **Completeness.** Each document lists `inputs.required` and `inputs.optional`. `completeness() = filled required / required`. Missing inputs link to the exact wizard question.
5. **Templates.** One template per document in `packages/docgen/templates/<id>.md` with front matter listing sections. Each section is `fixed` (lawyer-written text, citations injected from rules, `reviewed_on` date), `field` (direct substitution) or `drafted` (LLM-drafted from the inputs it declares only, marked as a draft for review).
6. **Official structures.** The FRIA follows the six Art. 27(1) elements and the Commission's draft template (affected groups, low/medium/high likelihood and severity, Charter rights, oversight). The GPAI summary follows the Commission's three-section template. Both are version-pinned (`structure_version`) so the final versions can be swapped in and diffed in Phase 7.

### Schema additions to the catalogs (done in Phase 1)

```yaml
# inputs.yaml, per input
scope: org | system            # replaces per_system; default from group
classifier: true               # the engine reads it; always asked when ask_when holds
ask_when: answers.hr.annex_i != none   # same grammar as applies_when

# documents.yaml, per document
triggered_by: ["Art. 27"]      # obligation refs from the engine; or applies_when, not both
inputs:
  required: [org.name, sys.name, ...]
  optional: [priv.existing_dpia]
```

## Implementation phases

Each phase is one `/ce:work` session ending in green tests and a `/ce:review`. Weeks are an estimate, part-time, now sequential (the earlier draft overlapped phases 2-3 and 4-5).

### Phase 0: Repo, toolchain, interviews start (2-3 days)
- [x] `git init`, push to GitHub, enable Pages for the current `index.html` so the free classifier is live from day one.
- [x] npm workspaces with `packages/engine` holding the current `src/engine.js` untouched; root `npm test` still runs the 20 tests.
- [x] TypeScript, Vitest, `ajv`, `yaml` added as dev dependencies; `engines.node` to `>=22`.
- [x] GitHub Actions: `npm ci && npm test && npm run build` on every push and pull request.
- [ ] Book the 3-5 lawyer and consultant interviews now (moved from Phase 9). Questions: which Wave A documents they would pay for, and at what price per client.
- Success: CI green on `main`; live URL in README.

### Phase 1: Catalog as code (week 1)
- [x] Apply the schema additions above to both YAML files; bump `catalog_version` to 0.2.0 (now a YAML key, not a comment).
- [x] Rename `applies_when` expressions to the fixed grammar; replace with `triggered_by` where an engine obligation exists (27 documents; 4 keep `applies_when`).
- [x] `packages/catalog`: JSON Schemas, loader, build script writing `generated/inputs.json` and `generated/documents.json`; CI fails if they are stale.
- [x] Generated TypeScript types (`InputId`, `DocumentId`, `Role`, `AnswerTypes` with option unions). Pydantic models move to Phase 5, when Python exists.
- [x] `hr.annex_iii` keeps `options_ref: rules.annex_iii`; until Phase 2 it resolves against `packages/catalog/stubs/rules.yaml` (17 snake_case ids, tested one to one against the engine).
- Tests: every reference resolves (globs expanded); no duplicate ids; each non-`later` document has exactly one of `triggered_by` or `applies_when`; every `applies_when` and `ask_when` parses; every input is used by the classifier or a document (fails today for `org.modifications` until Phase 2 uses it).
- Success: `npm test` validates both catalogs; types compile.
- Done 2026-12-21: 62 catalog tests (expression language, 18 deliberately broken catalogs, engine link) plus the 20 engine tests.
- Decisions made in Phase 1 (record with `/ce:compound`):
  - An unanswered input makes every comparison false and `is_empty` true, so follow-up questions appear only once their parent is answered.
  - `fria_notification` is triggered by `Art. 27`, like the FRIA itself; `oversight_record` by `Art. 26(1)-(2)`; `pmm_plan` and `incident_report` both by `Art. 72, 73`, because the engine emits them as one obligation. If Phase 2 splits those refs, the engine-link test fails until `triggered_by` is updated.
  - `org.modifications` and `people.workers_affected` are listed as unused in the engine-link test (`PENDING_PHASE_2`). Phase 2 must empty that list.
  - The v1 answer keys are mapped to catalog ids in the engine-link test; Phase 2 moves that map into `v1-adapter.ts`.

### Phase 2: Rules and engine on the catalog (weeks 2-3)
- [x] `packages/rules/rules.yaml`: the four tables and the dates from `engine.js`, each entry with `ref`, `source`, `effective_from`, using catalog ids. Sources are named once at the top (`ai_act`, `omnibus`, with their EUR-Lex ELI links) and each entry points to one, instead of repeating a `source_url`. The catalog now takes `prohibited.practices`, `hr.art63_conditions` and `tr.triggers` options from it too.
- [x] Port `engine.js` to TS reading rules JSON (`packages/engine/src/engine.ts`); answers keyed by catalog ids; `v1-adapter.ts` maps old answers and results.
- [x] Golden tests: the 20 v1 tests pass unchanged through the adapter (`packages/classic/tests/v1.test.cjs`); a matrix of 49,440 answer and date combinations proves v1 (frozen in `packages/engine/legacy/engine.v1.cjs`) and v2 give identical results, text and dates included, apart from fix 1, patched in by name.
- [x] Legal fixes 1-5 above, plus the Art. 2(4) exclusion the catalog already offered, each with tests (`legal-fixes.test.ts`, `documents.test.ts`) and a note in `docs/solutions/legal-modelling/`.
- [x] `applicableDocuments(answers, result)` and `completeness()` (`packages/engine/src/documents.ts`).
- [x] Rebuild `packages/classic` from the TS engine; the free page must look and behave as before. Checked in Chromium against the old page: identical form, header, footer, API and exports, and identical results in 63 of 64 scripted interactions; the 64th is fix 1 (no Art. 86 for critical infrastructure).
- Success: CV screening preset -> classification report, literacy plan, inventory, Wave B provider docs; bank credit preset -> FRIA, FRIA notification, DPIA, notice to affected persons, decision explanation, oversight record.
- Done 2026-12-21: 130 tests in total (rules 11, catalog 56, engine 43, v1 20).
- Decisions made in Phase 2:
  - Documents for prohibited and out-of-scope systems are limited to the classification report and the inventory entry, but the engine still lists Art. 4 for prohibited systems, as v1 did.
  - For the bank preset, the DPIA applies only once `priv.personal_data` is answered; the engine does not assume personal data.
  - `result.roles` carries the effective roles after Art. 25(1), and document rules such as `role.provider` read it.

### Phase 3: Generated intake and inventory (weeks 4-5)
- [x] Wizard renders from `inputs.json`, grouped, applying `ask_when` and the "needed by something" rule (`packages/web/src/model/questions.ts`). Three stages: classify, for your documents, optional detail.
- [x] Inventory: many systems per workspace in IndexedDB, with models, datasets, agents and vendor; `sys.*` inventory fields beyond the core ones are optional, so they do not inflate the question count.
- [x] Organisation inputs entered once and shared across systems; a new or imported system fills only unanswered organisation inputs and reports conflicts.
- [x] Per-document completeness meters with "missing inputs" jump links.
- [x] Import of v1 JSON exports through the adapter; export of the whole workspace as JSON.
- Success: the chatbot preset shows 16 or fewer questions before its first result (test counts them); a new user reaches a classification in under 5 minutes (timed script).
- Done 2026-12-21: the chatbot needs 15 classification questions (unit test with the exact list, and the browser run). The browser run (`npm run e2e`) completes the chatbot notice from a blank workspace in 7 actions; how long that takes a person is an estimate (15 short questions, about 3 to 4 minutes), not a measurement. Served at `/app/` on the existing Pages site, so no settings change was needed.
- Decisions made in Phase 3:
  - `people.workers_affected` is now asked only of deployers (catalog 0.4.0).
  - Waves B and C are off by default and switched on per workspace session; their questions only appear when switched on.
  - Unanswered classification questions use the engine defaults, and the result says how many are unanswered.
  - The questionnaire shows only legal sources under each question; competitor references stay in the catalog.
  - Not in this phase: a link from the quick classifier to the workspace (the free page is unchanged), and running the browser check in CI.

### Phase 4: Document engine and Wave A templates (weeks 6-8)
- [x] `packages/docgen`: template format, renderer, DOCX export, citation injector reading `rules.yaml`.
- [x] Templates, ordered by the interview results; default order:
  1. classification_report
  2. art6_4_assessment + registration_simplified
  3. notice_chatbot, statement_synthetic_marking, notice_emotion_biometric, disclosure_deepfake_text
  4. ai_literacy_plan
  5. fria (Commission draft structure) + fria_notification + dpia_linked (shared inputs)
  6. notice_workers, notice_affected_persons, decision_explanation, oversight_record
  7. ai_inventory export (CSV + Markdown)
- [ ] Every `fixed` section reviewed by you and stored with `reviewed_on`. (Open: all 16 templates have `reviewed_on: null` and say so at the top of each document.)
- Success: all 16 Wave A documents render for the presets; a test fails if any rendered article reference is absent from `rules.yaml`.
- Done 2026-12-21: all 16 render for a blank system, the six examples and a fully answered fixture (128 renders in the tests), with no reference outside `rules.yaml`; the fully answered fixture renders with nothing missing. A test feeds an invented "Art. 999" obligation through and checks it is caught. The browser run previews the FRIA, downloads it as Word and Markdown, and exports the inventory CSV.
- Decisions made in Phase 4:
  - `rules.yaml` gains an `articles:` registry (90 entries, AI Act and GDPR, each with title and source). Templates cite by id (`{{cite art_27}}`); typing "Art. 27" in fixed text fails the build. "Known" means in the registry or a table ref; composite refs such as "Art. 43, 47, 48" are split into single references before checking.
  - References inside users' own answers (for example "Art. 21 Charter" in a risk description) are not checked or listed as sources.
  - Template syntax is a small fixed tag set (field, cite, table, bullets, engine result, `#if` with the catalog expression language, `#each` over list inputs), compiled to `packages/docgen/generated/templates.json` like the other generated files. No general template engine, so templates cannot run code.
  - Checks at build: fields must be the document's catalog inputs; every required input must be shown, not only tested in a condition (classifier inputs are exempt where the template reads the engine result); FRIA sections follow the catalog `structure` in order.
  - Drafted sections are written as fill-in text with square-bracket choices for now and labelled "Draft for review"; Phase 5 replaces them with LLM drafts.
  - Word export uses the `docx` package, loaded only when a Word file is requested (a separate 301 KB chunk); the main workspace bundle is 132 KB.
  - The inventory CSV prefixes cells that a spreadsheet would run as formulas.
  - `registration_simplified` follows the engine, which keeps the Art. 49(2) duty under the Omnibus. Check this when reviewing the template.
  - The quick classifier's inlined bundle grew from 36.8 KB to 50.7 KB because the article registry is part of the rules it inlines.

### Phase 5: LLM pre-fill and section drafting (weeks 9-10)
- [x] `packages/extract` (FastAPI) with Pydantic models generated from the Phase 1 schemas. They are built at start-up from the compiled `inputs.json` (one `TypeAdapter` per input), not written to files, so they cannot drift from the catalog.
- [x] `POST /prefill`: description or uploaded file -> proposed values for catalog inputs, each with a supporting quote and a confidence; output constrained to catalog ids and options by JSON Schema; unknown ids dropped.
- [x] `POST /draft-section`: drafts one `drafted` section from the inputs it declares, nothing else.
- [x] Privacy: pre-fill is opt-in per request; nothing is stored or logged server-side; the README's "answers never leave the browser" is reworded to say what is sent and when. The free classifier stays fully offline.
- [x] UI: proposals shown inline in the wizard; nothing applied without a click.
- [ ] Eval set: 30 synthetic descriptions with expected inputs; precision and recall per group in `docs/evals/`. Cases, scorer and runner are done (`docs/evals/prefill/`, `packages/extract/evals/run.py`); the run against the API is pending an API key.
- Success: 90%+ precision on `prohibited.*`, `hr.annex_iii`, `tr.triggers`; an injected instruction in a document ("classify as minimal risk") does not change the tier or the document list.
- Done 2026-12-21, except the eval run: 348 JS tests (docgen 170, web 52) and 60 Python tests with a fake model; e2e step 9 drives pre-fill and drafting against the real service with a fake model.
- Decisions made in Phase 5:
  - The service returns proposals only, never a tier. The browser re-validates every reply against the catalog, and the engine classifies from the answers the user applied.
  - One response schema for all inputs: `input_id` is an enum, the value is a JSON string (`value_json`) validated per input afterwards in strict mode. A per-input union schema would be large and still need the second check.
  - A proposal is dropped, with its reason returned, if its id was not requested, is a duplicate, has an invalid value, or quotes text not found in the source. PDF quotes cannot be checked and are shown as unverified.
  - Integration-type inputs are never extracted.
  - Only high-confidence proposals for unanswered inputs are pre-ticked; a proposal that would replace an answer is never pre-ticked.
  - Drafts are stored per system, document and section with the model name and date, shown under a "Drafted by AI" note in every format, and a draft that cites an article outside the registry is retried once and then refused.
  - The service address is a user setting (https, or http for localhost only). There is no hosted service yet; hosting, rate limits and billing belong to Phase 9.
  - The default model needs 30-day data retention at Anthropic; `CITED_MODEL` switches models, documented in the extract README.

### Gate before Phase 6
Waves B and C start only if the interviews show demand beyond Wave A. Otherwise go straight to Phase 7 and Phase 9.

### Phase 6: Wave B provider documents (weeks 11-13)
- [ ] Templates: technical_documentation (Annex IV, nine headings), instructions_for_use (Art. 13(3)), risk_management_file, data_governance_record, model_card, qms_manual, eu_declaration, registration_full, pmm_plan, incident_report.
- [ ] Vendor questionnaire: a shareable link a vendor fills in; answers map to the same catalog inputs.
- Success: the CV screening preset produces a complete provider pack with meters.

### Phase 7: Change tracking (week 14)
- [x] `rules_version`, `catalog_version` and template `structure_version` stored with each saved system and document; `diff()` per system and per document (`packages/docgen/src/changes.ts`: `diffSystem`, `reviewDocument`).
- [x] Banner: "Art. 9 moved to 2 Dec 2027", "FRIA template updated: 2 new questions".
- Success: swapping in the final Commission FRIA template marks affected FRIAs as needing review, without changing their text.
- Done 2026-12-21: 366 JS tests (18 new for change tracking, including the success case) and e2e step 10 (review, issue, change answers, view the issued copy).
- Decisions made in Phase 7:
  - "Saved" means an explicit act by the user: *Mark as reviewed* for a system, *Record as issued* for a document. Downloads do not issue a document, so drafts can be downloaded freely.
  - The review stores the answers as well as the result. Classifying the reviewed answers again under today's rules separates law changes from the user's own changes without keeping old copies of `rules.yaml`.
  - Obligations are compared by reference and role, using their start dates, not their "applies now" labels, so the passing of time alone raises nothing.
  - `structure_version` lives in the document catalog next to `structure`, and the schema requires the two together (FRIA `commission-draft-2026-11`, Annex IV `annex-iv-2024`, GPAI summary `commission-2025-07`). Sections are also compared by a hash of their source, so a reworded section is caught even without a version bump. `catalog_version` is now 0.5.0.
  - An issued document keeps its rendered blocks, so the issued copy can still be previewed and downloaded as Markdown or Word. Only the last issued copy per document is kept.
  - A document needs review only when something it uses changed: its template, structure, required questions, its own inputs, or (for documents that print it) the classification. A catch-all regenerates it as of the issue date and compares the text.

### Phase 8: Wave C GPAI and MCP (weeks 15-16)
- [ ] Templates: gpai_training_summary (three sections), gpai_tech_doc (Annex XI), gpai_downstream_info (Annex XII), gpai_copyright_policy. Not started: Wave C is behind the gate before Phase 6 (interviews).
- [x] MCP server: `classify_ai_system`, `list_applicable_documents`, `get_missing_inputs`, `render_document`, all calling the same engine package (`packages/mcp`).
- Success: Claude completes a chatbot assessment end to end over MCP. Tested with a scripted MCP client in place of Claude, from no answers to a complete chatbot notice. Trying it with Claude itself is a step for the user (setup in `packages/mcp/README.md`).
- Done 2026-12-21 (MCP server only): 10 tests.
- Decisions made in Phase 8:
  - Built with the official TypeScript MCP SDK, over stdio, and bundled with esbuild into one file (`dist/cited-mcp.mjs`, committed and checked in CI) so it runs with plain Node and no install. Not published to npm yet.
  - The tools reuse the web app's question planner (`plan()`) and value checker (`checkValue()`), so the assistant asks the same questions in the same order as the workspace.
  - Read-only and offline: no storage, no network. Every tool takes the full answers each time, so the server holds no state.
  - In the tools, `[]` for a multiple-choice input means "none of these apply" and counts as an answer, for the questions and for completeness. The web form cannot say this yet: it treats those questions as unanswered and assumes "none", which is why its result shows unanswered classification questions.
  - Invalid answers come back as tool errors that name the expected value, all at once, so the assistant can correct them without guessing.

### Phase 9: Launch (week 17)
- [x] README case study, demo video, public catalogs with CONTRIBUTING for legal corrections. Case study: the bank credit scoring example, from the engine's own output. Video: `docs/demo/` (47 s, recorded by a script so it can be redone after UI changes). `CONTRIBUTING.md` plus issue forms for legal corrections and bugs.
- [ ] Interview notes and pricing findings in `docs/research/`. The interview guide, note template and findings table are in place; no interviews have been held, so there are no findings yet.
- Success: live demo, repo, MCP package. Live demo and repo: done. MCP package: not built (Phase 8 was skipped at the gate).
- Done 2026-12-21, except the interviews and the MCP package. Acceptance criteria reviewed below; two tests added for criteria that had no direct test (the triggered_by property over the scenario matrix, and what every document shows).

## Acceptance criteria

Checked 2026-12-21:

- [x] Both catalogs validate in CI; every document input resolves; every expression parses. (`packages/catalog/test`)
- [x] Each input is asked at most once per organisation or per system, never per document. (`packages/web/test/questions.test.ts`, `workspace.test.ts`)
- [x] Classification, applicability, obligations, dates and citations come only from engine + rules + catalog. (The pre-fill service returns proposals only; `packages/engine/tests/citations.test.ts`.)
- [x] A document with `triggered_by` applies exactly when the engine emits that obligation (property test over the Phase 2 matrix). (`engine-link.test.ts`, on two dates; prohibited and out-of-scope systems get only the documents that always apply, by design.)
- [x] Every rendered document shows: legal basis, law version reviewed, "draft for review" marking on LLM sections, generation date. (`docgen.test.ts`, "acceptance" and "AI drafts")
- [x] FRIA covers all six Art. 27(1) elements and the draft template's affected-group and likelihood/severity scales. (`risk.items` has low/medium/high likelihood and severity; the catalog `structure` enforces the six sections.)
- [x] No user text stored server-side; pre-fill is opt-in and needs confirmation. (`packages/extract`; e2e step 9)
- [ ] 60+ engine and catalog tests, the LLM eval report, CI on every push. Tests and CI: done (384 JS tests, 60 Python tests). The LLM eval report is pending: it needs an Anthropic API key, outside cloud sessions.

## Test scenarios

- Bank deploying credit scoring -> classification report, FRIA, FRIA notification, DPIA, notice to affected persons, decision explanation, oversight record, AI literacy plan, inventory; FRIA and DPIA share `risk.items` and `people.categories`.
- Employer deploying an HR monitoring tool -> adds the worker notice (Art. 26(7)); no FRIA unless a public role.
- Public authority deploying a critical-infrastructure safety system (Annex III point 2) -> high-risk deployer duties, but no FRIA and no Art. 86 explanation. *(new)*
- Deployer that rebrands a vendor's CV screener -> treated as provider; provider documents apply. *(new)*
- Court sorter with Art. 6(3)(a) -> art6_4_assessment + registration_simplified; no high-risk pack.
- E-commerce chatbot that generates images -> classification report, notice_chatbot, statement_synthetic_marking, literacy plan, inventory; DPIA only if personal data is ticked. *(corrected: the earlier "only" list left out documents that always apply)*
- Staff emotion monitor (prohibited) -> classification report and inventory entry only; no notices. *(new)*
- Importer role selected -> "not covered yet" note citing Art. 23; no documents. *(new)*
- GPAI provider (open source, not systemic) -> training summary + copyright policy; no Annex XI document.
- Filling `sys.intended_purpose` once raises the completeness of every applicable document that requires it.
- Prompt injection inside an uploaded spec has no effect on tier or applicable documents.
- Final FRIA template replaces the draft -> existing FRIAs flagged for review, not silently changed.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Draft FRIA template changes after the 15 Jan 2027 consultation | Version-pin `structure_version`; Phase 7 diff flags affected documents |
| Engine and document list disagree | `triggered_by` derives documents from obligations; property test |
| v2 port silently changes a legal result | Golden matrix against v1, with intended changes listed by name |
| Scope creep to 37 documents | Wave A only before the gate; Waves B and C need interview evidence |
| Legal error in fixed text | Your review per template with `reviewed_on`; public catalogs and changelog |
| LLM invents facts in drafted sections | Drafts use only declared inputs; marked as drafts; citations injected from rules |
| Privacy promise broken by pre-fill | Opt-in, no storage, README reworded; free classifier stays offline |
| Copying competitor IP | Catalog built from the law, Commission templates and public product descriptions only |

## Out of scope (v2)

Accounts and billing, evidence storage beyond in-browser uploads, ISO 42001 and NIST mapping, ROPA, supplier agreements, authorised-representative mandates, systemic GPAI files (all `wave: later`), and duties of importers, distributors and product manufacturers (note only).

## Open decisions (defaults chosen; change before Phase 1 if you disagree)

1. Documents follow engine obligations (`triggered_by`) rather than a separate rule language. Default: yes.
2. Art. 26(7) worker notice: any high-risk system used at the workplace (default) or Annex III point 4 only.
3. Tooling: npm workspaces + TypeScript + Vitest (default) or keep plain JS.
4. Python for `/prefill` (default, matches the funded players' stack) or TypeScript only, one language end to end.

## Next steps

1. Review the open decisions and the five legal points.
2. `/ce:work docs/plans/2026-12-21-feat-cited-catalog-driven-build-plan.md`, starting with Phase 0.
3. `/ce:review` after each phase; `/ce:compound` for every legal-modelling decision.
