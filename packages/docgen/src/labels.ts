// Human-readable text for option ids. Options that come from rules.yaml use the rule's
// own label and article; the rest are written out here or derived from the id.
import { RULES } from '../../engine/src/engine.ts';

const RULE_TABLES: Record<string, { id: string; label: string; ref: string }[]> = {
  'rules.annex_iii': RULES.annex_iii,
  'rules.prohibited': RULES.prohibited,
  'rules.art63': RULES.art63,
  'rules.transparency': RULES.transparency,
};

const WORDS: Record<string, string> = {
  none: 'None',
  sme: 'SME',
  small_midcap: 'Small mid-cap',
  other: 'Larger company',
  section_a: 'Annex I, Section A (e.g. medical devices, machinery, toys)',
  section_b: 'Annex I, Section B (e.g. vehicles, aviation, rail, marine)',
  gpai: 'General-purpose AI model',
  gpai_open_source: 'General-purpose AI model, open source',
  systemic: 'General-purpose AI model with systemic risk',
  open_source: 'Free and open-source licence',
  military: 'Military, defence or national security only',
  third_country_law_enforcement: 'Third-country authority in law enforcement cooperation',
  research: 'Scientific research and development only',
  personal: 'Purely personal, non-professional use',
  own_name_or_trademark: 'Put our own name or trademark on it',
  changed_intended_purpose: 'Changed its intended purpose',
  substantial_modification: 'Substantially modified it',
  lgbtiq: 'LGBTIQ people',
  vulnerable_social_economic: 'People in a vulnerable social or economic situation',
  used_as_service: 'Used as a service',
  special_category: 'Special-category data (GDPR Art. 9)',
  criminal: 'Criminal offence data (GDPR Art. 10)',
  ordinary: 'Ordinary personal data',
  internal_control: 'Internal control (Annex VI)',
  notified_body: 'Notified body (Annex VII)',
  sectoral: 'Through sectoral legislation',
};

export const humanize = (id: string) => {
  const s = id.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export interface OptionText { label: string; ref?: string }

export function optionText(optionsFrom: string | undefined, id: string): OptionText {
  const row = optionsFrom ? RULE_TABLES[optionsFrom]?.find(x => x.id === id) : undefined;
  if (row) return { label: row.label, ref: row.ref };
  return { label: WORDS[id] ?? humanize(id) };
}

/** EU and EEA countries, for the country fields. */
export const COUNTRIES = [
  'Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany',
  'Greece', 'Hungary', 'Iceland', 'Ireland', 'Italy', 'Latvia', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Malta',
  'Netherlands', 'Norway', 'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden',
];

/** Text for a value of an option-typed field inside a list row (enums: low, medium, high). */
export const enumText = (v: string) => WORDS[v] ?? humanize(v);
