import { currentCurrencyBalances, isValidDate, type Currency } from './finance';
import { buildMonthlyTrend } from './monthlyTrend';
import type { ReportExclusions } from './reportExclusions';
import type { SourceDocument } from './sourceModel';
import type { PostingContext } from './transferPostings';

/** How many finished months feed the average. */
export const PROJECTION_MONTHS = 6;

export interface YearEndProjection {
  /** 31 December of the target year. */
  target: string;
  /** Actual balance of the currency's bank and e-wallet accounts on `today`; `null` when it cannot be determined. */
  balance: number | null;
  /** Finished months read, oldest first; months before the first one with any income or spending are left out. */
  months: string[];
  /** Mean of income minus spending over `months`, rounded to whole minor units; `null` without a finished month. */
  averageNet: number | null;
  /** Months from `today` to `target`: the rest of this month as a fraction, plus every month after it. */
  monthsLeft: number;
  /** `balance + averageNet * monthsLeft`, rounded; `null` when either part is unknown or not representable. */
  projected: number | null;
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * MW-212a: read-only straight-line estimate of the balance on 31 December of this year or the next, from the
 * actual balance on `today` and the average of the last finished months. It is a rule of thumb: big one-off
 * payments, a raise or a new installment change it, and nothing is recorded.
 */
export function yearEndProjection(data: SourceDocument, currency: Currency, today: string, yearsAhead: 0 | 1, context?: PostingContext,
  excluded?: ReportExclusions): YearEndProjection {
  if (typeof today !== 'string' || !isValidDate(today)) throw new RangeError('Tanggal acuan proyeksi tidak valid.');
  const year = Number(today.slice(0, 4)) + yearsAhead, month = Number(today.slice(5, 7)), day = Number(today.slice(8, 10));
  const target = `${year}-12-31`;
  const inMonth = daysIn(Number(today.slice(0, 4)), month);
  const monthsLeft = (inMonth - day) / inMonth + (12 - month) + 12 * yearsAhead;
  const hasAccount = data.state.wallets.some(wallet => wallet.currency === currency && wallet.kind !== 'cash');
  const balance = hasAccount ? currentCurrencyBalances(data.state, today, context).get(currency) ?? null : 0;

  const trend = buildMonthlyTrend(data, { currency, today, months: PROJECTION_MONTHS + 1, excluded });
  const finished = trend.months.filter(row => !row.partial && row.month < today.slice(0, 7));
  const first = finished.findIndex(row => row.income !== 0 || row.expense !== 0);
  const used = first < 0 ? [] : finished.slice(first).slice(-PROJECTION_MONTHS);
  const unknown = used.some(row => row.income === null || row.expense === null);
  const averageNet = used.length && !unknown
    ? Math.round(used.reduce((sum, row) => sum + (row.income ?? 0) - (row.expense ?? 0), 0) / used.length)
    : null;
  const raw = balance === null || averageNet === null ? null : Math.round(balance + averageNet * monthsLeft);
  return { target, balance, months: used.map(row => row.month), averageNet, monthsLeft,
    projected: raw !== null && Number.isSafeInteger(raw) ? raw : null };
}
