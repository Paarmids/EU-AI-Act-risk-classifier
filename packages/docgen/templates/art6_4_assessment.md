---
id: art6_4_assessment
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section purpose fixed -->
## Purpose

A system listed in {{cite annex_iii}} is not high-risk if it does not pose a significant risk of harm to the health, safety or fundamental rights of natural persons, including by not materially influencing the outcome of decision making ({{cite art_6_3}}). A provider that relies on this must document its assessment before the system is placed on the market or put into service, and give the documentation to national competent authorities on request ({{cite art_6_4}}). The system must also be registered ({{cite art_49_2}}).

This record is that documentation.

<!-- section system field -->
## The system

| Item | Answer |
| --- | --- |
| System | {{field sys.name}} |
| Intended purpose | {{field sys.intended_purpose}} |

<!-- section use_case field -->
## {{cite annex_iii}} use case

The system falls within these use cases in {{cite annex_iii}}:

{{bullets hr.annex_iii}}

<!-- section conditions field -->
## Conditions met

The derogation needs at least one of these conditions. The provider relies on:

{{bullets hr.art63_conditions}}

<!-- section profiling field -->
## Profiling

Profiles natural persons: {{field hr.profiling}}

{{#if answers.hr.profiling}}
**The derogation is not available.** An {{cite annex_iii}} system that performs profiling of natural persons is always high-risk ({{cite art_6_3}}, last subparagraph). Treat the system as high-risk instead.
{{else}}
The system does not perform profiling of natural persons, so the profiling exclusion does not apply.
{{/if}}

<!-- section reasoning field -->
## Why there is no significant risk of harm

{{field hr.significant_risk_reasoning}}

<!-- section conclusion drafted -->
## Conclusion

On the basis of the conditions and reasons above, the provider concludes that {{field sys.name}} does not pose a significant risk of harm to the health, safety or fundamental rights of natural persons and does not materially influence the outcome of decision making. It is therefore not high-risk.

The provider will review this assessment if the intended purpose, the way the system is used or the conditions relied on change.

<!-- section consequences fixed -->
## What follows

- Register the system in the EU database before placing it on the market or putting it into service ({{cite art_49_2}}).
- Keep this record and give it to the authorities on request ({{cite art_6_4}}).
- A market surveillance authority may evaluate the classification. If it finds the system is high-risk, the provider must bring it into compliance and may be fined if it misclassified the system to avoid the high-risk requirements ({{cite art_80}}).

<!-- section signoff fixed -->
## Sign-off

| Assessed by | Role | Date | Signature |
| --- | --- | --- | --- |
|   |   |   |   |
