import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import type { SourceDocument } from './sourceModel';

/**
 * MW-199a “Harga dalam jam kerja”: an hourly wage the owner types in, the hours worked in a month, and every purchase
 * shown as the hours of work it took. Nothing here touches the ledger: the estimated pay is a sum on the Ringkasan,
 * not a transaction.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decisions of
 * 15 December 2026, “Pengaturan terpisah” and “Semuanya ke file cadangan”). The key does not exist until a wage is saved.
 */
interface WorkMonth {
  /** YYYY-MM. */
  month: string;
  /** Minutes worked in the month. */
  minutes: number;
}

export interface WorkHours {
  /** Currency the wage is paid in. */
  currency: Currency;
  /** Minor units per hour. */
  wage: number;
  /** Hours worked per month, oldest first, one row per month. */
  months: WorkMonth[];
}

export const WORK_HOURS_KEY = 'uangku:work-hours:v1';
export const WORK_HOURS_LIMIT = 16 * 1024;
const MAX_MONTHS = 120;
/** A month has at most 31 × 24 hours. */
const MAX_MINUTES = 31 * 24 * 60;
const FIELDS = 'currency,months,wage';
const MONTH_FIELDS = 'minutes,month';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Jam kerja: ${detail}`);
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

function validMonth(month: unknown): month is string {
  return typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && isValidDate(`${month}-01`);
}

/**
 * Validates and normalises the record. Fields are written in one order, so equal records serialise identically.
 * Unknown fields throw rather than being dropped, so a record from a newer version is never overwritten unseen.
 */
export function validateWorkHours(value: unknown): WorkHours {
  const record = plainRecord(value);
  if (Object.keys(record).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
  const { currency, wage, months } = record;
  if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
  if (!Number.isSafeInteger(wage) || (wage as number) <= 0) throw invalid('upah per jam harus lebih dari nol.');
  if (!Array.isArray(months) || Object.getPrototypeOf(months) !== Array.prototype) throw invalid();
  if (months.length > MAX_MONTHS) throw invalid(`paling banyak ${MAX_MONTHS} bulan.`);
  let previous = '';
  const rows = months.map((entry: unknown) => {
    const row = plainRecord(entry);
    if (Object.keys(row).sort().join() !== MONTH_FIELDS) throw invalid('isi bulan tidak dikenal.');
    const { month, minutes } = row;
    if (!validMonth(month)) throw invalid('bulan tidak valid.');
    if (month <= previous) throw invalid('bulan harus urut dan tidak dobel.');
    previous = month;
    if (!Number.isSafeInteger(minutes) || (minutes as number) <= 0 || (minutes as number) > MAX_MINUTES) throw invalid(`jam kerja ${month} tidak valid.`);
    return { month, minutes: minutes as number } satisfies WorkMonth;
  });
  const result: WorkHours = { currency, wage: wage as number, months: rows };
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > WORK_HOURS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null when nothing is set: the key is then removed. */
export function serializeWorkHours(value: WorkHours | null): string | null {
  return value ? JSON.stringify(validateWorkHours(value)) : null;
}

/** A missing key is no wage yet; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredWorkHours(raw: string | null): WorkHours | null {
  if (raw === null) return null;
  if (raw.length > WORK_HOURS_LIMIT) throw new Error('Jam kerja tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Jam kerja tersimpan tidak dapat dibaca.'); }
  return validateWorkHours(value);
}

/** Typed hours such as “86”, “86,5” or “86.5” as whole minutes, or null when the text is not a number of hours. */
export function parseHours(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return null;
  const minutes = Math.round(Number(value) * 60);
  return minutes > 0 && minutes <= MAX_MINUTES ? minutes : null;
}

/** Minutes as the form shows them: “86” or “86,5”. */
export function hoursInput(minutes: number): string {
  return (Math.round(minutes / 60 * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2, useGrouping: false });
}

/** Sets the wage, keeping the months when the currency stays the same. A new currency starts the months afresh. */
export function setWage(current: WorkHours | null, currency: Currency, wage: number): WorkHours {
  return validateWorkHours({ currency, wage, months: current?.currency === currency ? current.months : [] });
}

/** Sets the minutes worked in `month`, or removes the month when `minutes` is 0. */
export function setMonthMinutes(current: WorkHours, month: string, minutes: number): WorkHours {
  if (!validMonth(month)) throw new RangeError('Bulan jam kerja tidak valid.');
  const months = current.months.filter(row => row.month !== month);
  if (minutes > 0) months.push({ month, minutes });
  months.sort((a, b) => a.month < b.month ? -1 : 1);
  return validateWorkHours({ ...current, months });
}

export function monthMinutes(value: WorkHours, month: string): number {
  return value.months.find(row => row.month === month)?.minutes ?? 0;
}

/** Estimated pay for the minutes, in minor units, rounded to the nearest minor unit. */
export function estimatedPay(wage: number, minutes: number): number {
  const pay = Math.round(wage * minutes / 60);
  if (!Number.isSafeInteger(pay)) throw new RangeError('Perkiraan gaji melewati batas nominal aman.');
  return pay;
}

/** Minutes of work that `amount` minor units cost at `wage` per hour. */
export function workMinutes(amount: number, wage: number): number {
  return Math.round(amount / wage * 60);
}

/** Minutes as words: “45 menit”, “14 jam”, “1,5 jam”. Under a minute reads “kurang dari 1 menit”. */
export function formatWork(minutes: number): string {
  if (minutes < 1) return 'kurang dari 1 menit';
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.round(minutes / 6) / 10;
  return `${hours.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`;
}

/**
 * MW-337a (idea 104): one expense as hours of work, for its detail view. Empty when no wage is saved, the wage is in
 * another currency, or the amount is not positive.
 */
export function expenseWork(value: WorkHours | null, currency: Currency, amount: number): string {
  if (!value || value.currency !== currency || !Number.isSafeInteger(amount) || amount <= 0) return '';
  return formatWork(workMinutes(amount, value.wage));
}

export interface WorkSpending {
  /** Minor units of confirmed expenses in the month. */
  total: number;
  /** Number of those expenses. */
  count: number;
  /** The largest expenses, largest first. */
  largest: { id: string; date: string; amount: number; category: string; note: string }[];
}

/** Confirmed expenses in wallets of `currency` dated in `month`, with the `limit` largest of them. */
export function monthSpending(data: SourceDocument, currency: Currency, month: string, limit = 3): WorkSpending {
  if (!validMonth(month)) throw new RangeError('Bulan jam kerja tidak valid.');
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const picked = data.state.entries.filter(entry => entry.type === 'expense' && wallets.has(entry.walletId)
    && entry.date.startsWith(`${month}-`) && Number.isSafeInteger(entry.amount) && entry.amount > 0);
  let total = 0;
  for (const entry of picked) {
    if (total > Number.MAX_SAFE_INTEGER - entry.amount) throw new RangeError('Total belanja melewati batas nominal aman.');
    total += entry.amount;
  }
  const largest = [...picked].sort((a, b) => b.amount - a.amount || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, limit)
    .map(({ id, date, amount, category, note }) => ({ id, date, amount, category, note }));
  return { total, count: picked.length, largest };
}
