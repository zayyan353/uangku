import { isCurrencyCode } from './currencyCatalog';
import type { Currency } from './finance';

/**
 * MW-192a: per currency, whether what is left of a category budget last month, or what went over it, carries into
 * this month's limit. Stored as the sorted list of currencies where it is on, e.g. ["IDR"].
 *
 * Kept under its own key, outside the ledger and the budgets, and written into “Cadangkan semuanya” (owner decision
 * of 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until it is turned on and is removed
 * when it is turned off everywhere.
 */
export type BudgetRollover = Currency[];

export const BUDGET_ROLLOVER_KEY = 'uangku:budget-rollover:v1';
export const BUDGET_ROLLOVER_LIMIT = 4 * 1024;

/** Validates and normalises the list: supported codes, each once, sorted. Throws on anything else. */
export function validateBudgetRollover(value: unknown): BudgetRollover {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw new Error('Anggaran berlanjut: format tidak valid.');
  const seen = new Set<string>();
  for (const code of value) {
    if (typeof code !== 'string' || !isCurrencyCode(code)) throw new Error('Anggaran berlanjut: mata uang tidak dikenali.');
    if (seen.has(code)) throw new Error(`Anggaran berlanjut: ${code} tercatat lebih dari sekali.`);
    seen.add(code);
  }
  const result = [...seen].sort() as BudgetRollover;
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > BUDGET_ROLLOVER_LIMIT) throw new Error('Anggaran berlanjut melewati batas 4 KiB.');
  return result;
}

/** Canonical JSON, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeBudgetRollover(value: BudgetRollover): string | null {
  const checked = validateBudgetRollover(value);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt or oversized value throws, so it is never overwritten unseen. */
export function parseStoredBudgetRollover(raw: string | null): BudgetRollover {
  if (raw === null) return [];
  if (raw.length > BUDGET_ROLLOVER_LIMIT) throw new Error('Anggaran berlanjut tersimpan melewati batas 4 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Anggaran berlanjut tersimpan tidak dapat dibaca.'); }
  return validateBudgetRollover(value);
}

/** Turns carrying over on or off for one currency; other currencies keep theirs. */
export function setBudgetRollover(value: BudgetRollover, currency: Currency, on: boolean): BudgetRollover {
  const rest = value.filter(code => code !== currency);
  return validateBudgetRollover(on ? [...rest, currency] : rest);
}

export interface RolledLimits {
  /** This month's limit per category: the set limit plus what carried from last month, never below one minor unit. */
  limits: Record<string, number>;
  /** What carried per category: positive when last month left something, negative when it went over. */
  carry: Record<string, number>;
}

/**
 * Adds last month's leftover, or takes off last month's overspend, for each category with a limit. Only one month
 * carries: last month's own limit is the set limit, not one that was carried into. `previousTotals` are last
 * month's confirmed category totals. A limit that would fall to zero or below stays at one minor unit, so every
 * limit stays positive for the budget checks and any spending this month shows as over.
 */
export function rollBudgetLimits(limits: Readonly<Record<string, number>>, previousTotals: ReadonlyArray<readonly [string, number]>): RolledLimits {
  const spent = new Map(previousTotals);
  const result: RolledLimits = { limits: {}, carry: {} };
  for (const [name, limit] of Object.entries(limits)) {
    const used = spent.get(name) ?? 0;
    if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(used) || used < 0) throw new RangeError('Anggaran berlanjut belum dapat dihitung.');
    const carry = limit - used;
    result.carry[name] = carry;
    result.limits[name] = Math.max(1, limit + carry);
  }
  return result;
}
