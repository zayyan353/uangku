import { describe, expect, it } from 'vitest';
import { walletBalance, type Entry, type State, type Wallet } from './finance';
import { buildCashflowReport } from './cashflowReport';
import type { SourceDocument } from './sourceModel';
import { balanceCheckEntry, defaultDifferenceCategory, defaultDifferenceMode } from './balanceDifference';

const wallet: Wallet = { id: 'gopay', name: 'Synthetic Wallet', kind: 'ewallet', currency: 'IDR', openingBalance: 500_000 };
const check = (amount: number, note = ''): Entry => ({ id: 'check', walletId: 'gopay', type: 'adjustment', amount, date: '2026-12-15', category: '', note });

describe('MW-181 balance check difference', () => {
  it('records a drop as one expense and a rise as one income, in the chosen category', () => {
    expect(balanceCheckEntry(check(-120_000), 'counted', 'Lainnya', 'Synthetic Wallet')).toEqual({
      id: 'check', walletId: 'gopay', type: 'expense', amount: 120_000, date: '2026-12-15', category: 'Lainnya', note: 'Selisih saldo Synthetic Wallet',
    });
    expect(balanceCheckEntry(check(30_000, ' Cashback sintetis '), 'counted', 'Gaji', 'Synthetic Wallet'))
      .toMatchObject({ type: 'income', amount: 30_000, category: 'Gaji', note: 'Cashback sintetis' });
  });

  it('keeps the check as a balance adjustment when asked, or when there is no difference', () => {
    expect(balanceCheckEntry(check(-120_000), 'adjustment', 'Lainnya', 'X')).toEqual(check(-120_000));
    expect(balanceCheckEntry(check(0), 'counted', 'Lainnya', 'X')).toEqual(check(0));
    expect(() => balanceCheckEntry({ ...check(-1), type: 'expense' }, 'counted', 'Lainnya', 'X')).toThrow();
  });

  it('defaults to counting the difference for e-wallets only, in Lainnya when it exists', () => {
    expect(defaultDifferenceMode('ewallet')).toBe('counted');
    expect(defaultDifferenceMode('bank')).toBe('adjustment');
    expect(defaultDifferenceMode('cash')).toBe('adjustment');
    expect(defaultDifferenceMode(undefined)).toBe('adjustment');
    expect(defaultDifferenceCategory(['Makan', 'Lainnya'])).toBe('Lainnya');
    expect(defaultDifferenceCategory(['Makan'])).toBe('Belum dikategorikan');
  });

  it('leaves the wallet at the typed balance and counts the drop as spending', () => {
    const state: State = { version: 1, wallets: [wallet], entries: [] };
    const typed = 380_000;
    const saved = balanceCheckEntry(check(typed - walletBalance(state, 'gopay')), 'counted', 'Lainnya', wallet.name);
    const after: State = { ...state, entries: [saved] };
    expect(walletBalance(after, 'gopay')).toBe(typed);
    const data: SourceDocument = { app: 'uangku', version: 1, demo: false, state: after };
    const report = buildCashflowReport(data, { currency: 'IDR', period: 'month', month: '2026-12', today: '2026-12-15' });
    expect(report.categoryExpenseTotal).toBe(120_000);
    expect(report.incomeTotal).toBe(0);
  });
});
