# Contributing

The most useful contribution is a **legal correction**: a place where this tool says something the AI Act does not, misses something it does, or uses a wrong date. You don't need to write code to report one.

Everything the tool decides comes from public, versioned data. A correction is usually a data change, not a rewrite:

| What | Where |
| --- | --- |
| Prohibited practices, Annex III, Art. 6(3) conditions, Art. 50 duties, dates, the article registry | `packages/rules/rules.yaml` |
| The questions and the documents, with their legal basis and inputs | `docs/catalog/inputs.yaml`, `docs/catalog/documents.yaml` |
| Document wording | `packages/docgen/templates/*.md` |
| How the rules are applied (tiers, roles, obligations) | `packages/engine/src/engine.ts` |
| Why a legal reading was chosen | `docs/solutions/legal-modelling/` |

## Reporting a legal correction

Open an issue with the **Legal correction** form. Give:

1. what the tool says, with the answers that produce it (the classifier's JSON export is easiest);
2. what the law says, quoting the provision;
3. a source: the article on EUR-Lex, or official guidance (Commission guidelines, AI Office FAQs, a harmonised standard);
4. how sure you are, and whether the point is settled or a matter of interpretation.

Interpretations are welcome, but say so. Where a reading is genuinely open, the tool should say what it assumes, in a note with the article, rather than pick silently.

## Making the change yourself

Needs Node 22.18 or later.

```bash
npm ci
```

1. Change the data or template. Every rules entry names its `source` and the date it applies from (`effective_from`). Template text never types an article number: cite through `{{cite <id>}}`, adding the article to the `articles:` registry in `rules.yaml` if it is new.
2. Add a test that fails before your change: `packages/engine/tests/legal-fixes.test.ts` for engine behaviour, `packages/engine/tests/documents.test.ts` for which documents apply, `packages/docgen/test/` for wording.
3. Add or update a note in `docs/solutions/legal-modelling/`: problem, decision, effect, and what a reviewing lawyer should verify. Copy the front matter of an existing note.
4. Update the versions:
   - `rules.yaml`: bump `rules_version` (patch for wording or sources, minor for a new entry or a changed date or outcome) and set `law_reviewed` to the date you checked the law.
   - A template: bump `template_version`. Leave `reviewed_on` alone unless you are the lawyer reviewing the whole template; say so in the pull request.
   - The catalog: bump `catalog_version` in both catalog files. If a document follows an official structure (such as the Commission FRIA template) and that structure changes, change its `structure_version` too.
5. Rebuild and test, then commit the generated files with your change. CI fails if they are out of date.

```bash
npm run build
```

```bash
npm test
```

```bash
npm run typecheck
```

Users who reviewed a system or issued a document are told what your change affects: the workspace compares their saved review with the new rules and flags issued documents for review. So a correction reaches people who relied on the old answer, and their issued documents are never rewritten.

## Other contributions

- **Bugs**: open an issue with the steps and, where possible, the JSON export.
- **New documents**: add the document to `docs/catalog/documents.yaml` first (with `triggered_by` an obligation ref where one exists), then its template. See `packages/docgen/README.md` for the template syntax and the checks.
- **The AI pre-fill service** (`packages/extract`): see its README. Its tests make no API calls.

## Ground rules

- This is a screening and drafting aid, not legal advice. Contributions must not present it as more.
- Classification, obligations, dates and citations come only from the engine, the rules and the catalog, never from a language model.
- Don't paste client data or personal data into issues. Use made-up examples.
