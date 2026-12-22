import { isCurrencyCode } from './currencyCatalog';
import { UNCATEGORIZED } from './categorySettings';
import type { Currency } from './finance';

/**
 * MW-232a “Target hemat”: spend less on one category than usual, for example Makan 20% below the average of
 * the last three months. Each target names a currency, a category and the cut in whole percent; the card
 * compares this month's confirmed spending with the limit that cut gives. Example:
 * [{ currency: 'IDR', category: 'Makan', percent: 20 }].
 *
 * Kept under its own key beside the ledger (owner decision of 15 December 2026, “Pengaturan terpisah”) and
 * written into “Cadangkan semuanya” (“Semuanya ke file cadangan”). The key does not exist until a target is
 * saved and is removed with the last one. Nothing here changes a budget, moves money or records a transaction.
 */
export interface SavingTarget { currency: Currency; category: string; percent: number }

export const SAVING_TARGETS_KEY = 'uangku:saving-targets:v1';
export const SAVING_TARGETS_LIMIT = 8 * 1024;
export const SAVING_TARGETS_MAX = 30;
export const SAVING_PERCENT_MIN = 1;
export const SAVING_PERCENT_MAX = 90;
/** Months before the current one that make the usual amount. */
export const SAVING_BASE_MONTHS = 3;
const MAX_CATEGORY = 80;
const FIELDS = 'category,currency,percent';

const invalid = (detail = 'format tidak valid.') => new Error(`Target hemat: ${detail}`);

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

const order = (a: SavingTarget, b: SavingTarget) => a.currency.localeCompare(b.currency) || a.category.localeCompare(b.category, 'id-ID');

/**
 * Validates and normalises the list: sorted by currency, then category, at most one target per category and
 * currency. Unknown fields throw rather than being dropped, so a value from a newer version is never overwritten unseen.
 */
export function validateSavingTargets(value: unknown): SavingTarget[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > SAVING_TARGETS_MAX) throw invalid(`paling banyak ${SAVING_TARGETS_MAX} target.`);
  const result: SavingTarget[] = [];
  for (const item of value) {
    const record = plainRecord(item);
    if (Object.keys(record).sort().join() !== FIELDS) throw invalid('isi target tidak dikenal.');
    const { currency, category, percent } = record;
    if (typeof currency !== 'string' || !isCurrencyCode(currency)) throw invalid('mata uang belum didukung.');
    if (typeof category !== 'string' || !category || category.length > MAX_CATEGORY || category !== category.trim() || category === UNCATEGORIZED) {
      throw invalid('kategori tidak valid.');
    }
    if (!Number.isSafeInteger(percent) || (percent as number) < SAVING_PERCENT_MIN || (percent as number) > SAVING_PERCENT_MAX) {
      throw invalid(`potongan harus ${SAVING_PERCENT_MIN} sampai ${SAVING_PERCENT_MAX} persen.`);
    }
    result.push({ currency, category, percent: percent as number });
  }
  result.sort(order);
  if (result.some((item, index) => index > 0 && order(result[index - 1], item) === 0)) throw invalid('satu kategori hanya boleh punya satu target.');
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > SAVING_TARGETS_LIMIT) throw invalid('melewati batas 8 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed. */
export function serializeSavingTargets(value: readonly SavingTarget[]): string | null {
  const checked = validateSavingTargets([...value]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredSavingTargets(raw: string | null): SavingTarget[] {
  if (raw === null) return [];
  if (raw.length > SAVING_TARGETS_LIMIT) throw new Error('Target hemat tersimpan melewati batas 8 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Target hemat tersimpan tidak dapat dibaca.'); }
  return validateSavingTargets(value);
}

/** Adds the target, replacing the one for the same category and currency. */
export function putSavingTarget(current: readonly SavingTarget[], target: SavingTarget): SavingTarget[] {
  return validateSavingTargets([...current.filter(item => item.currency !== target.currency || item.category !== target.category), target]);
}

/** Removes the target for that category and currency. */
export function removeSavingTarget(current: readonly SavingTarget[], currency: Currency, category: string): SavingTarget[] {
  return validateSavingTargets(current.filter(item => item.currency !== currency || item.category !== category));
}

export interface SavingTargetProgress {
  /** Average monthly spending on the category over the earlier months, rounded up. */
  usual: number;
  /** How many earlier months the average covers (1 to 3). */
  months: number;
  /** The usual amount less the cut, rounded down, so the limit never rises above the promise. */
  limit: number;
  /** Confirmed spending on the category this month so far. */
  spent: number;
  /** limit − spent; negative once over the limit. */
  left: number;
  /** Spent as a whole percent of the limit; above 100 once over. */
  used: number;
  /** The share of the limit that fits the days gone by, for a fair “on track” reading mid-month. */
  pace: number;
  state: 'ok' | 'fast' | 'over';
}

/**
 * Progress of one target. `earlier` holds the category totals of up to three earlier months, newest first, as
 * the month's summary reports them; a month without the category counts as zero. `day` and `days` place today
 * in the current month. Null when the category had no spending in those months, so there is nothing to cut from.
 */
export function savingTargetProgress(earlier: ReadonlyArray<ReadonlyArray<readonly [string, number]>>, spent: number,
  target: SavingTarget, day: number, days: number): SavingTargetProgress | null {
  if (!Number.isSafeInteger(spent) || spent < 0) throw new RangeError('Pengeluaran kategori tidak valid.');
  if (!Number.isSafeInteger(days) || days < 28 || days > 31 || !Number.isSafeInteger(day) || day < 1 || day > days) throw new RangeError('Tanggal bulan ini tidak valid.');
  const months = earlier.slice(0, SAVING_BASE_MONTHS);
  if (!months.length) return null;
  let sum = 0;
  for (const totals of months) for (const [name, amount] of totals) {
    if (name !== target.category) continue;
    if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Pengeluaran kategori tidak valid.');
    sum += amount;
    if (!Number.isSafeInteger(sum)) throw new RangeError('Pengeluaran kategori melewati batas nominal aman.');
  }
  if (sum <= 0) return null;
  const usual = Math.ceil(sum / months.length);
  const limit = Math.floor(usual * (100 - target.percent) / 100);
  if (limit <= 0) return null;
  const pace = Math.floor(limit * day / days);
  const used = Math.floor(spent * 100 / limit);
  return {
    usual, months: months.length, limit, spent, left: limit - spent, used, pace,
    state: spent > limit ? 'over' : spent > pace ? 'fast' : 'ok',
  };
}
