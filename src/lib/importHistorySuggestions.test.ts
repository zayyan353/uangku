import { describe, expect, it } from 'vitest';
import { defaultCategorySettings, UNCATEGORIZED } from './categorySettings';
import { type Entry } from './finance';
import { importHistorySuggestions } from './importHistorySuggestions';
import { type ImportRow } from './importer';
import { type SourceDocument } from './sourceModel';

const merchant = 'Warung Contoh';
const food = 'Makan & minum';
const settings = defaultCategorySettings();
function saved(id: string, patch: Partial<Entry> = {}): Entry {
  return { id, type: 'expense', date: '2026-06-30', walletId: 'bank', amount: 1200, category: food, note: `${merchant} #F-00000${id}`, ...patch };
}
function document(entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'bank', kind: 'bank', currency: 'IDR', name: 'Bank', openingBalance: 0 },
    { id: 'cash', kind: 'cash', currency: 'IDR', name: 'Kas', openingBalance: 0 },
  ] } };
}
function row(id: string, patch: Partial<ImportRow> = {}): ImportRow {
  return { id, date: '2026-07-01', description: `${merchant} #F-0000099`, amount: -1500, balance: 0, reference: id, sourceKey: id,
    classification: 'expense', category: UNCATEGORIZED, selected: true, duplicate: false, ...patch };
}
const history = () => [saved('1'), saved('2'), saved('3', { date: '2026-06-01' })];

describe('history suggestions for an import preview (MW-177a)', () => {
  it('suggests the category saved history agrees on, without changing the data or the rows', () => {
    const data = document(history());
    const rows = [row('new')];
    const before = structuredClone({ data, rows });
    const result = importHistorySuggestions(data, rows, settings);
    expect([...result]).toEqual([['new', { category: food, merchant: 'warung contoh', reason: '3 dari 3 transaksi terakhir “warung contoh” memakai Makan & minum.', strong: false }]]);
    expect({ data, rows }).toEqual(before);
  });

  it('offers a better category than the general fallback, but leaves a chosen category alone', () => {
    const data = document(history());
    const result = importHistorySuggestions(data, [
      row('fallback', { category: 'Lainnya', fallbackCategory: 'Lainnya' }),
      row('chosen', { category: 'Belanja', fallbackCategory: 'Lainnya' }),
      row('same', { category: food, fallbackCategory: food }),
    ], settings);
    expect([...result.keys()]).toEqual(['fallback']);
  });

  it('skips duplicates, transfers, movements between own accounts and rows a rule already matches', () => {
    const data = document([...history(), ...['a', 'b', 'c'].map(id => saved(id, { note: 'MIGROS' }))]);
    const result = importHistorySuggestions(data, [
      row('duplicate', { duplicate: true }),
      row('transfer', { classification: 'transfer' }),
      row('movement', { classification: 'movement' }),
      row('rule', { description: 'MIGROS' }),
      row('unreviewed', { classification: 'unreviewed' }),
    ], settings);
    expect([...result.keys()]).toEqual(['unreviewed']);
  });

  it('does not take evidence from the file itself, cash wallets or entries after the row date', () => {
    expect(importHistorySuggestions(document([]), [row('a', { category: food }), row('b', { category: food }), row('c', { category: food }), row('new')], settings).size).toBe(0);
    const cash = history().map(entry => ({ ...entry, walletId: 'cash' }));
    expect(importHistorySuggestions(document(cash), [row('new')], settings).size).toBe(0);
    const later = history().map(entry => ({ ...entry, date: '2026-07-02' }));
    expect(importHistorySuggestions(document(later), [row('new')], settings).size).toBe(0);
  });

  it('needs three agreeing entries among the last five, like the existing history suggestions', () => {
    const mixed = [saved('1'), saved('2'), saved('3', { category: 'Belanja' }), saved('4', { category: 'Belanja' })];
    expect(importHistorySuggestions(document(mixed), [row('new')], settings).size).toBe(0);
  });

  it('marks a suggestion strong only when all of the last five entries agree (MW-177d)', () => {
    const five = ['1', '2', '3', '4', '5'].map(id => saved(id));
    expect(importHistorySuggestions(document(five), [row('new')], settings).get('new')).toMatchObject({ category: food, strong: true });
    const four = [...five.slice(0, 4), saved('5', { category: 'Belanja', date: '2026-06-29' })];
    expect(importHistorySuggestions(document(four), [row('new')], settings).get('new')).toMatchObject({ category: food, strong: false });
    const older = [...five.slice(0, 4), saved('5', { date: '2025-12-01' })];
    expect(importHistorySuggestions(document(older), [row('new')], settings).get('new')).toMatchObject({ category: food, strong: false });
  });
});

describe('MW-347a corrections teach the next guess (idea 118)', () => {
  // The keyword rule guesses "Bahan makanan" for this shop; the owner kept saving it as "Belanja".
  const shop = 'INDOMARET CONTOH';
  const corrected = (id: string, date: string, category = 'Belanja') => saved(id, { note: `${shop} #F-00000${id}`, date, category });
  const ruleRow = (id: string) => row(id, { description: `${shop} #F-0000099`, category: 'Bahan makanan' });

  it('fills the corrected category when the last five saved entries all agree, and says why', () => {
    const data = document(['1', '2', '3', '4', '5'].map((id, index) => corrected(id, `2026-06-2${index}`)));
    const result = importHistorySuggestions(data, [ruleRow('new')], settings);
    expect(result.get('new')).toEqual({ category: 'Belanja', merchant: 'indomaret contoh', strong: true,
      reason: '5 dari 5 transaksi terakhir “indomaret contoh” memakai Belanja. Aturan kata kunci menebak Bahan makanan, tetapi riwayatnya dipakai karena lebih baru.' });
  });

  it('only offers the corrected category when three of the last five agree', () => {
    const data = document([corrected('1', '2026-06-20'), corrected('2', '2026-06-21'), corrected('3', '2026-06-22'),
      corrected('4', '2026-06-23', 'Bahan makanan'), corrected('5', '2026-06-24', 'Bahan makanan')]);
    expect(importHistorySuggestions(data, [ruleRow('new')], settings).get('new')).toMatchObject({ category: 'Belanja', strong: false });
  });

  it('leaves the rule alone when the saved entries agree with it, or are too few', () => {
    const agree = document(['1', '2', '3', '4', '5'].map((id, index) => corrected(id, `2026-06-2${index}`, 'Bahan makanan')));
    expect(importHistorySuggestions(agree, [ruleRow('new')], settings).size).toBe(0);
    const few = document([corrected('1', '2026-06-20'), corrected('2', '2026-06-21')]);
    expect(importHistorySuggestions(few, [ruleRow('new')], settings).size).toBe(0);
  });

  it('keeps a category that no rule gave: the owner’s own pick in the file stays', () => {
    const data = document(['1', '2', '3', '4', '5'].map((id, index) => corrected(id, `2026-06-2${index}`)));
    expect(importHistorySuggestions(data, [row('own', { description: `${shop} #F-0000099`, category: 'Transportasi' })], settings).size).toBe(0);
  });
});
