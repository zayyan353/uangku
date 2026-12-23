import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const week = vi.hoisted(() => ({ setting: null as import('../lib/weekStart').WeekStart | null }));
vi.mock('../hooks/useWeekStart', () => ({ useWeekStart: () => ({ setting: week.setting, raw: null, error: '', save: async () => undefined }) }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    maskedMoney: (currency: string) => `${currency} •••••`,
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
const { default: WeeklyRecapCard } = await import('./WeeklyRecapCard');

// Sample data only, in minor units. 16 December 2026 is a Wednesday.
const today = '2026-12-16';
function entry(id: string, amount: number, date: string, patch: Partial<Entry> = {}): Entry {
  return { id, amount, type: 'expense', category: 'Makan', note: '', walletId: 'bank', date, ...patch };
}
function source(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
  ] } };
}
const sample = () => source(
  entry('p1', 10_000, '2026-12-07', { note: 'Kafe Contoh' }), entry('p2', 10_000, '2026-12-08', { note: 'Kafe Contoh' }),
  entry('n1', 15_000, '2026-12-14', { note: 'Kafe Contoh' }), entry('n2', 9_000, '2026-12-15', { note: 'Kafe Contoh' }),
  entry('n3', 40_000, today, { note: 'Toko Contoh', category: 'Belanja' }),
);
const render = (data = sample()) => renderToStaticMarkup(<WeeklyRecapCard data={data} currency="TRY" today={today} />);

afterEach(() => { privacy.hidden = false; week.setting = null; });

describe('MW-204a WeeklyRecapCard', () => {
  it('shows the current week with its days, change, categories, biggest purchase and most frequent place', () => {
    const html = render();
    expect(html).toContain('Rekap mingguan · TRY');
    expect(html.match(/data-testid="recap-week"/g)).toHaveLength(12);
    expect(html).toContain('Minggu ini, 14–20 Des 2026');
    expect(html).toContain('data-testid="recap-total" data-amount="64000"');
    expect(html).toContain('Naik 220% dari minggu lalu sampai hari yang sama.');
    expect(html.match(/data-testid="recap-day"/g)).toHaveLength(7);
    expect(html.match(/class="recap-future"/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Kamis: belum lewat"');
    expect(html).toContain('<span>Belanja</span>');
    expect(html).toContain('Toko Contoh · 16 Des 2026');
    expect(html).toContain('data-testid="recap-frequent" data-count="2"');
    expect(html).toContain('Kafe Contoh · 2 kali');
  });

  it('says so in one line when nothing has been spent in the twelve weeks (MW-277)', () => {
    const html = render(source());
    expect(html).toContain('data-testid="weekly-recap-empty"');
    expect(html).toContain('Belum ada pengeluaran TRY dalam 12 minggu terakhir.');
    expect(html).not.toContain('data-testid="recap-week"');
    expect(html).not.toContain('data-testid="recap-biggest"');
  });

  it('keeps the weeks when only an earlier week had spending', () => {
    const html = render(source(entry('old', 10_000, '2026-12-01')));
    expect(html.match(/data-testid="recap-week"/g)).toHaveLength(12);
    expect(html).toContain('Belum ada pengeluaran minggu ini.');
  });

  it('hides amounts and notes in privacy mode', () => {
    privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('64.000');
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('Toko Contoh');
    expect(html).not.toContain('Kafe Contoh');
    expect(html).toContain('Satu tempat · 2 kali');
  });
  it('labels each week by its first day and names the month only where one starts (MW-263)', () => {
    const labels = [...render().matchAll(/<span class="recap-week-label">(.*?)<\/span>/g)].map(match => match[1].replace(/<\/?small>/g, ' ').trim());
    expect(labels).toHaveLength(12);
    expect(labels[0]).toMatch(/^\d+ \S+$/);
    expect(labels.at(-1)).toBe('14');
    expect(labels.filter(label => label.includes(' '))).toHaveLength(4);
    expect(labels).toContain('7 Des');
  });
});

describe('MW-344b: WeeklyRecapCard follows the chosen first day', () => {
  it('names the days from Saturday', () => {
    week.setting = { first: 'sabtu' };
    const html = render();
    const names = [...html.matchAll(/recap-day-name" aria-hidden="true">([^<]+)</g)].map(match => match[1]);
    expect(names).toEqual(['Sab', 'Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum']);
    expect(html).toContain('aria-label="Sabtu: ');
  });
});
