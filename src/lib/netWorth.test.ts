import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import { netWorth } from './netWorth';

// Sample data only, in minor units.
const state: State = {
  version: 1,
  wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 800_000_000 },
    { id: 'cash', name: 'Tunai contoh', currency: 'IDR', kind: 'cash', openingBalance: 50_000_000 },
    { id: 'try', name: 'Bank lira', currency: 'TRY', kind: 'bank', openingBalance: 1_000_00 },
  ],
  entries: [
    { id: 'e1', type: 'income', date: '2026-12-01', walletId: 'bank', amount: 200_000_000, category: 'Gaji', note: '' },
    { id: 'e2', type: 'expense', date: '2026-12-20', walletId: 'bank', amount: 100_000_000, category: 'Belanja', note: '' },
  ] as Entry[],
};
const debt = { id: 'd1', name: 'Paylater contoh', currency: 'IDR' as const, installment: 50_000_000, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' };

describe('MW-184a net worth', () => {
  it('adds every wallet (cash too), investments and other assets, and takes off the debts, per currency', () => {
    const rows = netWorth(state, '2026-12-15', undefined, { IDR: { value: 2_000_000_000, returnBp: 300, asOf: '2026-12-01' } },
      [{ id: 'a1', name: 'Emas contoh', currency: 'IDR', value: 500_000_000, asOf: '2026-12-01' }], [debt]);
    expect(rows).toEqual([
      { currency: 'IDR', wallets: 1_050_000_000, investments: 2_000_000_000, assets: 500_000_000, portfolio: 0, portfolioAtCost: 0, debts: 200_000_000, total: 3_350_000_000 },
      { currency: 'TRY', wallets: 1_000_00, investments: 0, assets: 0, portfolio: 0, portfolioAtCost: 0, debts: 0, total: 1_000_00 },
    ]);
  });

  it('counts only what is recorded up to today, and adds rows for currencies without a wallet', () => {
    const rows = netWorth(state, '2026-12-25', undefined, { USD: { value: 10_000, returnBp: 0, asOf: '2026-12-01' } }, [], [{ ...debt, paid: 6 }]);
    expect(rows.map(row => [row.currency, row.total])).toEqual([['IDR', 950_000_000], ['TRY', 1_000_00], ['USD', 10_000]]);
  });

  it('can be below zero when the debts are larger', () => {
    const rows = netWorth({ ...state, wallets: [state.wallets[0]], entries: [] }, '2026-12-15', undefined, {}, [], [{ ...debt, installment: 500_000_000 }]);
    expect(rows[0].total).toBe(800_000_000 - 2_000_000_000);
  });

  it('MW-203a: adds the portfolio at its typed price, or at cost without one, and skips what is sold out', () => {
    const buy = (id: string, units: number, amount: number) => ({ id, date: '2026-11-01', side: 'buy' as const, units, amount });
    const rows = netWorth({ ...state, wallets: [state.wallets[2]], entries: [] }, '2026-12-15', undefined, {}, [], [], [
      { id: 'p1', name: 'Koin contoh', currency: 'TRY', price: 300_00, priceAsOf: '2026-12-10', trades: [buy('t1', 200_000_000, 500_00)] },
      { id: 'p2', name: 'Reksa dana contoh', currency: 'TRY', price: null, priceAsOf: null, trades: [buy('t2', 100_000_000, 250_00)] },
      { id: 'p3', name: 'Habis contoh', currency: 'TRY', price: 9_00, priceAsOf: '2026-12-10', trades: [buy('t3', 100_000_000, 5_00), { ...buy('t4', 100_000_000, 7_00), side: 'sell' }] },
    ]);
    expect(rows).toEqual([{ currency: 'TRY', wallets: 1_000_00, investments: 0, assets: 0, portfolio: 600_00 + 250_00, portfolioAtCost: 1, debts: 0, total: 1_000_00 + 850_00 }]);
  });
});
