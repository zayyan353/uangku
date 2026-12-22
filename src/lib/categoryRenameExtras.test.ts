import { describe, expect, it } from 'vitest';
import { renameCategoryExtras, renameIcon, renameKakeibo, renameNeedsWants, renameNoSpend, renameReceiptSplits, renameSaveRules, renameSavingTargets } from './categoryRenameExtras';
import { CATEGORY_ICONS_KEY, parseStoredCategoryIcons, serializeCategoryIcons } from './categoryIcons';
import { KAKEIBO_KEY, parseStoredKakeibo, serializeKakeibo } from './kakeibo';
import { NEEDS_WANTS_KEY, parseStoredNeedsWants, serializeNeedsWants } from './needsWants';
import { NO_SPEND_KEY, parseStoredNoSpend, serializeNoSpend } from './noSpend';
import { SAVING_TARGETS_KEY, parseStoredSavingTargets, serializeSavingTargets } from './savingTargets';
import { SAVE_RULES_KEY, parseStoredSaveRules, serializeSaveRules, type SaveRule } from './saveRules';
import { RECEIPT_SPLITS_KEY, parseStoredReceiptSplits, serializeReceiptSplits } from './receiptSplits';
import type { PersistenceLocks } from './persistence';

class MemoryStorage {
  values = new Map<string, string>();
  failOn: string | null = null;
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (key === this.failOn) throw new DOMException('Synthetic quota', 'QuotaExceededError');
    this.values.set(key, value);
  }
  removeItem(key: string) { this.values.delete(key); }
}

class MemoryLocks implements PersistenceLocks {
  claims = new Set<string>();
  async runExclusive<T>(_name: string, task: () => T | Promise<T>) { return task(); }
  async claim(name: string) {
    if (this.claims.has(name)) return null;
    this.claims.add(name);
    return () => { this.claims.delete(name); };
  }
  async revoke(name: string) { this.claims.delete(name); }
}

const rules: SaveRule[] = [
  { id: 'r1', kind: 'habit', goalId: 'g1', match: 'category', value: 'Jajan', amount: 10000, markedThrough: '2026-12-01' },
  { id: 'r2', kind: 'habit', goalId: 'g1', match: 'place', value: 'Jajan', amount: 5000, markedThrough: '2026-12-01' },
];

