---
title: The Art. 26(7) worker notice covers any high-risk system used at the workplace
category: legal-modelling
date: 2026-12-21
status: decided
legal_basis: [Art. 26(7)]
code: packages/engine/src/engine.ts (atWorkplace)
tests: packages/engine/tests/legal-fixes.test.ts
---

## Problem
v1 only added the duty to inform workers and their representatives for Annex III point 4 (employment) use cases. Art. 26(7) applies to deployers who are employers putting any high-risk AI system into service or use at the workplace, for example emotion recognition, or an Annex I machine used by staff.

## Decision
The duty applies to a high-risk deployer when `people.workers_affected` is true, or when an Annex III point 4 use case is selected (kept so that v1 answers, which have no workers question, give the same result). `people.workers_affected` is now an engine input.

## Open point
The employer condition is not modelled separately: the tool assumes a deployer whose workers are affected is their employer. Revisit if agencies or contractors become a common case.
