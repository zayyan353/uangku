import type { MonthlyTrend } from './monthlyTrend';

/** How many finished months the monthly recap offers, newest first. */
export const RECAP_MONTHS = 12;
/** Categories listed as the month's biggest spending. */
const TOP = 3;

interface RecapCategory {
  name: string;
  amount: number;
  /** Part of the month's spending, 0 to 1. */
  share: number;
  /** The same category in the month before; 0 when it had none. */
  previous: number;
}
export interface RecapChange { name: string; amount: number; previous: number }
export interface MonthRecap {
  /** YYYY-MM */
  month: string;
  previousMonth: string;
  income: number;
  expense: number;
  previousIncome: number;
  previousExpense: number;
  /** The largest spending categories, largest first. */
  categories: RecapCategory[];
  /** The category that grew most against the month before, when one grew. */
  rise: RecapChange | null;
  /** The category that shrank most against the month before, when one shrank. */
  fall: RecapChange | null;
}

/**
 * MW-349a (idea 119): one recap per finished month, from the same monthly totals as the trend panel
 * (confirmed income and spending, accounts and e-wallets, transfers between wallets left out). Each month is
 * compared with the month before it. The current month is left out while it runs, and so is a month whose totals
 * passed the safe limit. Newest first. Only a reading: nothing is stored.
 */
export function monthlyRecaps(trend: MonthlyTrend): MonthRecap[] {
  const recaps: MonthRecap[] = [];
  for (let index = 1; index < trend.months.length; index++) {
    const month = trend.months[index], before = trend.months[index - 1];
    if (month.partial || month.income === null || month.expense === null || before.income === null || before.expense === null) continue;
    const previous = new Map(before.categories);
    const current = new Map(month.categories);
    const changes = [...new Set([...current.keys(), ...previous.keys()])]
      .map(name => ({ name, amount: current.get(name) ?? 0, previous: previous.get(name) ?? 0 }))
      .filter(change => change.amount !== change.previous);
    const delta = (change: RecapChange) => change.amount - change.previous;
    const pick = (better: (a: RecapChange, b: RecapChange) => boolean) =>
      changes.reduce<RecapChange | null>((best, change) => !best || better(change, best) ? change : best, null);
    const rise = pick((a, b) => delta(a) > delta(b) || (delta(a) === delta(b) && a.name < b.name));
    const fall = pick((a, b) => delta(a) < delta(b) || (delta(a) === delta(b) && a.name < b.name));
    const expense = month.expense;
    recaps.push({
      month: month.month, previousMonth: before.month,
      income: month.income, expense, previousIncome: before.income, previousExpense: before.expense,
      categories: month.categories.slice(0, TOP).map(([name, amount]) => ({ name, amount, share: expense ? amount / expense : 0, previous: previous.get(name) ?? 0 })),
      rise: rise && delta(rise) > 0 ? rise : null,
      fall: fall && delta(fall) < 0 ? fall : null,
    });
  }
  return recaps.reverse();
}
