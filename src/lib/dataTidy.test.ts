import { describe, expect, it } from 'vitest';
import { findTidyIssues } from './dataTidy';
import type { Entry, State } from './finance';

const entry = (id: string, date: string, extra: Partial<Entry> = {}): Entry => ({ id, date, walletId: 'bank', type: 'expense', amount: 2500, category: 'Makan', note: 'Kopi', ...extra });
const ledger = (entries: Entry[], opening = 100_000): State => ({ version: 1, wallets: [
  { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: opening },
  { id: 'cash', name: 'Dompet contoh', currency: 'IDR', kind: 'cash', openingBalance: 0 },
], entries });

describe('MW-210a: findTidyIssues', () => {
  it('groups same-day twins when one of them was typed by hand, but trusts two bank rows', () => {
    const report = findTidyIssues(ledger([
      entry('manual', '2026-12-10'), entry('bank-row', '2026-12-10', { sourceKey: 'bank-1', note: 'POS KOPI' }),
      entry('bank-a', '2026-12-11', { sourceKey: 'a' }), entry('bank-b', '2026-12-11', { sourceKey: 'b' }),
      entry('other-day', '2026-12-12'), entry('other-amount', '2026-12-10', { amount: 2600 }),
    ]), '2026-12-15');
    expect(report.duplicates.map(group => group.map(row => row.id))).toEqual([['manual', 'bank-row']]);
  });

  it('finds future dates, zero amounts and wallets below zero, and leaves read-only rows out', () => {
    const report = findTidyIssues(ledger([
      entry('later', '2027-12-01'), entry('nothing', '2026-12-01', { amount: 0 }), entry('locked', '2027-01-01'),
      entry('cash-out', '2026-12-02', { walletId: 'cash', amount: 1000 }),
      entry('fix', '2026-12-03', { type: 'adjustment', amount: 0 }),
    ]), '2026-12-15', undefined, new Set(['locked']));
    expect(report.future.map(row => row.id)).toEqual(['later']);
    expect(report.zero.map(row => row.id)).toEqual(['nothing']);
    expect(report.negative.map(row => [row.wallet.id, row.balance])).toEqual([['cash', -1000]]);
    expect(report.duplicates).toEqual([]);
    expect(report.total).toBe(3);
  });

  it('says nothing about a tidy ledger', () => {
    expect(findTidyIssues(ledger([entry('one', '2026-12-01')]), '2026-12-15').total).toBe(0);
  });
});
