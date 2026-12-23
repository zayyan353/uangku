import { describe, expect, it } from 'vitest';
import { monthlyRecaps } from './monthlyRecap';
import type { MonthlyTrend } from './monthlyTrend';

const month = (id: string, income: number | null, expense: number | null, categories: Array<[string, number]>, partial = false) =>
  ({ month: id, through: `${id}-28`, partial, income, expense, categories });

describe('MW-349a monthly recap', () => {
  const trend: MonthlyTrend = { currency: 'TRY', categories: [], undatedPostings: 0, months: [
    month('2026-10', 5_000_00, 3_000_00, [['Makan & minum', 1_500_00], ['Transport', 1_000_00], ['Belanja', 500_00]]),
    month('2026-11', 5_500_00, 3_600_00, [['Makan & minum', 1_200_00], ['Transport', 1_100_00], ['Hiburan', 800_00], ['Belanja', 500_00]]),
    month('2026-12', 2_000_00, 900_00, [['Makan & minum', 900_00]], true),
  ] };

  it('compares each finished month with the one before, newest first, and leaves the running month out', () => {
    const [november, ...rest] = monthlyRecaps(trend);
    expect(rest).toEqual([]);
    expect(november).toMatchObject({ month: '2026-11', previousMonth: '2026-10', income: 5_500_00, expense: 3_600_00, previousIncome: 5_000_00, previousExpense: 3_000_00 });
    expect(november.categories).toEqual([
      { name: 'Makan & minum', amount: 1_200_00, share: 1 / 3, previous: 1_500_00 },
      { name: 'Transport', amount: 1_100_00, share: 1_100_00 / 3_600_00, previous: 1_000_00 },
      { name: 'Hiburan', amount: 800_00, share: 800_00 / 3_600_00, previous: 0 },
    ]);
    expect(november.rise).toEqual({ name: 'Hiburan', amount: 800_00, previous: 0 });
    expect(november.fall).toEqual({ name: 'Makan & minum', amount: 1_200_00, previous: 1_500_00 });
  });

  it('names a category that disappeared as the biggest fall', () => {
    const [recap] = monthlyRecaps({ ...trend, months: [month('2026-09', 0, 400_00, [['Belanja', 400_00]]), month('2026-10', 0, 100_00, [['Transport', 100_00]])] });
    expect(recap.fall).toEqual({ name: 'Belanja', amount: 0, previous: 400_00 });
    expect(recap.rise).toEqual({ name: 'Transport', amount: 100_00, previous: 0 });
  });

  it('gives no rise or fall when nothing changed, and no shares in an empty month', () => {
    const same = monthlyRecaps({ ...trend, months: [month('2026-09', 100, 50, [['Belanja', 50]]), month('2026-10', 100, 50, [['Belanja', 50]])] });
    expect(same[0]).toMatchObject({ rise: null, fall: null });
    const empty = monthlyRecaps({ ...trend, months: [month('2026-09', 0, 0, []), month('2026-10', 0, 0, [])] });
    expect(empty[0]).toMatchObject({ expense: 0, categories: [], rise: null, fall: null });
  });

  it('skips a month whose totals, or the month before it, passed the safe limit', () => {
    const recaps = monthlyRecaps({ ...trend, months: [month('2026-08', 1, 1, []), month('2026-09', null, null, []), month('2026-10', 1, 1, []), month('2026-11', 2, 2, [])] });
    expect(recaps.map(recap => recap.month)).toEqual(['2026-11']);
  });
});
