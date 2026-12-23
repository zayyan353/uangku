import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Wallet } from '../lib/finance';
import WalletGroupsEditor from './WalletGroupsEditor';

const wallets: Wallet[] = [{ id: 'bank-contoh', name: 'Bank Contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }];
const save = async () => {};

describe('WalletGroupsEditor', () => {
  it('offers to group the wallets, or to change the groups once there are some', () => {
    expect(renderToStaticMarkup(<WalletGroupsEditor wallets={wallets} store={{ groups: [], error: '', save }} />)).toContain('Kelompokkan dompet');
    expect(renderToStaticMarkup(<WalletGroupsEditor wallets={wallets} store={{ groups: [{ walletId: 'bank-contoh', group: 'Indonesia' }], error: '', save }} />)).toContain('Ubah kelompok dompet');
  });

  it('shows why the groups are locked when the stored text cannot be read', () => {
    const html = renderToStaticMarkup(<WalletGroupsEditor wallets={wallets} store={{ groups: [], error: 'Kelompok dompet tidak dapat dibaca.', save }} />);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Kelompokkan dompet');
  });

  it('shows nothing without wallets', () => {
    expect(renderToStaticMarkup(<WalletGroupsEditor wallets={[]} store={{ groups: [], error: '', save }} />)).toBe('');
  });
});
