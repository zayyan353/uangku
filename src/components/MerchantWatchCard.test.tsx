import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MerchantWatch } from '../lib/merchantWatch';
import type { SourceDocument } from '../lib/sourceModel';
import MerchantWatchCard from './MerchantWatchCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ watches: [] as MerchantWatch[], error: '' }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock('../hooks/useMerchantWatches', () => ({ useMerchantWatches: () => ({ ...store, raw: null, save: async () => undefined }) }));

// Sample data only.
const data = {
  demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: [{ id: 'a', date: '2026-12-02', type: 'expense', walletId: 'bank', amount: 4_000_000, category: 'Makan & minum', note: 'GOFOOD contoh' }] },
} as unknown as SourceDocument;
const render = (demo = false) => renderToStaticMarkup(<MerchantWatchCard demo={demo} data={data} currency="IDR" currencies={['IDR']} today="2026-12-15" />);

describe('MW-195a: MerchantWatchCard', () => {
  it('invites a first watch when there is none, and stays out of the sample data', () => {
    store.watches = [];
    expect(render()).toContain('Tambah pantauan');
    expect(render()).not.toContain('merchant-row');
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
  });

  it('shows the month\'s spending, the limit and how far over it went', () => {
    privacy.hidden = false;
    store.watches = [{ id: 'm1', name: 'GoFood', keyword: 'gofood', currency: 'IDR', limit: 3_000_000 }];
    const html = render();
    expect(html).toContain('GoFood');
    expect(html).toContain('1 transaksi bulan ini · mencari “gofood”');
    expect(html).toContain('data-amount="4000000"');
    expect(html).toContain('data-over="true"');
    expect(html).toContain('Lewat ');
    expect(html).toContain('aria-valuenow="100"');
  });

  it('hides the names and amounts when amounts are hidden', () => {
    privacy.hidden = true;
    store.watches = [{ id: 'm1', name: 'GoFood', keyword: 'gofood', currency: 'IDR', limit: 3_000_000 }];
    const html = render();
    expect(html).not.toContain('GoFood');
    expect(html).toContain('Tempat 1');
    expect(html).not.toContain('data-amount="');
    expect(html).not.toContain('role="progressbar"');
    privacy.hidden = false;
  });

  it('locks the list when the stored text is unreadable', () => {
    store.watches = [];
    store.error = 'Pantauan tempat belanja tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Tambah pantauan');
    store.error = '';
  });
});
