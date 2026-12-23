import type { Currency } from './finance';
import { buildMonthlyTrend } from './monthlyTrend';
import type { ReportExclusions } from './reportExclusions';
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
export function financialIndependenceTarget(data: SourceDocument, currency: Currency, today = deviceDay(),
  excluded?: ReportExclusions): FinancialIndependenceTarget {
  // MW-324b: one-off rows left out of reports do not set the usual monthly spending.
  const trend = buildMonthlyTrend(data, { currency, today, months: FI_WINDOW_MONTHS + 1, excluded });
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

interface FiContribution {
  month: string;
  income: number;
  /** Spending without the investment category. */
  living: number;
  /** Spending under the category "Investasi"; it is part of what was put aside. */
  invested: number;
  /** income − living: what the month put toward independence; negative when spending was larger. */
  saved: number;
  /** saved as basis points of the target (100 = 1%); null without a target. */
  shareBp: number | null;
}

/**
 * MW-230a: what each counted full month put toward the target above. A month's contribution is its confirmed income
 * minus its living spending, so money moved into "Investasi" counts as put aside. Same months, wallets and rows as the
 * target. Read-only.
 */
export function fiContributions(data: SourceDocument, currency: Currency, today = deviceDay(), excluded?: ReportExclusions) {
  // The target leaves excluded rows out; what was put aside each month is the real money, so it counts them.
  const { months, target } = financialIndependenceTarget(data, currency, today, excluded);
  const trend = buildMonthlyTrend(data, { currency, today, months: FI_WINDOW_MONTHS + 1 });
  const byMonth = new Map(trend.months.map(month => [month.month, month]));
  let total = 0n;
  const rows: FiContribution[] = months.map(key => {
    const month = byMonth.get(key)!;
    if (month.income === null || month.expense === null) throw new RangeError('Total bulanan melewati batas aman.');
    const invested = month.categories.reduce((sum, [name, amount]) => isInvestment(name) ? sum + BigInt(amount) : sum, 0n);
    const living = BigInt(month.expense) - invested;
    const saved = BigInt(month.income) - living;
    total += saved;
    const shareBp = target ? Number(saved * 10_000n / BigInt(target)) : null;
    return { month: key, income: month.income, living: Number(living), invested: Number(invested), saved: Number(saved), shareBp };
  });
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < -BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Total kontribusi melewati batas aman.');
  const count = BigInt(rows.length);
  // Mean rounded half away from zero, like a hand-written average.
  const average = rows.length ? Number((total * 2n + (total < 0n ? -count : count)) / (2n * count)) : null;
  return { rows, total: Number(total), average, target };
}
