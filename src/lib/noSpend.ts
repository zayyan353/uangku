import { isValidDate, type Currency } from './finance';
import { activeReceiptSplit, type ReceiptSplits } from './receiptSplits';
import type { SourceDocument } from './sourceModel';
import { dailySpending } from './spendingCalendar';
import type { ReportExclusions } from './reportExclusions';

/**
 * MW-215a: which expense categories count as “jajan” for the no-spend days, by category name. An empty list means
 * every expense counts.
 *
 * Kept under its own key, outside the ledger and the category settings, and written into “Cadangkan semuanya”
 * (owner decision of 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until a category is
 * picked and is removed when the list is emptied again.
 */
export type NoSpendCategories = string[];

export const NO_SPEND_KEY = 'uangku:no-spend:v1';
export const NO_SPEND_LIMIT = 8 * 1024;
const MAX_NAMES = 100;

/** Validates the list: names of 1 to 80 characters, each once. Throws on anything else. */
export function validateNoSpend(value: unknown): NoSpendCategories {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw new Error('Hari tanpa jajan: format tidak valid.');
  if (value.length > MAX_NAMES) throw new Error(`Hari tanpa jajan: paling banyak ${MAX_NAMES} kategori.`);
  const seen = new Set<string>();
  for (const name of value) {
    if (typeof name !== 'string' || name !== name.trim() || !name || [...name].length > 80 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('Hari tanpa jajan: nama kategori tidak valid.');
    if (seen.has(name)) throw new Error(`Hari tanpa jajan: ${name} tercatat lebih dari sekali.`);
    seen.add(name);
  }
  const result = [...seen];
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > NO_SPEND_LIMIT) throw new Error('Hari tanpa jajan melewati batas 8 KiB.');
  return result;
}

/** Canonical JSON, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeNoSpend(value: NoSpendCategories): string | null {
  const checked = validateNoSpend(value);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt or oversized value throws, so it is never overwritten unseen. */
export function parseStoredNoSpend(raw: string | null): NoSpendCategories {
  if (raw === null) return [];
  if (raw.length > NO_SPEND_LIMIT) throw new Error('Pilihan hari tanpa jajan tersimpan melewati batas 8 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Pilihan hari tanpa jajan tersimpan tidak dapat dibaca.'); }
  return validateNoSpend(value);
}

/** `before`: earlier than the first record in that currency (MW-268), so neither clear nor spent. */
type NoSpendDayState = 'clear' | 'spent' | 'ahead' | 'before';
export interface NoSpendMonth {
  days: { date: string; state: NoSpendDayState }[];
  /** Days so far this month with no counted expense. */
  clear: number;
  /** Days so far that are counted, today included; days before the first record are left out. */
  elapsed: number;
  /** Clear days in a row ending on the last day counted. */
  streak: number;
  /** The longest run of clear days in the month so far. */
  best: number;
}

/**
 * The no-spend days of `month` (YYYY-MM) in one currency, up to `today`. A day is spent when a bank or e-wallet
 * expense in one of `categories` is dated that day, or any expense at all when `categories` is empty. A receipt split
 * counts when one of its lines is in those categories (MW-253).
 */
export function noSpendMonth(data: SourceDocument, currency: Currency, month: string, today: string, categories: readonly string[],
  splits?: ReceiptSplits, excluded?: ReportExclusions): NoSpendMonth {
  const from = `${month}-01`;
  if (!/^\d{4}-\d{2}$/.test(month) || !isValidDate(from) || !isValidDate(today)) throw new RangeError('Bulan hari tanpa jajan tidak valid.');
  const [year, number] = month.split('-').map(Number);
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const end = `${month}-${String(length).padStart(2, '0')}`;
  const through = today < end ? today : end;
  const counted = new Set(categories);
  // MW-268: days before the first record in this currency are not counted, so an empty or new ledger shows no run.
  const first = firstRecordDate(data, currency);
  const categoriesOf = new Map(data.state.entries.map(entry => [entry.id, activeReceiptSplit(splits, entry)?.map(line => line.category) ?? [entry.category]]));
  const spending: Map<string, { entryIds: string[] }> = through >= from ? dailySpending(data, currency, from, through, excluded) : new Map();
  const days = Array.from({ length }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`;
    if (date > through) return { date, state: 'ahead' as const };
    if (first === null || date < first) return { date, state: 'before' as const };
    const ids = spending.get(date)?.entryIds ?? [];
    const spent = counted.size ? ids.some(id => (categoriesOf.get(id) ?? []).some(name => counted.has(name))) : ids.length > 0;
    return { date, state: spent ? 'spent' as const : 'clear' as const };
  });
  let streak = 0, best = 0, run = 0;
  for (const day of days) {
    if (day.state === 'ahead') break;
    if (day.state === 'before') continue;
    run = day.state === 'clear' ? run + 1 : 0;
    best = Math.max(best, run);
    streak = run;
  }
  const past = days.filter(day => day.state === 'clear' || day.state === 'spent');
  return { days, clear: past.filter(day => day.state === 'clear').length, elapsed: past.length, streak, best };
}

/** The date of the earliest record in a wallet of `currency`, or null when there is none. */
function firstRecordDate(data: SourceDocument, currency: Currency): string | null {
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  let first: string | null = null;
  for (const entry of data.state.entries) if (wallets.has(entry.walletId) && (first === null || entry.date < first)) first = entry.date;
  return first;
}

/** MW-215b: how many months the card offers to look back on, this month included. */
export const NO_SPEND_MONTHS = 12;

/**
 * MW-215b: the months the card can show, newest first: this month and the months before it back to the month of the
 * earliest record in that currency, at most twelve. Months before the records begin would read as days without jajan,
 * so they are not offered.
 */
export function noSpendMonthChoices(data: SourceDocument, currency: Currency, today: string): string[] {
  if (!isValidDate(today)) return [];
  const first = firstRecordDate(data, currency);
  const start = (first ?? today).slice(0, 7);
  const months: string[] = [];
  for (let month = today.slice(0, 7); months.length < NO_SPEND_MONTHS && month >= start;) {
    months.push(month);
    const [year, index] = month.split('-').map(Number);
    month = index === 1 ? `${String(year - 1).padStart(4, '0')}-12` : `${year}-${String(index - 1).padStart(2, '0')}`;
  }
  return months;
}

