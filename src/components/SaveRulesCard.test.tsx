import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SaveRule } from '../lib/saveRules';
import type { SavingsGoal } from '../lib/savingsGoals';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ rules: [] as SaveRule[], goals: [] as SavingsGoal[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useSaveRules', () => ({ useSaveRules: () => ({ rules: stored.rules, raw: null, error: stored.error, save: vi.fn(), mark: vi.fn() }) }));
vi.mock('../hooks/useSavingsGoals', () => ({ useSavingsGoals: () => ({ goals: stored.goals, raw: null, error: '', save: vi.fn() }) }));
const { default: SaveRulesCard } = await import('./SaveRulesCard');

// Sample data only.
const data = {
  demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: [{ id: 'a', date: '2026-12-15', type: 'expense', walletId: 'bank', amount: 3_000_000, category: 'Kopi', note: '' }] },
} as unknown as SourceDocument;
const goal: SavingsGoal = { id: 'g1', name: 'Tiket contoh', currency: 'IDR', target: 100_000_000, saved: 0, startMonth: '2026-12', dueOn: '2027-06-01' };
const rule: SaveRule = { id: 'r1', kind: 'habit', goalId: 'g1', match: 'category', value: 'Kopi', amount: 1_000_000, markedThrough: '2026-12-10' };
const render = (demo = false) => renderToStaticMarkup(<SaveRulesCard demo={demo} data={data} today="2026-12-16" />);

describe('MW-206a saving rules card', () => {
  it('asks for a goal first, and shows nothing with sample data', () => {
    stored.rules = []; stored.goals = []; stored.error = ''; privacy.hidden = false;
    expect(render()).toContain('Buat target tabungan dulu');
    expect(render()).not.toContain('Tambah aturan');
    expect(render(true)).toContain('bisa dibuat setelah kamu memakai data sendiri');
  });

  it('names the currency in the example (MW-281)', () => {
    stored.rules = []; stored.goals = [goal]; stored.error = ''; privacy.hidden = false;
    expect(render().replace(/\u00a0/g, ' ')).toContain('Contoh: tiap beli kopi, sisihkan Rp 10.000.');
  });

  it('shows what a rule counted and offers to mark it', () => {
    stored.rules = [rule]; stored.goals = [goal]; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Tiap belanja kategori <strong>Kopi</strong>');
    expect(html).toContain('data-testid="save-rule-progress" data-amount="1000000" data-count="1"');
    expect(html).toContain('(1 kali belanja)');
    expect(html).toContain('Tandai ke Tiket contoh');
    expect(html).toContain('Tambah aturan');
  });

  it('says when the goal is gone, and hides names and amounts', () => {
    stored.rules = [rule]; stored.goals = []; privacy.hidden = false;
    expect(render()).toContain('data-testid="save-rule-missing"');
    stored.goals = [goal]; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('Tiket contoh');
    expect(html).toContain('Tandai ke Target 1');
    expect(html).toContain('sejumlah tetap');
    expect(html).not.toContain('data-amount=');
  });
});
