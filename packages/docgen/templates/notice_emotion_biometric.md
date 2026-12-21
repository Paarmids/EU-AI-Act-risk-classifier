---
id: notice_emotion_biometric
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section duty fixed -->
## The duty

A deployer of an emotion recognition system or a biometric categorisation system must inform the natural persons exposed to it of its operation, and process their personal data in line with data protection law ({{cite art_50}}(3)). The information must be clear and distinguishable and given at the latest at the time of first exposure ({{cite art_50_5}}).

Emotion recognition in the workplace or in education institutions is prohibited except for medical or safety reasons, and so is biometric categorisation that infers sensitive characteristics such as race, political opinions or sexual orientation ({{cite art_5}}). Check that this system falls outside those bans before using this notice.

<!-- section notice field -->
## Notice text

**Notice: {{field sys.name}} is in operation.**

{{field org.name}} uses an AI system that analyses [faces / voices / body movements] to [infer emotions or intentions / sort people into categories]. It works [where and when]. It is used for [purpose].

Your personal data are processed on this legal basis: {{field priv.legal_basis}}. Data processed: {{field priv.personal_data}}.

For more about how your data are used, and your rights to access, object and complain, see [link to privacy notice] or contact [contact details].

<!-- section data field -->
## Data protection

The notice above does not replace the information that data protection law requires ({{cite gdpr_art_13}}, {{cite gdpr_art_14}}). Biometric data used to identify a person, and data revealing sensitive characteristics, are special-category data ({{cite gdpr_art_9}}).

{{#if answers.priv.personal_data includes special_category}}
Special-category data are processed. Record the condition relied on to lift the ban on processing them, and check whether a data protection impact assessment is required ({{cite gdpr_art_35}}).
{{/if}}

<!-- section placement fixed -->
## Where and how to show it

- At the entrance to the area where the system operates, or on screen before it starts.
- Before the person is exposed, not after.
- In plain language, accessible, and in the languages of the people exposed.

<!-- section exceptions fixed -->
## When the notice is not needed

Biometric categorisation and emotion recognition systems permitted by law to detect, prevent or investigate criminal offences, with appropriate safeguards and in line with Union law.
