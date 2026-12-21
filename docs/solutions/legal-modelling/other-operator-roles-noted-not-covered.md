---
title: Importers, distributors, product manufacturers and authorised representatives get a "not covered yet" note
category: legal-modelling
date: 2026-12-21
status: decided
legal_basis: [Art. 22, Art. 23, Art. 24, Art. 25(3)]
code: packages/engine/src/engine.ts (OTHER_ROLES)
tests: packages/engine/tests/legal-fixes.test.ts
---

## Decision
These roles can be selected in `org.roles`, but the engine has no obligations for them yet. For a high-risk system, each selected role adds a note citing its article that says it is not covered. No documents are triggered for them. For systems that are not high-risk, nothing is added, since these articles concern high-risk systems.

## Next
Modelling Art. 23 and Art. 24 duties is on the README roadmap.
