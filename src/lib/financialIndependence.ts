import type { Currency } from './finance';
import { buildMonthlyTrend } from './monthlyTrend';
import type { SourceDocument } from './sourceModel';
import { deviceDay } from './today';

/** Full months looked at, and the fewest that must hold records before a target is shown. */
const FI_WINDOW_MONTHS = 12;
export const FI_MIN_MONTHS = 3;
/** Safe withdrawal rate of 4%: a year's spending × 25. */
const YEARS_OF_SPENDING = 25n;

export interface FinancialIndependenceTarget {
  /** Full calendar months counted, oldest first (YYYY-MM). Empty when nothing was recorded. */
  months: string[];
  /** Median confirmed monthly spending without the investment category; null with too few months. */
  monthlyMedian: number | null;
  /** monthlyMedian × 12 ÷ 4%; null with too few months. */
  target: number | null;
}

const isInvestment = (category: string) => category.trim().toLocaleLowerCase('id-ID') === 'investasi';

/**
 * A rough financial-independence number for one currency: the median confirmed
 * monthly spending of the last twelve full months × 12 ÷ 4%. The months are the
 * same as the summary's "Pengeluaran" line (accounts and e-wallets, confirmed
 * rows, transfer fees included). Spending under the category "Investasi" (for
 * example a fund purchase) is saving, not living cost, and is left out. Months
 * before the first one with any confirmed income or spending are not counted,
 * so a ledger started recently is not pulled down by empty months; the current
 * month is never counted because it is not over. Read-only.
 */
export function financialIndependenceTarget(data: SourceDocument, currency: Currency, today = deviceDay()): FinancialIndependenceTarget {
  const trend = buildMonthlyTrend(data, { currency, today, months: FI_WINDOW_MONTHS + 1 });
  const full = trend.months.slice(0, FI_WINDOW_MONTHS);
  const first = full.findIndex(month => month.income !== 0 || month.expense !== 0);
  const counted = first < 0 ? [] : full.slice(first);
  const spending = counted.map(month => {
    if (month.expense === null) throw new RangeError('Total pengeluaran bulanan melewati batas aman.');
    const invested = month.categories.reduce((sum, [name, amount]) => isInvestment(name) ? sum + BigInt(amount) : sum, 0n);
    return BigInt(month.expense) - invested;
  });
  const months = counted.map(month => month.month);
  if (spending.length < FI_MIN_MONTHS) return { months, monthlyMedian: null, target: null };
  spending.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const middle = spending.length >> 1;
  // Even count: the mean of the two middle months, half a unit rounded up.
  const median = spending.length % 2 ? spending[middle] : (spending[middle - 1] + spending[middle] + 1n) / 2n;
  const target = median * 12n * YEARS_OF_SPENDING;
  if (target > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Angka target melewati batas aman.');
  return { months, monthlyMedian: Number(median), target: Number(target) };
}
