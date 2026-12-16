import { describe, expect, it } from 'vitest';
import { roundUpSavings, roundUpSteps } from './roundUp';
import type { SourceDocument } from './sourceModel';

// Sample data only.
const data = {
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'cash', name: 'Tunai contoh', currency: 'IDR', kind: 'cash', openingBalance: 0 },
      { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
    ],
    entries: [
      { id: 'a', date: '2026-12-02', type: 'expense', walletId: 'bank', amount: 2_350_000, category: 'Makan', note: '' },
      { id: 'b', date: '2026-12-03', type: 'expense', walletId: 'cash', amount: 1_000_000, category: 'Makan', note: '' },
      { id: 'c', date: '2026-12-04', type: 'income', walletId: 'bank', amount: 1_234_500, category: 'Gaji', note: '' },
      { id: 'd', date: '2026-11-30', type: 'expense', walletId: 'bank', amount: 1_234_500, category: 'Makan', note: '' },
      { id: 'e', date: '2026-12-05', type: 'expense', walletId: 'usd', amount: 420, category: 'Makan', note: '' },
      { id: 'f', date: '2026-12-06', type: 'unreviewed', walletId: 'bank', amount: 1_234_500, category: '', note: '' },
    ],
  },
} as unknown as SourceDocument;

describe('MW-197a: round-up savings', () => {
  it('offers Rupiah steps in thousands and single units elsewhere', () => {
    expect(roundUpSteps('IDR')).toEqual([100_000, 500_000, 1_000_000]);
    expect(roundUpSteps('USD')).toEqual([100, 500, 1_000]);
  });

  it('adds up the round-ups of the month\'s confirmed expenses in that currency only', () => {
    // Rp23.500 rounds to Rp25.000; Rp10.000 is already a multiple and is not counted.
    expect(roundUpSavings(data, 'IDR', '2026-12', 500_000)).toEqual({ saved: 150_000, count: 1 });
    expect(roundUpSavings(data, 'IDR', '2026-12', 100_000)).toEqual({ saved: 50_000, count: 1 });
    expect(roundUpSavings(data, 'USD', '2026-12', 100)).toEqual({ saved: 80, count: 1 });
    expect(roundUpSavings(data, 'IDR', '2026-10', 500_000)).toEqual({ saved: 0, count: 0 });
  });

  it('refuses a bad month or step', () => {
    expect(() => roundUpSavings(data, 'IDR', '2026-13', 500_000)).toThrow('Bulan');
    expect(() => roundUpSavings(data, 'IDR', '2026-12', 0)).toThrow('Kelipatan');
  });
});
