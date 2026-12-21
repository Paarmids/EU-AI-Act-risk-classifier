---
title: A deployer that rebrands, substantially modifies or repurposes a high-risk system becomes its provider
category: legal-modelling
date: 2026-12-21
status: decided
legal_basis: [Art. 25(1)(a)-(c)]
code: packages/engine/src/engine.ts (becameProvider)
tests: packages/engine/tests/legal-fixes.test.ts, packages/engine/tests/documents.test.ts
---

## Problem
`org.modifications` was asked but used by nothing. v1 only printed a general warning note.

## Decision
If the system is high-risk, the user is a deployer and not already a provider, and any modification is selected, the engine adds the provider role: provider obligations apply, a reason citing Art. 25(1) names the modifications, and the general warning note is dropped. `result.roles` carries the effective roles, so documents with `applies_when: role.provider` follow.

## Limits
Modifying a system that is not high-risk changes nothing. Art. 25(1)(c), changing the intended purpose of a non-high-risk system so that it becomes high-risk, is covered only when the user's answers already describe the new, high-risk purpose. The original provider's cooperation duty (Art. 25(2)) is not modelled.
