import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { ScopeBudget } from '../lib/scopeBudgets';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ rows: [] as ScopeBudget[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useScopeBudgets', () => ({ useScopeBudgets: () => ({ rows: store.rows, error: store.error, raw: null, save: async () => undefined }) }));
const { default: ScopeBudgetsCard } = await import('./ScopeBudgetsCard');

const entry = (id: string, date: string, amount: number, note: string, walletId = 'a'): Entry => ({ id, date, amount, type: 'expense', walletId, note, category: 'Makan' });
const data: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [
  entry('e1', '2026-06-02', 400_000, 'Kado #pipit'), entry('e2', '2026-06-05', 150_000, 'Makan #pipit', 'b'),
], wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
  { id: 'b', name: 'Dompet B', kind: 'ewallet', currency: 'IDR', openingBalance: 1_000_000 },
] } };
const render = () => renderToStaticMarkup(<ScopeBudgetsCard data={data} currency="IDR" today="2026-06-10" />);

describe('MW-341b limits per tag or wallet card', () => {
  it('offers the form with the tags in use when nothing is set', () => {
    store.rows = [];
    const html = render();
    expect(html).toContain('Pasang batas belanja per bulan untuk satu tag');
    expect(html).toContain('<option value="pipit">');
    expect(html).not.toContain('scope-budget-rows');
  });

  it('shows each limit with what is spent and left, and hides amounts and wallet names in privacy mode', () => {
    store.rows = [
      { id: 't', kind: 'tag', target: 'pipit', currency: 'IDR', limit: 500_000 },
      { id: 'w', kind: 'wallet', target: 'b', currency: 'IDR', limit: 200_000 },
    ];
    privacy.hidden = false;
    const html = render();
    expect(html).toContain('data-kind="tag" data-target="pipit" data-status="over" data-spent="550000"');
    expect(html).toContain('Lewat Rp');
    expect(html).toContain('data-kind="wallet" data-target="b" data-status="safe" data-spent="150000"');
    expect(html).toContain('<strong>Dompet B</strong>');
    expect(html).toContain('lebih cepat dari jalannya bulan');
    privacy.hidden = true;
    const hidden = render();
    expect(hidden).not.toContain('data-spent');
    expect(hidden).toContain('<strong>Dompet 2</strong>');
    expect(hidden).toContain('IDR •••••');
    privacy.hidden = false;
  });
});
