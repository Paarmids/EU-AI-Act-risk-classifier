---
title: Critical infrastructure (Annex III, point 2) needs no FRIA and no Art. 86 explanation
category: legal-modelling
date: 2026-12-21
status: decided
legal_basis: [Art. 27(1), Art. 86(1), Annex III point 2]
code: packages/engine/src/engine.ts (beyondPoint2)
tests: packages/engine/tests/legal-fixes.test.ts, packages/engine/tests/golden.test.ts (expectedV2)
---

## Problem
v1 required a fundamental rights impact assessment from every public-body deployer of an Annex III system, and listed the Art. 86 right to an explanation for every Annex III system. Both articles carve out systems used in the area of Annex III, point 2 (critical infrastructure).

## Decision
Ignore point 2 hits when deciding Art. 27 and Art. 86. A system that is also used in another Annex III area still triggers both. When a public body deploys a point 2 system only, the result carries a note citing Art. 27(1) and Art. 86(1), so the missing duties are explained, not silent.

## Effect
The golden matrix shows this as the only difference from v1 on v1 inputs. On the free page it shows up in one place: ticking critical infrastructure no longer lists "Explain individual decisions on request".

## Verify
You, as the reviewing lawyer: confirm the reading of "with the exception of high-risk AI systems intended to be used in the area listed in point 2 of Annex III" in Art. 27(1), and the matching wording in Art. 86(1).
