/*
 * EU AI Act rules engine, v2: answers keyed by catalog input ids, legal tables from
 * packages/rules/rules.yaml. Regulation (EU) 2024/1689 as amended by Regulation (EU)
 * 2026/1744. Pure function, no network, no LLM. Every conclusion carries its article.
 * Not legal advice.
 *
 * Ported from src/engine.js (v1, kept frozen in legacy/engine.v1.cjs for golden tests).
 * Intended differences from v1 are listed in LEGAL_FIXES and tested one by one.
 */
import rulesJson from '../../rules/generated/rules.json' with { type: 'json' };
import type { Answers, Role } from '../../catalog/src/generated/types.ts';
import type { Rules } from '../../rules/src/rules.ts';

export const RULES = rulesJson as Rules;
const D = RULES.dates;
export const LAW_REVIEWED = RULES.law_reviewed;

/** Changes from v1 on purpose. Each has its own test in tests/legal-fixes.test.ts. */
export const LEGAL_FIXES = [
  'annex_iii_point_2_excluded_from_fria_and_art86',
  'art26_7_any_high_risk_system_at_the_workplace',
  'art25_1_modifying_deployer_becomes_provider',
  'importer_distributor_roles_noted_not_covered',
  'art2_4_third_country_law_enforcement_exclusion',
] as const;

/** The catalog inputs this engine reads. Must equal the `classifier: true` inputs. */
export const ENGINE_INPUTS = [
  'scope.is_ai_system', 'scope.eu_nexus', 'scope.exclusion',
  'org.roles', 'org.modifications', 'org.eu_established', 'org.size', 'org.public_role',
  'prohibited.practices', 'hr.annex_i', 'hr.third_party_assessment', 'hr.annex_iii',
  'hr.art63_conditions', 'hr.profiling', 'tr.triggers', 'gpai.status', 'people.workers_affected',
] as const;

export type Tier = 'out_of_scope' | 'prohibited' | 'high_risk' | 'limited' | 'minimal';
export type HighRiskRoute = 'none' | 'annex_i_a' | 'annex_i_b' | 'annex_iii';
export type GpaiStatus = 'none' | 'gpai' | 'gpai_open_source' | 'systemic';

export const TIERS: Record<Tier, { name: string; short: string }> = {
  out_of_scope: { name: 'Outside the AI Act', short: 'Out of scope' },
  prohibited: { name: 'Prohibited practice', short: 'Prohibited' },
  high_risk: { name: 'High-risk AI system', short: 'High risk' },
  limited: { name: 'Transparency obligations', short: 'Limited risk' },
  minimal: { name: 'Minimal risk', short: 'Minimal risk' },
};

export interface Cited { text: string; ref: string }
export interface Status { applies: boolean; label: string; from?: string }
export interface Obligation { title: string; ref: string; who: string; detail: string | null; status: Status }

export interface Result {
  tier: Tier;
  tier_name: string;
  tier_short: string;
  high_risk_route: HighRiskRoute;
  art63_exempt: boolean;
  /** Set only when the user provides a GPAI model; 'none' otherwise. */
  gpai: GpaiStatus;
  /** Roles after Art. 25(1): a modifying deployer of a high-risk system is also its provider. */
  roles: Role[];
  reasons: Cited[];
  obligations: Obligation[];
  notes: Cited[];
  law_reviewed: string;
  rules_version: string;
}

/** What an unanswered input counts as. Same as v1's defaults(). */
export const DEFAULTS = {
  'scope.is_ai_system': true,
  'scope.eu_nexus': true,
  'scope.exclusion': 'none',
  'org.roles': ['provider'],
  'org.modifications': [],
  'org.eu_established': true,
  'org.size': 'other',
  'org.public_role': false,
  'prohibited.practices': [],
  'hr.annex_i': 'none',
  'hr.third_party_assessment': false,
  'hr.annex_iii': [],
  'hr.art63_conditions': [],
  'hr.profiling': false,
  'tr.triggers': [],
  'gpai.status': 'none',
  'people.workers_affected': false,
} satisfies Answers;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmt(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + MONTHS[m - 1] + ' ' + y;
}

function status(from: string | undefined, today: string): Status {
  if (!from) return { applies: true, label: 'Applies now' };
  return from <= today
    ? { applies: true, label: 'Applies now', from }
    : { applies: false, label: 'Applies from ' + fmt(from), from };
}

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const pick = <T extends { id: string }>(table: T[], ids: readonly string[] | undefined) => table.filter(x => (ids ?? []).includes(x.id));

