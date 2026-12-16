import { describe, expect, it } from 'vitest';
import { categoryIconMap, cleanIcon, parseStoredCategoryIcons, serializeCategoryIcons, setCategoryIcon, validateCategoryIcons } from './categoryIcons';

describe('MW-198a: category icons', () => {
  it('takes exactly one emoji, flags and joined emoji included', () => {
    expect(cleanIcon(' 🍜 ')).toBe('🍜');
    expect(cleanIcon('🛍️')).toBe('🛍️');
    expect(cleanIcon('🇮🇩')).toBe('🇮🇩');
    expect(cleanIcon('👨‍👩‍👧')).toBe('👨‍👩‍👧');
    for (const bad of ['', 'a', 'ab', '🍜🍜', '1', 'Rp']) expect(cleanIcon(bad)).toBeNull();
  });

  it('sets, replaces and removes one category\'s icon', () => {
    let icons = setCategoryIcon([], 'Makan & minum', '🍜');
    icons = setCategoryIcon(icons, 'Transportasi', '🚌');
    icons = setCategoryIcon(icons, 'Makan & minum', '☕');
    expect(icons).toEqual([{ name: 'Makan & minum', icon: '☕' }, { name: 'Transportasi', icon: '🚌' }]);
    expect(categoryIconMap(icons).get('Transportasi')).toBe('🚌');
    expect(setCategoryIcon(icons, 'Transportasi', ' ')).toEqual([{ name: 'Makan & minum', icon: '☕' }]);
    expect(() => setCategoryIcon(icons, 'Transportasi', 'bus')).toThrow('Ikon Transportasi: isi satu emoji');
  });

  it('stores nothing when there are no icons, round-trips the stored text and refuses damaged lists', () => {
    expect(serializeCategoryIcons([])).toBeNull();
    expect(parseStoredCategoryIcons(null)).toEqual([]);
    const icons = [{ name: 'Makan & minum', icon: '🍜' }];
    expect(parseStoredCategoryIcons(serializeCategoryIcons(icons))).toEqual(icons);
    for (const bad of [{}, [{ name: 'A', icon: 'x' }], [{ name: ' A', icon: '🍜' }], [{ name: 'A', icon: '🍜', extra: 1 }], [{ name: 'A', icon: '🍜' }, { name: 'A', icon: '☕' }]])
      expect(() => validateCategoryIcons(bad)).toThrow('Ikon kategori');
    expect(() => parseStoredCategoryIcons('{')).toThrow('tidak dapat dibaca');
  });
});
