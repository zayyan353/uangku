import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Debt } from '../lib/debts';
import type { SavingsGoal } from '../lib/savingsGoals';
import type { SourceDocument } from '../lib/sourceModel';
import { monthlyRoutines, type TransactionTemplate } from '../lib/transactionTemplates';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ debts: [] as Debt[], error: '', goals: [] as SavingsGoal[], goalsError: '', cards: [] as Array<{ walletId: string; statementDay: number; dueDay: number }> }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useDebts', () => ({
  useDebts: () => ({ debts: stored.debts, raw: null, error: stored.error, save: vi.fn() }),
}));
vi.mock('../hooks/useSavingsGoals', () => ({
  useSavingsGoals: () => ({ goals: stored.goals, raw: null, error: stored.goalsError, save: vi.fn() }),
}));
vi.mock('../hooks/useCreditCards', () => ({
  useCreditCards: () => ({ cards: stored.cards, raw: null, error: '', save: vi.fn() }),
}));
const { default: SafeToSpendCard } = await import('./SafeToSpendCard');

// Sample data only.
const data = (opening: number): SourceDocument => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: opening },
    { id: 'cash', name: 'Dompet', currency: 'IDR', kind: 'cash', openingBalance: 999_000_000 },
  ], entries: [] },
}) as SourceDocument;
const internet: TransactionTemplate = { id: 't', name: 'Internet rumah', type: 'expense', walletId: 'bank', currency: 'IDR', category: 'Tagihan', note: '', amount: 30_000_000, dueDay: 20 };
const paylater: Debt = { id: 'a', name: 'Paylater toko', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 8, firstMonth: '2026-10' };
const ticket: SavingsGoal = { id: 'g', name: 'Tiket pulang', currency: 'IDR', target: 1_200_000_000, saved: 20_000_000, startMonth: '2026-12', dueOn: '2027-11-30' };
const today = '2026-12-15';
const render = (opening = 1_000_000_000, demo = false) => renderToStaticMarkup(
  <SafeToSpendCard demo={demo} data={data(opening)} currency="IDR" today={today} routines={monthlyRoutines([internet], today)} />);

describe('MW-179a safe-to-spend card', () => {
  it('shows the amount per day and the steps behind it, without cash', () => {
    stored.debts = [paylater]; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Aman dibelanjakan hari ini');
    expect(html).toContain('Per hari sampai 31 Des 2026 · 17 hari termasuk hari ini · IDR');
    expect(html).toContain('data-testid="safe-balance" data-amount="1000000000"');
    expect(html).toContain('data-testid="safe-routines" data-amount="30000000"');
    expect(html).toContain('data-testid="safe-installments" data-amount="50000000"');
    expect(html).toContain('data-testid="safe-free" data-amount="920000000"');
    expect(html).toContain('data-testid="safe-per-day" data-amount="54117600"');
    expect(html).toContain('Yang disisihkan · 2');
    expect(html).toContain('Paylater toko · cicilan ke-3');
    expect(html).toContain('Terlambat');
    expect(html).not.toContain('data-testid="safe-short"');
  });

  it('says how much is missing when the balance is too small', () => {
    stored.debts = [paylater]; privacy.hidden = false;
    const html = render(60_000_000);
    expect(html).toContain('data-testid="safe-per-day" data-amount="0"');
    expect(html).toContain('data-testid="safe-short"');
    expect(html).toContain('kurang');
  });

  it('hides names and amounts while amounts are hidden, and stays out of sample data', () => {
    stored.debts = [paylater]; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('Paylater toko');
    expect(html).not.toContain('Internet rumah');
    expect(html).toContain('Cicilan 1');
    expect(html).toContain('Rutin 1');
    privacy.hidden = false;
    expect(render(1_000_000_000, true)).toBe('');
  });

  it('notes when the stored debt list cannot be read', () => {
    stored.debts = []; stored.error = 'x'; privacy.hidden = false;
    expect(render()).toContain('cicilannya tidak ikut disisihkan');
    stored.error = '';
  });
});

describe('MW-179b savings goals on the safe-to-spend card', () => {
  it('sets aside marked money and the rest of this month', () => {
    stored.debts = []; stored.goals = [ticket]; stored.goalsError = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Sudah ditandai untuk target tabungan');
    expect(html).toContain('data-testid="safe-marked" data-amount="20000000"');
    expect(html).toContain('data-testid="safe-goals" data-amount="80000000"');
    expect(html).toContain('data-testid="safe-free" data-amount="870000000"');
    expect(html).toContain('Setoran target · sampai 31 Des 2026');
    privacy.hidden = true;
    const hidden = render();
    expect(hidden).not.toContain('Tiket pulang');
    expect(hidden).toContain('Target 1');
    privacy.hidden = false;
  });

  it('leaves the goal lines out without goals and notes an unreadable list', () => {
    stored.goals = []; stored.goalsError = '';
    expect(render()).not.toContain('safe-marked');
    stored.goalsError = 'x';
    expect(render()).toContain('setorannya tidak ikut disisihkan');
    stored.goalsError = '';
  });

  it('MW-183b: says a card\'s debt is already in the balance instead of setting the bill aside twice', () => {
    stored.debts = []; stored.goals = []; stored.error = ''; stored.goalsError = ''; privacy.hidden = false;
    expect(render()).not.toContain('safe-credit-cards');
    stored.cards = [{ walletId: 'bank', statementDay: 5, dueDay: 20 }, { walletId: 'gone', statementDay: 5, dueDay: 20 }];
    const html = render();
    expect(html).toContain('Utang kartu kredit IDR sudah mengurangi saldo di atas, jadi tagihannya tidak disisihkan lagi.');
    stored.cards = [];
  });
});
