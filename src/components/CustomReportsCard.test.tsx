import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { SavedReport } from '../lib/customReports';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ rows: [] as SavedReport[], error: '' }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? '•••' : value}</span>,
}));
vi.mock('../hooks/useCustomReports', () => ({
  useCustomReports: () => ({ rows: stored.rows, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: CustomReportsCard } = await import('./CustomReportsCard');

// Sample data only.
const entries: Entry[] = [
  { id: 'a', date: '2026-11-03', type: 'expense', walletId: 'bank', amount: 30_000, category: 'Makan', note: 'Makan siang' },
  { id: 'b', date: '2026-12-02', type: 'expense', walletId: 'cash', amount: 20_000, category: 'Transport', note: 'Bus' },
  { id: 'c', date: '2026-12-05', type: 'income', walletId: 'bank', amount: 90_000, category: 'Gaji', note: 'Gaji' },
];
const data = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
  { id: 'cash', name: 'Dompet contoh', currency: 'TRY', kind: 'cash', openingBalance: 0 },
] } } as SourceDocument;
const render = () => renderToStaticMarkup(<CustomReportsCard data={data} currency="TRY" today="2026-12-16" />);

describe('MW-339b: CustomReportsCard', () => {
  it('opens on spending by category over the last 3 months as bars, with a name to save it', () => {
    privacy.hidden = false; stored.rows = []; stored.error = '';
    const html = render();
    expect(html).toContain('Laporan buatan sendiri');
    expect(html).toContain('Total pengeluaran 1 Okt 2026 sampai 16 Des 2026: <span>50000</span>, dari 2 transaksi.');
    expect(html).toMatch(/data-key="Makan" data-amount="30000"><span class="custom-report-label">Makan<\/span>/);
    expect(html).toContain('width:67%');
    expect(html).toContain('Simpan laporan');
    expect(html).not.toContain('Laporan tersimpan');
    expect(html).not.toContain('Mata uang laporan');
  });

  it('lists saved reports to open, and locks saving when the stored list is unreadable', () => {
    stored.rows = [{ id: 'r1', name: 'Makan per bulan', measure: 'expense', group: 'month', currency: 'TRY', range: { last: 6 }, shape: 'bars' }];
    expect(render()).toContain('<option value="r1">Makan per bulan</option>');
    stored.rows = []; stored.error = 'Laporan buatan sendiri tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('role="alert">Laporan buatan sendiri tersimpan tidak dapat dibaca.');
    expect(html).not.toContain('Simpan laporan');
    stored.error = '';
  });

  it('hides amounts in privacy mode', () => {
    privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('50000');
    expect(html).not.toContain('data-amount');
    // MW-354b: the bars would show how the amounts compare, so they go too.
    expect(html).not.toContain('spending-pattern-bar');
    privacy.hidden = false;
    expect(render()).toContain('spending-pattern-bar');
  });
});
