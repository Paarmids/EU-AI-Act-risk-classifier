---
id: fria
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section intro fixed -->
## About this assessment

Before deploying a high-risk AI system listed in {{cite annex_iii}}, bodies governed by public law, private entities providing public services, and deployers of systems for creditworthiness assessment or life and health insurance pricing must assess the impact on fundamental rights that its use may produce ({{cite art_27_1}}). The assessment is done before first use and updated when any of its elements change. The results are notified to the market surveillance authority ({{cite art_27_3}}).

The headings follow the elements the law requires, in the order of the Commission's draft template. Replace this structure with the final Commission template once it is adopted.

<!-- section context field -->
## Deployer and system

| Item | Answer |
| --- | --- |
| Deployer | {{field org.name}} |
| System | {{field sys.name}} |
| Intended purpose (from the provider's instructions for use) | {{field sys.intended_purpose}} |

<!-- section processes field -->
## 1. Processes in which the system is used

{{field dep.processes}}

<!-- section period_frequency field -->
## 2. Period and frequency of use

{{field dep.period_frequency}}

<!-- section affected_categories field -->
## 3. Categories of people likely to be affected

{{bullets people.categories}}

<!-- section risks_of_harm field -->
## 4. Specific risks of harm

Risks of harm likely to affect the categories above, taking into account the information the provider gives in its instructions for use ({{cite art_13}}).

{{table risk.items}}

<!-- section human_oversight field -->
## 5. Human oversight

Who oversees the system, following the provider's instructions for use ({{cite art_14}}, {{cite art_26_2}}):

{{table ov.who}}

<!-- section measures_if_materialised field -->
## 6. Measures if the risks materialise

{{table mit.measures}}

Internal governance and complaint mechanisms: {{field mit.complaints}}

<!-- section dpia field -->
{{#if not answers.priv.existing_dpia is_empty}}
## Relation to the data protection impact assessment

Where an obligation in this assessment is already met by a data protection impact assessment, this assessment complements it ({{cite art_27_4}}). Existing DPIA: {{field priv.existing_dpia}}
{{/if}}

<!-- section conclusion drafted -->
## Conclusion

Having assessed the processes, period and frequency of use, the people affected, the risks of harm, the oversight in place and the measures above, {{field org.name}} concludes that the use of {{field sys.name}} [may proceed / may proceed once the measures marked as open are in place / should not proceed].

<!-- section notification fixed -->
## Notification and updates

- Notify the market surveillance authority of the results before first use, using the Commission's template ({{cite art_27_3}}).
- Update the assessment when any element above changes, for example a new process, new categories of people or new risks.

| Approved by | Role | Date |
| --- | --- | --- |
|   |   |   |
