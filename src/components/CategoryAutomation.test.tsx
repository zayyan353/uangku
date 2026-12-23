import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: false }), PrivateAmount: ({ value }: { value: number }) => String(value) }));
vi.mock('./Modal', () => ({ default: ({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}><p>{subtitle}</p>{children}</div> }));
const { default: CategoryAutomation } = await import('./CategoryAutomation');

const ledger = (entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank Contoh', kind: 'bank', currency: 'IDR', openingBalance: 100_000 },
] } });
const render = (data: SourceDocument) => renderToStaticMarkup(<CategoryAutomation data={data} settingsRaw={null} settingsError=""
  onSaveSettings={async settings => ({ raw: '', settings })} onApply={async () => true} onClose={() => {}} />);

describe('CategoryAutomation (MW-320)', () => {
  it('says how many wait for a choice without a zero count, and offers the suggestion in one tap', () => {
    const html = render(ledger([
      { id: 'x1', date: '2026-12-20', amount: 25_000, type: 'expense', walletId: 'a', note: 'GRAB contoh', category: 'Belum dikategorikan' },
    ]));
    expect(html).toContain('1 menunggu pilihanmu. Catatan lain tetap belum dikategorikan.');
    expect(html).not.toContain('0 terisi');
    expect(html).toContain('>Pakai Transportasi</button>');
    expect(html).not.toContain('Halaman saran kategori');
  });

  it('puts categories used for spending first in a spending row and income-only ones last', () => {
    const html = render(ledger([
      { id: 'h1', date: '2026-12-01', amount: 9_000, type: 'expense', walletId: 'a', note: 'Warung', category: 'Makan & minum' },
      { id: 'h2', date: '2026-12-01', amount: 900_000, type: 'income', walletId: 'a', note: 'Kantor', category: 'Gaji' },
      { id: 'x1', date: '2026-12-20', amount: 25_000, type: 'expense', walletId: 'a', note: 'GRAB contoh', category: 'Belum dikategorikan' },
    ]));
    const picker = html.slice(html.indexOf('Lewati</option>'));
    expect(picker).toMatch(/^Lewati<\/option><optgroup label="Sering dipakai untuk pengeluaran"><option>Makan &amp; minum<\/option><\/optgroup><optgroup label="Kategori lain">/);
    const others = picker.slice(picker.indexOf('Kategori lain'), picker.indexOf('</select>'));
    expect(others.endsWith('<option>Gaji</option></optgroup>')).toBe(true);
  });

  it('points to Kelola kategori in plain words when nothing can be filled', () => {
    expect(render(ledger([]))).toContain('Tambah kata kunci nama tempat belanja di Kelola kategori');
  });
});
