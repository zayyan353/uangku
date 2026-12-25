import { describe, expect, it } from 'vitest';
import { currentBudgetAlert, type CurrentBudgetQuery } from './currentBudget';
import type { SourceDocument } from './sourceModel';

// Sample data only.
const doc = (rows: [date: string, amount: number, category?: string][]) => ({
  app: 'uangku', version: 1, demo: false,
  state: {
    version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: rows.map(([date, amount, category = 'Makan & minum'], index) => ({ id: `e${index}`, date, amount, walletId: 'bank', type: 'expense', category, note: '' })),
  },
}) as unknown as SourceDocument;
const ask = (rows: Parameters<typeof doc>[0], query: Partial<CurrentBudgetQuery>) => currentBudgetAlert(doc(rows), { currency: 'IDR', today: '2026-12-20', ...query });
const limits = { 'Makan & minum': 100_00 };

describe('MW-369: currentBudgetAlert', () => {
  it('is about the running month, and silent without a budget or below it', () => {
    expect(ask([['2026-11-20', 500_00], ['2026-12-02', 10_00]], { limits })).toBeNull();
    expect(ask([['2026-12-02', 500_00]], {})).toBeNull();
    expect(ask([['2026-12-02', 130_00]], { limits })).toMatchObject({ name: 'Makan & minum', spent: 130_00, limit: 100_00, status: 'over' });
    expect(ask([['2026-12-02', 95_00]], { totalLimit: 100_00 })).toMatchObject({ spent: 95_00, status: 'near' });
  });

  it('follows the pay period when a payday is set', () => {
    // With payday 25, 20 December is still in the period that began on 25 November.
    const rows: Parameters<typeof doc>[0] = [['2026-11-27', 90_00], ['2026-12-02', 20_00]];
    expect(ask(rows, { limits })).toBeNull();
    expect(ask(rows, { limits, payDay: 25 })).toMatchObject({ spent: 110_00, status: 'over' });
  });

  it('adds what was left last month when rollover is on', () => {
    const rows: Parameters<typeof doc>[0] = [['2026-11-10', 40_00], ['2026-12-02', 130_00]];
    expect(ask(rows, { limits })).toMatchObject({ status: 'over' });
    expect(ask(rows, { limits, rollover: true })).toMatchObject({ limit: 160_00, status: 'near' });
  });
});
