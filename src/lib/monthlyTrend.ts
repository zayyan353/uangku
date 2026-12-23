import { UNCATEGORIZED } from './categorySettings';
import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import type { SourceDocument } from './sourceModel';
import { deviceDay } from './today';
import { createPostingDateIndex, entryPostings, isExpensePosting } from './transferPostings';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';

export interface MonthlyTrendQuery {
  currency: Currency;
  /** Last day counted; the trend ends with this day's month. Defaults to the device's day. */
  today?: string;
  /** One account or e-wallet instead of all of them in the currency. */
  walletId?: string;
  /** Number of calendar months, 1 to 24. Defaults to 6. */
  months?: number;
  /** MW-324a: transactions left out of the report, as in `buildCashflowReport`. */
  excluded?: ReportExclusions;
}
interface MonthlyTrendMonth {
  /** YYYY-MM */
  month: string;
  /** Last day counted: the month's last day, or `today` in the current month. */
  through: string;
  /** The current month before its last day: its totals cover fewer days than the others. */
  partial: boolean;
  /** Confirmed income; null when the total passes the safe limit. */
  income: number | null;
  /** Confirmed spending including fees; null when the total passes the safe limit. */
  expense: number | null;
  /** Spending per category, largest first. Empty when `expense` is null. */
  categories: Array<[string, number]>;
}
export interface MonthlyTrend {
  currency: Currency;
  /** Oldest month first. */
  months: MonthlyTrendMonth[];
  /** Every category with spending in the window, largest total first. */
  categories: string[];
  /** Income or spending postings without a date; they are in no month. */
  undatedPostings: number;
}

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const safe = (value: bigint): number | null => value > MAX ? null : Number(value);
const byAmount = <T extends number | bigint>(a: [string, T], b: [string, T]): number =>
  a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;

function monthEnd(month: string): string {
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5));
  return `${month}-${new Date(Date.UTC(year, number, 0)).getUTCDate()}`;
}

/**
 * Read-only totals per calendar month for one currency. A month here counts the
 * same postings as the summary's "Pemasukan · Pengeluaran" line and category
 * list for that month (`buildCashflowReport`): accounts and e-wallets only,
 * by posting date, nothing after `today`. Rows that still wait for a check,
 * transfers between wallets and adjustments are neither income nor spending;
 * a transfer's fee is spending under "Biaya transfer".
 */
export function buildMonthlyTrend(data: SourceDocument, query: MonthlyTrendQuery): MonthlyTrend {
  const { currency, walletId } = query, today = query.today ?? deviceDay(), count = query.months ?? 6;
  if (!isCurrencyCode(currency) || typeof today !== 'string' || !isValidDate(today)
    || !Number.isInteger(count) || count < 1 || count > 24) throw new RangeError('Cakupan atau tanggal tren bulanan tidak valid.');
  if (walletId !== undefined && !data.state.wallets.some(w => w.id === walletId && w.kind !== 'cash' && w.currency === currency)) {
    throw new RangeError('Dompet tren harus rekening atau e-wallet dengan mata uang yang dipilih.');
  }
  const wallets = new Set(data.state.wallets.filter(w => w.kind !== 'cash' && w.currency === currency
    && (walletId === undefined || w.id === walletId)).map(w => w.id));

  const year = Number(today.slice(0, 4)), monthIndex = Number(today.slice(5, 7)) - 1;
  const totals = Array.from({ length: count }, (_, i) => {
    const month = new Date(Date.UTC(year, monthIndex - (count - 1 - i), 1)).toISOString().slice(0, 7);
    return { month, income: 0n, expense: 0n, categories: new Map<string, bigint>() };
  });
  const byMonth = new Map(totals.map(total => [total.month, total]));
  const from = `${totals[0].month}-01`;
  const window = new Map<string, bigint>();
  const index = createPostingDateIndex(data.metadata);
  let undatedPostings = 0;

  for (const entry of data.state.entries) {
    if (isExcludedFromReport(query.excluded, entry)) continue;
    for (const posting of entryPostings(entry, index)) {
      if (!wallets.has(posting.walletId)) continue;
      const expense = isExpensePosting(entry, posting);
      if (!expense && !(posting.signedAmount > 0 && posting.role === 'ordinary' && entry.type === 'income')) continue;
      if (posting.date === null) { undatedPostings++; continue; }
      if (posting.date < from || posting.date > today) continue;
      const total = byMonth.get(posting.date.slice(0, 7));
      if (!total) throw new RangeError('Tanggal posting tren tidak valid.');
      if (!Number.isSafeInteger(posting.signedAmount)) throw new RangeError('Nominal tren bulanan harus berupa safe integer.');
      const amount = BigInt(Math.abs(posting.signedAmount));
      if (!expense) { total.income += amount; continue; }
      const category = posting.role === 'fee' ? 'Biaya transfer' : entry.category.trim() || UNCATEGORIZED;
      total.expense += amount;
      total.categories.set(category, (total.categories.get(category) ?? 0n) + amount);
      window.set(category, (window.get(category) ?? 0n) + amount);
    }
  }

  return {
    currency,
    months: totals.map(total => {
      const end = monthEnd(total.month), expense = safe(total.expense);
      return {
        month: total.month, through: end < today ? end : today, partial: today < end,
        income: safe(total.income), expense,
        categories: expense === null ? []
          : [...total.categories].map(([name, amount]): [string, number] => [name, Number(amount)]).sort(byAmount),
      };
    }),
    categories: [...window].sort(byAmount).map(([name]) => name),
    undatedPostings,
  };
}

/** MW-201b: income minus spending per month, for the line under the trend chart. */
export interface TrendDifference {
  /** One value per month, oldest first. */
  values: number[];
  /** The largest distance from zero, so the line can be drawn against it. */
  largest: number;
}

/**
 * The difference line needs at least two months, every month counted, and something other than zero to show.
 * Returns null otherwise, and the chart then draws no line.
 */
export function trendDifference(months: MonthlyTrend['months']): TrendDifference | null {
  if (months.length < 2) return null;
  const values: number[] = [];
  for (const month of months) {
    if (month.income === null || month.expense === null) return null;
    values.push(month.income - month.expense);
  }
  const largest = Math.max(...values.map(Math.abs));
  return largest > 0 ? { values, largest } : null;
}
