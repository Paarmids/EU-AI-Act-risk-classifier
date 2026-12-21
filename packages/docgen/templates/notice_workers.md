---
id: notice_workers
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section duty fixed -->
## The duty

Before putting into service or using a high-risk AI system at the workplace, a deployer who is an employer must inform workers' representatives and the affected workers that they will be subject to the use of the system. The information is given in line with the rules and procedures of Union and national law and practice on informing workers and their representatives ({{cite art_26_7}}). National law or collective agreements may also require consultation or agreement of worker representatives; check those before first use ({{cite gdpr_art_88}}).

<!-- section notice field -->
## Notice to staff and their representatives

**Use of an AI system at work: {{field sys.name}}**

From [date], {{field org.name}} will use {{field sys.name}}, an AI system, at work. This notice tells you what it does, how it affects you, and who to contact.

**What it is used for:** {{field sys.intended_purpose}}

**Who it affects:** [teams, roles or locations].

**What it does not do:** [for example, it does not take decisions on its own about pay, promotion or dismissal].

**Human oversight:** people with the competence and authority to check and override the system are assigned to it:

{{#each ov.who}}
- {{item.role}}: {{item.competence}}. Can override: {{item.authority_to_override}}.
{{else}}
{{field ov.who}}
{{/each}}

**Your data:** the personal data used, why, and how long they are kept are described in [privacy notice link].

**Questions and concerns:** contact [name, role, contact details]. Your representatives can also raise questions on your behalf.

<!-- section record fixed -->
## Record of information given

| Informed | How | Date | By |
| --- | --- | --- | --- |
| Workers' representatives | | | |
| Affected workers | | | |
