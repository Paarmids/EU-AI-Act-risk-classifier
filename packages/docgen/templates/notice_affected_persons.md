---
id: notice_affected_persons
template_version: 0.1.0
reviewed_on: null
uses_result: true
---
<!-- section duty fixed -->
## The duty

A deployer of a high-risk AI system listed in {{cite annex_iii}} that makes decisions, or assists in making decisions, about natural persons must inform those persons that they are subject to the use of the system ({{cite art_26_11}}).

<!-- section notice field -->
## Notice

**We use an AI system in this process**

{{field org.name}} uses {{field sys.name}}, an AI system, to help with: {{field sys.intended_purpose}}

The system assists our staff. A person reviews its output and takes the final decision. [Adjust if this is not the case.]

{{#if result.high_risk_route = annex_iii}}
**Your right to an explanation:** if a decision based on the system's output has legal effects for you, or affects you similarly significantly, and you consider that it harms your health, safety or fundamental rights, you can ask us for a clear and meaningful explanation of the role the system played and the main elements of the decision ({{cite art_86}}). Send your request to [contact details].
{{/if}}

**Questions and complaints:** {{field mit.complaints}}

You can also lodge a complaint with the market surveillance authority ({{cite art_85}}) and, about your personal data, with the data protection authority.

<!-- section placement fixed -->
## When and where to give it

- Before or at the time the system is used on the person, for example in the application form, the letter inviting them, or on screen.
- In plain language, in the language of the process, and accessible.
- Together with the privacy notice, which covers the personal data side ({{cite gdpr_art_13}}, {{cite gdpr_art_14}}).
