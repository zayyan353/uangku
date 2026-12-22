import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { InvestmentValues } from '../lib/investmentValues';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ values: {} as InvestmentValues, error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useInvestmentValues', () => ({
  useInvestmentValues: () => ({ values: stored.values, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: FinancialIndependenceCard } = await import('./FinancialIndependenceCard');

const row = (id: string, date: string): Entry => ({ id, date, amount: 10_000, type: 'expense', walletId: 'bank', note: '', category: 'Makan' });
function data(demo = false): SourceDocument {
  return { app: 'uangku', version: 1, demo, state: { version: 1, wallets: [{ id: 'bank', name: 'Bank', kind: 'bank', currency: 'IDR', openingBalance: 0 }],
    entries: [row('a', '2026-07-10'), row('b', '2026-08-10'), row('c', '2026-09-10')] } };
}
const render = (demo = false) => renderToStaticMarkup(<FinancialIndependenceCard data={data(demo)} currency="IDR" today="2026-10-31" />);

describe('MW-159b investment value in the financial independence card', () => {
  it('offers to record a value when none is stored', () => {
    stored.values = {}; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Catat nilai investasi');
    expect(html).not.toContain('data-testid="fi-chart"');
  });

  it('shows the stored value, its monthly income and the crossover year with a chart', () => {
    // Median 100 a month → target 30.000; 10.000 at 10% a year first reaches it after 12 years.
    stored.values = { IDR: { value: 1_000_000, returnBp: 1_000, asOf: '2026-12-03' } }; privacy.hidden = false;
    const html = render();
    expect(html).toContain('data-amount="1000000"');
    expect(html).toContain('data-amount="3333"');
    expect(html).toContain('Perkiraan titik crossover: 12 tahun lagi (sekitar 2038) dengan imbal hasil 10% per tahun tanpa setoran baru.');
    expect(html).toContain('data-testid="fi-chart" data-horizon="17"');
    expect(html).toContain('Ubah nilai investasi');
  });

  it('counts the years from the day an older value was typed, not from today', () => {
    stored.values = { IDR: { value: 1_000_000, returnBp: 1_000, asOf: '2025-06-01' } }; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Perkiraan titik crossover: 12 tahun sejak nilai dicatat (sekitar 2037)');
    expect(html).not.toContain('tahun lagi');
    expect(html).toContain('Saat dicatat');
  });

  it('hides amounts and the chart while amounts are hidden, keeping the year', () => {
    stored.values = { IDR: { value: 1_000_000, returnBp: 1_000, asOf: '2026-12-03' } }; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('fi-chart');
    expect(html).not.toContain('10.000');
    expect(html).toContain('12 tahun lagi');
    privacy.hidden = false;
  });

  it('locks the form when the stored value cannot be read, and leaves sample data without it', () => {
    stored.values = {}; stored.error = 'Nilai investasi tersimpan tidak dapat dibaca. Kolomnya dikunci agar nilai lama tidak tertimpa.';
    const locked = render();
    expect(locked).toContain('tidak dapat dibaca');
    expect(locked).not.toContain('Catat nilai investasi');
    stored.error = '';
    const demo = render(true);
    expect(demo).toContain('Nilai investasi bisa dicatat setelah kamu memakai data sendiri.');
    expect(demo).not.toContain('data-testid="fi-investment"');
  });
});

describe('MW-230a contributions per month', () => {
  it('stays folded and computes nothing until asked', () => {
    stored.values = {}; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Lihat kontribusi per bulan');
    expect(html).not.toContain('fi-contribution-row');
  });
});

describe('MW-221a scenario sliders in the financial independence card', () => {
  it('starts from the recorded value and return and says when the number is reached', () => {
    // Median 100 a month → target 30.000; 10.000 at 10%, plus 20 a month.
    stored.values = { IDR: { value: 1_000_000, returnBp: 1_000, asOf: '2026-12-03' } }; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Coba skenario');
    expect(html).toContain('Mulai dari nilai investasi yang kamu catat.');
    expect(html).toContain('data-testid="fi-scenario-target" data-amount="3000000"');
    expect(html).toContain('data-testid="fi-scenario-deposit" data-amount="2000"');
    expect(html).toMatch(/data-testid="fi-scenario-months" data-months="\d+">Tercapai dalam sekitar \d+ tahun/);
    expect(html).toContain('type="range"');
    expect(html).toContain('value="1000"');
    expect(html).not.toContain('>Kembalikan</button>');
  });

  it('starts from zero without a value, and keeps amounts out of the page when they are hidden', () => {
    stored.values = {}; stored.error = ''; privacy.hidden = true;
    const html = render();
    expect(html).toContain('Mulai dari nol');
    expect(html).not.toMatch(/fi-scenario-[a-z]+" data-amount=/);
    expect(html).toContain('aria-valuetext="20% dari pengeluaran bulanan"');
    privacy.hidden = false;
  });

  it('shows the scenario in the sample data too, from zero', () => {
    stored.values = { IDR: { value: 1_000_000, returnBp: 1_000, asOf: '2026-12-03' } };
    expect(render(true)).toContain('Mulai dari nol');
  });
  it('quiets the value while the number has data behind it (MW-263)', () => {
    const html = render();
    const quiet = /class="stat-value is-empty"[^>]*>Belum cukup data</.test(html);
    const real = /class="stat-value" [^>]*data-amount=/.test(html);
    expect(quiet !== real).toBe(true);
  });
});
