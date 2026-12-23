import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { incomeSources } from './incomeSources';
import type { SourceDocument } from './sourceModel';

// Sample data only.
let serial = 0;
const entry = (date: string, amount: number, category: string, extra: Partial<Entry> = {}): Entry =>
  ({ id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'income', walletId: 'a', note: 'Contoh', category, ...extra });
const data = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'TRY', openingBalance: 0 },
  { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 0 },
] } });
const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

describe('MW-336a: incomeSources', () => {
  it('splits the last six full months by source with share, average and steadiness', () => {
    const result = incomeSources(data(
      ...months.map(month => entry(`${month}-05`, 100_000, 'Gaji')),
      ...months.map((month, index) => entry(`${month}-20`, [15_000, 35_000, 20_000, 30_000, 25_000, 25_000][index], 'Tip')),
      entry('2026-09-01', 150_000, 'Beasiswa'),
      entry('2026-12-05', 100_000, 'Gaji'),
      entry('2026-05-05', 100_000, 'Gaji'),
      entry('2026-10-01', 9_999, 'Gaji', { walletId: 'usd' }),
      entry('2026-10-02', 7_000, 'Makan', { type: 'expense' }),
    ), 'TRY', '2026-12-16');
    expect(result).toMatchObject({ from: '2026-06', to: '2026-11', months: 6, total: 900_000 });
    expect(result.sources).toEqual([
      { name: 'Gaji', total: 600_000, share: 6_667, average: 100_000, monthsWith: 6, steadiness: 'steady', thisMonth: 100_000 },
      { name: 'Beasiswa', total: 150_000, share: 1_667, average: 25_000, monthsWith: 1, steadiness: 'sometimes', thisMonth: 0 },
      { name: 'Tip', total: 150_000, share: 1_667, average: 25_000, monthsWith: 6, steadiness: 'varies', thisMonth: 0 },
    ]);
  });

  it('reads only the months since the first income and keeps a source that only came this month', () => {
    const result = incomeSources(data(
      entry('2026-10-10', 50_000, 'Kiriman keluarga'), entry('2026-11-10', 50_000, 'Kiriman keluarga'),
      entry('2026-12-03', 20_000, '  '), entry('2026-12-30', 1, 'Masa depan'),
    ), 'TRY', '2026-12-16');
    expect(result).toMatchObject({ from: '2026-10', to: '2026-11', months: 2, total: 100_000 });
    expect(result.sources.map(source => [source.name, source.steadiness, source.thisMonth])).toEqual([
      ['Kiriman keluarga', 'steady', 0], ['Belum dikategorikan', 'sometimes', 20_000],
    ]);
  });

  it('has nothing to read without confirmed income and refuses a bad date', () => {
    expect(incomeSources(data(), 'TRY', '2026-12-16')).toEqual({ from: null, to: null, months: 0, total: 0, sources: [] });
    expect(() => incomeSources(data(), 'TRY', '2026-13-01')).toThrow('Tanggal hari ini tidak valid.');
  });
});
