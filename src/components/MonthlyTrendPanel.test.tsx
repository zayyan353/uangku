import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import * as trendModule from '../lib/monthlyTrend';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../lib/monthlyTrend', async importOriginal => {
  const actual = await importOriginal<typeof import('../lib/monthlyTrend')>();
  return { ...actual, buildMonthlyTrend: vi.fn(actual.buildMonthlyTrend) };
});
const { default: MonthlyTrendPanel, MonthlyTrendTable, MonthlyTrendView } = await import('./MonthlyTrendPanel');

function entry(id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id, date, amount, type: 'expense', walletId: 'a', note: 'Sintetis', category: 'Makan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  ] } };
}
const table = (source: SourceDocument, today = '2026-06-15') =>
  renderToStaticMarkup(<MonthlyTrendTable trend={trendModule.buildMonthlyTrend(source, { currency: 'IDR', today })} />);
const widths = (html: string) => [...html.matchAll(/trend-bar (income|expense)" style="width:([\d.]+)%"/g)].map(match => [match[1], match[2]]);

describe('MW-131b monthly trend panel', () => {
  it('starts folded and does not compute the trend until it is opened', () => {
    vi.mocked(trendModule.buildMonthlyTrend).mockClear();
    const html = renderToStaticMarkup(<MonthlyTrendPanel data={data(entry('x', '2026-06-01', 500))} currency="IDR" today="2026-06-15" />);
    expect(trendModule.buildMonthlyTrend).not.toHaveBeenCalled();
    expect(html).toContain('Tren 6 bulan');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-trend-fold="true"');
    expect(html).not.toContain('<table');
  });

  it('lists six months oldest first with bars measured against the largest amount in the table', () => {
    const html = table(data(
      entry('pay', '2026-01-10', 1000, { type: 'income', category: 'Gaji' }),
      entry('rent', '2026-01-20', 250),
      entry('small', '2026-05-03', 1),
      entry('now', '2026-06-15', 500),
      entry('later', '2026-06-16', 999_999),
    ));
    expect([...html.matchAll(/data-month="([\d-]+)"/g)].map(match => match[1]))
      .toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
    // A tiny amount keeps a visible sliver; a date after today is not counted.
    expect(widths(html)).toEqual([['income', '100.0'], ['expense', '25.0'], ['expense', '2.0'], ['expense', '50.0']]);
    expect(html).toContain('<td data-trend="income" data-amount="1000">');
    expect(html).toContain('<td data-trend="expense" data-amount="500">');
    expect(html).toContain('Jan 2026</th>');
    expect(html).toContain('Jun 2026<small class="trend-partial">sampai 15 Jun 2026</small>');
    expect(html.match(/trend-partial/g)).toHaveLength(1);
    // An empty side is a dash that a screen reader still hears as zero.
    expect(html.match(/data-amount="0"/g)).toHaveLength(8);
    expect(html).toContain('Panjang batang dibandingkan dengan angka terbesar di tabel ini.');
  });

  it('says so when six months hold nothing, and marks a month past the safe limit instead of drawing it', () => {
    const empty = table(data(entry('old', '2025-12-31', 77)));
    expect(empty).not.toContain('<table');
    expect(empty).toContain('Belum ada pemasukan atau pengeluaran terkonfirmasi dalam rentang ini.');
    expect(empty).not.toContain('Panjang batang');

    const big = table(data(entry('big-1', '2026-04-01', Number.MAX_SAFE_INTEGER), entry('big-2', '2026-04-02', 1), entry('ok', '2026-05-01', 40)));
    expect(big).toContain('<td data-trend="expense"><span class="cashflow-none">Terlalu besar</span></td>');
    expect(widths(big)).toEqual([['expense', '100.0']]);
    expect(big).toContain('melampaui batas hitung aplikasi');
  });

  it('MW-201a: draws the same months as a chart above the table, heights against the largest amount', () => {
    const html = table(data(
      entry('pay', '2026-01-10', 1000, { type: 'income', category: 'Gaji' }),
      entry('rent', '2026-01-20', 250),
      entry('now', '2026-06-15', 500),
    ));
    expect(html.indexOf('data-testid="trend-chart"')).toBeLessThan(html.indexOf('data-testid="trend-table"'));
    expect([...html.matchAll(/data-chart-month="([\d-]+)"/g)].map(match => match[1]))
      .toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
    expect([...html.matchAll(/trend-col-bar (income|expense)" data-kind="\w+" style="height:([\d.]+)%"/g)].map(match => [match[1], match[2]]).slice(0, 2))
      .toEqual([['income', '100.0'], ['expense', '25.0']]);
    expect(html).toContain('Grafik pemasukan dan pengeluaran per bulan, Jan 2026 sampai Jun 2026.');
    expect(html).toContain('trend-col partial');
    expect(html).toContain('>Jan 26</span>');
    // MW-201b: income minus spending as a line under the bars, against its largest distance from zero.
    expect(html).toContain('data-testid="trend-difference"');
    expect(html).toContain('data-values="750 0 0 0 0 -500"');
    expect(html).toMatch(/points="8\.33,3\.00 25\.00,20\.00 [^"]* 91\.67,31\.33"/);
    expect(html).toContain('Garis di bawahnya menunjukkan selisih pemasukan dikurangi pengeluaran.');
    expect(html).toContain('Selisih (di atas garis putus-putus berarti pemasukan lebih besar)');
  });

  it('draws no bars and exposes no amounts while amounts are hidden', () => {
    privacy.hidden = true;
    try {
      const html = table(data(entry('pay', '2026-01-10', 1000, { type: 'income', category: 'Gaji' }), entry('rent', '2026-01-20', 250)));
      expect(html).not.toContain('trend-bar');
      expect(html).not.toContain('data-amount');
      expect(html).not.toMatch(/1\.000|250/);
      expect(html).toContain('IDR •••••');
      expect(html).not.toContain('Panjang batang');
      expect(html).not.toContain('trend-chart');
    } finally { privacy.hidden = false; }
  });

  describe('MW-131c one category across the six months', () => {
    const source = () => data(
      entry('pay', '2026-01-10', 9000, { type: 'income', category: 'Gaji' }),
      entry('food-jan', '2026-01-20', 200),
      entry('book-jan', '2026-01-21', 1000, { category: 'Pendidikan' }),
      entry('food-mar-1', '2026-03-02', 300),
      entry('food-mar-2', '2026-03-30', 100),
      entry('food-jun', '2026-06-15', 4),
      entry('blank', '2026-06-01', 50, { category: '  ' }),
    );
    const view = (category: string, source_ = source()) => renderToStaticMarkup(<MonthlyTrendView
      trend={trendModule.buildMonthlyTrend(source_, { currency: 'IDR', today: '2026-06-15' })} category={category} onCategory={() => undefined} />);
    const amounts = (html: string) => [...html.matchAll(/<td data-trend="category"(?: data-amount="(\d+)")?>/g)].map(match => match[1]);

    it('offers every category with spending in the window, largest first, and starts on the totals', () => {
      const html = view('');
      expect(html).toContain('aria-label="Kategori tren"');
      expect([...html.matchAll(/<option value="([^"]*)"( selected="")?>([^<]*)<\/option>/g)].map(match => [match[1], match[3], Boolean(match[2])])).toEqual([
        ['', 'Semua pemasukan dan pengeluaran', true], ['Pendidikan', 'Pendidikan', false], ['Makan', 'Makan', false], ['Belum dikategorikan', 'Belum dikategorikan', false]]);
      // Nothing chosen: the MW-131b table is unchanged.
      expect(html).toContain('<th scope="col">Pemasukan</th><th scope="col">Pengeluaran</th>');
      expect(html).toContain('<td data-trend="income" data-amount="9000">');
      expect(html).not.toContain('data-trend="category"');
    });

    it('shows the chosen category month by month with bars measured against its own largest month', () => {
      const html = view('Makan');
      expect(html).toContain('<option value="Makan" selected="">Makan</option>');
      expect(html).toContain('data-category="Makan"');
      expect([...html.matchAll(/data-month="([\d-]+)"/g)].map(match => match[1]))
        .toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
      expect(amounts(html)).toEqual(['200', '0', '400', '0', '0', '4']);
      expect(widths(html)).toEqual([['expense', '50.0'], ['expense', '100.0'], ['expense', '2.0']]);
      expect(html).not.toContain('data-trend="income"');
      expect(html).not.toContain('Pemasukan</th>');
      expect(html).toContain('Jun 2026<small class="trend-partial">sampai 15 Jun 2026</small>');
      expect(html).toContain('Hanya pengeluaran “Makan” yang terkonfirmasi');
      expect(html).toContain('Panjang batang dibandingkan dengan bulan terbesar kategori ini.');
      expect(html).not.toContain('trend-difference');
    });

    it('falls back to the totals for a category that has no spending in this window', () => {
      const html = view('Liburan');
      expect(html).toContain('<option value="" selected="">');
      expect(html).toContain('data-trend="income"');
      expect(html).not.toContain('data-trend="category"');
    });

    it('offers no choice without spending, marks a month past the safe limit, and hides amounts in privacy mode', () => {
      const incomeOnly = view('', data(entry('pay', '2026-01-10', 9000, { type: 'income', category: 'Gaji' })));
      expect(incomeOnly).not.toContain('<select');
      expect(incomeOnly).toContain('data-trend="income"');

      const big = view('Makan', data(entry('big-1', '2026-04-01', Number.MAX_SAFE_INTEGER), entry('big-2', '2026-04-02', 1), entry('ok', '2026-05-01', 40)));
      expect(big).toContain('<td data-trend="category"><span class="cashflow-none">Terlalu besar</span></td>');
      expect(widths(big)).toEqual([['expense', '100.0']]);
      expect(big).toContain('melampaui batas hitung aplikasi');

      privacy.hidden = true;
      try {
        const html = view('Makan');
        expect(html).toContain('<option value="Makan" selected="">Makan</option>');
        expect(html).not.toContain('trend-bar');
        expect(html).not.toContain('data-amount');
        expect(html).not.toMatch(/200|400/);
        expect(html).toContain('IDR •••••');
      } finally { privacy.hidden = false; }
    });
  });
});
