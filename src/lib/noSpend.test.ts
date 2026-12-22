import { describe, expect, it } from 'vitest';
import type { SourceDocument } from './sourceModel';
import { noSpendMonth, noSpendMonthChoices, NO_SPEND_MONTHS, parseStoredNoSpend, serializeNoSpend, validateNoSpend } from './noSpend';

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
    expect(month.days.map(day => day.state).slice(0, 7)).toEqual(['before', 'spent', 'clear', 'spent', 'clear', 'clear', 'ahead']);
    expect(month).toMatchObject({ clear: 3, elapsed: 5, streak: 2, best: 2 });
    expect(month.days).toHaveLength(31);
  });

  it('counts only the picked categories', () => {
    expect(noSpendMonth(data, 'IDR', '2026-12', '2026-12-06', ['Jajan'])).toMatchObject({ clear: 4, elapsed: 5, streak: 4, best: 4 });
    expect(noSpendMonth(data, 'IDR', '2026-11', '2026-12-06', ['Jajan'])).toMatchObject({ clear: 0, elapsed: 0, streak: 0, best: 0 });
  });

  it('MW-268: counts nothing before the first record, so an empty ledger has no run', () => {
    const empty = noSpendMonth(data, 'TRY', '2026-12', '2026-12-06', []);
    expect(empty).toMatchObject({ clear: 0, elapsed: 0, streak: 0, best: 0 });
    expect(empty.days.slice(0, 7).map(day => day.state)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'ahead']);
    // A run that starts on the first record ends at a spent day as before.
    expect(noSpendMonth(data, 'IDR', '2026-12', '2026-12-03', []).days.slice(0, 3).map(day => day.state)).toEqual(['before', 'spent', 'clear']);
  });

  it('stores nothing for an empty pick and refuses damaged text', () => {
    expect(serializeNoSpend([])).toBeNull();
    expect(parseStoredNoSpend(null)).toEqual([]);
    expect(parseStoredNoSpend(serializeNoSpend(['Jajan', 'Belanja']))).toEqual(['Jajan', 'Belanja']);
    expect(() => parseStoredNoSpend('[')).toThrow('tidak dapat dibaca');
    for (const bad of [{}, [''], [' Jajan'], ['Jajan', 'Jajan'], [1]]) expect(() => validateNoSpend(bad)).toThrow('Hari tanpa jajan');
  });
});

describe('MW-215b no-spend month choices', () => {
  // Sample data only.
  const doc = (dates: string[], currency = 'IDR') => ({
    app: 'uangku', version: 1, demo: false,
    state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency, kind: 'bank', openingBalance: 0 }],
      entries: dates.map((date, index) => ({ id: `e${index}`, date, type: 'expense', walletId: 'bank', amount: 100, category: 'Jajan', note: '' })) },
  }) as unknown as SourceDocument;
  it('goes back to the first record in that currency, at most twelve months, across a year', () => {
    expect(noSpendMonthChoices(doc(['2026-11-30']), 'IDR', '2027-01-05')).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(noSpendMonthChoices(doc(['2020-01-01']), 'IDR', '2026-12-03')).toHaveLength(NO_SPEND_MONTHS);
    expect(noSpendMonthChoices(doc([]), 'IDR', '2026-12-03')).toEqual(['2026-12']);
    expect(noSpendMonthChoices(doc(['2026-01-01'], 'TRY'), 'IDR', '2026-12-03')).toEqual(['2026-12']);
    expect(noSpendMonthChoices(doc(['2026-11-01']), 'IDR', 'not a day')).toEqual([]);
  });
});
