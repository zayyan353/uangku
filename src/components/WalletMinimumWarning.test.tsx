import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import WalletMinimumWarning from './WalletMinimumWarning';

const store = vi.hoisted(() => ({ minimums: [] as { walletId: string; minimum: number }[], error: '' }));
vi.mock('./PrivacyAmounts', () => ({ PrivateAmount: ({ value }: { value: number }) => <span>{value}</span> }));
vi.mock('../hooks/useWalletMinimums', () => ({ useWalletMinimums: () => ({ ...store, raw: null, save: async () => {} }) }));

// Sample data only.
const data = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [], wallets: [
  { id: 'bank', name: 'Bank contoh', kind: 'bank', currency: 'IDR', openingBalance: 40_000 },
  { id: 'ew', name: 'Dompet contoh', kind: 'ewallet', currency: 'IDR', openingBalance: 500_000 },
] } } as SourceDocument;
const render = () => renderToStaticMarkup(<WalletMinimumWarning data={data} onShowAll={() => {}} />);

describe('MW-255: saldo minimum warning in the simple overview', () => {
  it('shows nothing while every wallet is above its minimum, or none is set', () => {
    store.minimums = [];
    expect(render()).toBe('');
    store.minimums = [{ walletId: 'ew', minimum: 100_000 }];
    expect(render()).toBe('');
  });

  it('lists only the wallets below or near their minimum', () => {
    store.minimums = [{ walletId: 'ew', minimum: 100_000 }, { walletId: 'bank', minimum: 50_000 }];
    const html = render();
    expect(html).toContain('Ada dompet di bawah saldo minimum.');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Kurang <span>10000</span> dari minimum');
    expect(html).not.toContain('Dompet contoh');
    expect(html).toContain('Atur di tampilan lengkap');
  });

  it('stays quiet when the minimums cannot be read', () => {
    store.minimums = [{ walletId: 'bank', minimum: 50_000 }];
    store.error = 'Saldo minimum belum bisa dibaca.';
    expect(render()).toBe('');
    store.error = '';
  });
});
