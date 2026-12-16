import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { PayPeriodSetting } from '../lib/payPeriod';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ setting: null as PayPeriodSetting | null, error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/usePayPeriod', () => ({
  usePayPeriod: () => ({ setting: stored.setting, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: PayPeriodCard } = await import('./PayPeriodCard');

// Sample data only.
const entries = [
  { id: 'old', type: 'expense', date: '2026-11-24', walletId: 'bank', amount: 90_000_000, category: 'Makan', note: '' },
  { id: 'meal', type: 'expense', date: '2026-11-26', walletId: 'bank', amount: 30_000_000, category: 'Makan', note: '' },
  { id: 'fun', type: 'expense', date: '2026-12-10', walletId: 'bank', amount: 20_000_000, category: 'Hiburan', note: '' },
] as Entry[];
const data: SourceDocument = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 1_000_000_000 }] },
} as SourceDocument;
const render = (demo = false) => renderToStaticMarkup(<PayPeriodCard demo={demo} data={data} currency="IDR" today="2026-12-15"
  budgets={{ Makan: 50_000_000, Hiburan: 10_000_000 }} totalLimit={100_000_000} />);

describe('MW-189a pay period card', () => {
  it('explains the setting and offers to set it, and nothing with sample data', () => {
    stored.setting = null; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Atur tanggal gajian');
    expect(html).toContain('Kalau gajian tidak tanggal 1');
    expect(html).not.toContain('pay-period-spent');
    const demo = render(true);
    expect(demo).toContain('bisa diatur setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Atur tanggal gajian');
  });

  it('shows the current pay period, its spending and the limits measured over it', () => {
    stored.setting = { startDay: 25 }; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('25 Nov 2026 sampai 24 Des 2026');
    expect(html).toContain('Gajian berikutnya 25 Des 2026, 10 hari lagi · tiap tanggal 25');
    expect(html).toContain('data-testid="pay-period-spent" data-amount="50000000"');
    expect(html).toContain('Sisa batas seluruh pengeluaran');
    expect(html).toContain('data-testid="pay-period-total-left" data-amount="50000000"');
    expect(html).toMatch(/data-over="false"><dt>Makan: sisa<\/dt><dd data-amount="20000000">/);
    expect(html).toMatch(/data-over="true"><dt>Hiburan: lewat<\/dt><dd data-amount="10000000">/);
    expect(html).toContain('Ubah tanggal gajian');
  });

  it('hides amounts while amounts are hidden', () => {
    stored.setting = { startDay: 25 }; stored.error = ''; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('IDR •••••');
  });

  it('shows the stored-value error and offers nothing to change', () => {
    stored.setting = null; stored.error = 'Periode gajian tersimpan tidak dapat dibaca.'; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Periode gajian tersimpan tidak dapat dibaca.');
    expect(html).not.toContain('Atur tanggal gajian');
  });
});
