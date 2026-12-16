import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { fiContributions, financialIndependenceTarget } from './financialIndependence';
import type { SourceDocument } from './sourceModel';

const today = '2026-10-31';
let next = 0;
function row(type: Entry['type'], amount: number, date: string, patch: Partial<Entry> = {}): Entry {
  return { id: 'row-' + next++, type, amount, date, category: 'Makan', note: '', walletId: 'bank', ...patch };
}
function source(entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'bank', name: 'Bank', kind: 'bank', currency: 'IDR', openingBalance: 0 },
    { id: 'wallet', name: 'Dompet digital', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
    { id: 'cash', name: 'Kas', kind: 'cash', currency: 'IDR', openingBalance: 0 },
    { id: 'usd', name: 'Dolar', kind: 'bank', currency: 'USD', openingBalance: 0 },
  ] } };
}
const target = (entries: Entry[], day = today) => financialIndependenceTarget(source(entries), 'IDR', day);

describe('financial independence target', () => {
  it('is the median monthly spending of the last full months × 12 ÷ 4%', () => {
    const result = target([
      row('expense', 1_000, '2026-07-10'), row('expense', 3_000, '2026-08-10'), row('expense', 2_000, '2026-09-10'),
      // The current month is not over and does not count.
      row('expense', 99_000, '2026-10-05'),
    ]);
    expect(result).toEqual({ months: ['2026-07', '2026-08', '2026-09'], monthlyMedian: 2_000, target: 600_000 });
  });

  it('says there is not enough data with fewer than three months of records', () => {
    expect(target([])).toEqual({ months: [], monthlyMedian: null, target: null });
    expect(target([row('expense', 1_000, '2026-08-10'), row('expense', 1_000, '2026-09-10'), row('expense', 1_000, '2026-10-10')]))
      .toEqual({ months: ['2026-08', '2026-09'], monthlyMedian: null, target: null });
  });

  it('starts at the first month with records, then keeps quiet months as zero spending', () => {
    // Income alone starts the records; August has nothing at all and still counts.
    const result = target([row('income', 5_000, '2026-06-01'), row('expense', 400, '2026-07-02'), row('expense', 900, '2026-09-02')]);
    expect(result.months).toEqual(['2026-06', '2026-07', '2026-08', '2026-09']);
    // Spending 0, 400, 0, 900: the two middle months are 0 and 400.
    expect(result.monthlyMedian).toBe(200);
    expect(result.target).toBe(60_000);
  });

  it('looks at no more than twelve full months', () => {
    const entries = Array.from({ length: 14 }, (_, i) => {
      const month = new Date(Date.UTC(2025, 7 + i, 1)).toISOString().slice(0, 7);
      return row('expense', i < 2 ? 1_000_000 : 100, `${month}-03`);
    });
    const result = target(entries);
    expect(result.months[0]).toBe('2025-10');
    expect(result.months.at(-1)).toBe('2026-09');
    expect(result.monthlyMedian).toBe(100);
  });

  it('leaves out the investment category, whatever its letter case, but keeps transfer fees', () => {
    const result = target([
      ...['07', '08', '09'].map(month => row('expense', 1_000, `2026-${month}-04`)),
      ...['07', '08', '09'].map(month => row('expense', 50_000, `2026-${month}-05`, { category: month === '08' ? ' investasi ' : 'Investasi' })),
      row('transfer', 7_000, '2026-08-06', { toWalletId: 'wallet', toAmount: 7_000, fee: 2_000, category: '' }),
    ]);
    // July 1,000 · August 3,000 (with the fee) · September 1,000.
    expect(result.monthlyMedian).toBe(1_000);
    expect(result.target).toBe(300_000);
  });

  it('counts confirmed spending in accounts and e-wallets of the currency only', () => {
    const result = target([
      ...['07', '08', '09'].map(month => row('expense', 1_000, `2026-${month}-04`, { walletId: 'wallet' })),
      ...['07', '08', '09'].map(month => row('expense', 90_000, `2026-${month}-05`, { walletId: 'cash' })),
      ...['07', '08', '09'].map(month => row('expense', 90_000, `2026-${month}-05`, { walletId: 'usd' })),
      ...['07', '08', '09'].map(month => row('unreviewed', -90_000, `2026-${month}-06`)),
      ...['07', '08', '09'].map(month => row('movement', -90_000, `2026-${month}-07`)),
    ]);
    expect(result.monthlyMedian).toBe(1_000);
    expect(financialIndependenceTarget(source([]), 'USD', today).target).toBeNull();
  });

  it('rounds an even median half up and does not change the data', () => {
    const data = source(['06', '07', '08', '09'].map((month, i) => row('expense', [1, 2, 5, 9][i], `2026-${month}-04`)));
    const before = JSON.stringify(data);
    expect(financialIndependenceTarget(data, 'IDR', today).monthlyMedian).toBe(4);
    expect(JSON.stringify(data)).toBe(before);
  });
});

describe('MW-230a: what each month put toward the target', () => {
  it('is income minus living spending, so money moved into Investasi counts as put aside', () => {
    const data = source([
      row('income', 5_000, '2026-07-01'), row('income', 5_000, '2026-08-01'), row('income', 5_000, '2026-09-01'),
      row('expense', 1_000, '2026-07-10'), row('expense', 3_000, '2026-08-10'), row('expense', 1_000, '2026-08-11', { category: 'investasi' }),
      row('expense', 2_000, '2026-09-10'), row('income', 9_000, '2026-10-01'),
    ]);
    const before = structuredClone(data);
    const result = fiContributions(data, 'IDR', today);
    expect(result.target).toBe(600_000);
    expect(result.rows.map(r => [r.month, r.income, r.living, r.invested, r.saved, r.shareBp])).toEqual([
      ['2026-07', 5_000, 1_000, 0, 4_000, 66], ['2026-08', 5_000, 3_000, 1_000, 2_000, 33], ['2026-09', 5_000, 2_000, 0, 3_000, 50]]);
    expect([result.total, result.average]).toEqual([9_000, 3_000]);
    expect(data).toEqual(before);
  });

  it('shows a month that spent more than it earned as negative, and gives no share without a target', () => {
    const result = fiContributions(source([row('expense', 1_000, '2026-08-10'), row('income', 500, '2026-09-01')]), 'IDR', today);
    expect(result.target).toBeNull();
    expect(result.rows.map(r => [r.saved, r.shareBp])).toEqual([[-1_000, null], [500, null]]);
    expect([result.total, result.average]).toEqual([-500, -250]);
    expect(fiContributions(source([]), 'IDR', today)).toEqual({ rows: [], total: 0, average: null, target: null });
  });
});
