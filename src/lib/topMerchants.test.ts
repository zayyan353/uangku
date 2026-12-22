import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import type { SourceDocument } from './sourceModel';
import { topMerchants } from './topMerchants';

// Sample data only.
const today = '2026-12-16';
const entry = (id: string, amount: number, note: string, patch: Partial<Entry> = {}): Entry =>
  ({ id, amount, type: 'expense', category: 'Makan', note, walletId: 'bank', date: '2026-12-01', ...patch });
const source = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'bank', name: 'Bank contoh', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  { id: 'cash', name: 'Tunai contoh', kind: 'cash', currency: 'IDR', openingBalance: 0 },
  { id: 'try', name: 'Lira contoh', kind: 'bank', currency: 'TRY', openingBalance: 0 },
] } });

describe('MW-229a: top places across every record', () => {
  it('adds up each place over the years with its visits, first and last date, biggest first', () => {
    const data = source(
      entry('a1', 30_000, 'Warung Contoh', { date: '2024-02-01' }), entry('a2', 20_000, 'warung contoh', { walletId: 'cash', date: '2026-11-03' }),
      entry('b1', 45_000, 'Toko Sampel'), entry('c1', 10_000, 'Kedai Uji'), entry('c2', 10_000, 'Kedai Uji', { date: '2026-12-02' }),
      entry('fee', 5_000, 'Biaya', { type: 'transfer', toWalletId: 'cash', toAmount: 5_000, fee: 100 }),
      entry('income', 99_000, 'Warung Contoh', { type: 'income' }), entry('try', 9_000, 'Warung Contoh', { walletId: 'try' }),
      entry('later', 70_000, 'Toko Sampel', { date: '2026-12-20' }), entry('unknown', 8_000, '12345'));
    const before = structuredClone(data);
    const result = topMerchants(data, 'IDR', today);
    expect(result.rows.map(row => [row.total, row.count, row.first, row.last])).toEqual([
      [50_000, 2, '2024-02-01', '2026-11-03'], [45_000, 1, '2026-12-01', '2026-12-01'], [20_000, 2, '2026-12-01', '2026-12-02']]);
    expect(result.named).toBe(115_000);
    expect(result.unnamed).toBe(8_000);
    expect(data).toEqual(before);
  });

  it('puts more visits first on an equal total and has nothing to list without expenses', () => {
    const tie = topMerchants(source(entry('x', 20_000, 'Toko Sampel'), entry('y', 10_000, 'Kedai Uji'), entry('z', 10_000, 'Kedai Uji')), 'IDR', today);
    expect(tie.rows.map(row => row.count)).toEqual([2, 1]);
    expect(topMerchants(source(), 'IDR', today)).toEqual({ rows: [], named: 0, unnamed: 0 });
    expect(() => topMerchants(source(), 'IDR', 'bad')).toThrow(RangeError);
  });
});
