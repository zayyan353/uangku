import { describe, expect, it } from 'vitest';
import type { MonthlyTrend } from './monthlyTrend';
import { savingsRates } from './savingsRate';

const month = (name: string, income: number | null, expense: number | null, partial = false) =>
  ({ month: name, through: `${name}-28`, partial, income, expense, categories: [] });
const trend = (months: MonthlyTrend['months']): MonthlyTrend => ({ currency: 'IDR', months, categories: [], undatedPostings: 0 });

describe('savingsRates', () => {
  it('gives each month its share kept and a weighted average of finished months', () => {
    const rates = savingsRates(trend([
      month('2026-09', 1_000_000, 800_000),
      month('2026-10', 3_000_000, 1_500_000),
      month('2026-11', 1_000_000, 1_200_000),
      month('2026-12', 2_000_000, 100_000, true),
    ]));
    expect(rates.months.map(row => [row.month, row.saved, row.rate])).toEqual([
      ['2026-09', 200_000, 20], ['2026-10', 1_500_000, 50], ['2026-11', -200_000, -20], ['2026-12', 1_900_000, 95]]);
    // (200.000 + 1.500.000 − 200.000) / 5.000.000, without the month still running.
    expect(rates).toMatchObject({ average: 30, averageMonths: 3 });
  });

  it('leaves out months without income or with an unknown total', () => {
    const rates = savingsRates(trend([month('2026-10', 0, 50_000), month('2026-11', null, 10), month('2026-12', 0, 0, true)]));
    expect(rates.months.map(row => row.rate)).toEqual([null, null, null]);
    expect(rates.months[1].saved).toBeNull();
    expect(rates).toMatchObject({ average: null, averageMonths: 0 });
  });
});
