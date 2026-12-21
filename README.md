# EU AI Act risk classifier

A screening tool that classifies an AI system under the EU AI Act and lists the obligations that follow, each with its article and the date it applies. It reflects the Act as amended by the **Digital Omnibus on AI (Regulation (EU) 2026/1744)**, in force since 27 July 2026.

**Live demo:** https://paarmids.github.io/EU-AI-Act-risk-classifier/ (quick classifier)

**Workspace (beta):** https://paarmids.github.io/EU-AI-Act-risk-classifier/app/ (inventory of systems, generated questionnaire, document completeness, and 16 generated documents)

![Screenshot](docs/screenshot.png)

## The problem

Working out where an AI system sits under the AI Act is a repetitive first step in every AI compliance review. Doing it properly means checking scope, eight prohibited practices plus two new ones, Annex I product rules, 17 Annex III use cases with the Article 6(3) exemption, four transparency duties and the GPAI chapter. You then have to map the result to obligations that differ by role and now have **different application dates** after the Omnibus.

This tool automates that first pass. A user answers plain-language questions, sees the classification update live, and can export a cited report for the file.

## What it does

- **Classifies** into one of five outcomes: outside the Act, prohibited, high-risk, transparency obligations, or minimal risk, with a separate overlay for general-purpose AI model providers.
- **Explains why**, step by step, citing the article for each conclusion.
- **Lists obligations by role** (provider, deployer, or both) with an *Applies now* or *Applies from [date]* status, calculated against today's date.
- **Flags traps** such as profiling blocking the Art. 6(3) exemption, deployers becoming providers under Art. 25, and the FRIA duty for credit and insurance deployers.
- **Exports** a Markdown report or JSON (answers plus result) for use in other workflows.
- **Six worked examples**: CV screening, bank credit scoring, customer service chatbot, court document sorter (6(3) exemption), staff emotion monitoring (prohibited) and a spam filter.

## How it works

```mermaid
flowchart TD
  A[Answers] --> B{In scope?<br/>Art. 2, 3(1)}
  B -- no --> X[Outside the Act]
  B -- yes --> C{Prohibited?<br/>Art. 5}
  C -- yes --> P[Prohibited]
  C -- no --> D{Annex I product with<br/>third-party assessment?}
  D -- yes --> H[High-risk]
  D -- no --> E{Annex III use case?}
  E -- yes --> F{Profiling, or no<br/>Art. 6(3) condition?}
  F -- yes --> H
  F -- no --> G[Not high-risk:<br/>document + register]
  E -- no --> T
  G --> T{Art. 50 trigger?}
  T -- yes --> L[Transparency obligations]
  T -- no --> M[Minimal risk]
  H & L & M & G --> O[Obligations by role and date<br/>+ GPAI overlay, Art. 51-55]
```

The engine (`packages/engine/src/engine.ts`) is a **pure, deterministic function**: `classify(answers, today)` returns the tier, reasons, obligations and notes. It uses no language model, so the same input always gives the same, auditable output. The legal tables (prohibited practices, Annex III, Art. 6(3) conditions, Art. 50 duties) and the application dates sit in `packages/rules/rules.yaml`, each entry with its source and the date it applies from, so a legal update is a data change, not a rewrite.

The engine also works out which compliance documents apply to a system (`applicableDocuments`) and how complete each one is (`completeness`). A document applies when the engine emits the obligation behind it, so the obligation list and the document list cannot disagree.

The input and document catalogs in `docs/catalog/` are validated and compiled by `packages/catalog` (see its README for the schema and the expression language).

The page (`packages/classic/index.src.html`) is plain HTML, CSS and JavaScript with no framework. Its build bundles the engine and rules into the page to produce a single self-contained `index.html` that runs anywhere, including GitHub Pages. It makes no network requests: answers never leave the browser.

| Package | What it holds |
| --- | --- |
| `packages/rules` | `rules.yaml`, its schema and checks |
| `packages/catalog` | The input and document catalogs: schemas, loader, expression language, generated types |
| `packages/engine` | `classify`, document applicability and completeness, and the adapter for v1 answers |
| `packages/docgen` | Document templates and the renderer: Markdown, HTML preview, Word, and the inventory as CSV |
| `packages/classic` | The free single-page classifier |
| `packages/web` | The workspace (beta), built into `app/` |
| `packages/extract` | Optional AI pre-fill and section drafting service (Python, FastAPI, Claude API) |

