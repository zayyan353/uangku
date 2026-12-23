import { isValidDate, type Currency } from './finance';
import type { SourceDocument } from './sourceModel';
import { deviceDay } from './today';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';
import { createPostingDateIndex, entryPostings, isExpensePosting } from './transferPostings';

interface SpendingDay { total: number; entryIds: string[] }
export interface CalendarDay extends SpendingDay { date: string; level: 0 | 1 | 2 | 3 | 4 }

/**
 * Positive, dated expense postings in one currency. Both bounds are inclusive. MW-324b: rows left out of
 * reports are skipped, the same as on the category totals.
 */
export function dailySpending(data: SourceDocument, currency: Currency, from: string, through: string,
  excluded?: ReportExclusions): Map<string, SpendingDay> {
  if (!isValidDate(from) || !isValidDate(through) || from > through) throw new RangeError('Rentang tanggal pengeluaran tidak valid.');
  const wallets = new Set(data.state.wallets.filter(w => w.kind !== 'cash' && w.currency === currency).map(w => w.id));
  const index = createPostingDateIndex(data.metadata);
  const days = new Map<string, SpendingDay>();
  for (const entry of data.state.entries) {
    // A fee is always charged to the source wallet, even for a cross-currency transfer.
    if (!wallets.has(entry.walletId) || (entry.type !== 'expense' && entry.type !== 'transfer') || isExcludedFromReport(excluded, entry)) continue;
    for (const posting of entryPostings(entry, index)) {
      if (!isExpensePosting(entry, posting) || posting.date === null || posting.date < from || posting.date > through) continue;
      const amount = -posting.signedAmount;
      const day = days.get(posting.date) ?? { total: 0, entryIds: [] };
      if (!Number.isSafeInteger(amount) || amount > Number.MAX_SAFE_INTEGER - day.total) {
        throw new RangeError('Total pengeluaran harian melewati batas nominal aman.');
      }
      day.total += amount;
      // An expense and its additional fee contribute two postings from the same row.
      if (day.entryIds.at(-1) !== entry.id) day.entryIds.push(entry.id);
      days.set(posting.date, day);
    }
  }
  return days;
}

const DAYS = 7 * 53;
const DAY_MS = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * MW-228a: the last 53 weeks by default, or one calendar year (1 January up to 31 December, or up to
 * `through` in the current year). Levels are quartiles over the spending days shown.
 */
export function buildSpendingCalendar(data: SourceDocument, currency: Currency, through = deviceDay(), year?: number,
  excluded?: ReportExclusions): CalendarDay[] {
  if (!isValidDate(through)) throw new RangeError('Tanggal akhir kalender pengeluaran tidak valid.');
  let start = Date.parse(through) - (DAYS - 1) * DAY_MS;
  let end = Date.parse(through);
  if (year !== undefined) {
    if (!Number.isSafeInteger(year) || year < 1900 || `${year}` > through.slice(0, 4)) throw new RangeError('Tahun kalender pengeluaran tidak valid.');
    start = Date.UTC(year, 0, 1);
    end = Math.min(end, Date.UTC(year, 11, 31));
  }
  const spending = dailySpending(data, currency, isoDay(start), isoDay(end), excluded);
  const ordered = [...spending.values()].map(day => day.total).sort((a, b) => a - b);
  // Nearest-rank quartiles over spending days only. Ties get the same lower level.
  const quartile = (n: number) => ordered[Math.ceil(ordered.length * n / 4) - 1];
  const lower = quartile(1), median = quartile(2), upper = quartile(3);
  return Array.from({ length: Math.round((end - start) / DAY_MS) + 1 }, (_, i) => {
    const date = isoDay(start + i * DAY_MS);
    const day = spending.get(date) ?? { total: 0, entryIds: [] };
    const level = day.total === 0 ? 0 : day.total <= lower ? 1 : day.total <= median ? 2 : day.total <= upper ? 3 : 4;
    return { date, ...day, level };
  });
}

const MAX_YEARS = 10;

/** MW-228a: years, newest first, from the oldest dated expense in this currency's non-cash wallets up to `through`; ten at most. */
export function spendingCalendarYears(data: SourceDocument, currency: Currency, through = deviceDay()): number[] {
  const wallets = new Set(data.state.wallets.filter(w => w.kind !== 'cash' && w.currency === currency).map(w => w.id));
  const last = Number(through.slice(0, 4));
  let first = last;
  for (const entry of data.state.entries) {
    if (!wallets.has(entry.walletId) || (entry.type !== 'expense' && entry.type !== 'transfer') || !isValidDate(entry.date)) continue;
    const year = Number(entry.date.slice(0, 4));
    if (year < first) first = year;
  }
  first = Math.max(first, last - MAX_YEARS + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => last - i);
}

/** MW-228a: one line over the days shown: the total, days with and without spending, and the biggest day (earliest on a tie). */
export function summarizeSpendingCalendar(days: readonly CalendarDay[]) {
  let total = 0, spendingDays = 0;
  let busiest: CalendarDay | null = null;
  for (const day of days) {
    if (day.total <= 0) continue;
    if (day.total > Number.MAX_SAFE_INTEGER - total) throw new RangeError('Total pengeluaran kalender melewati batas nominal aman.');
    total += day.total;
    spendingDays++;
    if (!busiest || day.total > busiest.total) busiest = day;
  }
  return { total, spendingDays, quietDays: days.length - spendingDays, busiest };
}

export interface SpendingPatternRow { key: string; label: string; total: number; days: number; average: number }
export interface SpendingPattern {
  /** Monday first; each average is the spending of that weekday divided by how many of them the calendar holds. */
  weekdays: SpendingPatternRow[];
  /** Days 1–10, 11–20 and 21 to the month's end. */
  monthParts: SpendingPatternRow[];
  /** The weekday with the highest average, or null when nothing was spent. */
  topWeekday: SpendingPatternRow | null;
}

const WEEKDAY_NAMES = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

/** MW-211a: which weekdays and which part of the month the calendar's spending falls on. */
export function spendingPattern(days: readonly CalendarDay[]): SpendingPattern {
  const row = (key: string, label: string): SpendingPatternRow => ({ key, label, total: 0, days: 0, average: 0 });
  const weekdays = WEEKDAY_NAMES.map((name, i) => row(String(i), name));
  const monthParts = [row('awal', 'Tanggal 1–10'), row('tengah', 'Tanggal 11–20'), row('akhir', 'Tanggal 21 sampai akhir')];
  for (const day of days) {
    const weekday = (new Date(`${day.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    const date = Number(day.date.slice(8, 10));
    for (const target of [weekdays[weekday], monthParts[date <= 10 ? 0 : date <= 20 ? 1 : 2]]) {
      target.total += day.total;
      target.days += 1;
    }
  }
  for (const target of [...weekdays, ...monthParts]) target.average = target.days ? Math.round(target.total / target.days) : 0;
  const top = weekdays.reduce((best, current) => current.average > best.average ? current : best, weekdays[0]);
  return { weekdays, monthParts, topWeekday: top.average > 0 ? top : null };
}
