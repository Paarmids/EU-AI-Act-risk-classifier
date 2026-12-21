---
title: Prohibited and out-of-scope systems only get the classification report and inventory entry
category: legal-modelling
date: 2026-12-21
status: decided
code: packages/engine/src/documents.ts (applicableDocuments)
tests: packages/engine/tests/documents.test.ts
---

## Decision
When the tier is `prohibited` or `out_of_scope`, only documents whose `applies_when` is `always` apply. The tool should never draft a transparency notice or a literacy plan that helps put a prohibited system into use. The engine still lists the Art. 4 obligation for prohibited systems, as v1 did; only the documents are suppressed.
