---
id: dpia_linked
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section intro fixed -->
## About this assessment

A data protection impact assessment is required where processing is likely to result in a high risk to the rights and freedoms of natural persons ({{cite gdpr_art_35}}). Deployers of high-risk AI systems use the information the provider gives in its instructions for use to carry it out ({{cite art_26_9}}, {{cite art_13}}). Where a fundamental rights impact assessment is also required, it complements this assessment ({{cite art_27_4}}), so the two share their description of risks and measures.

<!-- section processing field -->
## 1. Description of the processing

{{field sys.description}}

| Item | Answer |
| --- | --- |
| Personal data processed | {{field priv.personal_data}} |
| Legal basis ({{cite gdpr_art_6}}) | {{field priv.legal_basis}} |

{{#if answers.priv.personal_data includes_any [special_category, criminal]}}
Special-category or criminal offence data are processed. Record the condition relied on ({{cite gdpr_art_9}}) and the authorisation for criminal offence data.
{{/if}}

People whose data are processed:

{{bullets people.categories}}

<!-- section necessity drafted -->
## 2. Necessity and proportionality

- Purpose: why the processing is needed and why less intrusive means would not achieve it.
- Data minimisation: which data are left out, and why the rest are needed.
- Retention: how long the data and the system's logs are kept.
- Rights: how people can exercise access, rectification, objection and the right not to be subject to solely automated decisions ({{cite gdpr_art_22}}).

<!-- section risks field -->
## 3. Risks to the rights and freedoms of the people concerned

{{table risk.items}}

<!-- section measures field -->
## 4. Measures to address the risks

{{table mit.measures}}

<!-- section outcome drafted -->
## 5. Outcome

Residual risk after the measures: [low / medium / high]. If a high residual risk remains, consult the supervisory authority before processing ({{cite gdpr_art_36}}).

| DPO advice | Approved by | Date |
| --- | --- | --- |
|   |   |   |
