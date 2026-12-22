import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SavingsGoal } from '../lib/savingsGoals';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ goals: [] as SavingsGoal[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useSavingsGoals', () => ({
  useSavingsGoals: () => ({ goals: stored.goals, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: SavingsGoalsCard } = await import('./SavingsGoalsCard');

// Sample data only.
const data = (opening: number): SourceDocument => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: opening }], entries: [] },
}) as SourceDocument;
const ticket: SavingsGoal = { id: 'g1', name: 'Tiket contoh', currency: 'IDR', target: 1_200_000_000, saved: 500_000_000, startMonth: '2026-07', dueOn: '2027-06-01' };
const render = (opening = 1_000_000_000, demo = false) => renderToStaticMarkup(
  <SavingsGoalsCard demo={demo} data={data(opening)} currency="IDR" currencies={['IDR', 'TRY']} today="2026-12-15" />);

describe('MW-182a savings goals card', () => {
  it('offers to add a goal, and nothing with sample data', () => {
    stored.goals = []; stored.error = ''; privacy.hidden = false;
    expect(render()).toContain('Tambah target');
    const demo = render(undefined, true);
    expect(demo).toContain('bisa dibuat setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Tambah target');
  });

  it('shows progress, the monthly amount, the state, the chart and what is marked against the balance', () => {
    stored.goals = [ticket]; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Tiket contoh');
    expect(html).toContain('data-testid="goal-row" data-state="onTrack"');
    expect(html).toContain('Sesuai jadwal');
    expect(html).toContain('target 1 Jun 2027');
    expect(html).toContain('data-testid="goal-per-month" data-amount="100000000"');
    expect(html).toContain('selama 7 bulan');
    expect(html).toContain('data-testid="goal-chart" data-months="12"');
    expect(html).toContain('Ditandai untuk target · IDR');
    expect(html).toContain('data-over="false"');
    expect(html).not.toContain('goals-over');
  });

  it('warns when more is marked than the balance holds', () => {
    stored.goals = [ticket]; privacy.hidden = false;
    const html = render(100_000_000);
    expect(html).toContain('data-over="true"');
    expect(html).toContain('lebih besar dari saldo IDR sekarang');
  });

  it('hides names, amounts and the chart while amounts are hidden', () => {
    stored.goals = [ticket]; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('Tiket contoh');
    expect(html).toContain('Target 1');
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('goal-chart');
  });

  it('keeps the list locked while the stored text cannot be read', () => {
    stored.goals = []; stored.error = 'Target tabungan tersimpan tidak dapat dibaca.'; privacy.hidden = false;
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Tambah target');
    stored.error = '';
  });
});

describe('MW-182b: repeating a goal whose date has passed', () => {
  it('offers “Ulangi tahun depan” only after the date', () => {
    privacy.hidden = false; stored.error = '';
    stored.goals = [ticket, { ...ticket, id: 'g2', name: 'Biaya tahunan contoh', dueOn: '2026-12-10' }];
    const html = render();
    expect(html).toContain('Ulangi Biaya tahunan contoh tahun depan');
    expect(html).not.toContain('Ulangi Tiket contoh tahun depan');
  });
});
