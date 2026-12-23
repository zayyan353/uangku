import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import { applyInterestInput, interestFor, interestInput, rateText, removeInterest, interestView, isInterestEntry, parseStoredWalletInterest, serializeWalletInterest, validateWalletInterest } from './walletInterest';

// Sample wallets, rates and amounts only.
const entry = (id: string, amount: number, type: Entry['type'], date: string, category = '', note = ''): Entry =>
  ({ id, date, type, walletId: 'tabungan', amount, category, note });
const state = (entries: Entry[]): State => ({
  version: 1, entries,
  wallets: [{ id: 'tabungan', name: 'Tabungan contoh', currency: 'TRY', kind: 'bank', openingBalance: 1_000_000_00 }],
} as unknown as State);

describe('MW-334a wallet interest', () => {
  it('stores rows in one field order, drops a zero tax and removes the key for an empty list', () => {
    const text = serializeWalletInterest([{ tax: 0, rate: 450, walletId: 'tabungan', maturesOn: '2027-03-01' } as never]);
    expect(text).toBe('[{"walletId":"tabungan","rate":450,"maturesOn":"2027-03-01"}]');
    expect(parseStoredWalletInterest(text)).toEqual([{ walletId: 'tabungan', rate: 450, maturesOn: '2027-03-01' }]);
    expect(serializeWalletInterest([])).toBeNull();
    expect(parseStoredWalletInterest(null)).toEqual([]);
  });

  it('refuses damaged, unknown and oversized values', () => {
    for (const bad of [{}, [null], [{ walletId: '', rate: 1 }], [{ walletId: 'a', rate: 1.5 }], [{ walletId: 'a', rate: 100_001 }],
      [{ walletId: 'a', rate: 1, tax: 10_001 }], [{ walletId: 'a', rate: 1, maturesOn: '1 Mar' }], [{ walletId: 'a', rate: 1 }, { walletId: 'a', rate: 2 }],
      [{ walletId: 'a', rate: 1, other: true }]]) expect(() => validateWalletInterest(bad)).toThrow(/^Bunga dompet: /);
    expect(() => parseStoredWalletInterest('{')).toThrow('Bunga dompet tersimpan tidak dapat dibaca.');
    expect(() => parseStoredWalletInterest('x'.repeat(17 * 1024))).toThrow('melewati batas 16 KiB');
  });

  it('counts interest by day on the balance, takes the tax and rounds down', () => {
    // 1 000 000,00 at 36,5% a year earns 1 000,00 a day; 15% tax leaves 850,00.
    expect(interestFor(1_000_000_00, { rate: 3650, tax: 1500 }, 1)).toEqual({ gross: 1_000_00, net: 850_00 });
    expect(interestFor(1_00, { rate: 1 }, 1)).toEqual({ gross: 0, net: 0 });
    expect(interestFor(-5, { rate: 3650 }, 30)).toEqual({ gross: 0, net: 0 });
    expect(interestFor(5, { rate: 0 }, 30)).toEqual({ gross: 0, net: 0 });
  });

  it('recognises interest income by its category, subcategory or note', () => {
    expect(isInterestEntry(entry('a', 1, 'income', '2026-12-01', 'Bunga'))).toBe(true);
    expect(isInterestEntry(entry('b', 1, 'income', '2026-12-01', 'Lainnya', 'Faiz ödemesi'))).toBe(true);
    expect(isInterestEntry({ ...entry('c', 1, 'income', '2026-12-01', 'Tabungan'), subcategory: 'Bagi hasil' })).toBe(true);
    expect(isInterestEntry(entry('d', 1, 'income', '2026-12-01', 'Tabungan'))).toBe(false);
    expect(isInterestEntry(entry('e', 1, 'expense', '2026-12-01', 'Bunga'))).toBe(false);
  });

  it("estimates this month's interest on today's balance and sets it against the interest recorded this month", () => {
    const data = state([
      entry('gaji', 200_000_00, 'income', '2026-12-05', 'Gaji'),
      entry('bunga-nov', 9_000_00, 'income', '2026-11-30', 'Bunga'),
      entry('bunga-des', 4_000_00, 'income', '2026-12-15', 'Bunga'),
      entry('nanti', 50_000_00, 'income', '2026-12-28', 'Gaji'),
    ]);
    // Balance at the end of 23 December: 1 000 000 + 200 000 + 9 000 + 4 000 = 1 213 000,00.
    // 36,5% a year for the 31 days of December is 31 000 per 1 000 000: 37 603,00 gross, 15% tax leaves 31 962,55.
    const view = interestView(data, { walletId: 'tabungan', rate: 3650, tax: 1500 }, '2026-12-23');
    expect(view).toEqual({ balance: 1_213_000_00, monthNet: 31_962_55, received: 4_000_00, deposit: null });
  });

  it("runs a deposit's estimate from today to its maturity date", () => {
    const data = state([]);
    // 1 000 000,00 at 36,5% for the 10 days to 2 January: 10 000,00 gross, 8 500,00 after 15% tax.
    expect(interestView(data, { walletId: 'tabungan', rate: 3650, tax: 1500, maturesOn: '2027-01-02' }, '2026-12-23').deposit)
      .toEqual({ maturesOn: '2027-01-02', days: 10, net: 8_500_00, total: 1_008_500_00, matured: false });
    expect(interestView(data, { walletId: 'tabungan', rate: 3650, maturesOn: '2026-12-01' }, '2026-12-23'))
      .toMatchObject({ monthNet: 0, deposit: { days: 0, net: 0, total: 1_000_000_00, matured: true } });
  });
});

