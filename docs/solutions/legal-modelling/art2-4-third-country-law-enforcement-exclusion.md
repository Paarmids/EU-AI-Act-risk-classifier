---
title: Art. 2(4) exclusion for third-country authorities in law enforcement cooperation
category: legal-modelling
date: 2026-12-21
status: decided
legal_basis: [Art. 2(4)]
code: packages/engine/src/engine.ts (exclusionText)
tests: packages/engine/tests/legal-fixes.test.ts
---

## Problem
The catalog offered `third_country_law_enforcement` as an exclusion, but v1 had no branch for it.

## Decision
It returns out of scope with Art. 2(4) as the reason, like the other exclusions. The adequate-safeguards condition is stated in the reason text and left to the user's answer.
