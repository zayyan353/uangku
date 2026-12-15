import { describe, expect, it } from 'vitest';
import { walletBalance, type Entry, type Wallet } from './finance';
import { buildCashflowReport } from './cashflowReport';
import { saveTransferEntry } from './sourceCommands';
import type { SourceDocument } from './sourceModel';
import { findTransferPairs, pairKey, transferFromPair } from './transferPairFinder';

const at = '2026-12-15T10:00:00.000Z';
const wallets: Wallet[] = [
  { id: 'bri', name: 'Synthetic Rupiah', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
  { id: 'gopay', name: 'Synthetic Wallet', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
  { id: 'sea', name: 'Synthetic Bank Two', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  { id: 'try', name: 'Synthetic Lira', kind: 'bank', currency: 'TRY', openingBalance: 0 },
  { id: 'cash', name: 'Synthetic Cash', kind: 'cash', currency: 'IDR', openingBalance: 0 },
];
const row = (id: string, walletId: string, type: Entry['type'], amount: number, date: string, category = ''): Entry =>
  ({ id, walletId, type, amount, date, category, note: `Synthetic ${id}` });
const doc = (entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: structuredClone(wallets), entries } });

describe('MW-180 findTransferPairs', () => {
  it('pairs an outgoing and an incoming row of the same amount in two wallets within three days', () => {
    const data = doc([
      row('out', 'bri', 'unreviewed', -250_000, '2026-12-01'),
      row('in', 'gopay', 'unreviewed', 250_000, '2026-12-02'),
      row('far', 'sea', 'unreviewed', 250_000, '2026-12-09'),
    ]);
    expect(findTransferPairs(data)).toEqual([{ debitId: 'out', creditId: 'in', amount: 250_000, daysApart: 1, ambiguous: false }]);
  });

  it('includes rows already confirmed as spending or income, and one-sided movements', () => {
    const data = doc([
      row('spent', 'bri', 'expense', 100_000, '2026-12-03', 'Belanja'),
      row('earned', 'sea', 'income', 100_000, '2026-12-03', 'Gaji'),
      row('move-out', 'sea', 'movement', -40_000, '2026-12-05'),
      row('move-in', 'gopay', 'movement', 40_000, '2026-12-06'),
    ]);
    expect(findTransferPairs(data).map(pair => [pair.debitId, pair.creditId])).toEqual([['move-out', 'move-in'], ['spent', 'earned']]);
  });

  it('never pairs the same wallet, another currency, cash, transfers, adjustments or read-only rows', () => {
    const data = doc([
      row('same-out', 'bri', 'unreviewed', -10_000, '2026-12-01'),
      row('same-in', 'bri', 'unreviewed', 10_000, '2026-12-01'),
      row('try-in', 'try', 'unreviewed', 20_000, '2026-12-01'),
      row('idr-out', 'gopay', 'unreviewed', -20_000, '2026-12-01'),
      row('cash-in', 'cash', 'income', 30_000, '2026-12-01'),
      row('bank-out', 'sea', 'expense', 30_000, '2026-12-01'),
      row('adj', 'gopay', 'adjustment', 30_000, '2026-12-01'),
      row('locked-out', 'sea', 'unreviewed', -5_000, '2026-12-01'),
      row('locked-in', 'gopay', 'unreviewed', 5_000, '2026-12-01'),
      { ...row('done', 'bri', 'transfer', 30_000, '2026-12-01'), toWalletId: 'gopay', toAmount: 30_000 },
    ]);
    expect(findTransferPairs(data, new Set(['locked-in']))).toEqual([]);
  });

  it('uses every row once, nearest dates first, and marks rows that had another fit', () => {
    const data = doc([
      row('out-a', 'bri', 'unreviewed', -50_000, '2026-12-01'),
      row('out-b', 'bri', 'unreviewed', -50_000, '2026-12-04'),
      row('in-a', 'gopay', 'unreviewed', 50_000, '2026-12-04'),
      row('in-b', 'sea', 'unreviewed', 50_000, '2026-12-02'),
    ]);
    const pairs = findTransferPairs(data);
    expect(pairs.map(pair => [pair.debitId, pair.creditId])).toEqual([['out-b', 'in-a'], ['out-a', 'in-b']]);
    expect(pairs.every(pair => pair.ambiguous)).toBe(true);
    expect(new Set(pairs.flatMap(pair => [pair.debitId, pair.creditId])).size).toBe(4);
  });

  it('leaves out a pair the user set aside without offering its rows to another pair', () => {
    const data = doc([
      row('out', 'bri', 'unreviewed', -70_000, '2026-12-01'),
      row('in', 'gopay', 'unreviewed', 70_000, '2026-12-01'),
      row('in-later', 'sea', 'unreviewed', 70_000, '2026-12-03'),
    ]);
    expect(findTransferPairs(data, new Set(), { skipped: new Set([pairKey('out', 'in')]) })).toEqual([]);
  });

  it('joins a confirmed pair into one transfer that is neither income nor spending', () => {
    const data = doc([
      row('spent', 'bri', 'expense', 100_000, '2026-12-03', 'Belanja'),
      row('earned', 'gopay', 'income', 100_000, '2026-12-04', 'Gaji'),
    ]);
    const [pair] = findTransferPairs(data);
    const transfer = transferFromPair(data, pair);
    const joined = saveTransferEntry(data, transfer, [pair.debitId, pair.creditId],
      { sourceDate: '2026-12-03', destinationDate: '2026-12-04', reason: 'Pengguna mengonfirmasi pasangan transfer.', at });
    expect(joined.state.entries).toHaveLength(1);
    expect(joined.state.entries[0]).toMatchObject({ type: 'transfer', walletId: 'bri', toWalletId: 'gopay', amount: 100_000, toAmount: 100_000 });
    expect(walletBalance(joined.state, 'bri', joined.metadata)).toBe(900_000);
    expect(walletBalance(joined.state, 'gopay', joined.metadata)).toBe(100_000);
    const query = { currency: 'IDR', period: 'month', month: '2026-12', today: '2026-12-15' } as const;
    const before = buildCashflowReport(data, query), after = buildCashflowReport(joined, query);
    expect([before.incomeTotal, before.categoryExpenseTotal]).toEqual([100_000, 100_000]);
    expect([after.incomeTotal, after.categoryExpenseTotal, after.inflow, after.outflow]).toEqual([0, 0, 0, 0]);
    expect(findTransferPairs(joined)).toEqual([]);
  });

  it('refuses to build a transfer from a pair whose rows changed', () => {
    const data = doc([row('out', 'bri', 'unreviewed', -10_000, '2026-12-01'), row('in', 'gopay', 'unreviewed', 10_000, '2026-12-01')]);
    const [pair] = findTransferPairs(data);
    expect(() => transferFromPair(doc([row('out', 'bri', 'unreviewed', -9_000, '2026-12-01'), row('in', 'gopay', 'unreviewed', 10_000, '2026-12-01')]), pair)).toThrow(/berubah/);
    expect(() => transferFromPair(doc([]), pair)).toThrow(/berubah atau dihapus/);
  });
});
