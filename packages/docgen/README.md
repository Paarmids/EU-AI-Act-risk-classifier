# @cited/docgen

Document templates and the renderer that fills them from a system's answers and its
engine result. Output: Markdown, HTML (the workspace preview), Word (`.docx`), and the
AI inventory as CSV or Markdown.

## Templates

One file per catalog document in `templates/<document id>.md`:

```markdown
---
id: notice_chatbot          # a document id from docs/catalog/documents.yaml
template_version: 0.1.0
reviewed_on: null           # the date a lawyer reviewed the fixed wording
uses_result: false          # true if it reads the engine result (tier, obligations ...)
---
<!-- section notice field -->
## Notice text

You are chatting with {{field sys.name}}, an AI assistant ({{cite art_50}}(1)).
```

Sections are `fixed` (wording that needs legal review), `field` (filled from answers)
or `drafted` (text to complete, labelled "Draft for review" in the output).

| Tag | Output |
| --- | --- |
| `{{field <input>}}` | The answer, or **[Missing: label]** |
| `{{cite <article id>}}` | A reference from the `articles:` registry in `packages/rules/rules.yaml` |
| `{{table <list input>}}` | A list input as a table (alone on its line) |
| `{{bullets <multi input>}}` | A multi-choice input as a list (alone on its line) |
| `{{reasons}}` `{{obligations}}` `{{notes}}` | The engine result (alone on its line) |
| `{{tier_name}}` `{{tier_short}}` `{{route}}` | The classification |
| `{{law_reviewed}}` `{{rules_version}}` `{{today}}` `{{date <key>}}` | Dates and versions |
| `{{#if <expression>}} … {{else}} … {{/if}}` | The catalog expression language |
| `{{#each <list input>}} {{item.<field>}} {{index}} … {{else}} … {{/each}}` | One block per row |

The Markdown is a subset: `#` to `###` headings, paragraphs, `- ` lists, `|` tables,
`> ` notes and `**bold**`.

## Checks

`npm run build -w packages/docgen` checks every template and writes
`generated/templates.json`. It fails if a template types an article reference instead
of citing it, cites an article missing from the registry, uses an input the document
does not list in the catalog, never shows a required input, or (for the FRIA) breaks
the catalog's section order. The tests also render every template for the examples and
fail on any reference in the output that `rules.yaml` does not know.

## Change tracking

`src/changes.ts` keeps two kinds of snapshot, stored with each system in the workspace:

- **A review** (`makeBaseline`): the answers, the classification, every obligation with
  its start date, the applicable documents, and the rules and catalog versions.
- **An issued document** (`issueDocument`): the rendered document, which is never changed
  afterwards, with its template version, the catalog's `structure_version` (for documents
  that follow an official structure, such as the FRIA), a hash of each section's source,
  the required inputs, the answers and the classification.

`diffSystem` compares a review with today. It classifies the reviewed answers again under
the current rules, so it can tell changes caused by the law or the rules ("Art. 9 now
applies from 2 Dec 2027, was 2 Aug 2026") from changes caused by the user's answers.
It also flags answers the catalog no longer accepts.

`reviewDocument` says whether an issued document needs review and why: a new structure
version, a new template version, sections added, removed or reworded, new required
questions, changed answers, a changed classification (for documents that print it), or,
failing all of those, text that would come out differently if generated again on the
issue date. Swapping in the final Commission FRIA template is tested this way: the issued
FRIA is flagged with each reason, and its stored text does not change.
