import type { MonthlyTrend } from './monthlyTrend';

/** MW-219a: how many months the savings rate card looks back. */
export const SAVINGS_RATE_RANGES = [6, 12] as const;
export type SavingsRateRange = typeof SAVINGS_RATE_RANGES[number];

export interface SavingsRateMonth {
  month: string;
  partial: boolean;
  income: number | null;
  expense: number | null;
  /** Income minus spending; null when either total is unknown. */
  saved: number | null;
  /** Whole percent of income kept; null without income or with an unknown total. Negative when spending passed income. */
  rate: number | null;
}

export interface SavingsRates {
  months: SavingsRateMonth[];
  /** Total kept over total income in the finished months with income; null when there are none. */
  average: number | null;
  /** How many finished months went into the average. */
  averageMonths: number;
}

function percent(saved: number, income: number): number {
  return Math.round(saved / income * 100);
}

/** The share of each month's confirmed income that was not spent, from the same totals as the monthly trend. */
export function savingsRates(trend: MonthlyTrend): SavingsRates {
  let income = 0, saved = 0, averageMonths = 0;
  const months = trend.months.map(month => {
    const known = month.income !== null && month.expense !== null;
    const kept = known ? month.income! - month.expense! : null;
    const rate = kept !== null && month.income! > 0 ? percent(kept, month.income!) : null;
    if (!month.partial && rate !== null) { income += month.income!; saved += kept!; averageMonths += 1; }
    return { month: month.month, partial: month.partial, income: month.income, expense: month.expense, saved: kept, rate };
  });
  return { months, average: averageMonths ? percent(saved, income) : null, averageMonths };
}
