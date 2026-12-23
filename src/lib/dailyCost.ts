import { currencyScale } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import { previousMonth } from './historyView';
import type { SourceDocument } from './sourceModel';

/**
 * MW-225a “Biaya hidup per hari”: confirmed spending per day this month so far, set against the average per day of
 * the last three full months that had spending. Only a reading of the ledger; nothing is stored.
 */

/** Full months read for the average. */
const DAILY_COST_MONTHS = 3;

export interface DailyCost {
  /** Spending from the 1st to today, in minor units, and the days that covers. */
  spent: number;
  days: number;
  /** `spent / days`, rounded to a whole unit of the currency (MW-302: no cents in a per-day cost). */
  perDay: number;
  /** The average over earlier full months, or null when none had spending; `months` lists them oldest first. */
  recent: { spent: number; days: number; perDay: number; from: string; to: string; months: string[] } | null;
}

const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** Spending per day for the month of `today` in wallets of `currency`. */
export function dailyCost(data: SourceDocument, currency: Currency, today: string): DailyCost {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const month = today.slice(0, 7);
  const months: string[] = [];
  for (let at = previousMonth(month); at && months.length < 12; at = previousMonth(at)) months.push(at);
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const byMonth = new Map<string, number>();
  let spent = 0;
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense' || !wallets.has(entry.walletId) || !isValidDate(entry.date)) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const at = entry.date.slice(0, 7);
    if (at === month) { if (entry.date <= today) spent += entry.amount; }
    else byMonth.set(at, (byMonth.get(at) ?? 0) + entry.amount);
  }
  if (!Number.isSafeInteger(spent)) throw new RangeError('Pengeluaran melewati batas nominal aman.');
  const days = Number(today.slice(8, 10)), scale = currencyScale(currency);
  const whole = (value: number) => Math.round(value / scale) * scale;
  // The last full months that had spending, newest first, at most a year back.
  const used = months.filter(at => (byMonth.get(at) ?? 0) > 0).slice(0, DAILY_COST_MONTHS);
  let recent: DailyCost['recent'] = null;
  if (used.length) {
    const total = used.reduce((sum, at) => sum + (byMonth.get(at) ?? 0), 0), totalDays = used.reduce((sum, at) => sum + daysIn(at), 0);
    if (!Number.isSafeInteger(total)) throw new RangeError('Pengeluaran melewati batas nominal aman.');
    recent = { spent: total, days: totalDays, perDay: whole(total / totalDays), from: used[used.length - 1], to: used[0], months: [...used].reverse() };
  }
  return { spent, days, perDay: whole(spent / days), recent };
}

/** How this month's daily cost compares with the recent average, in whole percent; null without an average. */
export function dailyCostChange(cost: DailyCost): number | null {
  if (!cost.recent || cost.recent.perDay <= 0) return null;
  return Math.round((cost.perDay - cost.recent.perDay) / cost.recent.perDay * 100);
}