Legal modelling decisions are recorded in `docs/solutions/legal-modelling/`.

## The workspace (beta)

`app/` is a second page for people with more than one AI system. It keeps an inventory of systems in the browser (IndexedDB; nothing is sent anywhere unless you turn on AI pre-fill, below) and generates its questionnaire from the input catalog:

- Organisation answers (name, size, public role and so on) are asked once and shared by every system.
- A question only appears when the classification or an applicable document needs it, and follow-up questions only once the question they depend on is answered. The customer service chatbot example needs 15 questions before its first result.
- Each applicable document shows a completeness meter, with links to the questions still missing.
- JSON exports from the quick classifier can be imported as systems, and the whole workspace can be exported as a file.
- Each document with a template can be previewed and downloaded as Markdown or Word. Unanswered inputs appear in the text as **[Missing: ...]**, so a document is usable as a checklist before it is complete. The inventory of all systems exports as CSV or Markdown.
- **Change tracking.** *Mark as reviewed* records a system's classification, obligations with their dates, and documents. A banner then lists what has changed since, split into changes from the law or the rules ("Art. 9 now applies from 2 Dec 2027, was 2 Aug 2026") and changes from your own answers. *Record as issued* keeps a copy of a document exactly as issued. When its template, its official structure (such as a final Commission FRIA template), its questions, or the answers it uses change, the document is marked *needs review* with the reasons, and the issued copy can still be viewed and downloaded unchanged.

### Documents

The 16 deployer and SME documents (Wave A) are generated: the classification report, the Art. 6(4) assessment and simplified registration sheet, the four Art. 50 notices, the AI literacy plan, the fundamental rights impact assessment with its notification and the linked DPIA, the worker and affected-person notices, the Art. 86 explanation letter, the human oversight record and the inventory entry.

Templates live in `packages/docgen/templates/` as Markdown with marked sections: **fixed** wording, **field** sections filled from answers, and **drafted** sections that are labelled as drafts to review. Fixed text never types an article number: it cites through a registry of articles in `rules.yaml`, and the build and tests fail if a template or the engine produces a reference that is not in it. Every document lists the articles it cites, with their titles and sources, at the end.

No template has been reviewed by a lawyer yet. Each says so at the top until its `reviewed_on` date is set. Generation uses no language model unless you ask for an AI draft (below).

### AI pre-fill and drafting (optional)

If you run the `packages/extract` service and enter its address under **AI pre-fill (optional)**, two buttons appear:

- **Pre-fill from a description** sends pasted text or a file (text, Markdown or PDF) to the service, which proposes answers. Each proposal shows the quote it rests on and a confidence. Nothing changes until you tick proposals and click Apply. High-confidence answers to unanswered questions are pre-ticked; answers that would replace yours never are.
- **Draft with AI**, in a document preview, drafts the sections marked as drafts from that document's own answers only. Drafts are labelled "Drafted by AI" in the preview and in the Word file, and can be removed.

The model never classifies: the rules engine computes the tier from the answers, as without pre-fill. With pre-fill off (the default), nothing leaves the browser. With it on, only what you send by clicking goes to the service and from there to the Claude API. See `packages/extract/README.md` for privacy and how the output is checked, and `docs/evals/prefill/` for the eval.

## Legal coverage

| Area | Articles |
|---|---|
| Scope and exclusions | Art. 2(1), 2(3), 2(4), 2(6), 2(10), 2(12), 3(1) |
| Prohibited practices | Art. 5(1)(a)-(h), plus the nudifier and CSAM bans added by Reg. 2026/1744 (from 2 Dec 2026) |
| High-risk classification | Art. 6(1)-(4), Annex I (Sections A and B), Annex III |
| Provider duties | Art. 9-17, 22, 43, 47-49, 72-73 |
| Deployer duties | Art. 25(1) (becoming the provider), 26, 27 (FRIA), 49(3), 86 |
| Transparency | Art. 50(1)-(4) |
| GPAI models | Art. 51, 53, 54, 55, 56 |
| AI literacy | Art. 4 (as revised by the Omnibus) |

