import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Debt } from '../lib/debts';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stores = vi.hoisted(() => ({ debts: [] as Debt[] }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useDebts', () => ({ useDebts: () => ({ debts: stores.debts }) }));
vi.mock('../hooks/useSavingsGoals', () => ({ useSavingsGoals: () => ({ goals: [] }) }));
const { default: LowBalanceView } = await import('./LowBalanceView');

const data = (openingBalance: number): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [], wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance },
] } });
const debt: Debt = { id: 'd1', name: 'Cicilan Contoh', currency: 'IDR', installment: 400_000, total: 3, paid: 0, dueDay: 20, firstMonth: '2026-07' };
const render = (openingBalance: number) => renderToStaticMarkup(<LowBalanceView data={data(openingBalance)} currency="IDR" today="2026-06-10" />);

describe('MW-340a lowest balance ahead', () => {
  it('marks the thinnest day on a step line and warns before it goes below zero', () => {
    privacy.hidden = false;
    stores.debts = [debt];
    const html = render(1_000_000);
    expect(html).toContain('data-months="3"');
    expect(html).toContain('data-testid="low-point-line"');
    expect(html).toContain('data-testid="low-point-lowest" data-date="2026-09-20" data-amount="-200000"');
    expect(html).toContain('data-testid="low-point-negative" data-date="2026-09-20"');
    expect(html).toContain('ditambah 1 cicilan sampai 30 Sep 2026');
    expect(html).toContain('aria-pressed="true">3 bulan</button>');
  });

  it('keeps only the date in privacy mode, and says so when nothing is ahead', () => {
    stores.debts = [debt];
    privacy.hidden = true;
    const hidden = render(2_000_000);
    expect(hidden).not.toContain('data-amount');
    expect(hidden).not.toContain('low-point-line');
    expect(hidden).toContain('Paling tipis 20 Sep 2026.');
    expect(hidden).not.toContain('low-point-negative');
    privacy.hidden = false;
    stores.debts = [];
    expect(render(2_000_000)).toContain('data-testid="low-point-none"');
  });
});
