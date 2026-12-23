import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { cleanBudgetTag, parseStoredScopeBudgets, putScopeBudget, removeScopeBudget, scopeBudgetRows, serializeScopeBudgets, validateScopeBudgets, type ScopeBudget } from './scopeBudgets';
import type { SourceDocument } from './sourceModel';

let serial = 0;
const entry = (date: string, amount: number, note: string, extra: Partial<Entry> = {}): Entry =>
  ({ id: `e${++serial}`, date, amount, type: 'expense', walletId: 'a', note, category: 'Makan', ...extra });
const data = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
  { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 100_000 },
  { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 100_000 },
] } });
const tag = (target: string, limit: number, id = `t-${target}`): ScopeBudget => ({ id, kind: 'tag', target, currency: 'IDR', limit });
const wallet = (target: string, limit: number, currency: 'IDR' | 'USD' = 'IDR'): ScopeBudget => ({ id: `w-${target}`, kind: 'wallet', target, currency, limit });

describe('MW-341a limits per tag or wallet', () => {
  it('reads this month’s spending for a tag in every wallet of the currency, and for one wallet', () => {
    const source = data(
      entry('2026-06-02', 200_000, 'Kado #pipit'), entry('2026-06-05', 120_000, 'Makan #pipit #bali', { walletId: 'cash' }),
      entry('2026-05-30', 99_000, 'Bulan lalu #pipit'), entry('2026-06-06', 50_000, 'Gaji #pipit', { type: 'income' }),
      entry('2026-06-07', 30_000, 'Dolar #pipit', { walletId: 'usd' }), entry('2026-06-08', 40_000, 'Jajan', { walletId: 'cash' }),
    );
    const rows = scopeBudgetRows(source, [tag('pipit', 500_000), wallet('cash', 150_000), wallet('usd', 10_000, 'USD')], 'IDR', '2026-06-20');
    expect(rows.map(row => [row.label, row.spent, row.remaining, row.status])).toEqual([
      ['#pipit', 320_000, 180_000, 'safe'], ['Tunai', 160_000, -10_000, 'over'],
    ]);
    expect(rows[0].used).toBeCloseTo(0.64);
    expect(rows[0].elapsed).toBeCloseTo(20 / 30);
  });

  it('leaves out the transactions left out of reports, and marks a wallet that is gone', () => {
    const source = data(entry('2026-06-02', 200_000, 'Kado #pipit'), entry('2026-06-03', 80_000, 'Kado #pipit'));
    const excluded = new Set([source.state.entries[1].id]);
    const rows = scopeBudgetRows(source, [tag('pipit', 250_000), wallet('gone', 100_000)], 'IDR', '2026-06-20', { excluded });
    expect(rows[0]).toMatchObject({ spent: 200_000, status: 'near' });
    expect(rows[1]).toMatchObject({ label: 'gone', missing: true, spent: 0 });
  });

  it('reads a tag the way the note does', () => {
    expect(cleanBudgetTag('#Pipit')).toBe('pipit');
    expect(cleanBudgetTag(' liburan-2027 ')).toBe('liburan-2027');
    expect(cleanBudgetTag('12')).toBeNull();
    expect(cleanBudgetTag('dua kata')).toBeNull();
    expect(cleanBudgetTag('')).toBeNull();
  });

  it('keeps one limit per tag or wallet and currency', () => {
    let rows = putScopeBudget([], tag('pipit', 100_000));
    rows = putScopeBudget(rows, wallet('a', 300_000));
    rows = putScopeBudget(rows, tag('pipit', 200_000, 'other'));
    expect(rows).toEqual([tag('pipit', 200_000), wallet('a', 300_000)]);
    expect(removeScopeBudget(rows, 't-pipit')).toEqual([wallet('a', 300_000)]);
  });

  it('stores canonical JSON and refuses what it does not know', () => {
    expect(serializeScopeBudgets([])).toBeNull();
    const raw = serializeScopeBudgets([tag('pipit', 100_000)])!;
    expect(parseStoredScopeBudgets(raw)).toEqual([tag('pipit', 100_000)]);
    expect(parseStoredScopeBudgets(null)).toEqual([]);
    expect(() => parseStoredScopeBudgets('{')).toThrow('tidak dapat dibaca');
    expect(() => validateScopeBudgets([{ ...tag('pipit', 1), extra: 1 }])).toThrow('isi tidak dikenal');
    expect(() => validateScopeBudgets([tag('Pipit', 1)])).toThrow('tag atau dompet tidak valid');
    expect(() => validateScopeBudgets([tag('pipit', 0)])).toThrow('nominal positif');
    expect(() => validateScopeBudgets([tag('pipit', 1), tag('pipit', 2, 'x')])).toThrow('yang sama');
  });
});
