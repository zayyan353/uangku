import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMoney, type Entry, type State } from '../lib/finance';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: privacy.hidden }) }));
const { default: WalletBalanceChart, balanceChangeText } = await import('./WalletBalanceChart');

afterEach(() => { privacy.hidden = false; });

// Sample data only.
const entry = (id: string, amount: number, type: Entry['type'], date: string): Entry =>
  ({ id, amount, type, date, walletId: 'bank', category: 'Lainnya', note: `Contoh ${id}` });
const state: State = {
  version: 1,
  wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 1_000_000 },
    { id: 'wallet', name: 'Dompet contoh', currency: 'IDR', kind: 'ewallet', openingBalance: 500_000 },
  ],
  entries: [entry('in', 5_000_000, 'income', '2026-08-10'), entry('out', 2_000_000, 'expense', '2026-10-05'), entry('in-2', 3_000_000, 'income', '2026-12-02')],
};

describe('WalletBalanceChart', () => {
  it('draws the first wallet over six months with the change, low and high', () => {
    const html = renderToStaticMarkup(<WalletBalanceChart state={state} wallets={state.wallets} today="2026-12-15" />);
    expect(html).toContain('data-wallet-id="bank"');
    expect(html).toContain('data-range="6"');
    expect(html).toContain('aria-label="Dompet untuk grafik saldo"');
    expect(html).toContain('aria-pressed="true">6 bulan</button>');
    expect(html.match(/points="([^"]+)"/)?.[1].split(' ')).toHaveLength(6);
    expect(html).toContain('data-change="6000000"');
    expect(html).toContain(`Saldo Bank contoh naik ${formatMoney(6_000_000, 'IDR')} sejak akhir Jul 2026.`);
    expect(html).toContain(`Terendah ${formatMoney(1_000_000, 'IDR')} (akhir Jul 2026), tertinggi ${formatMoney(7_000_000, 'IDR')} (hari ini).`);
  });

  it('leaves out the picker for a single wallet and the line and amounts in privacy mode', () => {
    privacy.hidden = true;
    const html = renderToStaticMarkup(<WalletBalanceChart state={state} wallets={state.wallets.slice(0, 1)} today="2026-12-15" />);
    expect(html).not.toContain('Dompet untuk grafik saldo');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('data-change');
    expect(html).toContain('Saldo Bank contoh naik sejak akhir Jul 2026.');
    expect(html).not.toContain('Terendah');
  });

  it('says a wallet at zero all along has no line yet (MW-271)', () => {
    const empty: State = { version: 1, wallets: [{ id: 'new', name: 'Dompet baru', currency: 'IDR', kind: 'bank', openingBalance: 0 }], entries: [] };
    const html = renderToStaticMarkup(<WalletBalanceChart state={empty} wallets={empty.wallets} today="2026-12-15" />);
    expect(html).toContain('data-testid="wallet-balance-zero"');
    expect(html).toContain('Saldo Dompet baru masih nol di rentang ini.');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('Terendah');
  });

  it('renders nothing without wallets', () => {
    expect(renderToStaticMarkup(<WalletBalanceChart state={state} wallets={[]} today="2026-12-15" />)).toBe('');
  });

  it('says when the balance did not move', () => {
    const wallet = state.wallets[1];
    const point = { date: '2026-11-30', balance: 500_000 };
    expect(balanceChangeText({ first: point, last: { ...point, date: '2026-12-15' }, change: 0, low: point, high: point, missing: 0 }, wallet, '2026-12-15', false))
      .toBe('Saldo Dompet contoh sama dengan akhir Nov 2026.');
  });
});
