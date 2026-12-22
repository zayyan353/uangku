import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { UseItem } from '../lib/costPerUse';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ items: [] as UseItem[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useCostPerUse', () => ({ useCostPerUse: () => ({ items: stored.items, raw: null, error: stored.error, save: vi.fn() }) }));
const { default: CostPerUseCard } = await import('./CostPerUseCard');

// Sample data only.
const laptop: UseItem = { id: 'laptop', name: 'Laptop contoh', currency: 'IDR', price: 1_200_000_000, bought: '2026-12-01', uses: 30 };
const render = (demo = false) => renderToStaticMarkup(<CostPerUseCard demo={demo} currency="IDR" currencies={['IDR']} today="2026-12-10" />);
const reset = (items: UseItem[] = [], error = '') => { stored.items = items; stored.error = error; privacy.hidden = false; };

describe('MW-214a cost per use card', () => {
  it('explains the card when empty and shows nothing with sample data', () => {
    reset();
    expect(render()).toContain('+1 pakai');
    expect(render()).toContain('Tambah barang');
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
    expect(render(true)).not.toContain('Tambah barang');
  });

  it('shows what one use and one day cost, and hides names and amounts in privacy mode', () => {
    reset([laptop, { ...laptop, id: 'new', name: 'Kamera contoh', uses: 0 }]);
    const html = render();
    expect(html).toContain('Laptop contoh');
    expect(html).toContain('data-testid="cost-per-use-each" data-amount="40000000"');
    expect(html).toContain('per hari selama 10 hari');
    expect(html).toContain('Belum dipakai');
    privacy.hidden = true;
    const hidden = render();
    expect(hidden).not.toContain('Laptop contoh');
    expect(hidden).toContain('Barang 1');
    expect(hidden).not.toContain('data-amount=');
  });

  it('locks the list when the stored text is unreadable', () => {
    reset([], 'Daftar harga per pakai tersimpan tidak dapat dibaca.');
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Tambah barang');
  });
});
