---
id: oversight_record
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section duty fixed -->
## The duty

A deployer of a high-risk AI system uses it in accordance with the provider's instructions for use, and assigns human oversight to natural persons who have the necessary competence, training and authority, as well as the necessary support ({{cite art_26_1}}, {{cite art_26_2}}). The oversight measures follow those the provider built in or identified ({{cite art_14}}).

<!-- section assignment field -->
## Oversight assigned for {{field sys.name}}

{{#each ov.who}}
### {{index}}. {{item.role}}

| Item | Answer |
| --- | --- |
| Competence | {{item.competence}} |
| Authority to override or stop the system | {{item.authority_to_override}} |
| Training received | {{item.training}} |

{{else}}
{{field ov.who}}
{{/each}}

<!-- section tasks fixed -->
## What the people assigned do

- Understand the system's capacities and limits, and monitor its operation.
- Stay aware of the tendency to over-rely on its output.
- Interpret the output correctly, using the provider's instructions.
- Decide not to use the output, or override or reverse it, in any particular case.
- Stop the system, or have it stopped, when needed.
- Monitor operation and, where there is a risk, inform the provider or distributor and the market surveillance authority, and suspend use ({{cite art_26_5}}).
- Keep the logs the system generates, where under the deployer's control, for at least six months ({{cite art_26_6}}).

<!-- section signoff fixed -->
## Sign-off

| Assigned by | Date | Next review |
| --- | --- | --- |
|   |   |   |
