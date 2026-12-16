import { describe, expect, it } from 'vitest';
import { spendingPace } from './spendingPace';

describe('MW-186a spending pace', () => {
  const days: Array<[string, number]> = [['2026-11-30', 999], ['2026-12-01', 10_000], ['2026-12-03', 5_000], ['2026-12-10', 20_000], ['2026-12-20', 1_000]];

  it('adds up the month through today against an even pace', () => {
    const pace = spendingPace(days, '2026-12', '2026-12-10', 310_000)!;
    expect(pace).toMatchObject({ days: 31, through: 10, limit: 310_000, spent: 35_000, ideal: 100_000, difference: -65_000, status: 'behind' });
    expect(pace.cumulative).toEqual([10_000, 10_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 35_000]);
  });

  it('says ahead or on pace with a margin of 5% of the limit', () => {
    expect(spendingPace(days, '2026-12', '2026-12-03', 120_000)!.status).toBe('on'); // 15.000 against 11.613
    expect(spendingPace(days, '2026-12', '2026-12-03', 50_000)!).toMatchObject({ ideal: 4_839, status: 'ahead' });
    expect(spendingPace([], '2026-12', '2026-12-01', 100_000)!.status).toBe('on');
  });

  it('covers the whole of a past month and nothing of a future one', () => {
    const pace = spendingPace(days, '2026-11', '2026-12-10', 30_000)!;
    expect(pace).toMatchObject({ days: 30, through: 30, spent: 999, ideal: 30_000, status: 'behind' });
    expect(pace.cumulative).toHaveLength(30);
    expect(spendingPace(days, '2027-01', '2026-12-10', 30_000)).toBeNull();
    expect(spendingPace([], '2028-02', '2028-02-29', 29)!).toMatchObject({ days: 29, through: 29, ideal: 29 });
  });

  it('refuses numbers it cannot compare', () => {
    expect(() => spendingPace(days, '2026-12', '2026-12-10', 0)).toThrow(RangeError);
    expect(() => spendingPace([['2026-12-01', -1]], '2026-12', '2026-12-10', 10)).toThrow(RangeError);
    expect(() => spendingPace(days, '2026-13', '2026-12-10', 10)).toThrow(RangeError);
  });
});
