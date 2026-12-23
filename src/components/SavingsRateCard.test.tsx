import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: privacy.hidden }) }));
const { default: SavingsRateCard, rateText } = await import('./SavingsRateCard');

afterEach(() => { privacy.hidden = false; });

// Sample data only.
const entry = (id: string, amount: number, type: 'income' | 'expense', date: string) =>
  ({ id, amount, type, date, walletId: 'bank', category: type === 'income' ? 'Gaji' : 'Belanja', note: `Contoh ${id}` });
const data = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }], entries: [
    entry('in-11', 4_000_000, 'income', '2026-11-01'), entry('out-11', 3_000_000, 'expense', '2026-11-10'),
    entry('in-10', 2_000_000, 'income', '2026-10-01'), entry('out-10', 2_500_000, 'expense', '2026-10-10'),
  ] },
} as SourceDocument;

describe('SavingsRateCard', () => {
  it('lists the newest month first with the percent and the amounts', () => {
    const html = renderToStaticMarkup(<SavingsRateCard data={data} currency="IDR" today="2026-12-15" />);
    expect(html).toContain('Rasio tabungan');
    expect(html).toContain('aria-pressed="true">6 bulan</button>');
    expect([...html.matchAll(/data-month="([^"]+)"/g)].map(match => match[1])).toEqual(['2026-12', '2026-11', '2026-10', '2026-09', '2026-08', '2026-07']);
    expect(html).toContain('data-month="2026-11" data-rate="25"');
    expect(html).toContain('data-month="2026-10" data-rate="-25"');
    expect(html).toContain('Minus 25%');
    expect(html).toContain(`Sisa ${formatMoney(1_000_000, 'IDR')} dari pemasukan ${formatMoney(4_000_000, 'IDR')}`);
    // (1.000.000 − 500.000) / 6.000.000
    expect(html).toContain('data-average="8" data-months="2"');
    expect(html).toContain('Rata-rata 2 bulan penuh: 8% pemasukan tidak terpakai.');
  });

  it('keeps the percent and hides the amounts in privacy mode', () => {
    privacy.hidden = true;
    const html = renderToStaticMarkup(<SavingsRateCard data={data} currency="IDR" today="2026-12-15" />);
    expect(html).toContain('>25%<');
    expect(html).not.toContain('Sisa');
    expect(html).not.toContain('Rp');
  });

  it('says so in one line when nothing was recorded in the range (MW-277)', () => {
    const empty = { ...data, state: { ...data.state, entries: [] } } as SourceDocument;
    const html = renderToStaticMarkup(<SavingsRateCard data={empty} currency="IDR" today="2026-12-15" />);
    expect(html).toContain('data-testid="savings-rate-empty"');
    expect(html).toContain('Belum ada pemasukan atau pengeluaran IDR dalam 6 bulan terakhir.');
    expect(html).not.toContain('Tanpa pemasukan');
    expect(html).not.toContain('data-testid="savings-rate-row"');
  });

  it('says what went out in a month with spending and no income (MW-310)', () => {
    const spent = { ...data, state: { ...data.state, entries: [...data.state.entries, entry('out-09', 750_000, 'expense', '2026-09-10')] } } as SourceDocument;
    const html = renderToStaticMarkup(<SavingsRateCard data={spent} currency="IDR" today="2026-12-15" />);
    expect(html).toContain(`Keluar ${formatMoney(750_000, 'IDR')} tanpa pemasukan`);
    privacy.hidden = true;
    expect(renderToStaticMarkup(<SavingsRateCard data={spent} currency="IDR" today="2026-12-15" />)).not.toContain('Keluar');
  });

  it('words a month without income', () => {
    expect(rateText({ rate: null, income: 0 })).toBe('Tanpa pemasukan');
    expect(rateText({ rate: null, income: null })).toBe('Belum terhitung');
    expect(rateText({ rate: 0, income: 10 })).toBe('0%');
  });
});
