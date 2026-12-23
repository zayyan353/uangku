import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { MonthLock } from '../lib/monthLocks';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ rows: [] as MonthLock[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useMonthLocks', () => ({ useMonthLocks: () => ({ rows: store.rows, error: store.error, raw: null, save: async () => undefined }) }));
const { default: MonthLocksCard } = await import('./MonthLocksCard');

// Synthetic records only.
const entry = (id: string, date: string, amount: number): Entry => ({ id, date, amount, type: 'expense', walletId: 'a', note: 'Sintetis', category: 'Makan' });
const data: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [entry('e1', '2026-10-05', 200_000), entry('e2', '2026-11-02', 100_000)], wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
  { id: 'b', name: 'Tunai B', kind: 'cash', currency: 'IDR', openingBalance: 0 },
] } };
const render = () => renderToStaticMarkup(<MonthLocksCard data={data} today="2026-12-10" />);

describe('MW-343c month locks card', () => {
  it('shows the closing balance of the newest ended month before it is locked', () => {
    store.rows = []; privacy.hidden = false;
    const html = render();
    expect(html).toContain('<option value="2026-11" selected="">');
    expect(html).toContain('Saldo akhir November 2026 di catatan: ' + 'Rp');
    expect(html).toContain('Kunci hanya kalau angka ini sama dengan rekening koran.');
    expect(html).not.toContain('month-lock-rows');
  });

  it('lists the locks, says whether the records still match, and leaves locked months out of the picker', () => {
    store.rows = [
      { id: 'l1', walletId: 'a', month: '2026-11', lockedOn: '2026-12-01', closing: 700_000 },
      { id: 'l2', walletId: 'a', month: '2026-10', lockedOn: '2026-12-01', closing: 1 },
      { id: 'gone', walletId: 'deleted', month: '2026-10', lockedOn: '2026-12-01', closing: 1 },
    ];
    const html = render();
    expect(html.match(/data-testid="month-lock-row"/g)).toHaveLength(2);
    expect(html).toContain('data-month="2026-11" data-matches="true"');
    expect(html).toContain('data-month="2026-10" data-matches="false"');
    expect(html).toContain('aria-label="Buka kunci November 2026 di Bank A"');
    expect(html).not.toContain('<option value="2026-11"');
    expect(html).toContain('<option value="2026-09" ');
    privacy.hidden = true;
    const hidden = render();
    expect(hidden).toContain('November 2026 di Dompet 1');
    expect(hidden).not.toContain('Bank A');
    expect(hidden).toContain('IDR •••••');
    privacy.hidden = false;
  });

  it('locks the form while the stored locks cannot be read', () => {
    store.rows = []; store.error = 'Kunci bulan tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('month-lock-form');
    store.error = '';
  });
});
