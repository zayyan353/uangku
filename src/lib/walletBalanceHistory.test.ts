import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import { summarizeBalances, walletBalancePoints } from './walletBalanceHistory';

// Sample data only.
const entry = (id: string, amount: number, type: Entry['type'], date: string, walletId = 'bank'): Entry =>
  ({ id, amount, type, date, walletId, category: 'Lainnya', note: `Contoh ${id}` });
const state: State = {
  version: 1,
  wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 10_000 },
    { id: 'wallet', name: 'Dompet contoh', currency: 'TRY', kind: 'ewallet', openingBalance: 5_000 },
  ],
  entries: [
    entry('in-1', 50_000, 'income', '2026-08-10'),
    entry('out-1', 20_000, 'expense', '2026-10-05'),
    entry('in-2', 30_000, 'income', '2026-12-02'),
    entry('other', 99_000, 'income', '2026-09-01', 'wallet'),
  ],
};

describe('walletBalancePoints', () => {
  it('takes the end of each earlier month, then today', () => {
    expect(walletBalancePoints(state, 'bank', '2026-12-15', 6)).toEqual([
      { date: '2026-07-31', balance: 10_000 },
      { date: '2026-08-31', balance: 60_000 },
      { date: '2026-09-30', balance: 60_000 },
      { date: '2026-10-31', balance: 40_000 },
      { date: '2026-11-30', balance: 40_000 },
      { date: '2026-12-15', balance: 70_000 },
    ]);
  });

  it('crosses the year and handles February', () => {
    const points = walletBalancePoints(state, 'bank', '2026-03-04', 3);
    expect(walletBalancePoints(state, 'bank', '2026-02-10', 3).map(point => point.date)).toEqual(['2025-12-31', '2026-01-31', '2026-02-10']);
    expect(points.map(point => point.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-04']);
    expect(walletBalancePoints(state, 'bank', '2026-12-15', 12)[0].date).toBe('2026-01-31');
    expect(walletBalancePoints(state, 'bank', '2026-12-15', 12)).toHaveLength(12);
  });

  it('counts only the chosen wallet', () => {
    expect(walletBalancePoints(state, 'wallet', '2026-12-15', 3).map(point => point.balance)).toEqual([104_000, 104_000, 104_000]);
  });
});

describe('summarizeBalances', () => {
  it('gives the change, the low and the high', () => {
    const summary = summarizeBalances(walletBalancePoints(state, 'bank', '2026-12-15', 6));
    expect(summary).toMatchObject({ change: 60_000, missing: 0, first: { date: '2026-07-31' }, last: { date: '2026-12-15' },
      low: { date: '2026-07-31', balance: 10_000 }, high: { date: '2026-12-15', balance: 70_000 } });
  });

  it('skips days whose balance is unknown and needs two known days', () => {
    expect(summarizeBalances([{ date: '2026-10-31', balance: null }, { date: '2026-11-30', balance: 5 }, { date: '2026-12-15', balance: 2 }]))
      .toMatchObject({ change: -3, missing: 1, first: { date: '2026-11-30' } });
    expect(summarizeBalances([{ date: '2026-11-30', balance: null }, { date: '2026-12-15', balance: 2 }])).toBeNull();
  });
});
