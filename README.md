# EU AI Act risk classifier

A screening tool that classifies an AI system under the EU AI Act and lists the obligations that follow, each with its article and the date it applies. It reflects the Act as amended by the **Digital Omnibus on AI (Regulation (EU) 2026/1744)**, in force since 27 July 2026.

**Live demo:** https://paarmids.github.io/EU-AI-Act-risk-classifier/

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

The engine (`packages/engine/src/engine.js`) is a **pure, deterministic function**: `classify(answers, today)` returns the tier, reasons, obligations and notes. It uses no language model, so the same input always gives the same, auditable output. The rules sit in data tables (prohibited practices, Annex III, Art. 6(3) conditions, Art. 50 duties), so a legal update is a data change, not a rewrite.

The input and document catalogs in `docs/catalog/` are validated and compiled by `packages/catalog` (see its README for the schema and the expression language).

The page (`src/index.src.html`) is plain HTML, CSS and JavaScript with no framework. `build.js` inlines the engine to produce a single self-contained `index.html` that runs anywhere, including GitHub Pages. Answers never leave the browser.

## Legal coverage

| Area | Articles |
|---|---|
| Scope and exclusions | Art. 2(1), 2(3), 2(6), 2(10), 2(12), 3(1) |
| Prohibited practices | Art. 5(1)(a)-(h), plus the nudifier and CSAM bans added by Reg. 2026/1744 (from 2 Dec 2026) |
| High-risk classification | Art. 6(1)-(4), Annex I (Sections A and B), Annex III |
| Provider duties | Art. 9-17, 22, 43, 47-49, 72-73 |
| Deployer duties | Art. 25, 26, 27 (FRIA), 49(3), 86 |
| Transparency | Art. 50(1)-(4) |
| GPAI models | Art. 51, 53, 54, 55, 56 |
| AI literacy | Art. 4 (as revised by the Omnibus) |

Key dates used: prohibitions 2 Feb 2025; GPAI 2 Aug 2025 (legacy models 2 Aug 2027); Art. 50 2 Aug 2026; new bans 2 Dec 2026; Annex III high-risk **2 Dec 2027**; Annex I high-risk **2 Aug 2028**; legacy public-sector systems 2 Aug 2030.

Law last reviewed: 21 December 2026.

## Run it

Needs Node 22.18 or later (it runs TypeScript files directly).

```bash
npm ci          # dev tooling only; the page itself has no dependencies
npm test        # 20 tests covering every tier and the main edge cases
npm run build   # writes index.html
open index.html # or serve the folder with any static server
```

CI (`.github/workflows/ci.yml`) runs the tests, the type check and the build on every push, and fails if the committed `index.html` is out of date.

GitHub Pages serves the `main` branch root. `index.html` is the whole app.

## Tests

`packages/engine/tests/engine.test.js` uses Node's built-in test runner, with no dependencies. It covers the scope exclusions (including personal use applying to deployers only), every tier, the Art. 6(3) exemption and the profiling override, role-specific duties (FRIA, worker information, Art. 50(4) sitting with deployers), Annex I Sections A and B, open-source carve-outs for systems and GPAI models, and date logic before and after the Omnibus deadlines.

## Limits

This is a screening aid, not legal advice. It does not cover importers and distributors, Commission guidelines and implementing acts on specific use cases, sector-specific overlaps beyond flagging them, or national implementing rules. Borderline cases need a lawyer's judgment, and the exported report is meant to start that conversation, not end it.

## Roadmap

- Importer and distributor duties (Art. 23-24)
- Link each obligation to the relevant Commission guidelines and harmonised standards as they are published
- Optional LLM step to pre-fill answers from a free-text system description, with the rules engine still making the decision

## Author

**Parmida Afshari**, LL.M. International Technology Law (VU Amsterdam, cum laude). I work on AI and privacy compliance and on automating repetitive legal workflows.

## Licence

MIT
