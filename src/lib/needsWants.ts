/**
 * MW-220a: the 50/30/20 split. Each expense category is marked as a need or a want by the owner; a month's spending
 * is then set against half of its income for needs, 30% for wants and 20% left over as savings.
 *
 * The marks are kept under their own key, outside the ledger and the category settings, and written into
 * “Cadangkan semuanya” (owner decision of 15 December 2026, “Semuanya ke file cadangan”). The key does not exist
 * until a category is marked and is removed with the last mark. A renamed category takes its mark along, as its
 * icon does (MW-251).
 */
export type NeedsWantsKind = 'need' | 'want';

export interface NeedsWantsMark {
  /** The category's name as in the category settings. */
  name: string;
  kind: NeedsWantsKind;
}

export const NEEDS_WANTS_KEY = 'uangku:needs-wants:v1';
export const NEEDS_WANTS_LIMIT = 16 * 1024;
const MAX_MARKS = 200;
const MAX_NAME = 60;
const FIELDS = 'kind,name';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Pembagian 50/30/20: ${detail}`);
}

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

/**
 * Validates and normalises the list, sorted by name with fields in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateNeedsWants(value: unknown): NeedsWantsMark[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_MARKS) throw invalid(`paling banyak ${MAX_MARKS} kategori.`);
  const names = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { name, kind } = item;
    if (typeof name !== 'string' || !name.trim() || name.trim() !== name || [...name].length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(name)) throw invalid('nama kategori tidak valid.');
    if (names.has(name)) throw invalid(`${name} tercatat dua kali.`);
    names.add(name);
    if (kind !== 'need' && kind !== 'want') throw invalid(`${name} harus kebutuhan atau keinginan.`);
    return { name, kind } satisfies NeedsWantsMark;
  }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > NEEDS_WANTS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeNeedsWants(marks: readonly NeedsWantsMark[]): string | null {
  const checked = validateNeedsWants([...marks]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredNeedsWants(raw: string | null): NeedsWantsMark[] {
  if (raw === null) return [];
  if (raw.length > NEEDS_WANTS_LIMIT) throw invalid('tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw invalid('tersimpan tidak dapat dibaca.'); }
  return validateNeedsWants(value);
}

/** Marks one category, or clears its mark with null; the other marks stay. */
export function setNeedsWants(marks: readonly NeedsWantsMark[], name: string, kind: NeedsWantsKind | null): NeedsWantsMark[] {
  const rest = marks.filter(mark => mark.name !== name);
  return validateNeedsWants(kind ? [...rest, { name, kind }] : rest);
}

export interface NeedsWantsSplit {
  income: number;
  needs: number;
  wants: number;
  /** Spending in categories that are not marked yet, with their names in the order of the totals. */
  unsorted: number;
  unsortedNames: string[];
  /** Income less all spending; below zero when the month spent more than came in. */
  saved: number;
  /** 50%, 30% and 20% of the income, the 20% taking what rounding leaves so the three add up to the income. */
  targets: { needs: number; wants: number; saved: number };
}

/**
 * Sets a month's confirmed expense by category against its confirmed income. `totals` are the category totals of
 * the month's report, every amount a positive count of minor units. `unit` is the currency's minor units per whole unit.
 */
export function needsWantsSplit(income: number, totals: ReadonlyArray<readonly [string, number]>, marks: readonly NeedsWantsMark[], unit = 1): NeedsWantsSplit {
  if (!Number.isSafeInteger(income) || income < 0) throw new RangeError('Pembagian 50/30/20 belum dapat dihitung.');
  const kinds = new Map(marks.map(mark => [mark.name, mark.kind]));
  const split: NeedsWantsSplit = { income, needs: 0, wants: 0, unsorted: 0, unsortedNames: [], saved: 0, targets: { needs: 0, wants: 0, saved: 0 } };
  for (const [name, amount] of totals) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Pembagian 50/30/20 belum dapat dihitung.');
    const kind = kinds.get(name);
    if (kind === 'need') split.needs += amount;
    else if (kind === 'want') split.wants += amount;
    else { split.unsorted += amount; if (amount > 0) split.unsortedNames.push(name); }
  }
  split.saved = income - split.needs - split.wants - split.unsorted;
  // MW-308: targets in whole units of the currency (`unit` minor units), so 50% of Rp 3.333.333 is Rp 1.666.667, not Rp 1.666.666,50.
  const whole = (value: number) => Math.round(value / unit) * unit;
  const needs = whole(income / 2), wants = whole(income * 3 / 10);
  split.targets = { needs, wants, saved: income - needs - wants };
  if (![split.needs, split.wants, split.unsorted, split.saved].every(Number.isSafeInteger)) throw new RangeError('Pembagian 50/30/20 belum dapat dihitung.');
  return split;
}

/** A whole percentage of the income, or null when there is no income to compare with. */
export function shareOfIncome(amount: number, income: number): number | null {
  return income > 0 ? Math.round(amount * 100 / income) : null;
}
