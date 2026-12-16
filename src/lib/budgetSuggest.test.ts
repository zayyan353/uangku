import { describe, expect, it } from 'vitest';
import { applySuggestedBudgets, roundLimit, suggestBudgets } from './budgetSuggest';
import { UNCATEGORIZED } from './categorySettings';

describe('MW-193a: suggested budgets', () => {
  it('rounds up to three significant whole units', () => {
    expect(roundLimit(123_456_700, 'IDR')).toBe(124_000_000);
    expect(roundLimit(4_530_000, 'IDR')).toBe(4_530_000);
    expect(roundLimit(78_345, 'TRY')).toBe(78_400);
    expect(roundLimit(1, 'TRY')).toBe(100);
    expect(() => roundLimit(0, 'TRY')).toThrow(RangeError);
  });

  it('averages over the months given, a missing month counting as zero', () => {
    const months: Array<Array<[string, number]>> = [
      [['Makan', 30_000], ['Transport', 9_000], [UNCATEGORIZED, 5_000]],
      [['Makan', 60_000]],
      [['Makan', 90_000], ['Hiburan', 0]],
    ];
    expect(suggestBudgets(months, 'TRY')).toEqual({ Makan: 60_000, Transport: 3_000 });
    expect(suggestBudgets([months[2]], 'TRY')).toEqual({ Makan: 90_000 });
    expect(suggestBudgets([], 'TRY')).toEqual({});
  });

  it('writes the suggestions over that currency only', () => {
    const budgets = { TRY: { Makan: 1, Sewa: 500_000 }, USD: { Makan: 100 } };
    expect(applySuggestedBudgets(budgets, 'TRY', { Makan: 60_000 })).toEqual({ TRY: { Makan: 60_000, Sewa: 500_000 }, USD: { Makan: 100 } });
    expect(applySuggestedBudgets({}, 'IDR', { Makan: 100 })).toEqual({ IDR: { Makan: 100 } });
  });
});
