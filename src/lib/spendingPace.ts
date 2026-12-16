import { isValidDate } from './finance';

/**
 * MW-186a: how this month's confirmed spending moves against an even pace to the overall monthly
 * limit. The ideal line runs from nothing on the first day to the whole limit on the last; the
 * actual line adds up what was spent each day, through today (or the whole month once it is past).
 */
export interface SpendingPace {
  /** Days in the month. */
  days: number;
  /** Days the actual line covers: today's day of the month, or all days for a past month. */
  through: number;
  /** Spending added up by the end of each day 1..through. */
  cumulative: number[];
  limit: number;
  spent: number;
  /** The even pace's amount by the end of `through`. */
  ideal: number;
  /** spent - ideal: above zero means spending faster than the pace. */
  difference: number;
  /** Ahead: spending more than 5% of the limit faster than the pace. Behind: more than 5% slower. */
  status: 'ahead' | 'on' | 'behind';
}

function daysIn(month: string): number {
  const end = new Date(`${month}-01T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return end.getUTCDate();
}

/**
 * The pace for `month`, or null for a month that has not started. `expenseByDay` is the month's confirmed
 * spending by date (other dates are ignored). Throws when the numbers cannot be compared safely.
 */
export function spendingPace(expenseByDay: ReadonlyArray<readonly [string, number]>, month: string, today: string, limit: number): SpendingPace | null {
  if (!/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`) || !isValidDate(today)) throw new RangeError('Bulan atau tanggal laju belanja tidak valid.');
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError('Batas laju belanja harus nominal positif.');
  const current = today.slice(0, 7);
  if (month > current) return null;
  const days = daysIn(month);
  const through = month < current ? days : Number(today.slice(8, 10));
  const perDay = new Array<number>(days).fill(0);
  for (const [day, amount] of expenseByDay) {
    if (day.slice(0, 7) !== month) continue;
    if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Pengeluaran laju belanja tidak valid.');
    perDay[Number(day.slice(8, 10)) - 1] += amount;
  }
  const cumulative: number[] = [];
  let spent = 0;
  for (let index = 0; index < through; index++) {
    spent += perDay[index];
    if (!Number.isSafeInteger(spent)) throw new RangeError('Pengeluaran laju belanja terlalu besar.');
    cumulative.push(spent);
  }
  const ideal = Math.round(limit * through / days);
  const difference = spent - ideal;
  const margin = limit / 20;
  const status = difference > margin ? 'ahead' : difference < -margin ? 'behind' : 'on';
  return { days, through, cumulative, limit, spent, ideal, difference, status };
}
