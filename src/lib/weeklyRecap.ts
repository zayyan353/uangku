import { UNCATEGORIZED } from './categorySettings';
import { dayOfWeek, type FirstWeekday } from './weekStart';
import { formatDate, isValidDate, type Currency } from './finance';
import { dateLocale } from './language';
import { merchantKey, merchantName } from './merchantKey';
import { activeReceiptSplit, type ReceiptLine, type ReceiptSplits } from './receiptSplits';
import type { SourceDocument } from './sourceModel';
import { createPostingDateIndex, entryPostings, isExpensePosting, type PostingContext } from './transferPostings';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';

/**
 * MW-204a “Rekap mingguan”: spending per week, Monday to Sunday (or from the first weekday MW-344b sets), for the last 12 weeks including the current one.
 * It counts what the spending calendar counts: expenses and transfer fees of the bank and e-wallet accounts in one
 * currency, on the day each posting lands. Cash stays out, as everywhere in Uangku.
 *
 * Example (sample): Monday 7 to Sunday 13 December 2026 spent 1.200; the week before 1.000 → “naik 20%”.
 */
export const RECAP_WEEKS = 12;
const DAY_MS = 86_400_000;
const TRANSFER_FEE = 'Biaya transfer';

interface RecapItem { entryId: string; date: string; amount: number; category: string; note: string; place: string; lines?: readonly ReceiptLine[] }

export interface RecapWeek {
  /** Monday, YYYY-MM-DD. */
  start: string;
  /** Sunday, YYYY-MM-DD. */
  end: string;
  /** Monday to Sunday, in minor units; days after today are 0. */
  days: number[];
  total: number;
  /** The week holding today: only Monday up to today have happened. */
  current: boolean;
  /** Days of this week that have happened (7 for a past week). */
  elapsed: number;
  /** The week before over the same days: all 7 for a past week, Monday to the same weekday for the current one. */
  previous: number;
  /** Up to three categories, largest first; ties by name. */
  categories: { category: string; amount: number }[];
  /** The largest single transaction of the week. */
  biggest: RecapItem | null;
  /** The place with the most transactions this week (at least 2), with the note it was last written with. */
  frequent: { name: string; count: number; amount: number } | null;
}

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const addDays = (date: string, days: number) => isoDay(Date.parse(date) + days * DAY_MS);
/** The first day of the week holding `date`: Monday unless MW-344b's setting picks Saturday or Sunday. */
export function weekStart(date: string, first: FirstWeekday = 'senin'): string {
  return addDays(date, -dayOfWeek(date, first));
}

function add(total: number, amount: number): number {
  if (!Number.isSafeInteger(amount) || amount > Number.MAX_SAFE_INTEGER - total) throw new RangeError('Total pengeluaran mingguan melewati batas nominal aman.');
  return total + amount;
}

