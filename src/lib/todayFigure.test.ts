import { afterEach, describe, expect, it, vi } from 'vitest';
import { figureSize, longDay, spentToday, todayFigure } from './todayFigure';
import type { SourceDocument } from './sourceModel';
import type { MonthlyRoutine, TransactionTemplate } from './transactionTemplates';

// Sample data only.
const today = '2026-12-25';
const doc = (rows: [amount: number, more?: Record<string, unknown>][]) => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 }, { id: 'e', name: 'E contoh', currency: 'TRY', kind: 'ewallet', openingBalance: 0 },
    { id: 'cash', name: 'Cash contoh', currency: 'TRY', kind: 'cash', openingBalance: 0 }],
  entries: rows.map(([amount, more = {}], index) => ({ id: `e${index}`, date: today, amount, walletId: 'bank', type: 'expense', category: 'Makan & minum', note: '', ...more })) },
}) as unknown as SourceDocument;
const bill = (more: Partial<TransactionTemplate> = {}, recorded = true): MonthlyRoutine => ({
  template: { id: 't', name: 'Internet', type: 'expense', walletId: 'bank', currency: 'TRY', category: 'Internet & pulsa', note: 'NETSPEED CONTOH', amount: 330_00, dueDay: 25, lastRecordedOn: today, ...more } as TransactionTemplate,
  dueOn: today, recorded, overdue: false, last: false,
});

describe('MW-365: todayFigure', () => {
  it('goes down by exactly what is spent today', () => {
    // This morning 3.955 was free for 7 days: 565 a day.
    expect(todayFigure({ free: 3_955_00, days: 7 }, 0, 'TRY')).toEqual({ state: 'left', left: 565_00, share: 565_00, morning: 3_955_00, spent: 0 });
    expect(todayFigure({ free: 3_810_00, days: 7 }, 145_00, 'TRY')).toMatchObject({ state: 'left', left: 420_00, share: 565_00 });
    expect(todayFigure({ free: 3_725_00, days: 7 }, 230_00, 'TRY')).toMatchObject({ state: 'left', left: 335_00, share: 565_00 });
  });

  it('says how far today went over, and rounds to the careful side', () => {
    expect(todayFigure({ free: 3_355_00, days: 7 }, 600_00, 'TRY')).toMatchObject({ state: 'over', left: -35_00 });
    expect(todayFigure({ free: 3_810_50, days: 7 }, 144_50, 'TRY')).toMatchObject({ state: 'left', left: 420_00 });
    expect(todayFigure({ free: 3_356_80, days: 7 }, 598_20, 'TRY')).toMatchObject({ state: 'over', left: -34_00 });
    expect(todayFigure({ free: 0, days: 7 }, 700_00, 'TRY')).toMatchObject({ state: 'over', share: 100_00, left: -600_00 });
  });

  it('never offers more than there is, also on the last day', () => {
    expect(todayFigure({ free: 80_00, days: 1 }, 20_00, 'TRY')).toMatchObject({ state: 'left', left: 80_00, share: 100_00 });
  });

  it('is short when nothing was free this morning, and unknown without a balance', () => {
    expect(todayFigure({ free: -50_00, days: 7 }, 20_00, 'TRY')).toMatchObject({ state: 'short', left: 0, share: 0, morning: -30_00 });
    expect(todayFigure({ free: null, days: 7 }, 20_00, 'TRY')).toMatchObject({ state: 'unknown', left: 0 });
  });
});

describe('MW-365: spentToday', () => {
  it('adds up today’s spending outside cash, without moves and rows left out of reports', () => {
    const data = doc([[120_00], [25_00, { walletId: 'e' }], [500_00, { walletId: 'cash' }], [900_00, { type: 'transfer', toWalletId: 'e', toAmount: 900_00, category: '' }], [70_00, { date: '2026-12-24' }], [60_00]]);
    expect(spentToday(data, 'TRY', today, [], new Set(['e5']))).toBe(145_00);
    expect(spentToday(doc([]), 'TRY', today, [])).toBe(0);
  });

  it('leaves out a bill recorded today, whose money was set aside already', () => {
    const paid: [number, Record<string, unknown>] = [330_00, { category: 'Internet & pulsa', note: 'NETSPEED CONTOH' }];
    expect(spentToday(doc([[120_00], paid]), 'TRY', today, [bill()])).toBe(120_00);
    // The amount changed this month: the category and the note still say which bill it is.
    expect(spentToday(doc([[120_00], [345_00, paid[1]]]), 'TRY', today, [bill()])).toBe(120_00);
    // Marked today although it was paid yesterday, or not recorded yet: today's own spending stays whole.
    expect(spentToday(doc([[120_00]]), 'TRY', today, [bill()])).toBe(120_00);
    expect(spentToday(doc([[120_00], paid]), 'TRY', today, [bill({}, false)])).toBe(450_00);
    // Two bills of the same amount take one row each.
    expect(spentToday(doc([[330_00], [330_00], [330_00]]), 'TRY', today, [bill(), bill({ id: 'u' })])).toBe(330_00);
  });
});

describe('MW-365: the date and the size of the figure', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('writes the day out', () => {
    expect(longDay(today)).toBe('Jumat, 25 Desember');
    expect(longDay('bukan tanggal')).toBe('bukan tanggal');
  });
  it('gives long amounts a smaller size', () => {
    expect(['₺420', '₺12.500', 'Rp 1.640.333', 'Rp 11.482.334.000'].map(figureSize)).toEqual(['short', 'medium', 'long', 'huge']);
  });
});
