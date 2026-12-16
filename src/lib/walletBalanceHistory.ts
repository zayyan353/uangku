import { walletBalanceAt, type State } from './finance';
import { addMonths } from './debts';
import type { PostingContext } from './transferPostings';

/** MW-218a: how far back the wallet balance chart reaches, in months. */
export const BALANCE_RANGES = [3, 6, 12] as const;
export type BalanceRange = typeof BALANCE_RANGES[number];

export interface BalancePoint {
  date: string;
  /** Null when the balance on that day cannot be worked out, for example before an approved starting balance. */
  balance: number | null;
}

function monthEnd(month: string): string {
  const day = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** The balance at the end of each of the previous `months - 1` months, then today. */
export function walletBalancePoints(state: State, walletId: string, today: string, months: BalanceRange, context?: PostingContext): BalancePoint[] {
  const current = today.slice(0, 7);
  const dates = Array.from({ length: months - 1 }, (_, index) => monthEnd(addMonths(current, index - (months - 1))));
  dates.push(today);
  return dates.map(date => {
    try { return { date, balance: walletBalanceAt(state, walletId, date, context) }; }
    catch { return { date, balance: null }; }
  });
}

export interface BalanceSummary {
  first: BalancePoint & { balance: number };
  last: BalancePoint & { balance: number };
  change: number;
  low: BalancePoint & { balance: number };
  high: BalancePoint & { balance: number };
  missing: number;
}

/** First and last known balance, the change between them and the lowest and highest point. Null without two known points. */
export function summarizeBalances(points: readonly BalancePoint[]): BalanceSummary | null {
  const known = points.filter((point): point is BalancePoint & { balance: number } => point.balance !== null);
  if (known.length < 2) return null;
  const first = known[0], last = known[known.length - 1];
  const low = known.reduce((best, point) => point.balance < best.balance ? point : best);
  const high = known.reduce((best, point) => point.balance > best.balance ? point : best);
  return { first, last, change: last.balance - first.balance, low, high, missing: points.length - known.length };
}
