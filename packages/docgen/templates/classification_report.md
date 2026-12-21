---
id: classification_report
template_version: 0.1.0
reviewed_on: null
uses_result: true
---
<!-- section summary field -->
## Result

Based on the answers recorded for {{field sys.name}}, the system is classified as **{{tier_name}}** under the AI Act.

{{#if result.tier = high_risk}}
It is high-risk as {{route}}{{#if result.high_risk_route = annex_iii}} ({{cite art_6_2}}, {{cite annex_iii}}){{else}} ({{cite art_6_1}}, {{cite annex_i}}){{/if}}.
{{/if}}
{{#if result.art63_exempt}}
The provider relies on the derogation for {{cite annex_iii}} systems that pose no significant risk ({{cite art_6_3}}). That assessment must be documented ({{cite art_6_4}}).
{{/if}}
{{#if result.tier = prohibited}}
A prohibited practice cannot be placed on the market, put into service or used in the EU ({{cite art_5}}). This report records why; no other documents are produced for it.
{{/if}}

Role of the organisation for this system: {{field org.roles}}.

{{#if not answers.sys.description is_empty}}
What the system does: {{field sys.description}}
{{/if}}

<!-- section reasoning field -->
## Why

{{reasons}}

{{#if not answers.hr.annex_iii is_empty}}
### {{cite annex_iii}} use cases selected

{{bullets hr.annex_iii}}
{{/if}}

<!-- section art63 field -->
{{#if result.art63_exempt}}
### Conditions relied on for the derogation

{{bullets hr.art63_conditions}}

Why the system poses no significant risk of harm: {{field hr.significant_risk_reasoning}}
{{/if}}

<!-- section obligations field -->
## Obligations

{{obligations}}

## Notes

{{notes}}

<!-- section method fixed -->
## How this was decided

The classification was made by a fixed set of rules applied to the answers above, not by a language model. The rules follow the AI Act as amended by the Digital Omnibus, reviewed on {{law_reviewed}} (rules version {{rules_version}}). Dates in the obligations table are the dates from which each duty applies.

The result is only as good as the answers. Re-run the classification when the system, its intended purpose or the way it is used changes, and keep earlier versions of this report as a record.
