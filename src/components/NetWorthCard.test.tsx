import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ManualAsset } from '../lib/assets';
import type { Debt } from '../lib/debts';
import type { InvestmentValues } from '../lib/investmentValues';
import type { PortfolioHolding } from '../lib/portfolio';
import type { SourceDocument } from '../lib/sourceModel';
import type { ValueHistoryEntry } from '../lib/valueHistory';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ assets: [] as ManualAsset[], assetsError: '', investments: {} as InvestmentValues, debts: [] as Debt[], debtsError: '', portfolio: [] as PortfolioHolding[], history: [] as ValueHistoryEntry[] }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useAssets', () => ({ useAssets: () => ({ assets: stored.assets, raw: null, error: stored.assetsError, save: vi.fn() }) }));
vi.mock('../hooks/useInvestmentValues', () => ({ useInvestmentValues: () => ({ values: stored.investments, raw: null, error: '', save: vi.fn() }) }));
vi.mock('../hooks/usePortfolio', () => ({ usePortfolio: () => ({ holdings: stored.portfolio, raw: null, error: '', save: vi.fn() }) }));
vi.mock('../hooks/useValueHistory', () => ({ useValueHistory: () => ({ entries: stored.history, raw: null, error: '', save: vi.fn(() => Promise.resolve()) }) }));
vi.mock('../hooks/useDebts', () => ({ useDebts: () => ({ debts: stored.debts, raw: null, error: stored.debtsError, save: vi.fn() }) }));
const { default: NetWorthCard } = await import('./NetWorthCard');

// Sample data only.
const data: SourceDocument = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries: [], wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 1_000_000_000 },
    { id: 'cash', name: 'Tunai', currency: 'IDR', kind: 'cash', openingBalance: 50_000_000 },
  ] },
} as SourceDocument;
const gold: ManualAsset = { id: 'a1', name: 'Emas contoh', currency: 'IDR', value: 500_000_000, asOf: '2026-12-01' };
const debt: Debt = { id: 'd1', name: 'Paylater contoh', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' };
const reset = () => { stored.assets = []; stored.assetsError = ''; stored.investments = {}; stored.debts = []; stored.debtsError = ''; stored.portfolio = []; stored.history = []; privacy.hidden = false; };
const render = (demo = false) => renderToStaticMarkup(<NetWorthCard demo={demo} data={data} currency="IDR" currencies={['IDR']} today="2026-12-15" />);

describe('MW-184a net worth card', () => {
  it('shows the wallets alone, explains the other assets, and nothing with sample data', () => {
    reset();
    const html = render();
    expect(html).toContain('data-testid="net-worth-total" data-amount="1050000000"');
    expect(html).toContain('Saldo semua dompet, termasuk tunai');
    expect(html).not.toContain('net-worth-debts');
    expect(html).toContain('Tambah aset lain');
    expect(html).toContain('misalnya emas atau kripto');
    const demo = render(true);
    expect(demo).toContain('bisa dihitung setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Tambah aset lain');
  });

  it('adds investments and other assets and takes off the debts', () => {
    reset();
    stored.assets = [gold]; stored.debts = [debt]; stored.investments = { IDR: { value: 2_000_000_000, returnBp: 300, asOf: '2026-12-01' } };
    const html = render();
    expect(html).toContain('data-testid="net-worth-investments" data-amount="2000000000"');
    expect(html).toContain('data-testid="net-worth-assets" data-amount="500000000"');
    expect(html).toContain('data-testid="net-worth-debts" data-amount="200000000"');
    expect(html).toContain('data-testid="net-worth-total" data-amount="3350000000"');
    expect(html).toContain('Emas contoh');
    expect(html).toContain('dicatat 1 Des 2026');
  });

  it('hides names and amounts while amounts are hidden', () => {
    reset();
    stored.assets = [gold]; privacy.hidden = true;
    const html = render();
    expect(html).toContain('Aset 1');
    expect(html).not.toContain('Emas contoh');
    expect(html).not.toContain('data-amount=');
  });

  it('does not count a total while a part cannot be read', () => {
    reset();
    stored.debtsError = 'Daftar utang tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('Isian daftar utang tersimpan tidak dapat dibaca, jadi kekayaan bersih belum dihitung.');
    expect(html).not.toContain('net-worth-total');
  });

  it('MW-203a: adds the portfolio and says when part of it is counted at cost', () => {
    reset();
    stored.portfolio = [{ id: 'p1', name: 'Koin contoh', currency: 'IDR', price: null, priceAsOf: null,
      trades: [{ id: 't1', date: '2026-12-01', side: 'buy', units: 100_000_000, amount: 300_000_000 }] }];
    const html = render();
    expect(html).toContain('data-testid="net-worth-portfolio" data-amount="300000000"');
    expect(html).toContain('sebagian memakai modal karena harganya belum diisi');
    expect(html).toContain('data-testid="net-worth-total" data-amount="1350000000"');
  });
});

describe('MW-184b net worth per month', () => {
  it('lists each month since the history began, wallets from the ledger and the rest as recorded', () => {
    reset();
    stored.history = [
      { currency: 'IDR', month: '2026-10', date: '2026-10-05', investments: 0, assets: 500_000_000, portfolio: 0, portfolioCost: 0, debts: 0 },
      { currency: 'IDR', month: '2026-12', date: '2026-12-10', investments: 0, assets: 600_000_000, portfolio: 0, portfolioCost: 0, debts: 100_000_000 },
    ];
    const html = render();
    expect(html).toContain('data-testid="net-worth-history"');
    expect(html).toContain('data-month="2026-10" data-amount="1550000000"');
    expect(html).toContain('data-month="2026-11" data-amount="1550000000"');
    expect(html).toContain('data-month="2026-12" data-amount="1550000000"');
    expect(html).toContain('Dicatat sejak Oktober 2026');
    privacy.hidden = true;
    expect(render()).not.toContain('data-amount="1550000000"');
  });

  it('shows no monthly list before anything outside the wallets is recorded', () => {
    reset();
    expect(render()).not.toContain('net-worth-history');
  });
});
