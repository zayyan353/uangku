import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
const { SubcategoryTotals } = await import('./SubcategoryTotals');

describe('MW-233c: sub-categories under a category row', () => {
  it('shows nothing for a category without sub-categories', () => {
    expect(renderToStaticMarkup(<SubcategoryTotals category="Makan" rows={[]} spent={5_000} currency="IDR" />)).toBe('');
  });

  it('lists each sub-category and the rest of the category, and hides amounts when asked', () => {
    const html = renderToStaticMarkup(<SubcategoryTotals category="Makan" rows={[['Siang', 7_000], ['Kopi', 5_000]]} spent={16_000} currency="IDR" />);
    expect(html).toContain('aria-label="Sub-kategori Makan"');
    expect([...html.matchAll(/subcategory-name">([^<]+)/g)].map(match => match[1])).toEqual(['Siang', 'Kopi', 'Tanpa sub-kategori']);
    expect([...html.matchAll(/data-amount="(\d+)"/g)].map(match => Number(match[1]))).toEqual([7_000, 5_000, 4_000]);
    privacy.hidden = true;
    const hidden = renderToStaticMarkup(<SubcategoryTotals category="Makan" rows={[['Kopi', 5_000]]} spent={5_000} currency="IDR" />);
    expect(hidden).not.toContain('data-amount');
    expect(hidden).not.toContain('Tanpa sub-kategori');
    privacy.hidden = false;
  });
});
