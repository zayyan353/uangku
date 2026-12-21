import { describe, expect, it } from 'vitest';
import { yearEndProjection } from './yearEndProjection';
import type { Entry } from './finance';
import type { SourceDocument } from './sourceModel';

let serial = 0;
function entry(date: string, amount: number, type: Entry['type'] = 'expense', walletId = 'a'): Entry {
  return { id: `p${String(++serial).padStart(4, '0')}`, date, amount, type, walletId, note: 'Contoh', category: type === 'income' ? 'Gaji' : 'Makan' };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
    { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 500_000 },
  ] } };
}

describe('MW-212a year-end projection', () => {
  it('adds the average of the finished months, from the first month with activity, to today\'s balance', () => {
    const source = data(
      entry('2026-09-01', 300_000, 'income'), entry('2026-09-10', 100_000),
      entry('2026-10-01', 300_000, 'income'), entry('2026-10-10', 200_000),
      entry('2026-11-01', 300_000, 'income'), entry('2026-11-10', 300_000),
      entry('2026-11-12', 99_000, 'expense', 'cash'), // cash is not an account: left out of the average
      entry('2026-12-02', 50_000),
    );
    // Balance: 1.000.000 + 900.000 - 600.000 - 50.000 = 1.250.000. Average: (200.000 + 100.000 + 0) / 3 = 100.000.
    const thisYear = yearEndProjection(source, 'IDR', '2026-12-16', 0);
    expect(thisYear).toMatchObject({ target: '2026-12-31', balance: 1_250_000, months: ['2026-09', '2026-10', '2026-11'], averageNet: 100_000 });
    expect(thisYear.monthsLeft).toBeCloseTo(15 / 31);
    expect(thisYear.projected).toBe(Math.round(1_250_000 + 100_000 * 15 / 31));
    const nextYear = yearEndProjection(source, 'IDR', '2026-12-16', 1);
    expect(nextYear).toMatchObject({ target: '2027-12-31', averageNet: 100_000 });
    expect(nextYear.projected).toBe(Math.round(1_250_000 + 100_000 * (12 + 15 / 31)));
  });

  it('reads at most six finished months and leaves the projection empty without one', () => {
    const many = data(...['01', '02', '03', '04', '05', '06', '07', '08'].map(month => entry(`2026-${month}-05`, month === '01' ? 800_000 : 10_000)));
    const result = yearEndProjection(many, 'IDR', '2026-09-03', 0);
    expect(result.months).toEqual(['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08']);
    expect(result.averageNet).toBe(-10_000);
    expect(result.monthsLeft).toBeCloseTo(27 / 30 + 3);
    const fresh = yearEndProjection(data(entry('2026-12-02', 5_000)), 'IDR', '2026-12-16', 1);
    expect(fresh).toMatchObject({ months: [], averageNet: null, projected: null, balance: 995_000 });
    expect(() => yearEndProjection(fresh as never, 'IDR', '2026-13-01', 0)).toThrow(RangeError);
  });
});
