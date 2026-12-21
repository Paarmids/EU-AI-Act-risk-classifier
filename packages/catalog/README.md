# @cited/catalog

Loads and checks the two catalogs in `docs/catalog/`, and compiles them for the rest of the app.

| Path | What it is |
| --- | --- |
| `schema/inputs.schema.json`, `schema/documents.schema.json` | JSON Schemas for the two YAML files |
| `src/load.ts` | Reads the YAML, validates it against the schemas, then checks what a schema cannot: unique ids, groups, globs, required vs optional, expressions, `options_ref` |
| `src/expr.ts` | The expression language below: parser, type checker, evaluator |
| `src/build.ts` | Writes `generated/inputs.json`, `generated/documents.json` and `src/generated/types.ts` |
| `stubs/rules.yaml` | The Annex III ids that `hr.annex_iii` takes its options from, until Phase 2 creates `packages/rules/rules.yaml` |

```bash
npm run build -w packages/catalog   # after any change to docs/catalog/*.yaml
npm test -w packages/catalog
```

The generated files are committed. CI rebuilds them and fails if they differ, so a catalog change without a rebuild cannot be merged.

## The catalogs in brief

**Inputs** (`inputs.yaml`). Each input has an `id` (`group.name`), a `type` and, for `enum` and `multi_enum`, `options` or an `options_ref` into the rules. Three fields drive the wizard:

- `scope`: `org` (asked once per organisation) or `system` (once per system). Defaults to the group's `scope`.
- `classifier: true`: the rules engine reads it.
- `ask_when`: an expression. The input is only asked, and only counts towards completeness, while it holds.

**Documents** (`documents.yaml`). Every wave A, B or C document has exactly one of:

- `triggered_by`: obligation refs exactly as the engine emits them (`"Art. 27"`). The document applies when the engine emits one of them for the system. A test checks that each ref is one the engine can emit.
- `applies_when`: an expression, only for documents that no single obligation stands behind (the inventory, the linked DPIA, the vendor questionnaire, the model card).

`inputs.required` counts towards the completeness meter and `inputs.optional` does not. Both accept globs such as `scope.*`, which the loader expands. `later` documents have neither rule nor inputs.

## Expression language

Used by `ask_when` and `applies_when`. It is deliberately small, and parsed by hand with no `eval`.

```
expr    := or
or      := and ("or" and)*
and     := unary ("and" unary)*
unary   := "not" unary | primary
primary := "(" expr ")" | "always" | ref [ test ]
ref     := "answers." <input id> | "result." <field> | "role." <role>
test    := "=" value | "!=" value | "includes" value
         | "in" list | "includes_any" list | "is_empty"
list    := "[" value ("," value)* "]"
```

`not` binds tightest, then `and`, then `or`.

What each reference allows (checked at build time, values included):

| Reference | Allowed |
| --- | --- |
| `answers.<boolean input>` | bare (true when answered yes), `= true`, `!= false` |
| `answers.<enum input>` | `=`, `!=`, `in [..]`, values from its options |
| `answers.<multi_enum input>` | `includes`, `includes_any [..]`, `is_empty` |
| `answers.<any other input>` | `is_empty` |
| `role.<role>` | bare; roles are the options of `org.roles` |
| `result.tier` | `=`, `!=`, `in`: `out_of_scope`, `prohibited`, `high_risk`, `limited`, `minimal` |
| `result.high_risk_route` | `=`, `!=`, `in`: `none`, `annex_i_a`, `annex_i_b`, `annex_iii` |
| `result.gpai` | `=`, `!=`, `in`: `none`, `gpai`, `gpai_open_source`, `systemic` |
| `result.art63_exempt` | bare |

**Unanswered inputs.** An unanswered input makes every comparison false and `is_empty` true. So `answers.hr.annex_i != none` stays false until the user has answered `hr.annex_i`, and a follow-up question only appears once the question before it is answered. Watch out for `not`: `not answers.hr.annex_i = none` is true while `hr.annex_i` is unanswered.

Examples from the catalogs:

```
answers.hr.annex_i != none
not answers.hr.annex_iii is_empty
answers.sys.sourcing in [bought, used_as_service]
answers.priv.personal_data includes_any [ordinary, special_category, criminal]
role.provider
```
