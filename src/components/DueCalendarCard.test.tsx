import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CreditCardSetting } from '../lib/creditCards';
import type { Debt } from '../lib/debts';
import type { SourceDocument } from '../lib/sourceModel';

const stored = vi.hoisted(() => ({ debts: [] as Debt[], cards: [] as CreditCardSetting[], hidden: false }));
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: stored.hidden }) }));
vi.mock('../hooks/useDebts', () => ({ useDebts: () => ({ debts: stored.debts, raw: null, error: '', save: vi.fn() }) }));
vi.mock('../hooks/useCreditCards', () => ({ useCreditCards: () => ({ cards: stored.cards, raw: null, error: '', save: vi.fn() }) }));
const { default: DueCalendarCard } = await import('./DueCalendarCard');

// Sample data only.
const data = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [], wallets: [] } } as unknown as SourceDocument;
const debt: Debt = { id: 'd1', name: 'Paylater contoh', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' };
const render = (demo = false) => renderToStaticMarkup(<DueCalendarCard demo={demo} data={data} today="2026-12-15" />);

describe('MW-216a due calendar card', () => {
  it('explains what to fill in when nothing is due', () => {
    stored.debts = []; stored.cards = []; stored.hidden = false;
    expect(render()).toContain('data-testid="due-calendar-empty"');
    expect(render()).not.toContain('Unduh untuk Kalender iPhone');
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
  });

  it('counts the dates, shows the first ones and offers the download', () => {
    stored.debts = [debt]; stored.cards = []; stored.hidden = true;
    const html = render();
    expect(html).toContain('data-count="4"');
    expect(html).toContain('Cicilan Paylater contoh (3/6)');
    expect(html).toContain('20 Des 2026');
    expect((html.match(/data-testid="due-calendar-row"/g) ?? []).length).toBe(3);
    expect(html).toContain('Unduh untuk Kalender iPhone');
    expect(html).toContain('Nominal tidak ikut selama nominal disembunyikan.');
  });
});
