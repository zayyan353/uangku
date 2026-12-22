import { isValidDate, type Currency } from './finance';
import { previousMonth } from './historyView';
import { recurringOverview } from './recurringOverview';
import type { SourceDocument } from './sourceModel';

/**
 * MW-226a “Perkiraan pemasukan bulan depan”: income that looks recurring, counted for each time it falls next month,
 * beside the average confirmed income of the last three full months that had income. Only a reading; nothing is stored.
 */

/** Full months read for the average. */
const INCOME_MONTHS = 3;
const DAY_MS = 86_400_000;

interface IncomeSource {
  /** Comparison key from the recurring patterns, as the “Kelihatannya rutin” list shows it. */
  merchant: string;
  walletName: string;
  cadence: 'weekly' | 'monthly';
  /** Typical amount of one payment, in minor units. */
  amount: number;
  /** How many payments are expected next month. */
  times: number;
}
export interface IncomeForecast {
  /** Next month, `YYYY-MM`. */
  month: string;
  sources: IncomeSource[];
  /** Sum of the recurring income expected next month. */
  recurring: number;
  recent: { average: number; months: number; from: string; to: string } | null;
  /** The recurring sum when there is any, else the recent average, else 0. */
  estimate: number;
  basis: 'recurring' | 'average' | 'none';
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
function nextMonthOf(month: string): string {
  const year = Number(month.slice(0, 4)), index = Number(month.slice(5, 7));
  return index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, '0')}`;
}

/** How many weekly payments, stepping from `nextDate`, fall inside `month`. */
function weeklyTimes(nextDate: string, month: string): number {
  const first = dayNumber(`${month}-01`), last = dayNumber(`${nextMonthOf(month)}-01`) - 1;
  let day = dayNumber(nextDate), times = 0;
  while (day < first) day += 7;
  for (; day <= last; day += 7) times++;
  return times;
}

/** What may come in next month, for wallets of `currency`, read on `today`. */
export function incomeForecast(data: SourceDocument, currency: Currency, today: string): IncomeForecast {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const thisMonth = today.slice(0, 7), month = nextMonthOf(thisMonth);
  const sources: IncomeSource[] = [];
  for (const { pattern, walletName } of recurringOverview(data, currency, today)) {
    if (pattern.type !== 'income') continue;
    const times = pattern.cadence === 'weekly' ? weeklyTimes(pattern.nextDate, month) : 1;
    if (times > 0) sources.push({ merchant: pattern.merchant, walletName, cadence: pattern.cadence, amount: pattern.amount, times });
  }
  sources.sort((a, b) => b.amount * b.times - a.amount * a.times);
  const recurring = sources.reduce((sum, source) => sum + source.amount * source.times, 0);
  if (!Number.isSafeInteger(recurring)) throw new RangeError('Pemasukan melewati batas nominal aman.');

  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const byMonth = new Map<string, number>();
  for (const entry of data.state.entries) {
    if (entry.type !== 'income' || !wallets.has(entry.walletId) || !isValidDate(entry.date)) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const at = entry.date.slice(0, 7);
    if (at < thisMonth) byMonth.set(at, (byMonth.get(at) ?? 0) + entry.amount);
  }
  const used: string[] = [];
  for (let at = previousMonth(thisMonth), seen = 0; at && seen < 12 && used.length < INCOME_MONTHS; at = previousMonth(at), seen++) {
    if ((byMonth.get(at) ?? 0) > 0) used.push(at);
  }
  let recent: IncomeForecast['recent'] = null;
  if (used.length) {
    const total = used.reduce((sum, at) => sum + (byMonth.get(at) ?? 0), 0);
    if (!Number.isSafeInteger(total)) throw new RangeError('Pemasukan melewati batas nominal aman.');
    recent = { average: Math.round(total / used.length), months: used.length, from: used[used.length - 1], to: used[0] };
  }
  const basis = sources.length ? 'recurring' : recent ? 'average' : 'none';
  return { month, sources, recurring, recent, estimate: basis === 'recurring' ? recurring : recent?.average ?? 0, basis };
}
