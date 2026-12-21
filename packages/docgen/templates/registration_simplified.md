---
id: registration_simplified
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section purpose fixed -->
## Purpose

A provider that has concluded an {{cite annex_iii}} system is not high-risk ({{cite art_6_3}}) registers itself and the system in the EU database before placing it on the market or putting it into service ({{cite art_49_2}}). This sheet collects the information the registration asks for ({{cite annex_viii}}, Section B), so it can be entered in the database in one sitting.

<!-- section provider field -->
## Provider

| Item | Answer |
| --- | --- |
| Name of the provider | {{field org.name}} |
| Country of establishment | {{field org.country}} |
| Address and contact details | |
| Person submitting the information | |
| Authorised representative, if any | |

<!-- section system field -->
## System

| Item | Answer |
| --- | --- |
| Trade name, and any other reference that identifies the system | {{field sys.name}} |
| Intended purpose | {{field sys.intended_purpose}} |
| Member States where it is placed on the market, put into service or made available | {{field sys.markets}} |
| Status (on the market, in service, or no longer) | |

<!-- section grounds field -->
## Grounds for not being high-risk

{{cite annex_iii}} use case:

{{bullets hr.annex_iii}}

Conditions relied on ({{cite art_6_3}}):

{{bullets hr.art63_conditions}}

<!-- section summary drafted -->
## Short summary of the grounds

{{field sys.name}} is used for {{field sys.intended_purpose}} It meets the conditions listed above and does not materially influence the outcome of decision making. The full assessment is documented separately ({{cite art_6_4}}).
