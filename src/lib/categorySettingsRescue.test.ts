import { describe, expect, it } from 'vitest';
import { defaultCategorySettings } from './categorySettings';
import { isUnreadableCategorySettings, keepUnreadableCategorySettings, UNREADABLE_CATEGORIES_KEY, unreadableCategorySettingsFileName, unreadableCopyRefused } from './categorySettingsRescue';

function memory(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  let writes = 0;
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { writes++; values.set(key, value); },
    get writes() { return writes; },
  };
}

describe('MW-102a side copy of unreadable category settings', () => {
  const legacy = JSON.stringify({ version: 1, names: ['Belum dikategorikan', 'Makan'], rules: [] });
  const newer = JSON.stringify({ ...defaultCategorySettings(), keywordPackVersion: 8, extra: true });

  it('treats only present, failing, non-newer text as unreadable', () => {
    expect(isUnreadableCategorySettings(null)).toBe(false);
    expect(isUnreadableCategorySettings(JSON.stringify(defaultCategorySettings()))).toBe(false);
    expect(isUnreadableCategorySettings(legacy)).toBe(false);
    expect(isUnreadableCategorySettings(newer)).toBe(false);
    expect(isUnreadableCategorySettings('{bad')).toBe(true);
    expect(isUnreadableCategorySettings('')).toBe(true);
    expect(isUnreadableCategorySettings('{"version":1,"names":[],"rules":[]}')).toBe(true);
  });

  it('writes nothing for absent, readable or newer settings', () => {
    for (const raw of [null, legacy, newer]) {
      const storage = memory();
      keepUnreadableCategorySettings(storage, raw);
      expect(storage.writes).toBe(0);
      expect(storage.getItem(UNREADABLE_CATEGORIES_KEY)).toBeNull();
    }
  });

  it('keeps the exact old text, including whitespace and odd characters', () => {
    const raw = ' {bad\n\t"nama": "Kopi \u2615 \ud83d" ';
    const storage = memory();
    keepUnreadableCategorySettings(storage, raw);
    expect(storage.getItem(UNREADABLE_CATEGORIES_KEY)).toBe(raw);
    keepUnreadableCategorySettings(storage, raw);
    expect(storage.writes).toBe(1);
  });

  it('throws a plain message when the copy is refused or not stored as given', () => {
    const full = { getItem: () => null, setItem: () => { throw new DOMException('quota', 'QuotaExceededError'); } };
    expect(() => keepUnreadableCategorySettings(full, '{bad')).toThrow(unreadableCopyRefused);
    const dropped = { getItem: () => null, setItem: () => undefined };
    expect(() => keepUnreadableCategorySettings(dropped, '{bad')).toThrow(unreadableCopyRefused);
    const blocked = { getItem: () => { throw new DOMException('denied', 'SecurityError'); }, setItem: () => undefined };
    expect(() => keepUnreadableCategorySettings(blocked, '{bad')).toThrow(unreadableCopyRefused);
  });

  it('names the download as a dated text file', () => {
    expect(unreadableCategorySettingsFileName(new Date('2026-12-02T10:00:00Z'))).toBe('uangku-pengaturan-kategori-lama-mentah-2026-12-02.txt');
  });
});
