import { currencyScale } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import { dateLocale } from './language';
import type { ReportExclusions } from './reportExclusions';
import type { SafeToSpend } from './safeToSpend';
import type { SourceDocument } from './sourceModel';
import { dailySpending } from './spendingCalendar';
import type { MonthlyRoutine } from './transactionTemplates';

/**
 * MW-365: the one figure on “Hari ini”, “Aman dipakai hari ini”. It is the share of “Aman dibelanjakan” as it stood
 * this morning, less what went out today, so recording 85 takes it down by 85 instead of by 85 spread over the days
 * left. Read from the ledger each time; nothing is stored.
 */
export interface TodayFigure {
  /**
   * - `left`: something may still be spent; `over`: today went past its share;
   * - `short`: nothing was free this morning; `unknown`: today's balance cannot be determined.
   */
  state: 'left' | 'over' | 'short' | 'unknown';
  /** What is left of today's share, in minor units and whole units of the currency; below 0 when over, 0 when short. */
  left: number;
  /** Today's share as of this morning. */
  share: number;
  /** Free money until the end of the month as of this morning. */
  morning: number;
  spent: number;
}

export function todayFigure(safe: Pick<SafeToSpend, 'free' | 'days'>, spent: number, currency: Currency): TodayFigure {
  if (safe.free === null) return { state: 'unknown', left: 0, share: 0, morning: 0, spent };
  const morning = safe.free + spent, unit = currencyScale(currency);
  if (!Number.isSafeInteger(morning)) throw new RangeError('Angka hari ini melewati batas nominal aman.');
  if (morning <= 0) return { state: 'short', left: 0, share: 0, morning, spent };
  const share = Math.floor(morning / safe.days / unit) * unit;
  // Whole units, always to the careful side: 420,50 left reads as 420, and 33,20 over as 34.
  const left = Math.floor((share - spent) / unit) * unit;
  return { state: left < 0 ? 'over' : 'left', left, share, morning, spent };
}

/**
 * What went out today from the bank and e-wallet accounts of one currency. A bill recorded today from “Rutin bulan
 * ini” is left out: its money was already set aside this morning, so it does not use up today's share. The bill is
 * recognised by its amount, or by its category and note when the amount differs.
 */
export function spentToday(data: SourceDocument, currency: Currency, today: string, routines: readonly MonthlyRoutine[], excluded?: ReportExclusions): number {
  const day = dailySpending(data, currency, today, today, excluded).get(today);
  if (!day) return 0;
  const entries = new Map(data.state.entries.map(entry => [entry.id, entry])), used = new Set<string>();
  let total = day.total;
  for (const { template, recorded } of routines) {
    if (!recorded || template.lastRecordedOn !== today || template.type !== 'expense' || template.currency !== currency || template.amount === undefined) continue;
    const id = day.entryIds.find(key => !used.has(key) && entries.get(key)?.type === 'expense' && entries.get(key)?.amount === template.amount)
      ?? day.entryIds.find(key => !used.has(key) && entries.get(key)?.type === 'expense' && !!template.note && entries.get(key)?.note === template.note && entries.get(key)?.category === template.category);
    if (id === undefined) continue;
    used.add(id);
    total -= entries.get(id)!.amount;
  }
  return Math.max(0, total);
}

/** “Jumat, 25 Desember”, in the language of the screen. */
export function longDay(date: string): string {
  if (!isValidDate(date)) return date;
  return new Intl.DateTimeFormat(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

/** How wide the figure is, so a long amount gets a smaller size instead of leaving the screen. */
export function figureSize(text: string): 'short' | 'medium' | 'long' | 'huge' {
  const length = [...text].length;
  return length <= 6 ? 'short' : length <= 9 ? 'medium' : length <= 13 ? 'long' : 'huge';
}
