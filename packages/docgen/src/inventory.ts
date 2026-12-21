// The AI inventory across every system in a workspace, as CSV and Markdown.
import type { Answers } from '../../catalog/src/generated/types.ts';
import { INPUTS } from '../../engine/src/documents.ts';
import type { Result } from '../../engine/src/engine.ts';
import { formatValue } from './render.ts';

export interface InventoryEntry { answers: Answers; result: Result }

const COLUMNS: { head: string; get: (e: InventoryEntry) => string }[] = [
  ...([
    ['System', 'sys.name'], ['Accountable owner', 'sys.owner'], ['Intended purpose', 'sys.intended_purpose'],
    ['Sourcing', 'sys.sourcing'], ['Vendor', 'sys.vendor'], ['Lifecycle stage', 'sys.lifecycle_stage'],
  ] as const).map(([head, id]) => ({ head, get: (e: InventoryEntry) => value(id, e) })),
  { head: 'Role', get: e => value('org.roles', { ...e, answers: { ...e.answers, 'org.roles': e.result.roles } }) },
  { head: 'Risk tier', get: e => e.result.tier_name },
  { head: 'Art. 6(3) exemption', get: e => (e.result.art63_exempt ? 'Claimed' : '') },
  { head: 'Obligations', get: e => String(e.result.obligations.length) },
  ...([['Markets', 'sys.markets'], ['Models', 'sys.models'], ['Product', 'sys.product']] as const)
    .map(([head, id]) => ({ head, get: (e: InventoryEntry) => value(id, e) })),
];

const INPUT = new Map(INPUTS.map(i => [i.id, i]));
function value(id: string, e: InventoryEntry): string {
  return formatValue(INPUT.get(id)!, (e.answers as Record<string, unknown>)[id]) ?? '';
}

/** RFC 4180 CSV. Cells that a spreadsheet would run as a formula are prefixed with an apostrophe. */
export function inventoryCsv(entries: InventoryEntry[]): string {
  const cell = (s: string) => {
    const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  return [COLUMNS.map(c => cell(c.head)), ...entries.map(e => COLUMNS.map(c => cell(c.get(e))))].map(r => r.join(',')).join('\r\n') + '\r\n';
}

export function inventoryMarkdown(entries: InventoryEntry[], today: string): string {
  const esc = (s: string) => s.replace(/([\\`*_[\]<>|#])/g, '\\$1').replace(/\n/g, '<br>') || ' ';
  return [
    '# AI inventory',
    '',
    `${entries.length} system${entries.length === 1 ? '' : 's'}, exported ${today}. A drafting aid, not legal advice.`,
    '',
    '| ' + COLUMNS.map(c => c.head).join(' | ') + ' |',
    '| ' + COLUMNS.map(() => '---').join(' | ') + ' |',
    ...entries.map(e => '| ' + COLUMNS.map(c => esc(c.get(e))).join(' | ') + ' |'),
    '',
  ].join('\n');
}
