import { describe, expect, it } from 'vitest';
import { BUDGET_ROLLOVER_LIMIT, parseStoredBudgetRollover, rollBudgetLimits, serializeBudgetRollover, setBudgetRollover, validateBudgetRollover } from './budgetRollover';

describe('MW-192a: budget rollover setting', () => {
  it('keeps a sorted list of currencies and removes the key when empty', () => {
    expect(validateBudgetRollover(['TRY', 'IDR'])).toEqual(['IDR', 'TRY']);
    expect(serializeBudgetRollover(['TRY', 'IDR'])).toBe('["IDR","TRY"]');
    expect(serializeBudgetRollover([])).toBeNull();
    expect(parseStoredBudgetRollover(null)).toEqual([]);
    expect(parseStoredBudgetRollover('["IDR"]')).toEqual(['IDR']);
    expect(setBudgetRollover(['IDR'], 'TRY', true)).toEqual(['IDR', 'TRY']);
    expect(setBudgetRollover(['IDR', 'TRY'], 'IDR', false)).toEqual(['TRY']);
    expect(setBudgetRollover(['IDR'], 'IDR', true)).toEqual(['IDR']);
  });

  it('refuses anything else instead of dropping it', () => {
    for (const bad of [{}, 'IDR', ['XXX'], ['IDR', 'IDR'], [1]]) expect(() => validateBudgetRollover(bad), JSON.stringify(bad)).toThrow();
    expect(() => parseStoredBudgetRollover('[bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredBudgetRollover(' '.repeat(BUDGET_ROLLOVER_LIMIT + 1))).toThrow(/4 KiB/);
  });
});

describe('MW-192a: rolled limits', () => {
  it('adds last month’s leftover and takes off its overspend, one month only', () => {
    const rolled = rollBudgetLimits({ Makan: 100_000, Transport: 50_000, Hiburan: 20_000 }, [['Makan', 70_000], ['Transport', 65_000], ['Lain', 9_000]]);
    expect(rolled.carry).toEqual({ Makan: 30_000, Transport: -15_000, Hiburan: 20_000 });
    expect(rolled.limits).toEqual({ Makan: 130_000, Transport: 35_000, Hiburan: 40_000 });
  });

  it('never lets a limit fall to zero or below', () => {
    const rolled = rollBudgetLimits({ Makan: 100_000 }, [['Makan', 250_000]]);
    expect(rolled.carry.Makan).toBe(-150_000);
    expect(rolled.limits.Makan).toBe(1);
  });

  it('refuses numbers it cannot compare safely', () => {
    expect(() => rollBudgetLimits({ Makan: 0 }, [])).toThrow(RangeError);
    expect(() => rollBudgetLimits({ Makan: 1 }, [['Makan', -1]])).toThrow(RangeError);
  });
});
