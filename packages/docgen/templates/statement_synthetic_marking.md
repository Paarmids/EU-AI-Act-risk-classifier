---
id: statement_synthetic_marking
template_version: 0.1.0
reviewed_on: null
uses_result: false
---
<!-- section duty fixed -->
## The duty

A provider of an AI system that generates synthetic audio, image, video or text must ensure the outputs are marked in a machine-readable format and detectable as artificially generated or manipulated. The technical solutions must be effective, interoperable, robust and reliable as far as technically feasible, taking into account the type of content, the costs of implementation and the generally acknowledged state of the art ({{cite art_50}}(2)).

<!-- section scope field -->
## System covered

| Item | Answer |
| --- | --- |
| System | {{field sys.name}} |
| What it generates | {{field sys.description}} |

<!-- section techniques drafted -->
## How outputs are marked

| Technique | Used | Output types | Notes |
| --- | --- | --- | --- |
| Invisible watermark embedded in the content | | | |
| Provenance metadata (for example content credentials) | | | |
| Cryptographic signature or fingerprint | | | |
| Logging of generated outputs for later detection | | | |
| Detection tool or interface offered to others | | | |

Testing: describe how robustness was tested (compression, cropping, re-encoding, paraphrasing) and the results.

<!-- section exceptions fixed -->
## Outputs that need no marking

- The system performs an assistive function for standard editing.
- The system does not substantially alter the input data provided by the deployer, or its meaning.
- Use authorised by law to detect, prevent, investigate or prosecute criminal offences.

Record which of these, if any, apply to which features of the system.

<!-- section statement drafted -->
## Statement

Outputs of {{field sys.name}} are marked in a machine-readable format so that they can be detected as artificially generated or manipulated. The techniques used, the output types they cover and their known limits are listed above. The provider reviews these measures as the state of the art and the Commission's code of practice on marking and labelling develop.