/** Twelve weeks, oldest first, the last one holding `today`. Throws on an invalid date. */
export function weeklyRecap(data: SourceDocument, currency: Currency, today: string, context?: PostingContext, splits?: ReceiptSplits,
  excluded?: ReportExclusions, first: FirstWeekday = 'senin'): RecapWeek[] {
  if (!isValidDate(today)) throw new RangeError('Tanggal rekap mingguan tidak valid.');
  // One week more than shown, so the first shown week has its week before too.
  const firstStart = addDays(weekStart(today, first), -7 * RECAP_WEEKS);
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.kind !== 'cash' && wallet.currency === currency).map(wallet => wallet.id));
  const index = createPostingDateIndex(context ?? data.metadata);
  // Item per transaction per day: an expense and its fee on the same day are one purchase.
  const items = new Map<string, RecapItem>();
  for (const entry of data.state.entries) {
    if (!wallets.has(entry.walletId) || (entry.type !== 'expense' && entry.type !== 'transfer') || isExcludedFromReport(excluded, entry)) continue;
    for (const posting of entryPostings(entry, index)) {
      if (!isExpensePosting(entry, posting) || posting.date === null || posting.date < firstStart || posting.date > today) continue;
      const key = `${entry.id}|${posting.date}`;
      const item = items.get(key) ?? {
        entryId: entry.id, date: posting.date, amount: 0,
        category: entry.type === 'transfer' ? TRANSFER_FEE : entry.category || UNCATEGORIZED,
        note: entry.type === 'transfer' ? '' : entry.note, place: entry.type === 'transfer' ? '' : merchantKey(entry.note),
      };
      item.amount = add(item.amount, -posting.signedAmount);
      // MW-253: a receipt split counts each line under its own category; the purchase itself stays one item.
      const lines = posting.role === 'ordinary' ? activeReceiptSplit(splits, entry) : null;
      if (lines) item.lines = lines;
      items.set(key, item);
    }
  }
  const byWeek = new Map<string, RecapItem[]>();
  for (const item of items.values()) {
    const start = weekStart(item.date, first);
    byWeek.set(start, [...(byWeek.get(start) ?? []), item]);
  }
  const daysOf = (start: string) => {
    const days = Array<number>(7).fill(0);
    for (const item of byWeek.get(start) ?? []) {
      const offset = Math.round((Date.parse(item.date) - Date.parse(start)) / DAY_MS);
      days[offset] = add(days[offset], item.amount);
    }
    return days;
  };
  const sum = (days: readonly number[], count = 7) => days.slice(0, count).reduce((total, day) => add(total, day), 0);
  const currentStart = weekStart(today, first);
  const weeks: RecapWeek[] = [];
  for (let i = 0; i < RECAP_WEEKS; i += 1) {
    const start = addDays(firstStart, 7 * (i + 1));
    const current = start === currentStart;
    const elapsed = current ? Math.round((Date.parse(today) - Date.parse(start)) / DAY_MS) + 1 : 7;
    const days = daysOf(start);
    const weekItems = byWeek.get(start) ?? [];
    const categories = new Map<string, number>();
    const places = new Map<string, { name: string; date: string; count: number; amount: number; entries: Set<string> }>();
    let biggest: RecapItem | null = null;
    for (const item of weekItems) {
      let rest = item.amount;
      for (const line of item.lines ?? []) { categories.set(line.category, add(categories.get(line.category) ?? 0, line.amount)); rest = add(rest, -line.amount); }
      if (rest) categories.set(item.category, add(categories.get(item.category) ?? 0, rest));
      if (!biggest || item.amount > biggest.amount || (item.amount === biggest.amount && item.date > biggest.date)) biggest = item;
      if (!item.place) continue;
      const place = places.get(item.place) ?? { name: merchantName(item.note), date: item.date, count: 0, amount: 0, entries: new Set<string>() };
      if (!place.entries.has(item.entryId)) { place.entries.add(item.entryId); place.count += 1; }
      place.amount = add(place.amount, item.amount);
      if (item.date >= place.date) { place.date = item.date; place.name = merchantName(item.note); }
      places.set(item.place, place);
    }
    const frequent = [...places.values()].filter(place => place.count >= 2)
      .sort((a, b) => b.count - a.count || b.amount - a.amount || a.name.localeCompare(b.name, 'id-ID'))[0];
    weeks.push({
      start, end: addDays(start, 6), days, total: sum(days), current, elapsed,
      previous: sum(daysOf(addDays(start, -7)), elapsed),
      categories: [...categories].map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category, 'id-ID')).slice(0, 3),
      biggest,
      frequent: frequent ? { name: frequent.name, count: frequent.count, amount: frequent.amount } : null,
    });
  }
  return weeks;
}

const short = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** “7–13 Des 2026”, or “28 Des 2026–3 Jan 2027” across a year. */
export function weekRange(week: Pick<RecapWeek, 'start' | 'end'>): string {
  const end = formatDate(week.end);
  if (week.start.slice(0, 4) !== week.end.slice(0, 4)) return `${formatDate(week.start)}–${end}`;
  if (week.start.slice(0, 7) !== week.end.slice(0, 7)) return `${short.format(new Date(week.start))}–${end}`;
  return `${Number(week.start.slice(8))}–${end}`;
}