const OTHER_ROLES: Partial<Record<Role, Cited>> = {
  importer: { text: 'Importer duties (checking conformity, documentation and marking before placing on the market) are not covered by this tool yet.', ref: 'Art. 23' },
  distributor: { text: 'Distributor duties (verifying marking, documentation and instructions before making available) are not covered by this tool yet.', ref: 'Art. 24' },
  product_manufacturer: { text: 'A product manufacturer that places a high-risk AI system on the market with its product, under its own name, is treated as its provider. This tool does not model that case yet.', ref: 'Art. 25(3)' },
  authorised_representative: { text: 'Authorised representative tasks are not covered by this tool yet.', ref: 'Art. 22' },
};

export function classify(input: Answers, today: string = LAW_REVIEWED): Result {
  const a = { ...DEFAULTS, ...stripUnanswered(input) } as Required<Pick<Answers, typeof ENGINE_INPUTS[number]>>;
  const reasons: Cited[] = [];
  const obligations: Obligation[] = [];
  const notes: Cited[] = [];
  const roles = new Set<Role>(a['org.roles']);
  let isProvider = roles.has('provider');
  let isDeployer = roles.has('deployer');
  const sme = a['org.size'] === 'sme' || a['org.size'] === 'small_midcap';
  let route: HighRiskRoute = 'none';
  let exempt = false;
  let gpaiFlag: GpaiStatus = 'none';
  const ob = (title: string, ref: string, who: string, from: string | undefined, detail: string | null) =>
    obligations.push({ title, ref, who, detail, status: status(from, today) });

  // ---- 1. Scope -------------------------------------------------------
  if (!a['scope.is_ai_system']) {
    reasons.push({ text: 'The system does not meet the definition of an AI system: it does not infer from inputs how to generate outputs with some autonomy.', ref: 'Art. 3(1)' });
    return finish('out_of_scope');
  }
  if (!a['scope.eu_nexus']) {
    reasons.push({ text: 'The system is not placed on the EU market or put into service in the EU, and its output is not used in the EU.', ref: 'Art. 2(1)' });
    return finish('out_of_scope');
  }
  const exclusionText: Record<string, [string, string]> = {
    military: ['Used exclusively for military, defence or national security purposes.', 'Art. 2(3)'],
    third_country_law_enforcement: ['Used by a public authority of a third country or an international organisation for law enforcement or judicial cooperation with the EU or a Member State, with adequate safeguards for fundamental rights.', 'Art. 2(4)'],
    research: ['Developed and put into service solely for scientific research and development.', 'Art. 2(6)'],
    personal: ['Used by a natural person in a purely personal, non-professional activity.', 'Art. 2(10)'],
  };
  const exclusion = a['scope.exclusion'];
  if (exclusionText[exclusion]) {
    if (exclusion === 'personal' && isProvider) {
      notes.push({ text: 'The personal-use exclusion only covers deployers. As a provider you remain in scope.', ref: 'Art. 2(10)' });
    } else {
      reasons.push({ text: exclusionText[exclusion][0], ref: exclusionText[exclusion][1] });
      return finish('out_of_scope');
    }
  }

  // ---- 2. Prohibited practices ---------------------------------------
  const prohibitedHits = pick(RULES.prohibited, a['prohibited.practices']);
  if (prohibitedHits.length) {
    prohibitedHits.forEach(p => reasons.push({ text: p.label + '.', ref: p.ref }));
    const from = prohibitedHits.map(p => p.effective_from).sort()[0];
    ob('Do not place on the market, put into service or use this system in the EU', 'Art. 5', 'Provider and deployer', from,
      'Prohibited practices carry the highest fines: up to EUR 35 million or 7% of worldwide annual turnover, whichever is higher.');
    if (prohibitedHits.some(p => p.source === 'omnibus' && p.effective_from > today)) {
      notes.push({ text: 'One or more of these bans was added by the Digital Omnibus and applies from ' + fmt(D.new_bans) + '.', ref: 'Reg. (EU) 2026/1744' });
    }
    addLiteracy();
    return finish('prohibited');
  }

  const annexIIIHits = pick(RULES.annex_iii, a['hr.annex_iii']);
  const transHits = pick(RULES.transparency, a['tr.triggers']);

  // ---- 3. High-risk ---------------------------------------------------
  let tier: Tier = 'minimal';
  const annexI = a['hr.annex_i'];
  if (annexI !== 'none' && a['hr.third_party_assessment']) {
    const section = annexI === 'section_a' ? 'A' : 'B';
    route = section === 'A' ? 'annex_i_a' : 'annex_i_b';
    reasons.push({ text: 'The system is a product, or the safety component of a product, covered by EU harmonisation legislation in Annex I, Section ' + section + ', and needs third-party conformity assessment.', ref: 'Art. 6(1), Annex I' });
  } else if (annexI !== 'none') {
    notes.push({ text: 'Annex I products are only high-risk when the product needs third-party conformity assessment under its sectoral law. Self-certified products are not caught by Art. 6(1).', ref: 'Art. 6(1)(b)' });
  }

  if (route === 'none' && annexIIIHits.length) {
    const art63Hits = pick(RULES.art63, a['hr.art63_conditions']);
    annexIIIHits.forEach(h => reasons.push({ text: 'Listed use case: ' + lc(h.label) + '.', ref: h.ref }));
    if (a['hr.profiling']) {
      reasons.push({ text: 'The system profiles natural persons, so the Art. 6(3) exemption can never apply.', ref: 'Art. 6(3), last subparagraph' });
      route = 'annex_iii';
    } else if (art63Hits.length) {
      exempt = true;
      art63Hits.forEach(h => reasons.push({ text: 'Exemption claimed: ' + lc(h.label) + ', posing no significant risk of harm.', ref: h.ref }));
    } else {
      route = 'annex_iii';
    }
  }

  if (route !== 'none') tier = 'high_risk';
  else if (transHits.length) tier = 'limited';

  // Art. 25(1): a deployer that rebrands, substantially modifies or repurposes a
  // high-risk system is considered its provider. (v1 only printed a note.)
  const modifications = a['org.modifications'];
  const becameProvider = tier === 'high_risk' && isDeployer && !isProvider && modifications.length > 0;
  if (becameProvider) {
    roles.add('provider');
    isProvider = true;
    reasons.push({ text: 'You changed a high-risk system supplied by someone else (' + modifications.map(m => m.replace(/_/g, ' ')).join(', ') + '), so you are considered its provider and take on the provider\u2019s obligations.', ref: 'Art. 25(1)' });
  }

  if (exclusion === 'open_source') {
    if (tier === 'minimal' && !exempt) {
      reasons.push({ text: 'Released under a free and open-source licence, and not high-risk, prohibited or subject to Art. 50.', ref: 'Art. 2(12)' });
      if (a['gpai.status'] === 'none') return finish('out_of_scope');
    } else {
      notes.push({ text: 'The open-source exclusion does not apply to high-risk systems, prohibited practices or systems subject to Art. 50.', ref: 'Art. 2(12)' });
    }
  }

  // ---- 4. Obligations -------------------------------------------------
  if (route === 'annex_iii' || route === 'annex_i_a') {
    const from = route === 'annex_iii' ? D.annex_iii : D.annex_i;
    if (route === 'annex_iii') notes.push({ text: 'Systems placed on the market before ' + fmt(D.annex_iii) + ' are only caught if significantly changed afterwards. Public authorities using such legacy systems must comply by ' + fmt(D.public_legacy) + '.', ref: 'Art. 111(2)' });
    if (route === 'annex_i_a') notes.push({ text: 'Where the Annex I sectoral law already sets equivalent or stricter AI requirements, the Commission can limit how the AI Act requirements apply.', ref: 'Reg. (EU) 2026/1744' });
    if (isProvider) {
      ob('Risk management system across the whole lifecycle', 'Art. 9', 'Provider', from, 'Identify, evaluate and mitigate foreseeable risks to health, safety and fundamental rights; test before release.');
      ob('Data governance for training, validation and test data', 'Art. 10', 'Provider', from, 'Data must be relevant, representative and examined for bias. Special-category data may be processed only where strictly necessary for bias detection, with safeguards.');
      ob('Technical documentation', 'Art. 11, Annex IV', 'Provider', from, sme ? 'SMEs and small mid-caps may use the simplified documentation form.' : 'Drawn up before placing on the market and kept up to date.');
      ob('Automatic logging of events', 'Art. 12', 'Provider', from, 'Logs must allow traceability of the system\'s functioning.');
      ob('Instructions for use and transparency to deployers', 'Art. 13', 'Provider', from, 'Capabilities, limitations, accuracy metrics and human oversight measures.');
      ob('Human oversight by design', 'Art. 14', 'Provider', from, 'People overseeing the system must be able to understand, interpret, override and stop it.');
      ob('Accuracy, robustness and cybersecurity', 'Art. 15', 'Provider', from, 'Declared accuracy levels, resilience to errors and to attacks such as data poisoning.');
      ob('Quality management system', 'Art. 17', 'Provider', from, sme ? 'Can be implemented proportionately for SMEs and small mid-caps.' : 'Documented policies, procedures and instructions.');
      ob('Conformity assessment, EU declaration of conformity and CE marking', 'Art. 43, 47, 48', 'Provider', from, route === 'annex_i_a' ? 'Integrated into the product\'s existing sectoral conformity assessment.' : 'Most Annex III systems use internal control (Annex VI).');
      if (route === 'annex_iii') ob('Register the system in the EU database', 'Art. 49(1)', 'Provider', from, 'Before placing on the market or putting into service.');
      ob('Post-market monitoring and serious incident reporting', 'Art. 72, 73', 'Provider', from, 'Collect performance data in use; report serious incidents to market surveillance authorities.');
      if (!a['org.eu_established']) ob('Appoint an authorised representative in the EU', 'Art. 22', 'Provider', from, 'Required for providers established outside the EU.');
    }
    if (isDeployer) {
      // Art. 27(1) and Art. 86(1) both exclude Annex III point 2 (critical infrastructure).
      const beyondPoint2 = annexIIIHits.filter(h => h.id !== 'infra');
      ob('Use the system according to its instructions, with competent human oversight', 'Art. 26(1)-(2)', 'Deployer', from, 'Assign oversight to people with the necessary competence, training and authority.');
      ob('Check input data and monitor operation', 'Art. 26(4)-(5)', 'Deployer', from, 'Make sure input data is relevant and representative; suspend use and inform the provider if risks emerge.');
      ob('Keep automatically generated logs for at least six months', 'Art. 26(6)', 'Deployer', from, null);
      // Art. 26(7) covers any high-risk system used at the workplace, not only Annex III point 4.
      const atWorkplace = a['people.workers_affected'] || annexIIIHits.some(h => h.id.startsWith('emp_'));
      if (atWorkplace) ob('Inform workers and their representatives before workplace use', 'Art. 26(7)', 'Deployer', from, null);
      if (route === 'annex_iii') ob('Inform people that they are subject to the system when it makes or assists decisions about them', 'Art. 26(11)', 'Deployer', from, null);
      if (route === 'annex_iii' && beyondPoint2.length) ob('Explain individual decisions on request', 'Art. 86', 'Deployer', from, 'Affected people may ask for a clear explanation of the role the AI system played in a decision.');
      ob('Use the provider\'s information for your GDPR data protection impact assessment', 'Art. 26(9); GDPR Art. 35', 'Deployer', from, null);
      const needsFRIA = route === 'annex_iii' && beyondPoint2.length > 0 && (a['org.public_role'] || beyondPoint2.some(h => h.id === 'svc_credit' || h.id === 'svc_insurance'));
      if (needsFRIA) ob('Fundamental rights impact assessment before first use', 'Art. 27', 'Deployer', from, 'Required for public bodies and private entities providing public services, and for credit scoring and life or health insurance pricing. Can build on an existing DPIA.');
      if (route === 'annex_iii' && annexIIIHits.length && !beyondPoint2.length && a['org.public_role']) notes.push({ text: 'Critical infrastructure systems (Annex III, point 2) are excluded from the fundamental rights impact assessment and from the right to an explanation.', ref: 'Art. 27(1); Art. 86(1)' });
      if (a['org.public_role'] && route === 'annex_iii') ob('Register your use in the EU database', 'Art. 49(3)', 'Deployer', from, 'Applies to public authorities and EU institutions.');
      if (!becameProvider) notes.push({ text: 'A deployer becomes a provider if it puts its own name or trademark on the system, substantially modifies it, or changes its intended purpose so that it becomes high-risk.', ref: 'Art. 25(1)' });
    }
  }

  if (route === 'annex_i_b') {
    notes.push({ text: 'For Annex I, Section B products (e.g. vehicles, aviation, rail, marine equipment and, since the Omnibus, machinery), the AI Act requirements reach you through the sectoral legislation, not directly.', ref: 'Art. 2(2), Art. 102-109' });
    ob('Meet the high-risk requirements as incorporated into your sectoral type-approval or safety rules', 'Art. 2(2), Art. 8-15', isProvider ? 'Provider' : 'Deployer', D.annex_i, 'Track the delegated and implementing acts under the relevant sectoral law.');
  }

  if (exempt) {
    notes.push({ text: 'The exemption is a self-assessment. Market surveillance authorities can challenge it, and a wrong assessment can lead to fines.', ref: 'Art. 80' });
    if (isProvider) {
      ob('Document the assessment that the system is not high-risk, before placing it on the market', 'Art. 6(4)', 'Provider', D.annex_iii, 'Provide it to national authorities on request.');
      ob('Register the system in the EU database (simplified procedure)', 'Art. 6(4), Art. 49(2)', 'Provider', D.annex_iii, 'The Digital Omnibus kept this duty, with reduced information requirements.');
    }
    if (isDeployer && !isProvider) notes.push({ text: 'Ask your provider for its Art. 6(4) assessment and check the system\'s EU database registration.', ref: 'Art. 6(4)' });
  }

  transHits.forEach(t => {
    const applies = t.role === 'provider' ? isProvider : isDeployer;
    if (applies) ob(t.duty, t.ref, t.role === 'provider' ? 'Provider' : 'Deployer', t.effective_from, t.detail);
    else notes.push({ text: 'The ' + t.role + ' of this system must: ' + lc(t.duty) + '.', ref: t.ref });
    reasons.push({ text: 'Triggers a transparency duty: ' + lc(t.label) + '.', ref: t.ref });
  });

  if (tier === 'high_risk') {
    for (const r of roles) { const n = OTHER_ROLES[r]; if (n) notes.push(n); }
  }

  // ---- 5. General-purpose AI model overlay ----------------------------
  const gpai = a['gpai.status'];
  if (gpai !== 'none') {
    if (!isProvider) {
      notes.push({ text: 'GPAI model obligations fall on the model provider. As a downstream deployer, you are entitled to the documentation the provider must supply.', ref: 'Art. 53(1)(b)' });
    } else {
      gpaiFlag = gpai;
      const legacy = 'Models placed on the market before 2 Aug 2025 have until ' + fmt(D.gpai_legacy) + '.';
      reasons.push({ text: gpai === 'systemic' ? 'You provide a general-purpose AI model with systemic risk (presumed above 10^25 FLOPs of training compute).' : 'You provide a general-purpose AI model.', ref: gpai === 'systemic' ? 'Art. 51' : 'Art. 3(63)' });
      if (gpai !== 'gpai_open_source') {
        ob('Technical documentation of the model for the AI Office', 'Art. 53(1)(a), Annex XI', 'GPAI provider', D.gpai, legacy);
        ob('Information and documentation for downstream providers', 'Art. 53(1)(b), Annex XII', 'GPAI provider', D.gpai, null);
      }
      ob('Copyright compliance policy, including text-and-data-mining opt-outs', 'Art. 53(1)(c)', 'GPAI provider', D.gpai, 'Applies to open-source models too.');
      ob('Public summary of training content (Commission template)', 'Art. 53(1)(d)', 'GPAI provider', D.gpai, 'Applies to open-source models too.');
      if (gpai === 'systemic') {
        ob('Model evaluation, adversarial testing and systemic risk mitigation', 'Art. 55(1)(a)-(b)', 'GPAI provider', D.gpai, null);
        ob('Serious incident tracking and reporting to the AI Office', 'Art. 55(1)(c)', 'GPAI provider', D.gpai, null);
        ob('Adequate cybersecurity for the model and its infrastructure', 'Art. 55(1)(d)', 'GPAI provider', D.gpai, null);
      }
      if (!a['org.eu_established']) ob('Appoint an authorised representative in the EU', 'Art. 54', 'GPAI provider', D.gpai, gpai === 'gpai_open_source' ? 'Not required for open-source models without systemic risk.' : null);
      notes.push({ text: 'Signing the General-Purpose AI Code of Practice is a recognised way to demonstrate compliance.', ref: 'Art. 56' });
    }
  }

  addLiteracy();
  return finish(tier);

  function addLiteracy() {
    ob('Take measures to support AI literacy of staff who operate the system', 'Art. 4', isProvider && isDeployer ? 'Provider and deployer' : isProvider ? 'Provider' : 'Deployer', D.literacy,
      'Revised by the Digital Omnibus: an organisational duty to support literacy, not a guaranteed level for each person.');
  }

  function finish(t: Tier): Result {
    return {
      tier: t,
      tier_name: TIERS[t].name,
      tier_short: TIERS[t].short,
      high_risk_route: route,
      art63_exempt: exempt,
      gpai: gpaiFlag,
      roles: [...roles],
      reasons, obligations, notes,
      law_reviewed: LAW_REVIEWED,
      rules_version: RULES.rules_version,
    };
  }
}

/** Unanswered means absent: drop undefined and null so DEFAULTS apply. */
function stripUnanswered(a: Answers): Answers {
  return Object.fromEntries(Object.entries(a ?? {}).filter(([, v]) => v !== undefined && v !== null)) as Answers;
}
