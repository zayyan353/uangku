import { describe, expect, it } from 'vitest';
import type { Wallet } from './finance';
import { parseStoredWalletGroups, sectionSubtotal, serializeWalletGroups, validateWalletGroups, walletGroupNames, walletGroupOf, walletSections, withWalletGroups } from './walletGroups';

const wallet = (id: string): Wallet => ({ id, name: id, currency: 'IDR', kind: 'bank', openingBalance: 0 });

describe('wallet groups', () => {
  it('stores nothing for an empty list and sorts by wallet id', () => {
    expect(serializeWalletGroups([])).toBeNull();
    expect(serializeWalletGroups([{ walletId: 'b', group: 'Turki' }, { walletId: 'a', group: 'Indonesia' }]))
      .toBe('[{"walletId":"a","group":"Indonesia"},{"walletId":"b","group":"Turki"}]');
    expect(parseStoredWalletGroups(null)).toEqual([]);
  });

  it('refuses unknown fields, doubled wallets, untrimmed or long names and broken text', () => {
    expect(() => validateWalletGroups([{ walletId: 'a', group: 'X', color: 'red' }])).toThrow('isi tidak dikenal');
    expect(() => validateWalletGroups([{ walletId: 'a', group: 'X' }, { walletId: 'a', group: 'Y' }])).toThrow('dompet tidak valid');
    expect(() => validateWalletGroups([{ walletId: 'a', group: ' X' }])).toThrow('nama kelompok');
    expect(() => validateWalletGroups([{ walletId: 'a', group: 'x'.repeat(31) }])).toThrow('nama kelompok');
    expect(() => parseStoredWalletGroups('{')).toThrow('tidak dapat dibaca');
  });

  it('joins a typed name to an existing group whatever its case, and an empty name removes the wallet', () => {
    const start = withWalletGroups([], new Map([['bca', 'Indonesia'], ['ziraat', '  Turki  ']]));
    expect(start).toEqual([{ walletId: 'bca', group: 'Indonesia' }, { walletId: 'ziraat', group: 'Turki' }]);
    const next = withWalletGroups(start, new Map([['jago', 'indonesia'], ['ziraat', '']]));
    expect(next).toEqual([{ walletId: 'bca', group: 'Indonesia' }, { walletId: 'jago', group: 'Indonesia' }]);
    expect(walletGroupOf(next, 'jago')).toBe('Indonesia');
    expect(walletGroupOf(next, 'ziraat')).toBe('');
    expect(() => withWalletGroups([], new Map([['a', 'x'.repeat(31)]]))).toThrow('30 huruf');
  });

  it('lists group names A to Z', () => {
    expect(walletGroupNames([{ walletId: 'a', group: 'Turki' }, { walletId: 'b', group: 'Indonesia' }, { walletId: 'c', group: 'Turki' }])).toEqual(['Indonesia', 'Turki']);
  });

  it('puts wallets in groups A to Z with the loose wallets last, or leaves the page as it was', () => {
    const wallets = ['bca', 'cash', 'ziraat', 'jago'].map(wallet);
    expect(walletSections(wallets, [])).toBeNull();
    expect(walletSections(wallets, [{ walletId: 'other', group: 'Turki' }])).toBeNull();
    const sections = walletSections(wallets, [{ walletId: 'ziraat', group: 'Turki' }, { walletId: 'jago', group: 'Indonesia' }, { walletId: 'bca', group: 'Indonesia' }]);
    expect(sections?.map(section => [section.group, section.wallets.map(w => w.id)])).toEqual([['Indonesia', ['bca', 'jago']], ['Turki', ['ziraat']], [null, ['cash']]]);
  });

  it('adds a subtotal only when every balance can be read', () => {
    const wallets = ['a', 'b'].map(wallet);
    expect(sectionSubtotal(wallets, id => id === 'a' ? 1_000 : 2_500)).toBe(3_500);
    expect(sectionSubtotal(wallets, id => id === 'a' ? 1_000 : 'Saldo belum dapat dihitung.')).toBeNull();
  });
});
