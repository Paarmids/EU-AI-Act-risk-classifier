---
id: ai_inventory
template_version: 0.1.0
reviewed_on: null
uses_result: true
---
<!-- section entry field -->
## Inventory entry

| Item | Answer |
| --- | --- |
| System | {{field sys.name}} |
| Accountable owner | {{field sys.owner}} |
| Intended purpose | {{field sys.intended_purpose}} |
| Built, bought or used as a service | {{field sys.sourcing}} |
| Lifecycle stage | {{field sys.lifecycle_stage}} |
| Role | {{field org.roles}} |
| Risk tier | {{tier_name}} |

<!-- section details field -->
## Details

| Item | Answer |
| --- | --- |
{{#if not answers.sys.description is_empty}}
| Description | {{field sys.description}} |
{{/if}}
{{#if answers.sys.sourcing in [bought, used_as_service]}}
| Vendor | {{field sys.vendor}} |
{{/if}}
{{#if not answers.sys.models is_empty}}
| Models | {{field sys.models}} |
{{/if}}
{{#if not answers.sys.datasets is_empty}}
| Datasets | {{field sys.datasets}} |
{{/if}}
{{#if not answers.sys.markets is_empty}}
| Markets | {{field sys.markets}} |
{{/if}}
{{#if not answers.sys.product is_empty}}
| Product | {{field sys.product}} |
{{/if}}

{{#if not answers.sys.agents is_empty}}
### AI agents

{{table sys.agents}}
{{/if}}

<!-- section obligations field -->
## Obligations

{{obligations}}

<!-- section practice fixed -->
## Keeping the inventory

An inventory of AI systems is good practice under ISO/IEC 42001 rather than a duty in the AI Act itself, but it is the basis for every classification and document the AI Act requires. Review each entry when a system changes stage, purpose or vendor, and at least once a year.
