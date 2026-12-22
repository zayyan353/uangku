import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SavingTarget } from '../lib/savingTargets';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ targets: [] as SavingTarget[], error: '' }));
const report = vi.hoisted(() => ({ byMonth: {} as Record<string, Array<[string, number]>> }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useSavingTargets', () => ({ useSavingTargets: () => ({ targets: stored.targets, raw: null, error: stored.error, save: vi.fn() }) }));
vi.mock('../lib/cashflowReport', () => ({
  buildCashflowReport: (_data: unknown, query: { month: string }) => ({ notStarted: !(query.month in report.byMonth), categoryTotals: report.byMonth[query.month] ?? [] }),
}));
const { default: SavingTargetsCard } = await import('./SavingTargetsCard');

// Sample data only.
const data = { state: { wallets: [], entries: [] } } as unknown as import('../lib/sourceModel').SourceDocument;
const render = (demo = false) => renderToStaticMarkup(<SavingTargetsCard demo={demo} data={data} currency="IDR" today="2026-12-16" />);

describe('MW-232a saving targets card', () => {
  it('offers to add a target, and nothing with sample data', () => {
    stored.targets = []; stored.error = ''; privacy.hidden = false;
    report.byMonth = { '2026-12': [], '2026-11': [['Makan', 30_000_000]], '2026-10': [], '2026-09': [] };
    expect(render()).toContain('Tambah target hemat');
    expect(render()).not.toContain('saving-target-rounding');
    expect(render(true)).toContain('bisa diatur setelah kamu memakai data sendiri');
    expect(render(true)).not.toContain('Tambah target hemat');
  });

  it('shows the limit, what is spent and what is left', () => {
    stored.targets = [{ currency: 'IDR', category: 'Makan', percent: 20 }, { currency: 'TRY', category: 'Makan', percent: 50 }];
    report.byMonth = { '2026-12': [['Makan', 13_000_000]], '2026-11': [['Makan', 30_000_000]], '2026-10': [['Makan', 30_000_000]], '2026-09': [['Makan', 30_000_000]] };
    const html = render();
    expect(html.match(/data-testid="saving-target"/g)).toHaveLength(1);
    expect(html).toContain('20% lebih hemat');
    expect(html).toContain('data-state="fast"');
    expect(html).toContain('Lebih cepat dari jadwal');
    expect(html).toContain('data-testid="saving-target-usual" data-amount="30000000"');
    expect(html).toContain('data-testid="saving-target-left" data-amount="11000000"');
    expect(html).toContain('data-testid="saving-target-rounding"');
    // Makan already has a target and is the only category, so there is nothing more to add.
    expect(html).not.toContain('Tambah target hemat');
  });

  it('hides amounts while amounts are hidden', () => {
    privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('54% dari batas');
  });
});
