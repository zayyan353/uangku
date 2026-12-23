import { describe, expect, it } from 'vitest';
import {
  inflationInput, parseStoredOfficialInflation, percentText, personalInflation, serializeOfficialInflation,
  setOfficialInflation, validateOfficialInflation,
} from './personalInflation';
import type { SourceDocument } from './sourceModel';

// Sample data only.
type Row = [date: string, amount: number, category: string, note: string, wallet?: string];
function doc(rows: Row[]): SourceDocument {
  return {
    demo: false,
    state: {
      version: 1,
      wallets: [
        { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
        { id: 'cash', name: 'Tunai contoh', currency: 'IDR', kind: 'cash', openingBalance: 0 },
        { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
      ],
      entries: rows.map(([date, amount, category, note, wallet], index) => ({ id: `e${index}`, date, type: 'expense', walletId: wallet ?? 'bank', amount, category, note })),
    },
  } as unknown as SourceDocument;
}

const yearAgo: Row[] = [
  ['2025-09-03', 30_000, 'Makan', 'Kopi Senja'], ['2025-10-03', 30_000, 'Makan', 'Kopi Senja'], ['2025-11-03', 30_000, 'Makan', 'Kopi Senja'],
  ['2025-09-10', 50_000, 'Makan', 'Toko Roti'],
  ['2025-10-12', 20_000, 'Transport', 'Ojek Kampus'],
  ['2025-11-20', 100_000, 'Belanja', 'Toko Laptop'],
];
const recent: Row[] = [
  ['2026-09-04', 33_000, 'Makan', 'Kopi Senja'], ['2026-11-04', 33_000, 'Makan', 'Kopi Senja'],
  ['2026-10-10', 55_000, 'Makan', 'Toko Roti'],
  ['2026-11-12', 24_000, 'Transport', 'Ojek Kampus'],
  ['2026-11-21', 900_000, 'Belanja', 'Toko Laptop'],
  // Not counted: cash, another currency, the current month, a place without a name.
  ['2026-10-01', 99_000, 'Makan', 'Kopi Senja', 'cash'],
  ['2026-10-01', 9_900, 'Makan', 'Kopi Senja', 'usd'],
  ['2026-12-02', 99_000, 'Makan', 'Kopi Senja'],
  ['2026-10-05', 7_000, 'Makan', ''],
];

describe('MW-202a: personal inflation', () => {
  it('compares the last three full months with the same months a year earlier, weighted by the spending mix', () => {
    const result = personalInflation(doc([...yearAgo, ...recent]), 'IDR', '2026-12-16')!;
    expect(result.gap).toBe(12);
    expect(result.before).toEqual({ from: '2025-09-01', to: '2025-11-30' });
    expect(result.after).toEqual({ from: '2026-09-01', to: '2026-11-30' });
    // Makan (+10%) holds 140 of 160 before, Transport (+20%) 20 of 160; the laptop moved 9× and is left out.
    expect(result.change).toBeCloseTo(0.1125, 10);
    expect(result.annual).toBeCloseTo(0.1125, 10);
    expect(result.places.map(place => [place.name, place.before, place.after])).toEqual([
      ['Ojek Kampus', 20_000, 24_000], ['Kopi Senja', 30_000, 33_000], ['Toko Roti', 50_000, 55_000],
    ]);
    expect(result.categories.map(item => [item.category, item.places, item.weight])).toEqual([['Makan', 2, 0.875], ['Transport', 1, 0.125]]);
    expect(result.coverage).toBeCloseTo(145_000 / 1_052_000, 10);
  });

  it('falls back to the three months before and scales the change to a year', () => {
    const shifted = yearAgo.map(([date, ...rest]): Row => [date.replace('2025-09', '2026-06').replace('2025-10', '2026-07').replace('2025-11', '2026-08'), ...rest]);
    const result = personalInflation(doc([...shifted, ...recent]), 'IDR', '2026-12-16')!;
    expect(result.gap).toBe(3);
    expect(result.before).toEqual({ from: '2026-06-01', to: '2026-08-31' });
    expect(result.annual).toBeCloseTo(1.1125 ** 4 - 1, 10);
  });

  it('names a bank card line by its shop and groups it with other lines from that shop (MW-328c)', () => {
    const card = (shop: string, ref: number) => `POS ALISVERIS KART NO: 1111 **** **** 2222 ISYERI: ${shop} MUTABAKAT: ${ref}`;
    const rows: Row[] = [...yearAgo, ...recent].map(([date, amount, category, note, wallet], index): Row =>
      [date, amount, category, note === 'Toko Roti' ? card('TOKO ROTI CONTOH', 100 + index) : note, wallet]);
    const result = personalInflation(doc(rows), 'IDR', '2026-12-16')!;
    expect(result.places.map(place => [place.name, place.before, place.after])).toContainEqual(['TOKO ROTI CONTOH', 50_000, 55_000]);
    expect(result.places.some(place => /MUTABAKAT|\*{4}/.test(place.name))).toBe(false);
  });

  it('needs three places bought from in both windows', () => {
    expect(personalInflation(doc([...yearAgo.slice(0, 4), ...recent.slice(0, 3)]), 'IDR', '2026-12-16')).toBeNull();
    expect(personalInflation(doc([]), 'IDR', '2026-12-16')).toBeNull();
    expect(() => personalInflation(doc([]), 'IDR', '2026-13-01')).toThrow(RangeError);
  });
});

describe('MW-202a: official inflation setting', () => {
  it('reads typed percentages as basis points', () => {
    expect(inflationInput('31,1')).toBe(3110);
    expect(inflationInput(' 31.15 % ')).toBe(3115);
    expect(inflationInput('-2')).toBe(-200);
    expect(inflationInput('−0')).toBe(0);
    expect(inflationInput('1000')).toBe(100000);
    for (const bad of ['', 'abc', '1001', '-51', '1.000', '3,333']) expect(inflationInput(bad)).toBeNull();
  });

  it('writes percentages the Indonesian way', () => {
    expect(percentText(0.1125)).toBe('11,3%');
    expect(percentText(-0.03)).toBe('−3,0%');
    expect(percentText(12.5)).toBe('1.250,0%');
  });

  it('stores a sorted map and removes the key when empty', () => {
    const next = setOfficialInflation(setOfficialInflation({}, 'TRY', 3110), 'IDR', 280);
    expect(serializeOfficialInflation(next)).toBe('{"IDR":280,"TRY":3110}');
    expect(parseStoredOfficialInflation('{"TRY":3110}')).toEqual({ TRY: 3110 });
    expect(serializeOfficialInflation(setOfficialInflation(next, 'IDR', null))).toBe('{"TRY":3110}');
    expect(serializeOfficialInflation({})).toBeNull();
    expect(parseStoredOfficialInflation(null)).toEqual({});
  });

  it('refuses unknown or out-of-range content', () => {
    for (const bad of [null, [], { XXX: 1 }, { TRY: 1.5 }, { TRY: 100001 }, { TRY: -5001 }, { TRY: '31' }]) {
      expect(() => validateOfficialInflation(bad)).toThrow(/Inflasi resmi/);
    }
    expect(() => parseStoredOfficialInflation('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredOfficialInflation('x'.repeat(5000))).toThrow('4 KiB');
  });
});
