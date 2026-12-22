import { describe, expect, it } from 'vitest';
import { addUse, applyUseItemInput, parseStoredUseItems, removeUseItem, serializeUseItems, useCost, useItemInput, validateUseItems, type UseItem } from './costPerUse';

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
