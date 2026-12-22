import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Debt } from '../lib/debts';
import type { Entry } from '../lib/finance';
import type { SavingsGoal } from '../lib/savingsGoals';
import type { SourceDocument } from '../lib/sourceModel';
import { monthlyRoutines, type TransactionTemplate } from '../lib/transactionTemplates';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ debts: [] as Debt[], goals: [] as SavingsGoal[], startDay: 1 }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useDebts', () => ({ useDebts: () => ({ debts: stored.debts, raw: null, error: '', save: vi.fn() }) }));
vi.mock('../hooks/useSavingsGoals', () => ({ useSavingsGoals: () => ({ goals: stored.goals, raw: null, error: '', save: vi.fn() }) }));
vi.mock('../hooks/usePayPeriod', () => ({ usePayPeriod: () => ({ setting: stored.startDay > 1 ? { startDay: stored.startDay } : null, raw: null, error: '', save: vi.fn() }) }));
const { default: PaySplitCard } = await import('./PaySplitCard');

// Sample data only.
const data = (entries: Entry[]): SourceDocument => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 }], entries },
}) as SourceDocument;
const pay: Entry = { id: 'pay', date: '2026-12-05', type: 'income', walletId: 'bank', amount: 100_000, category: 'Gaji', note: 'Gaji contoh' };
const tip: Entry = { id: 'tip', date: '2026-12-08', type: 'income', walletId: 'bank', amount: 5_000, category: 'Tip', note: '' };
const rent: TransactionTemplate = { id: 'rent', name: 'Sewa', type: 'expense', walletId: 'bank', currency: 'TRY', category: 'Tagihan', note: '', amount: 40_000, dueDay: 20 };
const loan: Debt = { id: 'd', name: 'Cicilan contoh', currency: 'TRY', installment: 15_000, total: 6, paid: 1, dueDay: 25, firstMonth: '2026-11' };
const today = '2026-12-15';
const render = (entries: Entry[], demo = false) => renderToStaticMarkup(
  <PaySplitCard demo={demo} data={data(entries)} currency="TRY" today={today} routines={monthlyRoutines([rent], today)} />);

describe('MW-191a pay split card', () => {
  it('splits the salary into bills, installments, goals and what is free', () => {
    stored.debts = [loan]; stored.goals = []; privacy.hidden = false;
    const html = render([pay, tip]);
    expect(html).toContain('Pembagi gaji');
    expect(html).toContain('Gaji masuk · 5 Des 2026 · Gaji · Gaji contoh');
    expect(html).toContain('data-testid="pay-split-income" data-amount="100000"');
    expect(html).toContain('data-testid="pay-split-bills" data-amount="40000"');
    expect(html).toContain('data-testid="pay-split-installments" data-amount="15000"');
    expect(html).toContain('data-testid="pay-split-goals" data-amount="0"');
    expect(html).toContain('data-testid="pay-split-free" data-amount="45000"');
    expect(html).toContain('Pemasukan yang dibagi');
    expect(html).toContain('Cuma rencana');
    expect(html).not.toContain('pay-split-short');
  });

  it('MW-191b: with a payday set, splits the income since payday and says so', () => {
    stored.debts = []; stored.goals = []; privacy.hidden = false; stored.startDay = 7;
    const html = render([pay, tip]);
    expect(html).toContain('data-testid="pay-split-income" data-amount="5000"');
    expect(html).toContain('Pemasukan dihitung sejak gajian 7 Des 2026');
    expect(html).not.toContain('Pemasukan yang dibagi');
    expect(render([pay])).toContain('Belum ada pemasukan TRY sejak gajian 7 Des 2026.');
    stored.startDay = 1;
    expect(render([pay, tip])).not.toContain('pay-split-since');
  });

  it('says how much is missing when the income is too small', () => {
    stored.debts = [loan]; privacy.hidden = false;
    const html = render([tip]);
    expect(html).toContain('data-testid="pay-split-free" data-amount="-50000"');
    expect(html).toContain('data-testid="pay-split-short"');
    expect(html).not.toContain('Pemasukan yang dibagi');
  });

  it('invites a first salary, hides names and amounts in privacy mode, and stays out of sample data', () => {
    privacy.hidden = false;
    expect(render([])).toContain('Belum ada pemasukan TRY bulan ini');
    privacy.hidden = true;
    const html = render([pay, tip]);
    expect(html).not.toContain('Gaji contoh');
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('Pemasukan 2');
    privacy.hidden = false;
    expect(render([pay], true)).toBe('');
  });
});
