import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { applyMerchantWatchInput, merchantSpending, merchantsOverAfter, merchantWatchInput, parseStoredMerchantWatches, removeMerchantWatch, serializeMerchantWatches, validateMerchantWatches, type MerchantWatch } from './merchantWatch';
import type { SourceDocument } from './sourceModel';

// Sample data only.
const canteen: MerchantWatch = { id: 'm1', name: 'Kantin contoh', keyword: 'kantin', currency: 'IDR', limit: 30_000_000 };

describe('MW-195a watched places storage', () => {
  it('round-trips in one canonical text and removes the key when empty', () => {
    const raw = serializeMerchantWatches([{ limit: canteen.limit, keyword: 'kantin', name: canteen.name, id: 'm1', currency: 'IDR' }]);
    expect(raw).toBe(JSON.stringify([canteen]));
    expect(parseStoredMerchantWatches(raw)).toEqual([canteen]);
    expect(serializeMerchantWatches([])).toBeNull();
    expect(parseStoredMerchantWatches(null)).toEqual([]);
  });

  it('refuses unknown fields, bad limits, short keywords and duplicate ids', () => {
    for (const bad of [
      [{ ...canteen, extra: 1 }], [{ ...canteen, limit: 0 }], [{ ...canteen, limit: 1.5 }], [{ ...canteen, keyword: 'k' }],
      [{ ...canteen, currency: 'XXX' }], [canteen, canteen], [{ ...canteen, name: ' x' }], {},
    ]) expect(() => validateMerchantWatches(bad), JSON.stringify(bad)).toThrow(/^Pantauan tempat belanja:/);
    expect(() => parseStoredMerchantWatches('[')).toThrow('Pantauan tempat belanja tersimpan tidak dapat dibaca.');
  });
});

describe('MW-195a watched places form', () => {
  it('uses the name as the keyword when none is typed, and edits and removes a watch', () => {
    const added = applyMerchantWatchInput([], 'm2', { name: ' GoFood ', keyword: '', currency: 'IDR', limit: '300.000' });
    expect(added).toEqual([{ id: 'm2', name: 'GoFood', keyword: 'GoFood', currency: 'IDR', limit: 30_000_000 }]);
    expect(merchantWatchInput(added[0], 'IDR')).toEqual({ name: 'GoFood', keyword: '', currency: 'IDR', limit: '300000' });
    expect(merchantWatchInput(canteen, 'IDR').keyword).toBe('kantin');
    const edited = applyMerchantWatchInput(added, 'm2', { name: 'GoFood', keyword: 'gofood', currency: 'IDR', limit: '200000' });
    expect(edited[0]).toMatchObject({ keyword: 'gofood', limit: 20_000_000 });
    expect(removeMerchantWatch(edited, 'm2')).toEqual([]);
  });

  it('explains what to fix', () => {
    expect(() => applyMerchantWatchInput([], 'x', { name: '', keyword: '', currency: 'IDR', limit: '1' })).toThrow(/^Nama tempat:/);
    expect(() => applyMerchantWatchInput([], 'x', { name: 'A', keyword: '', currency: 'IDR', limit: '1' })).toThrow(/^Kata yang dicari:/);
    expect(() => applyMerchantWatchInput([], 'x', { name: 'Kantin', keyword: '', currency: 'IDR', limit: '0' })).toThrow(/^Batas per bulan \(IDR\):/);
  });
});

describe('MW-195a spending at a watched place', () => {
  const entry = (id: string, date: string, amount: number, note: string, type: Entry['type'] = 'expense', walletId = 'bank'): Entry =>
    ({ id, date, type, walletId, amount, category: 'Makan & minum', note });
  const data = {
    demo: false,
    state: {
      version: 1,
      wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }, { id: 'cash', name: 'Tunai', currency: 'IDR', kind: 'cash', openingBalance: 0 },
        { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 }],
      entries: [
        entry('a', '2026-12-02', 2_500_000, 'Makan siang KANTIN kampus'),
        entry('b', '2026-12-09', 1_500_000, 'kantin', 'expense', 'cash'),
        entry('c', '2026-11-30', 9_000_000, 'kantin bulan lalu'),
        entry('d', '2026-12-10', 5_000_000, 'kantin', 'income'),
        entry('e', '2026-12-11', 700, 'kantin', 'expense', 'usd'),
        entry('f', '2026-12-12', 4_000_000, 'GoFood'),
      ],
    },
  } as unknown as SourceDocument;

  it('counts this month\'s expenses whose note holds the keyword, in the watch\'s currency, cash included', () => {
    const [row] = merchantSpending(data, [canteen], '2026-12');
    expect(row).toMatchObject({ spent: 4_000_000, count: 2, left: 26_000_000 });
  });

  it('shows how far over the limit it went', () => {
    const [row] = merchantSpending(data, [{ ...canteen, limit: 3_000_000 }], '2026-12');
    expect(row.left).toBe(-1_000_000);
    expect(() => merchantSpending(data, [canteen], '2026-13')).toThrow('Bulan pantauan tidak valid.');
  });

  it('MW-195b: names the places that the expense being typed pushes past their limit', () => {
    const draft = { currency: 'IDR' as const, date: '2026-12-15', note: 'Kantin fakultas', amount: 27_000_000 };
    expect(merchantsOverAfter(data, [canteen], draft)).toEqual([{ watch: canteen, spent: 31_000_000, count: 3, left: -1_000_000 }]);
    // Up to the limit is fine; another month, currency or place is not counted.
    expect(merchantsOverAfter(data, [canteen], { ...draft, amount: 26_000_000 })).toEqual([]);
    expect(merchantsOverAfter(data, [canteen], { ...draft, date: '2027-01-02' })).toEqual([]);
    expect(merchantsOverAfter(data, [canteen], { ...draft, currency: 'USD' })).toEqual([]);
    expect(merchantsOverAfter(data, [canteen], { ...draft, note: 'GoFood' })).toEqual([]);
    expect(merchantsOverAfter(data, [canteen], { ...draft, amount: 0 })).toEqual([]);
    // Editing a saved row replaces its old amount instead of adding to it.
    expect(merchantsOverAfter(data, [canteen], { ...draft, id: 'a', amount: 28_600_000 })).toEqual([{ watch: canteen, spent: 30_100_000, count: 2, left: -100_000 }]);
    expect(merchantsOverAfter(data, [canteen], { ...draft, id: 'a', amount: 28_500_000 })).toEqual([]);
  });
});
