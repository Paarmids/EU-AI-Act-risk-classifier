---
id: disclosure_deepfake_text
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section duty fixed -->
## The duty

A deployer of an AI system that generates or manipulates image, audio or video content constituting a deep fake must disclose that the content has been artificially generated or manipulated. A deployer of an AI system that generates or manipulates text published to inform the public on matters of public interest must disclose that the text has been artificially generated or manipulated ({{cite art_50}}(4)). The disclosure must be clear and distinguishable and made at the latest at the time of first exposure ({{cite art_50_5}}).

<!-- section deepfake field -->
{{#if answers.tr.triggers includes deepfake}}
## Deep fakes: disclosure text

**Label on or next to the content:**

This [image / video / audio] was generated or altered with AI by {{field org.name}}.

**Credit line or description:**

Made with {{field sys.name}}, an AI system. The people, events or speech shown did not happen as depicted.

For evidently artistic, creative, satirical, fictional or similar work, the duty is limited to disclosing the existence of generated or manipulated content in a way that does not hamper the display or enjoyment of the work, for example in the credits.
{{/if}}

<!-- section text field -->
{{#if answers.tr.triggers includes public_interest_text}}
## Public-interest text: disclosure text

**Byline or note at the top:**

This text was generated with AI ({{field sys.name}}) and published by {{field org.name}}.

No disclosure is needed where the text has undergone human review or editorial control and a natural or legal person holds editorial responsibility for its publication. If that is relied on, record who reviewed it and who is responsible.
{{/if}}

<!-- section general field -->
{{#if not answers.tr.triggers includes_any [deepfake, public_interest_text]}}
## Disclosure text

Content generated or altered with AI by {{field org.name}} using {{field sys.name}}.
{{/if}}

<!-- section record fixed -->
## Record

| Content | Disclosure used | Published (date) | Editorial review by | Editorial responsibility |
| --- | --- | --- | --- | --- |
|   |   |   |   |   |
