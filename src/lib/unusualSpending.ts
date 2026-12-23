import { isValidDate, type Currency } from './finance';
import type { SourceDocument } from './sourceModel';

/**
 * MW-224a “Pengeluaran gak biasa”: this month's confirmed expenses that stand far above what the same category
 * usually costs. Only a reading of the ledger for the Ringkasan; nothing is stored, marked or changed.
 */

/** An expense is flagged at this many times the category's middle value. */
export const UNUSUAL_FACTOR = 3;
/** Earlier expenses in the same category needed before anything counts as unusual. */
export const UNUSUAL_MIN_SAMPLES = 5;
/** How far back, in days before the month starts, the category's usual cost is read. */
const UNUSUAL_LOOKBACK_DAYS = 180;

interface UnusualExpense {
  id: string;
  date: string;
  category: string;
  note: string;
  amount: number;
  /** Middle value (median) of the category's earlier expenses, in minor units. */
  typical: number;
  /** Amount divided by `typical`, to one decimal. */
  times: number;
}

export interface UnusualResult {
  /** Every flagged expense, the largest difference first. */
  items: UnusualExpense[];
  /** Number of flagged expenses (the length of `items`). */
  total: number;
  /** MW-301: this month's expenses read so far, flagged or not. */
  checked: number;
  /** MW-301: of those, how many had a category with enough history to compare against. */
  compared: number;
}

const DAY = 86_400_000;
const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / DAY;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Confirmed expenses in wallets of `currency`, dated in `month` (YYYY-MM) up to `today`, far above their category's usual cost. */
export function unusualExpenses(data: SourceDocument, currency: Currency, month: string, today: string): UnusualResult {
  if (!/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) throw new RangeError('Bulan tidak valid.');
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const byCategory = new Map<string, { day: number; amount: number }[]>();
  const candidates: { id: string; date: string; category: string; note: string; amount: number }[] = [];
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense' || !wallets.has(entry.walletId) || !isValidDate(entry.date)) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const category = (entry.category ?? '').trim();
    if (!category) continue;
    const day = dayNumber(entry.date);
    const rows = byCategory.get(category) ?? [];
    rows.push({ day, amount: entry.amount });
    byCategory.set(category, rows);
    if (entry.date.startsWith(`${month}-`) && entry.date <= today) {
      candidates.push({ id: entry.id, date: entry.date, category, note: (entry.note ?? '').trim(), amount: entry.amount });
    }
  }
  // The usual cost is read from before the month starts, so a run of large expenses this month is still compared with
  // the months before it rather than becoming its own yardstick.
  const start = dayNumber(`${month}-01`), typicals = new Map<string, number | null>();
  const typicalOf = (category: string) => {
    if (!typicals.has(category)) {
      const earlier = (byCategory.get(category) ?? []).filter(row => row.day < start && row.day >= start - UNUSUAL_LOOKBACK_DAYS).map(row => row.amount);
      typicals.set(category, earlier.length < UNUSUAL_MIN_SAMPLES ? null : median(earlier));
    }
    return typicals.get(category) ?? null;
  };
  const flagged: UnusualExpense[] = [];
  let compared = 0;
  for (const candidate of candidates) {
    const typical = typicalOf(candidate.category);
    if (typical === null) continue;
    compared += 1;
    if (typical <= 0 || candidate.amount < typical * UNUSUAL_FACTOR) continue;
    flagged.push({ id: candidate.id, date: candidate.date, category: candidate.category, note: candidate.note,
      amount: candidate.amount, typical, times: Math.round(candidate.amount / typical * 10) / 10 });
  }
  flagged.sort((a, b) => b.times - a.times || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return { items: flagged, total: flagged.length, checked: candidates.length, compared };
}
