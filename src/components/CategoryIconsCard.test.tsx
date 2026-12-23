import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CategoryIcon } from '../lib/categoryIcons';
import CategoryIconsCard from './CategoryIconsCard';

const store = vi.hoisted(() => ({ icons: [] as CategoryIcon[], error: '' }));
vi.mock('../hooks/useCategoryIcons', () => ({ useCategoryIcons: () => ({ ...store, raw: null, save: async () => undefined }) }));

const names = ['Makan & minum', 'Transportasi', 'Belum dikategorikan'];

describe('MW-198a: CategoryIconsCard', () => {
  it('explains the icons when none is set and leaves out the uncategorised entry', () => {
    store.icons = [];
    const html = renderToStaticMarkup(<CategoryIconsCard names={names} />);
    expect(html).toContain('Ikon kategori');
    expect(html).toContain('Kasih emoji buat tiap kategori');
    expect(html).not.toContain('>Belum dikategorikan<');
    expect(html).toContain('aria-label="Pakai 🍜"');
  });

  it('lists the icons set and starts the form on the first category with its icon', () => {
    store.icons = [{ name: 'Makan & minum', icon: '🍜' }];
    const html = renderToStaticMarkup(<CategoryIconsCard names={names} />);
    expect(html).toContain('data-testid="category-icon-list"');
    expect(html).toContain('🍜 Makan &amp; minum');
    expect(html).toMatch(/aria-label="Ikon \(satu emoji\)"[^>]*value="🍜"/);
    expect(html).toContain('aria-label="Pakai 🍜" aria-pressed="true"');
  });

  it('MW-312: each saved icon is a button that opens it in the form, and the label points at its own select', () => {
    store.icons = [{ name: 'Makan & minum', icon: '🍜' }, { name: 'Transportasi', icon: '🚌' }];
    const html = renderToStaticMarkup(<CategoryIconsCard names={names} />);
    expect(html).toContain('aria-pressed="true" aria-label="Ubah ikon Makan &amp; minum"');
    expect(html).toContain('aria-pressed="false" aria-label="Ubah ikon Transportasi"');
    expect(html).not.toContain('id="category-icon-name"');
    const id = html.match(/<label for="([^"]+)">Kategori<\/label><select id="([^"]+)"/);
    expect(id?.[1]).toBe(id?.[2]);
  });

  it('folds with the same header as the other folded cards (MW-276)', () => {
    store.icons = [{ name: 'Makan & minum', icon: '🍜' }];
    const html = renderToStaticMarkup(<CategoryIconsCard names={names} />);
    expect(html).not.toContain('<details');
    expect(html).toContain('data-icons-fold="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('1 kategori sudah punya emoji');
    expect(html).toMatch(/<div id="[^"]+" hidden="">/);
  });
});
