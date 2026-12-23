import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    maskedMoney: (currency: string) => `${currency} •••••`,
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
const { default: MonthlyRecapCard } = await import('./MonthlyRecapCard');

// Sample data only, in minor units.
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
  entry('oi', 500_000, '2026-10-01', { type: 'income', category: 'Gaji' }),
  entry('o1', 150_000, '2026-10-05'), entry('o2', 100_000, '2026-10-09', { category: 'Transport' }),
  entry('ni', 550_000, '2026-11-01', { type: 'income', category: 'Gaji' }),
  entry('n1', 120_000, '2026-11-05'), entry('n2', 110_000, '2026-11-09', { category: 'Transport' }),
  entry('n3', 80_000, '2026-11-20', { category: 'Hiburan' }),
  entry('d1', 90_000, '2026-12-02'),
);
const render = (data = sample()) => renderToStaticMarkup(<MonthlyRecapCard data={data} currency="TRY" today={today} />);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

afterEach(() => { privacy.hidden = false; });

describe('MW-349a MonthlyRecapCard', () => {
  it('opens on the last finished month with income, spending, the top categories and the biggest changes', () => {
    const html = render(), words = text(html);
    expect(html).toMatch(/<option value="2026-11" selected="">November 2026<\/option><option value="2026-10">Oktober 2026<\/option><\/select>/);
    expect(html).not.toContain('Desember 2026');
    expect(html).toContain('data-testid="monthly-recap-income" data-amount="550000"');
    expect(html).toContain('data-testid="monthly-recap-expense" data-amount="310000"');
    expect(html).toContain('data-testid="monthly-recap-net" data-amount="240000"');
    expect(words).toContain('Naik 10% dari Oktober.');
    expect(words).toContain('Naik 24% dari Oktober.');
    expect(words).toContain('Makan ₺1.200 39% dari pengeluaran · Oktober ₺1.500');
    expect(words).toContain('Hiburan ₺800 26% dari pengeluaran · tidak ada di Oktober');
    expect(html).toContain('data-testid="monthly-recap-rise" data-amount="80000"');
    expect(html).toContain('data-testid="monthly-recap-fall" data-amount="-30000"');
    expect(words).toContain('Paling naik Hiburan · +₺800 (tidak ada di Oktober)');
    expect(words).toContain('Paling turun Makan · −₺300 (Oktober ₺1.500)');
  });

  it('hides every amount while amounts are hidden', () => {
    privacy.hidden = true;
    const html = render();
    expect(html).not.toMatch(/data-amount="/);
    expect(text(html)).not.toMatch(/₺\d/);
  });

  it('says when no finished month has anything yet', () => {
    const html = render(source(entry('d1', 90_000, '2026-12-02')));
    expect(html).toContain('data-testid="monthly-recap-empty"');
    expect(html).not.toContain('Bulan rekap');
  });
});
