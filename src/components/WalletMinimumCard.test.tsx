import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import WalletMinimumCard from './WalletMinimumCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ minimums: [] as { walletId: string; minimum: number }[], error: '' }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? '•••' : value}</span>,
}));
vi.mock('../hooks/useWalletMinimums', () => ({ useWalletMinimums: () => ({ ...store, raw: null, save: async () => {} }) }));

// Sample data only.
const data = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [], wallets: [
  { id: 'bank', name: 'Bank contoh', kind: 'bank', currency: 'IDR', openingBalance: 40_000 },
  { id: 'ew', name: 'Dompet contoh', kind: 'ewallet', currency: 'IDR', openingBalance: 500_000 },
] } } as SourceDocument;
const render = (demo = false) => renderToStaticMarkup(<WalletMinimumCard demo={demo} data={data} />);

describe('MW-227a: WalletMinimumCard', () => {
  it('invites a first minimum when none is set', () => {
    store.minimums = [];
    const html = render();
    expect(html).toContain('Saldo minimum dompet');
    expect(html).toContain('Tambah saldo minimum');
    expect(html).not.toContain('wallet-minimum-alert');
  });

  it('warns about a wallet below its minimum and lists it first', () => {
    privacy.hidden = false;
    store.minimums = [{ walletId: 'ew', minimum: 100_000 }, { walletId: 'bank', minimum: 50_000 }];
    const html = render();
    expect(html).toContain('1 dompet di bawah saldo minimum.');
    expect(html.indexOf('Bank contoh')).toBeLessThan(html.indexOf('Dompet contoh'));
    expect(html).toContain('data-state="below" data-margin="-10000"');
    expect(html).toContain('Di bawah minimum, kurang <span>10000</span>');
    expect(html).toContain('Aman, <span>400000</span> di atas minimum');
  });

  it('keeps amounts out of the attributes when amounts are hidden, and shows nothing to edit in the demo', () => {
    privacy.hidden = true;
    store.minimums = [{ walletId: 'bank', minimum: 50_000 }];
    expect(render()).not.toContain('data-margin=');
    privacy.hidden = false;
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
  });
});