Key dates used: prohibitions 2 Feb 2025; GPAI 2 Aug 2025 (legacy models 2 Aug 2027); Art. 50 2 Aug 2026; new bans 2 Dec 2026; Annex III high-risk **2 Dec 2027**; Annex I high-risk **2 Aug 2028**; legacy public-sector systems 2 Aug 2030.

Law last reviewed: 21 December 2026.

## Run it

Needs Node 22.18 or later (it runs TypeScript files directly).

```bash
npm ci          # dev tooling only; the page itself has no dependencies
npm test        # 366 tests across the six packages
npm run build   # rules, catalogs, index.html, then app/
npm run e2e     # drives the built workspace in Chromium (needs Playwright installed;
                # with PYTHON set, also pre-fill against a fake model)
open index.html # or serve the folder with any static server
```

CI (`.github/workflows/ci.yml`) runs the tests (including the pre-fill service's, with no API calls), the type check and the build on every push, and fails if the committed `index.html`, `app/` or any generated file is out of date.

For the workspace during development: `npm run dev -w packages/web`.

GitHub Pages serves the `main` branch root. `index.html` is the whole app.

## Tests

- `packages/classic/tests/v1.test.cjs`: the original 20 tests, unchanged. They cover the scope exclusions (including personal use applying to deployers only), every tier, the Art. 6(3) exemption and the profiling override, role-specific duties (FRIA, worker information, Art. 50(4) sitting with deployers), Annex I Sections A and B, open-source carve-outs for systems and GPAI models, and date logic before and after the Omnibus deadlines.
- `packages/engine/tests/golden.test.ts`: the engine against a frozen copy of the first version (`packages/engine/legacy/engine.v1.cjs`) on 49,440 combinations of answers and dates. Results must be identical, apart from the legal fixes listed by name.
- `packages/engine/tests/legal-fixes.test.ts`: one group of tests per legal fix.
- `packages/engine/tests/documents.test.ts`: which documents apply in each example, and how completeness is counted.
- `packages/catalog` and `packages/rules`: schema checks, including deliberately broken catalogs and rules that must be rejected.
- `packages/docgen/test`: every Wave A document rendered for a blank system, each example and a fully answered system; no reference outside `rules.yaml`; nothing missing when everything is answered; escaping of user text; the Word file's contents; the inventory CSV (including formula injection); and templates that must be rejected.
- `packages/docgen/test/changes.test.ts`: change tracking: law changes kept apart from answer changes, moved dates, answers the catalog no longer accepts, and documents flagged for review (including a swapped-in final FRIA template) with their issued text unchanged.
- `packages/engine/tests/citations.test.ts`: every reference the engine can emit is in `rules.yaml`.
- `packages/web/test`: which questions the workspace asks and when, organisation answers shared across systems, importing classifier exports, storage, and the checks on pre-fill replies and service addresses.
- `packages/extract/tests`: the pre-fill service with a fake model: catalog-generated validation, dropped proposals and quote checks, refusals and API errors, the HTTP API, drafting only from a document's declared inputs, and the article references shared with the TypeScript side.
- `packages/web/e2e/run.cjs`: a browser run of the built workspace (`npm run e2e`), not part of CI.

## Limits

This is a screening aid, not legal advice. It does not cover the duties of importers and distributors (it notes when they would apply), Commission guidelines and implementing acts on specific use cases, sector-specific overlaps beyond flagging them, or national implementing rules. Borderline cases need a lawyer's judgment, and the exported report is meant to start that conversation, not end it.

## Roadmap

- Importer and distributor duties (Art. 23-24)
- Link each obligation to the relevant Commission guidelines and harmonised standards as they are published
- Provider documents for high-risk systems (technical documentation, instructions for use, risk management, quality management)

## Author

**Parmida Afshari**, LL.M. International Technology Law (VU Amsterdam, cum laude). I work on AI and privacy compliance and on automating repetitive legal workflows.

## Licence

MIT
