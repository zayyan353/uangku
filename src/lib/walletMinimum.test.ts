import { describe, expect, it } from 'vitest';
import type { SourceDocument } from './sourceModel';
import { parseStoredWalletMinimums, removeWalletMinimum, serializeWalletMinimums, setWalletMinimum, walletMinimumInput, walletMinimumRows } from './walletMinimum';

// Sample data only.
const data = (balances: Record<string, number>): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries: [], wallets: [
  { id: 'bank', name: 'Bank contoh', kind: 'bank', currency: 'IDR', openingBalance: balances.bank ?? 0 },
  { id: 'ew', name: 'Dompet digital contoh', kind: 'ewallet', currency: 'IDR', openingBalance: balances.ew ?? 0 },
  { id: 'try', name: 'Bank lira contoh', kind: 'bank', currency: 'TRY', openingBalance: balances.try ?? 0 },
] } });

describe('MW-227a: wallet minimums', () => {
  it('sets, replaces and removes a minimum, and stores nothing when the list is empty', () => {
    let list = setWalletMinimum([], 'bank', 'IDR', '50.000');
    expect(list).toEqual([{ walletId: 'bank', minimum: 5_000_000 }]);
    list = setWalletMinimum(list, 'try', 'TRY', '100');
    list = setWalletMinimum(list, 'bank', 'IDR', '75.000');
    expect(list).toEqual([{ walletId: 'bank', minimum: 7_500_000 }, { walletId: 'try', minimum: 10_000 }]);
    expect(walletMinimumInput(list, 'bank', 'IDR')).toBe('75000');
    expect(walletMinimumInput(list, 'ew', 'IDR')).toBe('');
    expect(parseStoredWalletMinimums(serializeWalletMinimums(list))).toEqual(list);
    expect(serializeWalletMinimums(removeWalletMinimum(removeWalletMinimum(list, 'bank'), 'try'))).toBeNull();
  });

  it('refuses an empty or zero minimum and a missing wallet with words for the form', () => {
    expect(() => setWalletMinimum([], 'bank', 'IDR', '0')).toThrow('Saldo minimum (IDR)');
    expect(() => setWalletMinimum([], 'bank', 'IDR', '')).toThrow('Saldo minimum (IDR)');
    expect(() => setWalletMinimum([], '', 'IDR', '10')).toThrow('Pilih dompetnya dulu.');
  });

  it('never overwrites a stored list it cannot read', () => {
    expect(parseStoredWalletMinimums(null)).toEqual([]);
    expect(() => parseStoredWalletMinimums('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredWalletMinimums('[{"walletId":"bank","minimum":5,"extra":1}]')).toThrow('isi tidak dikenal');
    expect(() => parseStoredWalletMinimums('[{"walletId":"bank","minimum":5},{"walletId":"bank","minimum":6}]')).toThrow('dompet tidak valid');
    expect(() => parseStoredWalletMinimums('[{"walletId":"bank","minimum":1.5}]')).toThrow('bilangan bulat positif');
  });

  it('puts wallets below their minimum first, then those close to it, and leaves out wallets that are gone', () => {
    const minimums = [{ walletId: 'bank', minimum: 100_000 }, { walletId: 'ew', minimum: 100_000 }, { walletId: 'try', minimum: 1_000 }, { walletId: 'gone', minimum: 1 }];
    const rows = walletMinimumRows(data({ bank: 250_000, ew: 108_000, try: 400 }), minimums);
    expect(rows.map(row => [row.walletId, row.state, row.margin])).toEqual([['try', 'below', -600], ['ew', 'near', 8_000], ['bank', 'ok', 150_000]]);
    // Exactly 10% above still counts as close; the minimum itself is not below it.
    expect(walletMinimumRows(data({ bank: 110_000 }), [minimums[0]])[0].state).toBe('near');
    expect(walletMinimumRows(data({ bank: 100_000 }), [minimums[0]])[0].state).toBe('near');
    expect(walletMinimumRows(data({ bank: 110_001 }), [minimums[0]])[0].state).toBe('ok');
  });
});