describe('MW-334b the interest form', () => {
  const ids = new Set(['tabungan', 'deposito']);
  it('reads percentages with a comma or a dot, and fills the form back from a row', () => {
    const rows = applyInterestInput([], undefined, { walletId: 'tabungan', rate: '4,5', tax: '15%', maturesOn: '' }, ids);
    expect(rows).toEqual([{ walletId: 'tabungan', rate: 450, tax: 1500 }]);
    expect(interestInput(rows[0], 'x')).toEqual({ walletId: 'tabungan', rate: '4,5', tax: '15', maturesOn: '' });
    expect(interestInput(undefined, 'deposito')).toEqual({ walletId: 'deposito', rate: '', tax: '', maturesOn: '' });
    const both = applyInterestInput(rows, undefined, { walletId: 'deposito', rate: '42.25', tax: '', maturesOn: '2027-03-01' }, ids);
    expect(both[1]).toEqual({ walletId: 'deposito', rate: 4225, maturesOn: '2027-03-01' });
    expect(rateText(4225)).toBe('42,25');
    expect(applyInterestInput(both, 'tabungan', { walletId: 'tabungan', rate: '5', tax: '0', maturesOn: '' }, ids)[0]).toEqual({ walletId: 'tabungan', rate: 500 });
    expect(removeInterest(both, 'tabungan')).toEqual([both[1]]);
  });
  it('names what it cannot read', () => {
    const blank = { walletId: 'tabungan', rate: '', tax: '', maturesOn: '' };
    expect(() => applyInterestInput([], undefined, blank, ids)).toThrow('Isi bunga per tahunnya dulu');
    expect(() => applyInterestInput([], undefined, { ...blank, rate: 'empat' }, ids)).toThrow('Bunga per tahun: tulis persennya');
    expect(() => applyInterestInput([], undefined, { ...blank, rate: '4,555' }, ids)).toThrow('Bunga per tahun: tulis persennya');
    expect(() => applyInterestInput([], undefined, { ...blank, rate: '4', tax: '101' }, ids)).toThrow('Potongan pajak paling tinggi 100%.');
    expect(() => applyInterestInput([], undefined, { ...blank, rate: '4', maturesOn: '2027-02-30' }, ids)).toThrow('Tanggal cair belum valid.');
    expect(() => applyInterestInput([], undefined, { ...blank, walletId: 'lain', rate: '4' }, ids)).toThrow('Pilih dompetnya dulu.');
    expect(() => applyInterestInput([{ walletId: 'tabungan', rate: 1 }], undefined, { ...blank, rate: '4' }, ids)).toThrow('sudah punya bunga');
  });
});
