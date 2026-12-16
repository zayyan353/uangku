import { describe, expect, it } from 'vitest';
import type { SourceDocument } from './sourceModel';
import { noSpendMonth, parseStoredNoSpend, serializeNoSpend, validateNoSpend } from './noSpend';

// Sample data only.
const data = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }], entries: [
    { id: 'e1', date: '2026-12-02', type: 'expense', walletId: 'bank', amount: 10_000, category: 'Jajan', note: '' },
    { id: 'e2', date: '2026-12-04', type: 'expense', walletId: 'bank', amount: 90_000, category: 'Rumah & sewa', note: '' },
    { id: 'e3', date: '2026-12-05', type: 'income', walletId: 'bank', amount: 90_000, category: 'Gaji', note: '' },
  ] },
} as unknown as SourceDocument;

describe('MW-215a no-spend days', () => {
  it('counts every expense when no category is picked', () => {
    const month = noSpendMonth(data, 'IDR', '2026-12', '2026-12-06', []);
    expect(month.days.map(day => day.state).slice(0, 7)).toEqual(['clear', 'spent', 'clear', 'spent', 'clear', 'clear', 'ahead']);
    expect(month).toMatchObject({ clear: 4, elapsed: 6, streak: 2, best: 2 });
    expect(month.days).toHaveLength(31);
  });

  it('counts only the picked categories', () => {
    expect(noSpendMonth(data, 'IDR', '2026-12', '2026-12-06', ['Jajan'])).toMatchObject({ clear: 5, elapsed: 6, streak: 4, best: 4 });
    expect(noSpendMonth(data, 'TRY', '2026-12', '2026-12-06', [])).toMatchObject({ clear: 6, streak: 6 });
    expect(noSpendMonth(data, 'IDR', '2026-11', '2026-12-06', ['Jajan'])).toMatchObject({ clear: 30, elapsed: 30 });
  });

  it('stores nothing for an empty pick and refuses damaged text', () => {
    expect(serializeNoSpend([])).toBeNull();
    expect(parseStoredNoSpend(null)).toEqual([]);
    expect(parseStoredNoSpend(serializeNoSpend(['Jajan', 'Belanja']))).toEqual(['Jajan', 'Belanja']);
    expect(() => parseStoredNoSpend('[')).toThrow('tidak dapat dibaca');
    for (const bad of [{}, [''], [' Jajan'], ['Jajan', 'Jajan'], [1]]) expect(() => validateNoSpend(bad)).toThrow('Hari tanpa jajan');
  });
});
