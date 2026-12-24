import { currencyScale, isCurrencyCode } from './currencyCatalog';
import { dayOfWeek, type FirstWeekday } from './weekStart';
import { isValidDate, parseMoney, type Currency } from './finance';
import { dailySpending } from './spendingCalendar';
import type { ReportExclusions } from './reportExclusions';
import type { SourceDocument } from './sourceModel';

/**
 * MW-213a: one weekly spending limit per currency, in minor units, e.g. { "IDR": 50000000 } = Rp500.000 a week.
 * The week runs Monday to Sunday. Kept under its own key, outside the ledger and the monthly budgets, and written
 * into “Cadangkan semuanya” (owner decision of 15 December 2026, “Semuanya ke file cadangan”). The key does not
 * exist until a limit is set and is removed when the last one is cleared.
 */
export type WeeklyBudgets = Partial<Record<Currency, number>>;

export const WEEKLY_BUDGET_KEY = 'uangku:weekly-budget:v1';
export const WEEKLY_BUDGET_LIMIT = 4 * 1024;

/** Validates and normalises the map: supported codes, positive safe integers, sorted by code. Throws on anything else. */
export function validateWeeklyBudgets(value: unknown): WeeklyBudgets {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error('Anggaran mingguan: format tidak valid.');
  }
  const source = value as Record<string, unknown>;
  const result: WeeklyBudgets = {};
  for (const code of Object.keys(source).sort()) {
    if (!isCurrencyCode(code)) throw new Error('Anggaran mingguan: mata uang tidak dikenali.');
    const limit = source[code];
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) throw new Error(`Anggaran mingguan ${code}: batas harus bilangan bulat positif.`);
    result[code] = limit;
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > WEEKLY_BUDGET_LIMIT) throw new Error('Anggaran mingguan melewati batas 4 KiB.');
  return result;
}

/** Canonical JSON, or null for an empty map: the key is then removed instead of holding "{}". */
export function serializeWeeklyBudgets(value: WeeklyBudgets): string | null {
  const checked = validateWeeklyBudgets(value);
  return Object.keys(checked).length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty map; a corrupt or oversized value throws, so it is never overwritten unseen. */
export function parseStoredWeeklyBudgets(raw: string | null): WeeklyBudgets {
  if (raw === null) return {};
  if (raw.length > WEEKLY_BUDGET_LIMIT) throw new Error('Anggaran mingguan tersimpan melewati batas 4 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Anggaran mingguan tersimpan tidak dapat dibaca.'); }
  return validateWeeklyBudgets(value);
}

/** Sets or, with `null`, clears the limit of one currency; other currencies keep theirs. */
export function setWeeklyBudget(value: WeeklyBudgets, currency: Currency, limit: number | null): WeeklyBudgets {
  const next: WeeklyBudgets = { ...value };
  if (limit === null) delete next[currency];
  else next[currency] = limit;
  return validateWeeklyBudgets(next);
}

/** Reads a typed limit: empty clears it, anything else must be a positive amount. */
export function weeklyBudgetInput(text: string, currency: Currency): number | null {
  if (!text.trim()) return null;
  const minor = parseMoney(text, currency);
  if (minor === null || minor <= 0) throw new Error('Isi batas mingguan dengan nominal lebih dari nol, atau kosongkan untuk menghapusnya.');
  return minor;
}

const DAY_MS = 86_400_000;
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export interface WeekStatus {
  /** Monday and Sunday of the week of `today`. */
  start: string;
  end: string;
  /** Confirmed spending of the currency's bank and e-wallet accounts from Monday up to and including `today`. */
  spent: number;
  limit: number;
  /** `limit - spent`: negative when the week went over. */
  left: number;
  /** Days from `today` to the last day of the week, `today` included. */
  daysLeft: number;
  /** What is left per remaining day, rounded down to whole units (MW-307: no sen); 0 once the week went over. */
  perDay: number;
}

/** Monday to Sunday (or from the first weekday MW-344b sets) around `today`, with the spending so far measured against the weekly limit. Read-only. */
export function weekStatus(data: SourceDocument, currency: Currency, today: string, limit: number, excluded?: ReportExclusions, first: FirstWeekday = 'senin'): WeekStatus {
  if (!isValidDate(today)) throw new RangeError('Tanggal acuan anggaran mingguan tidak valid.');
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError('Batas mingguan tidak valid.');
  const weekday = dayOfWeek(today, first); // the first day 0 … the last 6
  const start = shift(today, -weekday), end = shift(start, 6);
  let spent = 0;
  for (const day of dailySpending(data, currency, start, today, excluded).values()) spent += day.total;
  if (!Number.isSafeInteger(spent)) throw new RangeError('Total pengeluaran minggu ini melewati batas nominal aman.');
  const left = limit - spent, daysLeft = 7 - weekday;
  const unit = currencyScale(currency);
  return { start, end, spent, limit, left, daysLeft, perDay: left > 0 ? Math.floor(left / daysLeft / unit) * unit : 0 };
}
