import { describe, expect, it } from 'vitest';
import { applyCardExtraInput, cardExtraInput, cardExtraView, parseStoredCardExtras, serializeCardExtras, validateCardExtras } from './cardExtras';

// Sample wallet ids and amounts only.
describe('MW-333a card limits, points and cashback', () => {
  it('stores rows in one field order, drops empty rows and removes the key for an empty list', () => {
    const text = serializeCardExtras([{ cashback: 5_000_00, walletId: 'kartu', limit: 10_000_000_00 } as never, { walletId: 'kosong' }]);
    expect(text).toBe('[{"walletId":"kartu","limit":1000000000,"cashback":500000}]');
    expect(parseStoredCardExtras(text)).toEqual([{ walletId: 'kartu', limit: 10_000_000_00, cashback: 5_000_00 }]);
    expect(serializeCardExtras([])).toBeNull();
    expect(parseStoredCardExtras(null)).toEqual([]);
  });

  it('refuses unknown fields, a second row for one card and amounts that are not whole and 0 or more', () => {
    for (const bad of [{}, [{ walletId: 'kartu', bonus: 1 }], [{ walletId: 'kartu', limit: 1 }, { walletId: 'kartu', points: 2 }], [{ walletId: 'kartu', limit: -1 }], [{ walletId: 'kartu', points: 1.5 }], [{ walletId: '', limit: 1 }]])
      expect(() => validateCardExtras(bad)).toThrow(/^Limit dan poin kartu: /);
    expect(() => parseStoredCardExtras('{')).toThrow('Limit dan poin kartu tersimpan tidak dapat dibaca.');
  });

  it('shows what is left of the limit, the share in use and what the rewards are worth', () => {
    expect(cardExtraView({ walletId: 'kartu', limit: 10_000_000_00, points: 1500, pointValue: 100, cashback: 20_000_00 }, 2_500_000_00))
      .toEqual({ limitLeft: 7_500_000_00, usedPercent: 25, pointsWorth: 1_500_00, rewards: 21_500_00 });
    // Over the limit, the rest is below zero; points without a value are not given one.
    expect(cardExtraView({ walletId: 'kartu', limit: 1_000_000_00, points: 300 }, 1_200_000_00))
      .toEqual({ limitLeft: -200_000_00, usedPercent: 120, pointsWorth: null, rewards: null });
    expect(cardExtraView(undefined, 0)).toEqual({ limitLeft: null, usedPercent: null, pointsWorth: null, rewards: null });
    expect(cardExtraView({ walletId: 'kartu', limit: 0, cashback: 0 }, 0)).toEqual({ limitLeft: 0, usedPercent: null, pointsWorth: null, rewards: 0 });
  });
});

describe('MW-333b the limit and points form', () => {
  const blank = { limit: '', points: '', pointValue: '', cashback: '' };
  it('reads the form into one row, keeps other cards and fills the form back from it', () => {
    const other = { walletId: 'lain', limit: 1_000_00 };
    const rows = applyCardExtraInput([other], 'kartu', { limit: '10.000.000', points: '12.500', pointValue: '1,5', cashback: '' }, 'IDR');
    expect(rows).toEqual([other, { walletId: 'kartu', limit: 10_000_000_00, points: 12_500, pointValue: 150 }]);
    expect(cardExtraInput(rows[1], 'IDR')).toEqual({ limit: '10000000', points: '12500', pointValue: '1,50', cashback: '' });
    expect(cardExtraInput(undefined, 'IDR')).toEqual(blank);
    expect(applyCardExtraInput(rows, 'kartu', { ...blank, points: '7 500' }, 'IDR')[1]).toEqual({ walletId: 'kartu', points: 7_500 });
  });
  it('removes the row when every field is blank', () => {
    expect(applyCardExtraInput([{ walletId: 'kartu', limit: 5 }], 'kartu', blank, 'IDR')).toEqual([]);
  });
  it('names the field it cannot read and saves nothing a card could not count', () => {
    expect(() => applyCardExtraInput([], 'kartu', { ...blank, limit: 'sepuluh' }, 'IDR')).toThrow(/^Limit kartu: Nominal belum terbaca/);
    expect(() => applyCardExtraInput([], 'kartu', { ...blank, cashback: '-5' }, 'IDR')).toThrow('Cashback tidak boleh kurang dari nol.');
    expect(() => applyCardExtraInput([], 'kartu', { ...blank, points: '12,5' }, 'IDR')).toThrow('Jumlah poin: tulis angka bulat');
    expect(() => applyCardExtraInput([], 'kartu', { ...blank, points: '1.25' }, 'IDR')).toThrow('Jumlah poin: tulis angka bulat');
    expect(() => applyCardExtraInput([], 'kartu', { ...blank, points: '9000000000000', pointValue: '9000000' }, 'IDR')).toThrow('terlalu besar');
  });
});
