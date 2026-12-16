import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry, State } from '../lib/finance';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: privacy.hidden }), maskedMoney: () => 'Rp••••' }));
const { TidyCheck } = await import('./TidyCheck');

const entry = (id: string, date: string, extra: Partial<Entry> = {}): Entry => ({ id, date, walletId: 'bank', type: 'expense', amount: 2500, category: 'Makan', note: 'Kopi contoh', ...extra });
const state = (entries: Entry[]): State => ({ version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }], entries });
const render = (entries: Entry[]) => renderToStaticMarkup(<TidyCheck state={state(entries)} today="2026-12-15" postingContext={{ facts: [], links: [] } as never} readOnlyEntryIds={new Set()} onEdit={() => undefined} />);

describe('MW-210a: TidyCheck', () => {
  it('counts the findings and gives every row its own Ubah', () => {
    const html = render([entry('a', '2026-12-10'), entry('b', '2026-12-10'), entry('later', '2027-01-02', { note: 'Salah tahun' })]);
    expect(html).toContain('data-count="3"');
    expect(html).toContain('3 temuan');
    expect(html).toContain('Mungkin dobel · 1 kelompok');
    expect(html).toContain('Salah tahun');
    expect(html).toContain('Saldo minus · 1 dompet');
    expect(html.match(/>Ubah</g)).toHaveLength(3);
  });

  it('shows at most five rows of one big group, so a ledger of identical rows stays quick', () => {
    const html = render(Array.from({ length: 40 }, (_, index) => entry(`same-${index}`, '2026-12-10')));
    expect(html).toContain('Mungkin dobel · 1 kelompok');
    expect(html.match(/data-testid="tidy-row"/g)).toHaveLength(5);
    expect(html).toContain('dan 35 lagi.');
  });

  it('hides amounts in privacy mode and says when everything is tidy', () => {
    privacy.hidden = true;
    expect(render([entry('a', '2026-12-10'), entry('b', '2026-12-10')])).toContain('Rp••••');
    privacy.hidden = false;
    expect(render([entry('in', '2026-12-01', { type: 'income', amount: 5000 })])).toContain('semua rapi');
  });
});
