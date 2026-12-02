import { describe, expect, it } from 'vitest';
import { canRepeatEntry, repeatEntryFill } from './repeatEntry';
import type { Currency, Entry } from './finance';

const wallets: { id: string; currency: Currency }[] = [{ id: 'bank', currency: 'TRY' }, { id: 'tabungan', currency: 'TRY' }, { id: 'idr', currency: 'IDR' }];
const categories = ['Belum dikategorikan', 'Makan & minum', 'Gaji'];
const rent: Entry = { id: 'e1', date: '2026-09-05', type: 'expense', walletId: 'bank', amount: 750000, category: 'Makan & minum', note: 'Sewa kamar' };
const transfer: Entry = { id: 'e2', date: '2026-09-10', type: 'transfer', walletId: 'bank', amount: 120000, category: '', note: 'Nabung', toWalletId: 'tabungan', toAmount: 120000, rate: 1, fee: 500 };

describe('repeatEntryFill (MW-133d)', () => {
  it('copies an expense or income and dates it today', () => {
    expect(repeatEntryFill(rent, wallets, categories, '2026-10-31')).toEqual({
      type: 'expense', walletId: 'bank', amount: 750000, fee: 0, category: 'Makan & minum', note: 'Sewa kamar', date: '2026-10-31', warnings: [] });
    const salary: Entry = { ...rent, id: 'e3', type: 'income', category: 'Gaji', note: '' };
    expect(repeatEntryFill(salary, wallets, categories, '2026-10-31')).toMatchObject({ type: 'income', category: 'Gaji', note: '', date: '2026-10-31' });
  });

  it('never carries the id, the old date or the bank source into the fill', () => {
    const imported: Entry = { ...rent, sourceKey: 'bank:row-1', importBatch: 'batch-1' };
    const fill = repeatEntryFill(imported, wallets, categories, '2026-10-31')!;
    expect(Object.keys(fill).sort()).toEqual(['amount', 'category', 'date', 'fee', 'note', 'type', 'walletId', 'warnings']);
    expect(JSON.stringify(fill)).not.toMatch(/e1|2026-09-05|row-1|batch-1/);
  });

  it('leaves the entry it reads untouched', () => {
    const before = JSON.stringify(transfer);
    repeatEntryFill(transfer, wallets, categories, '2026-10-31');
    expect(JSON.stringify(transfer)).toBe(before);
  });

  it('empties a category that is no longer active and says so', () => {
    const fill = repeatEntryFill({ ...rent, category: 'Kategori lama' }, wallets, categories, '2026-10-31')!;
    expect(fill.category).toBe('Belum dikategorikan');
    expect(fill.warnings).toEqual(['Kategori “Kategori lama” sudah tidak aktif, jadi kategori dikosongkan.']);
    // An entry without a category is not a missing category, even when the settings list omits the placeholder.
    expect(repeatEntryFill({ ...rent, category: '' }, wallets, ['Gaji'], '2026-10-31')).toMatchObject({ category: 'Belum dikategorikan', warnings: [] });
    expect(repeatEntryFill({ ...rent, category: 'Belum dikategorikan' }, wallets, ['Gaji'], '2026-10-31')!.warnings).toEqual([]);
  });

  it('copies both wallets, amount and fee of a transfer', () => {
    expect(repeatEntryFill(transfer, wallets, categories, '2026-10-31')).toEqual({
      type: 'transfer', walletId: 'bank', toWalletId: 'tabungan', amount: 120000, fee: 500, category: '', note: 'Nabung', date: '2026-10-31', warnings: [] });
    expect(repeatEntryFill({ ...transfer, fee: undefined }, wallets, categories, '2026-10-31')!.fee).toBe(0);
  });

  it('does not copy the rate or received amount of a transfer between currencies', () => {
    const fx: Entry = { ...transfer, toWalletId: 'idr', toAmount: 48000000, rate: 400, fee: 0 };
    const fill = repeatEntryFill(fx, wallets, categories, '2026-10-31')!;
    expect(fill).toMatchObject({ type: 'transfer', walletId: 'bank', toWalletId: 'idr', amount: 120000 });
    expect('rate' in fill || 'toAmount' in fill).toBe(false);
    expect(fill.warnings).toEqual(['Kurs tidak ikut disalin. Isi kurs atau jumlah yang diterima untuk transaksi ini.']);
  });

  it('refuses kinds that describe one moment at the bank', () => {
    for (const type of ['adjustment', 'movement', 'unreviewed'] as const) {
      expect(canRepeatEntry({ ...rent, type, amount: -5000 }, wallets), type).toBe(false);
      expect(repeatEntryFill({ ...rent, type, amount: 5000 }, wallets, categories, '2026-10-31'), type).toBeNull();
    }
  });

  it('refuses an entry whose wallet is no longer active, and a broken amount or transfer', () => {
    expect(canRepeatEntry(rent, wallets)).toBe(true);
    expect(canRepeatEntry(rent, wallets.filter(wallet => wallet.id !== 'bank'))).toBe(false);
    expect(canRepeatEntry(transfer, wallets.filter(wallet => wallet.id !== 'tabungan'))).toBe(false);
    expect(canRepeatEntry({ ...transfer, toWalletId: 'bank' }, wallets)).toBe(false);
    expect(canRepeatEntry({ ...transfer, toWalletId: undefined }, wallets)).toBe(false);
    for (const amount of [0, -1, 1.5, Number.NaN]) expect(canRepeatEntry({ ...rent, amount }, wallets), String(amount)).toBe(false);
    expect(repeatEntryFill(rent, [], categories, '2026-10-31')).toBeNull();
  });
});
