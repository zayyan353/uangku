import { isValidDate } from './finance';

/**
 * MW-186a: how this month's confirmed spending moves against an even pace to the overall monthly
 * limit. The ideal line runs from nothing on the first day to the whole limit on the last; the
 * actual line adds up what was spent each day, through today (or the whole month once it is past).
 */
export interface SpendingPace {
  /** First and last date the pace covers: the calendar month, or a pay period (MW-189b). */
  start: string;
  end: string;
  /** Days from start to end. */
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
  return spendingPaceBetween(expenseByDay, `${month}-01`, `${month}-${String(daysIn(month)).padStart(2, '0')}`, today, limit);
}

/**
 * MW-189b: the same pace for any run of days from `start` to `end`, such as a pay period. Day numbers in
 * the result count from `start`, so 1 is the first day of the period. Null before `start`.
 */
export function spendingPaceBetween(expenseByDay: ReadonlyArray<readonly [string, number]>, start: string, end: string, today: string, limit: number): SpendingPace | null {
  if (!isValidDate(start) || !isValidDate(end) || end < start || !isValidDate(today)) throw new RangeError('Bulan atau tanggal laju belanja tidak valid.');
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError('Batas laju belanja harus nominal positif.');
  if (today < start) return null;
  const dayIndex = (date: string) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000);
  const days = dayIndex(end) + 1;
  const through = today > end ? days : dayIndex(today) + 1;
  const perDay = new Array<number>(days).fill(0);
  for (const [day, amount] of expenseByDay) {
    if (day < start || day > end) continue;
    if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Pengeluaran laju belanja tidak valid.');
    perDay[dayIndex(day)] += amount;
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
  return { start, end, days, through, cumulative, limit, spent, ideal, difference, status };
}
