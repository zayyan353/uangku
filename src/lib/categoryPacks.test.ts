import { describe, expect, it } from 'vitest';
import { addCategoryPack, CATEGORY_PACKS } from './categoryPacks';
import { defaultCategorySettings, UNCATEGORIZED, validateCategorySettings } from './categorySettings';

describe('MW-338a: addCategoryPack', () => {
  it('adds only the missing names of a pack and keeps everything else', () => {
    const before = defaultCategorySettings();
    const { settings, added, label } = addCategoryPack(before, 'pelajar');
    expect(label).toBe('Pelajar');
    expect(added).toBe(6);
    expect(settings.names.slice(0, before.names.length)).toEqual(before.names);
    expect(settings.names.slice(before.names.length)).toEqual(['Biaya kuliah', 'Buku & alat tulis', 'Fotokopi & cetak', 'Kegiatan kampus', 'Uang saku', 'Kiriman keluarga']);
    expect(settings.rules).toEqual(before.rules);
    // A second pack skips the shared name, compared without case.
    const next = addCategoryPack({ ...settings, names: settings.names.map(name => name === 'Kiriman keluarga' ? 'kiriman KELUARGA' : name) }, 'perantau');
    expect(next.added).toBe(5);
    expect(next.settings.names.filter(name => name.toLowerCase() === 'kiriman keluarga')).toHaveLength(1);
    expect(addCategoryPack(next.settings, 'perantau').added).toBe(0);
  });

  it('refuses a pack that would pass 100 names', () => {
    const full = validateCategorySettings({ version: 1, names: [UNCATEGORIZED, ...Array.from({ length: 97 }, (_, index) => `Kategori ${index}`)], rules: [] });
    expect(() => addCategoryPack(full, 'pekerja')).toThrow('Paket Pekerja butuh 6 tempat, tetapi kategori paling banyak 100.');
  });

  it('keeps each pack within the name rules', () => {
    for (const pack of CATEGORY_PACKS) {
      expect(new Set(pack.names.map(name => name.toLowerCase())).size).toBe(pack.names.length);
      expect(pack.names.every(name => name.length <= 80 && name !== UNCATEGORIZED)).toBe(true);
    }
  });
});
