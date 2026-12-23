import { describe, expect, it } from 'vitest';
import { buildCashflowReport } from './cashflowReport';
import type { Entry } from './finance';
import { buildMonthlyTrend, trendDifference } from './monthlyTrend';
import { SOURCE_POLICY, type SourceDocument } from './sourceModel';

function entry(id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id, date, amount, type: 'expense', walletId: 'a', note: 'Sintetis', category: 'Makan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id:'a', name:'A', kind:'bank', currency:'IDR', openingBalance:0 },
    { id:'a2', name:'A2', kind:'ewallet', currency:'IDR', openingBalance:0 },
    { id:'b', name:'B', kind:'ewallet', currency:'USD', openingBalance:0 },
    { id:'cash', name:'Kas', kind:'cash', currency:'IDR', openingBalance:0 },
  ] } };
}
const trend = (source: SourceDocument, today = '2026-06-15') => buildMonthlyTrend(source, { currency: 'IDR', today });

describe('monthly trend', () => {
  it('lists six calendar months ending with the current one, oldest first, also across a year boundary and without data', () => {
    const result = buildMonthlyTrend(data(), { currency: 'IDR', today: '2027-02-10' });
    expect(result.months.map(month => month.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
    expect(result.months.map(month => month.through)).toEqual(['2026-09-30', '2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-10']);
    expect(result.months.map(month => month.partial)).toEqual([false, false, false, false, false, true]);
    expect(result.months.every(month => month.income === 0 && month.expense === 0 && month.categories.length === 0)).toBe(true);
    expect(result).toMatchObject({ currency: 'IDR', categories: [], undatedPostings: 0 });
    expect(buildMonthlyTrend(data(), { currency: 'IDR', today: '2028-02-29' }).months.at(-1)).toMatchObject({ through: '2028-02-29', partial: false });
    expect(buildMonthlyTrend(data(), { currency: 'IDR', today: '2026-03-31', months: 2 }).months.map(month => month.through))
      .toEqual(['2026-02-28', '2026-03-31']);
  });

  it('counts confirmed income, confirmed spending and fees by posting date, per currency, without changing the records', () => {
    const source = data(
      entry('before', '2025-12-31', 77), entry('first', '2026-01-01', 10), entry('edge', '2026-01-31', 5, { fee: 2 }),
      entry('feb', '2026-02-01', 40, { category: ' Transportasi ' }), entry('blank', '2026-02-10', 3, { category: '  ' }),
      entry('salary', '2026-02-28', 900, { type: 'income', category: 'Gaji' }),
      entry('second', '2026-03-05', 8, { walletId: 'a2' }),
      entry('usd', '2026-03-05', 15, { walletId: 'b' }), entry('cash', '2026-03-05', 22, { walletId: 'cash' }),
      ...(['unreviewed', 'movement', 'adjustment'] as const).flatMap(type => [
        entry(`${type}-in`, '2026-03-06', 99, { type }), entry(`${type}-out`, '2026-03-06', -99, { type })]),
      entry('internal', '2026-04-02', 50, { type: 'transfer', toWalletId: 'a2', toAmount: 50, fee: 4 }),
      entry('fx', '2026-04-20', 40, { type: 'transfer', toWalletId: 'b', toAmount: 20, fee: 9 }),
      entry('incoming', '2026-04-21', 30, { type: 'transfer', walletId: 'b', toWalletId: 'a', toAmount: 300, fee: 1 }),
      entry('undated', '2026-05-02', 30, { type: 'transfer', toWalletId: 'b', toAmount: 15, fee: 7 }),
      entry('today', '2026-06-15', 6), entry('tomorrow', '2026-06-16', 60), entry('pay', '2026-06-16', 500, { type: 'income' }),
    );
    source.metadata = { policy: SOURCE_POLICY, facts: [], links: [], statements: [], transfers: [
      { entryId: 'fx', sourceDate: '2026-05-01', destinationDate: '2026-05-03' },
      { entryId: 'undated', sourceDate: null, destinationDate: '2026-05-05' },
    ] };
    const before = structuredClone(source);
    const result = trend(source);
    expect(result.months).toEqual([
      { month: '2026-01', through: '2026-01-31', partial: false, income: 0, expense: 17, categories: [['Makan', 15], ['Biaya transfer', 2]] },
      { month: '2026-02', through: '2026-02-28', partial: false, income: 900, expense: 43, categories: [['Transportasi', 40], ['Belum dikategorikan', 3]] },
      { month: '2026-03', through: '2026-03-31', partial: false, income: 0, expense: 8, categories: [['Makan', 8]] },
      { month: '2026-04', through: '2026-04-30', partial: false, income: 0, expense: 4, categories: [['Biaya transfer', 4]] },
      { month: '2026-05', through: '2026-05-31', partial: false, income: 0, expense: 9, categories: [['Biaya transfer', 9]] },
      { month: '2026-06', through: '2026-06-15', partial: true, income: 0, expense: 6, categories: [['Makan', 6]] },
    ]);
    expect(result.categories).toEqual(['Transportasi', 'Makan', 'Biaya transfer', 'Belum dikategorikan']);
    expect(result.undatedPostings).toBe(1);
    expect(buildMonthlyTrend(source, { currency: 'USD', today: '2026-06-15' }).months.map(month => [month.income, month.expense]))
      .toEqual([[0, 0], [0, 0], [0, 15], [0, 1], [0, 0], [0, 0]]);
    expect(buildMonthlyTrend(source, { currency: 'IDR', today: '2026-06-15', walletId: 'a2' }).months.map(month => month.expense))
      .toEqual([0, 0, 8, 0, 0, 0]);
    expect(source).toEqual(before);

    // Every month must agree with the figures the summary already shows for that month.
    for (const currency of ['IDR', 'USD'] as const) for (const walletId of [undefined, ...(currency === 'IDR' ? ['a', 'a2'] : ['b'])]) {
      for (const month of buildMonthlyTrend(source, { currency, today: '2026-06-15', walletId }).months) {
        const report = buildCashflowReport(source, { currency, month: month.month, today: '2026-06-15', period: 'month', walletId });
        expect([month.income, month.expense, new Map(month.categories)])
          .toEqual([report.incomeTotal, report.categoryExpenseTotal, new Map(report.categoryTotals)]);
        expect(month.through).toBe(report.periodEnd);
      }
    }
  });

  it('orders categories by amount with deterministic ties, independent of record order', () => {
    const source = data(...['C', 'A', 'B'].map(key => entry(key, '2026-06-01', 10, { category: key })),
      entry('big', '2026-05-01', 11, { category: 'Z' }), entry('late', '2026-06-02', 1, { category: 'B' }));
    const result = trend(source);
    expect(result.months.at(-1)!.categories).toEqual([['B', 11], ['A', 10], ['C', 10]]);
    expect(result.categories).toEqual(['B', 'Z', 'A', 'C']);
    source.state.entries.reverse();
    expect(trend(source)).toEqual(result);
  });

  it('withholds only the month whose total passes the safe limit', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const source = data(entry('huge', '2026-05-01', max), entry('one', '2026-05-02', 1, { category: 'Lain' }),
      entry('in1', '2026-04-01', max, { type: 'income' }), entry('in2', '2026-04-02', max, { type: 'income' }),
      entry('exact', '2026-03-01', max - 1), entry('fill', '2026-03-02', 1), entry('ok', '2026-06-01', 5));
    const months = trend(source).months;
    expect(months[4]).toMatchObject({ month: '2026-05', income: 0, expense: null, categories: [] });
    expect(months[3]).toMatchObject({ month: '2026-04', income: null, expense: 0 });
    expect(months[2]).toMatchObject({ expense: max, categories: [['Makan', max]] });
    expect(months[5]).toMatchObject({ income: 0, expense: 5, categories: [['Makan', 5]] });
    expect(trend(source).categories).toEqual(['Makan', 'Lain']);
    expect(() => trend(data(entry('fraction', '2026-06-01', 1.5)))).toThrow(RangeError);
    expect(() => trend(data(entry('outside', '2025-06-01', 1.5)))).not.toThrow();
  });

  it('MW-201b: gives income minus spending per month, against the largest distance from zero', () => {
    const months = trend(data(
      entry('pay', '2026-01-10', 1000, { type: 'income', category: 'Gaji' }), entry('rent', '2026-01-20', 250),
      entry('over', '2026-03-05', 400), entry('pay2', '2026-06-01', 100, { type: 'income' }),
    )).months;
    expect(trendDifference(months)).toEqual({ values: [750, 0, -400, 0, 0, 100], largest: 750 });
    expect(trendDifference(months.slice(0, 1))).toBeNull();
    expect(trendDifference(months.slice(1, 2))).toBeNull();
    expect(trendDifference(trend(data()).months)).toBeNull();
    const max = Number.MAX_SAFE_INTEGER;
    expect(trendDifference(trend(data(entry('huge', '2026-05-01', max), entry('one', '2026-05-02', 1))).months)).toBeNull();
  });

  it('rejects a scope it cannot report on', () => {
    const source = data();
    for (const today of ['2026-02-30', '2026-6-15', '']) expect(() => trend(source, today)).toThrow(RangeError);
    expect(() => buildMonthlyTrend(source, { currency: 'bukan' as never, today: '2026-06-15' })).toThrow(RangeError);
    for (const walletId of ['missing', 'cash', 'b']) {
      expect(() => buildMonthlyTrend(source, { currency: 'IDR', today: '2026-06-15', walletId })).toThrow(RangeError);
    }
    for (const months of [0, 1.5, 25, Number.NaN]) {
      expect(() => buildMonthlyTrend(source, { currency: 'IDR', today: '2026-06-15', months })).toThrow(RangeError);
    }
  });
});

describe('MW-324a: transactions left out of the report', () => {
  it('leaves them out of every month, as the report does', () => {
    const source = data(entry('laptop', '2026-06-02', 900, { category: 'Elektronik' }), entry('makan', '2026-06-03', 40),
      entry('titipan', '2026-06-04', 300, { type: 'income', category: 'Lainnya' }));
    const result = buildMonthlyTrend(source, { currency: 'IDR', today: '2026-06-15', excluded: new Set(['laptop', 'titipan']) });
    expect(result.months.at(-1)).toMatchObject({ income: 0, expense: 40, categories: [['Makan', 40]] });
    expect(result.categories).toEqual(['Makan']);
    expect(trend(source).months.at(-1)).toMatchObject({ income: 300, expense: 940 });
  });
});
