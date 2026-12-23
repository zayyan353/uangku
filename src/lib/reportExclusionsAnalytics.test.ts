import { describe, expect, it } from 'vitest';
import { aiSummaryText } from './aiSummaryText';
import type { Entry } from './finance';
import { financialIndependenceTarget } from './financialIndependence';
import { kakeiboReport } from './kakeibo';
import { noSpendMonth } from './noSpend';
import { personalInflation } from './personalInflation';
import type { SourceDocument } from './sourceModel';
import { buildSpendingCalendar, dailySpending } from './spendingCalendar';
import { weekStatus } from './weeklyBudget';
import { weeklyRecap } from './weeklyRecap';
import { yearEndProjection } from './yearEndProjection';
import { buildYearRecap } from './yearRecap';

// Synthetic data only.
function entry(id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id, date, amount, type: 'expense', walletId: 'a', note: 'Sintetis', category: 'Makan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  ] } };
}

const LAPTOP = 'laptop', GIFT = 'titipan';
const excluded = new Set([LAPTOP, GIFT]);
const source = data(
  entry(LAPTOP, '2026-12-08', 9_000_000, { category: 'Elektronik' }),
  entry('makan', '2026-12-09', 40_000),
  entry(GIFT, '2026-12-10', 500_000, { type: 'income', category: 'Lainnya' }),
  entry('gaji', '2026-12-01', 1_000_000, { type: 'income', category: 'Gaji' }),
);
const TODAY = '2026-12-10';

describe('MW-324b: analysis cards leave excluded rows out', () => {
  it('daily spending, the spending calendar, the week budget and no-spend days skip them', () => {
    expect([...dailySpending(source, 'IDR', '2026-12-01', TODAY, excluded).keys()]).toEqual(['2026-12-09']);
    expect(dailySpending(source, 'IDR', '2026-12-01', TODAY).get('2026-12-08')?.total).toBe(9_000_000);
    const calendar = buildSpendingCalendar(source, 'IDR', TODAY, 2026, excluded);
    expect(calendar.find(day => day.date === '2026-12-08')).toMatchObject({ total: 0, level: 0 });
    expect(weekStatus(source, 'IDR', TODAY, 100_000, excluded).spent).toBe(40_000);
    const month = noSpendMonth(source, 'IDR', '2026-12', TODAY, [], undefined, excluded);
    expect(month.days.find(day => day.date === '2026-12-08')?.state).toBe('clear');
    expect(noSpendMonth(source, 'IDR', '2026-12', TODAY, []).days.find(day => day.date === '2026-12-08')?.state).toBe('spent');
  });

  it('the weekly recap, the monthly reflection and the year recap skip them', () => {
    expect(weeklyRecap(source, 'IDR', TODAY, undefined, undefined, excluded).at(-1)?.total).toBe(40_000);
    expect(kakeiboReport(source, 'IDR', '2026-12', null, undefined, undefined, excluded))
      .toMatchObject({ income: 1_000_000, expense: 40_000 });
    expect(buildYearRecap(source, 'IDR', TODAY, excluded)).toMatchObject({ income: 1_000_000, spending: 40_000 });
  });

  it('the AI summary leaves them out and says how much was left out', () => {
    const text = aiSummaryText(source, { currency: 'IDR', month: '2026-12', today: TODAY, excluded });
    expect(text).toContain('Pengeluaran: Rp 400\n');
    expect(text).toContain('Dikecualikan dari laporan oleh pemilik, jadi tidak ikut di atas: pengeluaran Rp 90.000 · pemasukan Rp 5.000.');
    expect(aiSummaryText(source, { currency: 'IDR', month: '2026-12', today: TODAY })).not.toContain('Dikecualikan');
  });

  it('projections and personal inflation read the usual months without them', () => {
    const months = data(...['2026-08', '2026-09', '2026-10', '2026-11'].flatMap(month => [
      entry(`makan-${month}`, `${month}-05`, 100_000), entry(`gaji-${month}`, `${month}-01`, 300_000, { type: 'income', category: 'Gaji' }),
    ]), entry(LAPTOP, '2026-10-08', 9_000_000, { category: 'Elektronik' }));
    expect(financialIndependenceTarget(months, 'IDR', TODAY, excluded).monthlyMedian).toBe(100_000);
    const projection = yearEndProjection(months, 'IDR', TODAY, 0, undefined, excluded);
    expect(projection.averageNet).toBe(200_000);
    expect(yearEndProjection(months, 'IDR', TODAY, 0).averageNet).toBeLessThan(0);
    expect(personalInflation(months, 'IDR', TODAY, undefined, excluded)).toEqual(personalInflation(
      data(...months.state.entries.filter(row => row.id !== LAPTOP)), 'IDR', TODAY));
  });
});
