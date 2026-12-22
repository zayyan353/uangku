import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { incomeForecast } from './incomeForecast';
import type { SourceDocument } from './sourceModel';

// Sample data only.
let serial = 0;
const entry = (date: string, amount: number, extra: Partial<Entry> = {}): Entry =>
  ({ id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'income', walletId: 'a', note: 'Gaji Contoh', category: 'Pemasukan', ...extra });
const data = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 0 },
  { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 0 },
] } });

describe('MW-226a: incomeForecast', () => {
  it('counts recurring income for next month and keeps the recent average beside it', () => {
    const forecast = incomeForecast(data(
      entry('2026-09-25', 3_000_000), entry('2026-10-25', 3_000_000), entry('2026-11-25', 3_000_000),
      entry('2026-11-03', 600_000, { note: 'Jual barang' }),
    ), 'IDR', '2026-12-16');
    expect(forecast.month).toBe('2027-01');
    expect(forecast.sources).toEqual([{ merchant: 'gaji contoh', walletName: 'Bank A', cadence: 'monthly', amount: 3_000_000, times: 1 }]);
    expect(forecast).toMatchObject({ recurring: 3_000_000, estimate: 3_000_000, basis: 'recurring' });
    expect(forecast.recent).toEqual({ average: 3_200_000, months: 3, from: '2026-09', to: '2026-11' });
  });

  it('counts each time a weekly payment falls next month', () => {
    // Fridays; January 2027 has five Fridays.
    const weeks = ['2026-11-20', '2026-11-27', '2026-12-04', '2026-12-11'].map(date => entry(date, 400_000, { note: 'Upah Contoh' }));
    const forecast = incomeForecast(data(...weeks), 'IDR', '2026-12-16');
    expect(forecast.sources).toMatchObject([{ merchant: 'upah contoh', cadence: 'weekly', times: 5 }]);
    expect(forecast.estimate).toBe(2_000_000);
  });

  it('falls back to the recent average when nothing looks recurring, skipping empty months', () => {
    const forecast = incomeForecast(data(
      entry('2026-08-02', 900_000, { note: 'Proyek A' }), entry('2026-10-14', 300_000, { note: 'Proyek B' }),
      entry('2026-12-02', 5_000_000, { note: 'Bulan ini' }),
    ), 'IDR', '2026-12-16');
    expect(forecast).toMatchObject({ sources: [], basis: 'average', estimate: 600_000, recent: { average: 600_000, months: 2, from: '2026-08', to: '2026-10' } });
  });

  it('reads only confirmed income in wallets of the currency', () => {
    const forecast = incomeForecast(data(
      entry('2026-11-01', 100, { walletId: 'usd' }), entry('2026-11-01', 100, { type: 'expense' }), entry('2026-11-01', 100, { type: 'unreviewed' }),
    ), 'IDR', '2026-12-16');
    expect(forecast).toMatchObject({ basis: 'none', estimate: 0, recent: null, sources: [] });
  });

  it('turns December into January and refuses a day that is not a date', () => {
    expect(incomeForecast(data(), 'IDR', '2026-06-30').month).toBe('2026-07');
    expect(() => incomeForecast(data(), 'IDR', 'besok')).toThrow(RangeError);
  });
});