describe('MW-251 per-category settings follow a rename', () => {
  it('moves each setting to the new name and keeps one the new name already has', () => {
    expect(renameIcon([{ name: 'Jajan', icon: '🍜' }, { name: 'Kopi', icon: '☕' }], 'Jajan', 'Camilan')).toEqual([{ name: 'Camilan', icon: '🍜' }, { name: 'Kopi', icon: '☕' }]);
    expect(renameIcon([{ name: 'Jajan', icon: '🍜' }, { name: 'Kopi', icon: '☕' }], 'Jajan', 'Kopi')).toEqual([{ name: 'Kopi', icon: '☕' }]);
    expect(renameNeedsWants([{ name: 'Jajan', kind: 'want' }], 'Jajan', 'Camilan')).toEqual([{ name: 'Camilan', kind: 'want' }]);
    expect(renameNoSpend(['Jajan', 'Kopi'], 'Jajan', 'Camilan')).toEqual(['Camilan', 'Kopi']);
    expect(renameNoSpend(['Jajan', 'Kopi'], 'Jajan', 'Kopi')).toEqual(['Kopi']);
    expect(renameKakeibo({ months: [], groups: [{ category: 'Jajan', group: 'keinginan' }] }, 'Jajan', 'Camilan'))
      .toEqual({ months: [], groups: [{ category: 'Camilan', group: 'keinginan' }] });
    expect(renameKakeibo(null, 'Jajan', 'Camilan')).toBeNull();
    expect(renameSavingTargets([{ currency: 'IDR', category: 'Jajan', percent: 20 }, { currency: 'TRY', category: 'Jajan', percent: 10 },
      { currency: 'TRY', category: 'Camilan', percent: 5 }], 'Jajan', 'Camilan'))
      .toEqual([{ currency: 'IDR', category: 'Camilan', percent: 20 }, { currency: 'TRY', category: 'Camilan', percent: 5 }]);
    expect(renameSaveRules(rules, 'Jajan', 'Camilan').map(rule => rule.value)).toEqual(['Camilan', 'Jajan']);
    const splits = new Map([['e1', [{ category: 'Jajan', amount: 1000 }, { category: 'Kopi', amount: 500 }]]]);
    expect([...renameReceiptSplits(splits, 'Jajan', 'Camilan')!.values()][0].map(line => line.category)).toEqual(['Camilan', 'Kopi']);
  });

  it('writes every stored key through its own store, follows renames in order, and skips missing keys', async () => {
    const storage = new MemoryStorage(), locks = new MemoryLocks();
    storage.setItem(CATEGORY_ICONS_KEY, serializeCategoryIcons([{ name: 'Jajan', icon: '🍜' }])!);
    storage.setItem(KAKEIBO_KEY, serializeKakeibo({ months: [], groups: [{ category: 'Jajan', group: 'keinginan' }] })!);
    storage.setItem(NEEDS_WANTS_KEY, serializeNeedsWants([{ name: 'Jajan', kind: 'want' }])!);
    storage.setItem(NO_SPEND_KEY, serializeNoSpend(['Jajan'])!);
    storage.setItem(SAVING_TARGETS_KEY, serializeSavingTargets([{ currency: 'IDR', category: 'Jajan', percent: 20 }])!);
    storage.setItem(SAVE_RULES_KEY, serializeSaveRules(rules)!);
    storage.setItem(RECEIPT_SPLITS_KEY, serializeReceiptSplits(new Map([['e1', [{ category: 'Jajan', amount: 1000 }, { category: 'Kopi', amount: 500 }]]]))!);
    const result = await renameCategoryExtras(storage, locks, [{ from: 'Jajan', to: 'Ngemil', updateEntries: true }, { from: 'Ngemil', to: 'Camilan', updateEntries: true }]);
    expect(result.failed).toEqual([]);
    expect(result.changed).toHaveLength(7);
    expect(parseStoredCategoryIcons(storage.getItem(CATEGORY_ICONS_KEY))).toEqual([{ name: 'Camilan', icon: '🍜' }]);
    expect(parseStoredKakeibo(storage.getItem(KAKEIBO_KEY))?.groups).toEqual([{ category: 'Camilan', group: 'keinginan' }]);
    expect(parseStoredNeedsWants(storage.getItem(NEEDS_WANTS_KEY))).toEqual([{ name: 'Camilan', kind: 'want' }]);
    expect(parseStoredNoSpend(storage.getItem(NO_SPEND_KEY))).toEqual(['Camilan']);
    expect(parseStoredSavingTargets(storage.getItem(SAVING_TARGETS_KEY))[0].category).toBe('Camilan');
    expect(parseStoredSaveRules(storage.getItem(SAVE_RULES_KEY)).find(rule => rule.id === 'r1')?.value).toBe('Camilan');
    expect(parseStoredReceiptSplits(storage.getItem(RECEIPT_SPLITS_KEY))!.get('e1')![0].category).toBe('Camilan');

    const empty = new MemoryStorage();
    expect(await renameCategoryExtras(empty, locks, [{ from: 'Jajan', to: 'Camilan', updateEntries: true }])).toEqual({ changed: [], failed: [] });
    expect(empty.values.size).toBe(0);
  });

  it('leaves receipt split lines alone when the old records keep their name', async () => {
    const storage = new MemoryStorage();
    const raw = serializeReceiptSplits(new Map([['e1', [{ category: 'Jajan', amount: 1000 }, { category: 'Kopi', amount: 500 }]]]))!;
    storage.setItem(RECEIPT_SPLITS_KEY, raw);
    const result = await renameCategoryExtras(storage, new MemoryLocks(), [{ from: 'Jajan', to: 'Camilan', updateEntries: false }]);
    expect(result.changed).toEqual([]);
    expect(storage.getItem(RECEIPT_SPLITS_KEY)).toBe(raw);
  });

  it('names the setting that could not move and still moves the others', async () => {
    const storage = new MemoryStorage();
    storage.setItem(CATEGORY_ICONS_KEY, serializeCategoryIcons([{ name: 'Jajan', icon: '🍜' }])!);
    storage.setItem(NO_SPEND_KEY, serializeNoSpend(['Jajan'])!);
    storage.failOn = CATEGORY_ICONS_KEY;
    const result = await renameCategoryExtras(storage, new MemoryLocks(), [{ from: 'Jajan', to: 'Camilan', updateEntries: true }]);
    expect(result.failed).toEqual(['ikon']);
    expect(result.changed).toEqual([NO_SPEND_KEY]);
    expect(parseStoredCategoryIcons(storage.getItem(CATEGORY_ICONS_KEY))).toEqual([{ name: 'Jajan', icon: '🍜' }]);
  });
});
