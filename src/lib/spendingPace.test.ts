import { describe, expect, it } from 'vitest';
import { spendingPace, spendingPaceBetween } from './spendingPace';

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

describe('MW-189b pace over a pay period', () => {
  it('counts days from payday, across the month boundary', () => {
    const days: Array<[string, number]> = [['2026-11-24', 9_000], ['2026-11-26', 6_000], ['2026-12-10', 1_000]];
    const pace = spendingPaceBetween(days, '2026-11-25', '2026-12-24', '2026-12-15', 10_000)!;
    expect(pace).toMatchObject({ start: '2026-11-25', end: '2026-12-24', days: 30, through: 21, spent: 7_000, ideal: 7_000, status: 'on' });
    expect(pace.cumulative[1]).toBe(6_000);
    expect(spendingPaceBetween(days, '2026-12-25', '2027-01-24', '2026-12-15', 10_000)).toBeNull();
    expect(spendingPaceBetween(days, '2026-10-25', '2026-11-24', '2026-12-15', 10_000)).toMatchObject({ days: 31, through: 31, spent: 9_000 });
  });

  it('gives a calendar month the same answer as before', () => {
    expect(spendingPaceBetween([['2026-12-02', 50]], '2026-12-01', '2026-12-31', '2026-12-10', 310)).toEqual(spendingPace([['2026-12-02', 50]], '2026-12', '2026-12-10', 310));
    expect(() => spendingPaceBetween([], '2026-12-24', '2026-11-25', '2026-12-10', 10)).toThrow(RangeError);
  });
});
