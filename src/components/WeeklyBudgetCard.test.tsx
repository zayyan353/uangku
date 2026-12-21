import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { WeeklyBudgets } from '../lib/weeklyBudget';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ budgets: {} as WeeklyBudgets, error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useWeeklyBudget', () => ({
  useWeeklyBudget: () => ({ budgets: stored.budgets, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: WeeklyBudgetCard } = await import('./WeeklyBudgetCard');

// Sample data only.
const entries = [
  { id: 'mon', type: 'expense', date: '2026-12-14', walletId: 'bank', amount: 20_000_000, category: 'Makan', note: '' },
  { id: 'wed', type: 'expense', date: '2026-12-16', walletId: 'bank', amount: 10_000_000, category: 'Makan', note: '' },
] as Entry[];
const data = { app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 1_000_000_000 }] } } as SourceDocument;
const render = (demo = false) => renderToStaticMarkup(<WeeklyBudgetCard demo={demo} data={data} currency="IDR" today="2026-12-16" />);

describe('MW-213a weekly budget card', () => {
  it('offers to set a limit, and nothing with sample data', () => {
    stored.budgets = {}; stored.error = ''; privacy.hidden = false;
    expect(render()).toContain('Atur batas mingguan');
    expect(render()).not.toContain('weekly-budget-spent');
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
    expect(render(true)).not.toContain('Atur batas mingguan');
  });

  it('shows the week, what is used and left, and a daily amount; amounts hide in privacy mode', () => {
    stored.budgets = { IDR: 50_000_000 }; privacy.hidden = false;
    const html = render();
    expect(html).toContain('14 Des 2026 sampai 20 Des 2026');
    expect(html).toContain('data-testid="weekly-budget-spent" data-amount="30000000"');
    expect(html).toContain('data-testid="weekly-budget-left" data-over="false" data-amount="20000000"');
    expect(html).toContain('aria-valuenow="60"');
    expect(html).toContain('untuk 5 hari lagi');
    expect(html).toContain('Ubah batas mingguan');
    stored.budgets = { IDR: 25_000_000 };
    expect(render()).toContain('data-over="true" data-amount="5000000"');
    expect(render()).toContain('Minggu ini sudah lewat batas');
    privacy.hidden = true;
    expect(render()).not.toContain('data-amount');
    privacy.hidden = false;
  });

  it('shows why a stored value is locked', () => {
    stored.budgets = {}; stored.error = 'Anggaran mingguan tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Atur batas mingguan');
    stored.error = '';
  });
});
