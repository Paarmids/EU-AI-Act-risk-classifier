---
id: decision_explanation
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section duty fixed -->
## The duty

A person subject to a decision taken on the basis of the output of a high-risk AI system listed in {{cite annex_iii}} (other than critical infrastructure), which has legal effects or similarly significantly affects them in a way they consider adverse to their health, safety or fundamental rights, has the right to clear and meaningful explanations of the role of the AI system in the decision-making procedure and the main elements of the decision taken ({{cite art_86_1}}). The right applies only where Union law does not already provide it, for example through the data protection rules on automated decisions and access ({{cite gdpr_art_22}}, {{cite gdpr_art_15}}).

Use the letter below to answer a request. Complete every part in square brackets.

<!-- section letter drafted -->
## Response to your request for an explanation

Dear [name],

Thank you for your request of [date] about the decision of [date] on [subject of the decision]. You asked how an AI system was involved in that decision.

**The system we used.** We use {{field sys.name}}. Its purpose is: {{field sys.intended_purpose}}

**The role it played.** [Describe what the system produced in your case, for example a score, a ranking or a recommendation, and how that output was used in the procedure.]

**The main elements of the decision.** [List the main factors that led to the decision, including those taken from the system's output and those assessed by our staff.]

**Human involvement.** The output was reviewed by people assigned to oversee the system:

{{#each ov.who}}
- {{item.role}}, who can override the system: {{item.authority_to_override}}.
{{else}}
{{field ov.who}}
{{/each}}

**What you can do.** You can ask us to review the decision by [how and by when]. You can also lodge a complaint with the market surveillance authority ({{cite art_85}}) and, about your personal data, with the data protection authority.

Yours sincerely,

[name, role]

<!-- section log fixed -->
## Request log

| Request received | Responded | Handled by | Outcome |
| --- | --- | --- | --- |
|   |   |   |   |
