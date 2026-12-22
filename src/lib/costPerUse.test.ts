import { describe, expect, it } from 'vitest';
import { addUse, applyUseItemInput, fillFromPurchase, parseStoredUseItems, purchaseChoices, removeUseItem, serializeUseItems, useCost, useItemInput, validateUseItems, type UseItem } from './costPerUse';
import type { Entry, State } from './finance';

// Sample data only.
const laptop: UseItem = { id: 'laptop', name: 'Laptop contoh', currency: 'IDR', price: 1_200_000_000, bought: '2026-12-01', uses: 30 };

describe('MW-214a cost per use', () => {
  it('divides the price by the uses and by the days owned, counting the purchase day', () => {
    expect(useCost(laptop, '2026-12-10')).toEqual({ perUse: 40_000_000, days: 10, perDay: 120_000_000 });
    expect(useCost({ ...laptop, uses: 0 }, '2026-12-01')).toEqual({ perUse: null, days: 1, perDay: 1_200_000_000 });
  });

  it('adds, edits, counts and removes items from the form', () => {
    const input = { ...useItemInput(undefined, 'IDR', '2026-12-10'), name: '  Sepatu   lari ', price: '1.500.000', bought: '2026-11-01', uses: '' };
    const added = applyUseItemInput([laptop], 'shoes', input, '2026-12-10');
    expect(added[1]).toEqual({ id: 'shoes', name: 'Sepatu lari', currency: 'IDR', price: 150_000_000, bought: '2026-11-01', uses: 0 });
    expect(addUse(added, 'shoes')[1].uses).toBe(1);
    expect(useItemInput(laptop, 'TRY', '2026-12-10')).toMatchObject({ name: 'Laptop contoh', currency: 'IDR', uses: '30' });
    expect(applyUseItemInput(added, 'laptop', { ...useItemInput(laptop, 'IDR', '2026-12-10'), uses: '31' }, '2026-12-10')[0].uses).toBe(31);
    expect(removeUseItem(added, 'laptop').map(item => item.id)).toEqual(['shoes']);
    expect(() => applyUseItemInput([], 'x', { ...input, price: '0' }, '2026-12-10')).toThrow('Harga beli (IDR)');
    expect(() => applyUseItemInput([], 'x', { ...input, bought: '2026-12-11' }, '2026-12-10')).toThrow('Tanggal beli');
    expect(() => applyUseItemInput([], 'x', { ...input, uses: '1,5' }, '2026-12-10')).toThrow('Sudah dipakai');
    expect(() => applyUseItemInput([], 'x', { ...input, name: ' ' }, '2026-12-10')).toThrow('Nama barang');
  });

  it('stores nothing for an empty list and refuses damaged or unknown text', () => {
    expect(serializeUseItems([])).toBeNull();
    expect(parseStoredUseItems(null)).toEqual([]);
    expect(parseStoredUseItems(serializeUseItems([laptop]))).toEqual([laptop]);
    expect(() => parseStoredUseItems('{')).toThrow('tidak dapat dibaca');
    for (const bad of [{}, [{ ...laptop, extra: 1 }], [{ ...laptop, price: 0 }], [{ ...laptop, bought: '2026-02-30' }], [laptop, laptop], [{ ...laptop, uses: 1.5 }]]) {
      expect(() => validateUseItems(bad)).toThrow('Harga per pakai');
    }
  });
});

describe('MW-214b fill from a purchase', () => {
  // Sample data only.
  const entry = (id: string, amount: number, date: string, patch: Partial<Entry> = {}) =>
    ({ id, type: 'expense', date, walletId: 'bank', amount, category: 'Belanja', note: `Contoh ${id}`, ...patch }) as Entry;
  const state = { version: 1, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
    { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
  ], entries: [
    entry('phone', 500_000_000, '2026-11-01'), entry('laptop', 1_200_000_000, '2026-06-01'), entry('snack', 2_000_000, '2026-12-05'),
    entry('old', 9_000_000_000, '2025-10-01'), entry('later', 9_000_000_000, '2026-12-20'), entry('pay', 9_000_000_000, '2026-12-01', { type: 'income' }),
    entry('dollar', 50_000, '2026-12-01', { walletId: 'usd' }),
  ] } as unknown as State;

  it('offers the largest expenses of the last 400 days in the currency, up to today', () => {
    expect(purchaseChoices(state, 'IDR', '2026-12-10').map(item => item.id)).toEqual(['laptop', 'phone', 'snack']);
    expect(purchaseChoices(state, 'USD', '2026-12-10').map(item => item.id)).toEqual(['dollar']);
  });

  it('fills the price and the date, and the name only when it is empty', () => {
    const empty = useItemInput(undefined, 'IDR', '2026-12-10');
    const filled = fillFromPurchase(empty, state.entries[1]);
    expect(filled).toMatchObject({ name: 'Contoh laptop', bought: '2026-06-01' });
    expect(applyUseItemInput([], 'x', filled, '2026-12-10')[0]).toMatchObject({ price: 1_200_000_000, bought: '2026-06-01', name: 'Contoh laptop' });
    expect(fillFromPurchase({ ...empty, name: 'Laptop kerja' }, state.entries[1]).name).toBe('Laptop kerja');
  });
});
