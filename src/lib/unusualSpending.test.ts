import { describe, expect, it } from 'vitest';
import type { SourceDocument } from './sourceModel';
import { unusualExpenses } from './unusualSpending';

// Sample data only.
type Row = [id: string, date: string, amount: number, category?: string, wallet?: string, type?: string];
const doc = (rows: Row[]) => ({
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
    ],
    entries: rows.map(([id, date, amount, category = 'Makan', walletId = 'bank', type = 'expense']) =>
      ({ id, date, type, walletId, amount, category, note: id === 'big' ? ' Restoran contoh ' : '' })),
  },
}) as unknown as SourceDocument;
const usual: Row[] = [['u1', '2026-10-01', 50_000], ['u2', '2026-10-15', 40_000], ['u3', '2026-11-01', 60_000], ['u4', '2026-11-10', 50_000], ['u5', '2026-11-20', 45_000]];

describe('MW-224a: unusualExpenses', () => {
  it('flags an expense at three times the category median or more', () => {
    const result = unusualExpenses(doc([...usual, ['big', '2026-12-05', 200_000], ['ok', '2026-12-06', 140_000]]), 'IDR', '2026-12', '2026-12-16');
    expect(result.total).toBe(1);
    expect(result.items[0]).toEqual({ id: 'big', date: '2026-12-05', category: 'Makan', note: 'Restoran contoh', amount: 200_000, typical: 50_000, times: 4 });
  });

  it('needs five earlier expenses within six months, in the same category and currency', () => {
    expect(unusualExpenses(doc([...usual.slice(1), ['big', '2026-12-05', 200_000]]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    const old: Row[] = usual.map(([id, , amount]) => [id, '2026-05-01', amount]);
    expect(unusualExpenses(doc([...old, ['big', '2026-12-05', 200_000]]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    expect(unusualExpenses(doc([...usual, ['big', '2026-12-05', 200_000, 'Transport']]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    expect(unusualExpenses(doc([...usual, ['big', '2026-12-05', 200_000, 'Makan', 'usd']]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    expect(unusualExpenses(doc([...usual, ['big', '2026-12-05', 200_000, '']]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    expect(unusualExpenses(doc([...usual, ['big', '2026-12-05', 200_000, 'Makan', 'bank', 'unreviewed']]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
  });

  it('reads only this month up to today, and does not count later expenses as usual', () => {
    expect(unusualExpenses(doc([...usual, ['big', '2026-12-20', 200_000]]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    expect(unusualExpenses(doc([...usual, ['big', '2026-11-25', 200_000]]), 'IDR', '2026-12', '2026-12-16').total).toBe(0);
    // Only two expenses come before November, so November is not judged yet.
    expect(unusualExpenses(doc([...usual, ['big', '2026-11-15', 200_000]]), 'IDR', '2026-11', '2026-11-30').total).toBe(0);
    // Large expenses this month do not raise the yardstick for each other.
    const run: Row[] = [['r1', '2026-12-01', 160_000], ['r2', '2026-12-02', 160_000], ['r3', '2026-12-03', 160_000], ['r4', '2026-12-04', 160_000], ['r5', '2026-12-05', 160_000], ['r6', '2026-12-06', 160_000]];
    expect(unusualExpenses(doc([...usual, ...run]), 'IDR', '2026-12', '2026-12-16').total).toBe(6);
  });

  it('lists the largest differences first and counts what was compared', () => {
    const many: Row[] = Array.from({ length: 7 }, (_, index) => [`b${index}`, `2026-12-0${index + 1}`, 150_000 + index * 10_000]);
    const result = unusualExpenses(doc([...usual, ...many]), 'IDR', '2026-12', '2026-12-16');
    expect(result.total).toBe(7);
    expect(result.items.map(item => item.id)).toEqual(['b6', 'b5', 'b4', 'b3', 'b2', 'b1', 'b0']);
    expect([result.checked, result.compared]).toEqual([7, 7]);
  });

  it('MW-301: tells a month with no history to compare against apart from a month with nothing unusual', () => {
    const fresh = unusualExpenses(doc([['n1', '2026-12-05', 200_000, 'Hobi'], ['n2', '2026-12-06', 30_000]]), 'IDR', '2026-12', '2026-12-16');
    expect([fresh.total, fresh.checked, fresh.compared]).toEqual([0, 2, 0]);
    const calm = unusualExpenses(doc([...usual, ['c1', '2026-12-05', 55_000], ['c2', '2026-12-06', 30_000, 'Hobi']]), 'IDR', '2026-12', '2026-12-16');
    expect([calm.total, calm.checked, calm.compared]).toEqual([0, 2, 1]);
    expect(unusualExpenses(doc(usual), 'IDR', '2026-12', '2026-12-16')).toEqual({ items: [], total: 0, checked: 0, compared: 0 });
  });

  it('refuses a month or day that is not a date', () => {
    expect(() => unusualExpenses(doc(usual), 'IDR', '2026-13', '2026-12-16')).toThrow(RangeError);
    expect(() => unusualExpenses(doc(usual), 'IDR', '2026-12', 'kemarin')).toThrow(RangeError);
  });
});
