import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { WalletInterest } from '../lib/walletInterest';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ rows: [] as WalletInterest[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    maskedMoney: (currency: string) => `${currency} •••••`,
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useWalletInterest', () => ({
  useWalletInterest: () => ({ rows: stored.rows, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: InterestCard } = await import('./InterestCard');

// Sample data only.
const entries = [
  { id: 'i1', type: 'income', date: '2026-12-15', walletId: 'tabungan', amount: 1_000_000, category: 'Bunga', note: '' },
] as Entry[];
const data: SourceDocument = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries, wallets: [
    { id: 'tabungan', name: 'Tabungan contoh', currency: 'IDR', kind: 'bank', openingBalance: 999_000_000 },
    { id: 'deposito', name: 'Deposito contoh', currency: 'IDR', kind: 'bank', openingBalance: 500_000_000 },
  ] },
} as SourceDocument;
const render = () => renderToStaticMarkup(<InterestCard data={data} today="2026-12-23" />);
const plain = (html: string) => html.replace(/[\u00a0\u202f]/g, ' ');

describe('MW-334a interest card', () => {
  it('explains itself and offers to add a rate before one is stored', () => {
    stored.rows = []; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Isi bunga per tahun dan potongan pajak dompet tabungan atau deposito.');
    expect(html).toContain('>Tambah bunga dompet</button>');
    expect(html).not.toContain('interest-list');
  });

  it("sets this month's estimate against the interest recorded, and runs a deposit to its maturity", () => {
    privacy.hidden = false; stored.error = '';
    stored.rows = [{ walletId: 'tabungan', rate: 3650, tax: 1500 }, { walletId: 'deposito', rate: 3650, maturesOn: '2027-01-02' }];
    const html = plain(render());
    // 10 000 000,00 at 36,5% for 31 days is 310 000,00 gross, 263 500,00 after 15% tax; 10 000,00 is recorded.
    expect(html).toContain('36,5% per tahun · pajak 15%');
    expect(html).toContain('data-testid="interest-month" data-amount="26350000"');
    expect(html).toContain('data-testid="interest-received" data-amount="1000000"');
    expect(html).toContain('masih kurang Rp 253.500 dari perkiraan.');
    // 5 000 000,00 for the 10 days to 2 January is 50 000,00 with no tax.
    expect(html).toContain('Deposito · 36,5% per tahun · cair 2 Jan 2027');
    expect(html).toContain('Perkiraan bunga bersih sampai cair · 10 hari');
    expect(html).toContain('data-testid="interest-deposit" data-amount="5000000"');
    expect(html).toContain('data-testid="interest-total" data-amount="505000000"');
    expect(html).toContain('aria-label="Ubah bunga Tabungan contoh"');
    // Both wallets have a rate, so there is nothing left to add.
    expect(html).not.toContain('Tambah bunga dompet');
  });

  it('hides the wallet names and amounts while amounts are hidden, and says when the stored rates are unreadable', () => {
    stored.rows = [{ walletId: 'tabungan', rate: 3650, tax: 1500 }]; privacy.hidden = true;
    const html = plain(render());
    expect(html).toContain('Dompet 1');
    expect(html).not.toContain('Tabungan contoh');
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('masih kurang IDR ••••• dari perkiraan.');
    privacy.hidden = false; stored.rows = []; stored.error = 'Bunga dompet tersimpan tidak dapat dibaca.';
    const broken = render();
    expect(broken).toContain('role="alert">Bunga dompet tersimpan tidak dapat dibaca.');
    expect(broken).not.toContain('Tambah bunga dompet');
    stored.error = '';
  });
});
