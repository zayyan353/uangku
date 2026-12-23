import { describe, expect, it } from 'vitest';
import { dailyCost, dailyCostChange } from './dailyCost';
import type { SourceDocument } from './sourceModel';

// Sample data only.
type Row = [date: string, amount: number, wallet?: string, type?: string];
const doc = (rows: Row[]) => ({
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
    ],
    entries: rows.map(([date, amount, walletId = 'bank', type = 'expense'], index) => ({ id: `e${index}`, date, type, walletId, amount, category: 'Makan', note: '' })),
  },
}) as unknown as SourceDocument;

describe('MW-225a: dailyCost', () => {
  it('divides this month up to today by the days so far', () => {
    const cost = dailyCost(doc([['2026-12-02', 100_000], ['2026-12-10', 60_000], ['2026-12-20', 999_000]]), 'IDR', '2026-12-16');
    expect(cost).toMatchObject({ spent: 160_000, days: 16, perDay: 10_000, recent: null });
    expect(dailyCostChange(cost)).toBeNull();
  });

  it('averages the last three full months that had spending', () => {
    const cost = dailyCost(doc([
      ['2026-07-05', 1_000_000], // a fourth month back, left out
      ['2026-09-10', 300_000], ['2026-10-10', 310_000], ['2026-11-10', 300_000],
      ['2026-12-01', 160_000],
    ]), 'IDR', '2026-12-16');
    expect(cost.recent).toEqual({ spent: 910_000, days: 91, perDay: 10_000, from: '2026-09', to: '2026-11', months: ['2026-09', '2026-10', '2026-11'] });
    expect(dailyCostChange(cost)).toBe(0);
  });

  it('skips empty months and stops a year back', () => {
    const cost = dailyCost(doc([['2026-08-10', 310_000], ['2025-11-30', 900_000], ['2026-12-01', 40_000]]), 'IDR', '2026-12-04');
    expect(cost.recent).toEqual({ spent: 310_000, days: 31, perDay: 10_000, from: '2026-08', to: '2026-08', months: ['2026-08'] });
    expect(dailyCostChange(cost)).toBe(0);
    expect(dailyCostChange(dailyCost(doc([['2026-11-10', 300_000], ['2026-12-01', 60_000]]), 'IDR', '2026-12-04'))).toBe(50);
  });

  it('reads only confirmed expenses in wallets of the currency', () => {
    const cost = dailyCost(doc([['2026-12-01', 10_000, 'usd'], ['2026-12-01', 10_000, 'bank', 'income'], ['2026-12-01', 10_000, 'bank', 'unreviewed']]), 'IDR', '2026-12-01');
    expect(cost).toMatchObject({ spent: 0, perDay: 0, recent: null });
  });

  it('MW-302: rounds the per-day cost to whole rupiah and lists the months it averaged', () => {
    const cost = dailyCost(doc([['2026-09-05', 100_000_00], ['2026-11-05', 50_000_00], ['2026-12-01', 100_000_00]]), 'IDR', '2026-12-03');
    expect(cost.perDay).toBe(3_333_300);
    expect(cost.perDay % 100).toBe(0);
    expect(cost.recent).toMatchObject({ perDay: 250_000, from: '2026-09', to: '2026-11', months: ['2026-09', '2026-11'] });
  });

  it('refuses a day that is not a date', () => {
    expect(() => dailyCost(doc([]), 'IDR', 'kemarin')).toThrow(RangeError);
  });
});
