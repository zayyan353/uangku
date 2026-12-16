import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PortfolioHolding } from '../lib/portfolio';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ holdings: [] as PortfolioHolding[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number | bigint; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(Number(value), currency),
  };
});
vi.mock('../hooks/usePortfolio', () => ({ usePortfolio: () => ({ holdings: stored.holdings, raw: null, error: stored.error, save: vi.fn() }) }));
const { default: PortfolioCard } = await import('./PortfolioCard');

// Sample data only, in minor units and 1/100.000.000 units.
const coin: PortfolioHolding = {
  id: 'c1', name: 'Koin contoh', currency: 'TRY', price: 150_00, priceAsOf: '2026-12-10', trades: [
    { id: 'a', date: '2026-10-01', side: 'buy', units: 200_000_000, amount: 200_00 },
    { id: 'b', date: '2026-11-01', side: 'buy', units: 200_000_000, amount: 300_00 },
    { id: 'c', date: '2026-12-01', side: 'sell', units: 100_000_000, amount: 180_00 },
  ],
};
const reset = () => { stored.holdings = []; stored.error = ''; privacy.hidden = false; };
const render = (demo = false) => renderToStaticMarkup(<PortfolioCard demo={demo} currency="TRY" currencies={['TRY']} today="2026-12-16" />);

describe('MW-203a portfolio card', () => {
  it('explains itself when empty and with sample data', () => {
    reset();
    expect(render(true)).toContain('Portofolio bisa dicatat setelah kamu memakai data sendiri.');
    const html = render();
    expect(html).toContain('Catat tiap beli dan jual kripto');
    expect(html).toContain('Tambah aset portofolio');
  });

  it('shows the average price, the money still in, the value and both results', () => {
    reset();
    stored.holdings = [coin];
    const html = render();
    expect(html).toContain('data-units="300000000"');
    expect(html).toContain('3 unit · TRY');
    expect(html).toContain('data-testid="portfolio-average" data-amount="12500"');
    expect(html).toContain('data-testid="portfolio-cost" data-amount="37500"');
    expect(html).toContain('data-testid="portfolio-value" data-amount="45000"');
    expect(html).toContain('data-testid="portfolio-unrealized" data-amount="7500"');
    expect(html).toContain('(+20,0%)');
    expect(html).toContain('data-testid="portfolio-realized" data-amount="5500"');
    expect(html).toContain('diketik 10 Des 2026');
  });

  it('says the net worth uses the cost while no price is typed', () => {
    reset();
    stored.holdings = [{ ...coin, price: null, priceAsOf: null }];
    const html = render();
    expect(html).toContain('Harga sekarang belum diisi, jadi kekayaan bersih memakai modalnya.');
    expect(html).not.toContain('portfolio-value');
  });

  it('hides names, units and amounts while amounts are hidden', () => {
    reset();
    stored.holdings = [coin]; privacy.hidden = true;
    const html = render();
    expect(html).toContain('Aset 1');
    expect(html).toContain('Jumlah unit disembunyikan');
    expect(html).not.toContain('Koin contoh');
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('data-units=');
    expect(html).not.toContain('20,0%');
  });

  it('locks the buttons while the stored text cannot be read', () => {
    reset();
    stored.error = 'Portofolio tersimpan tidak dapat dibaca. Isinya dikunci agar isi lama tidak tertimpa.';
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Tambah aset portofolio');
  });
});
