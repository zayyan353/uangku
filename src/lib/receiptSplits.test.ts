import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { activeReceiptSplit, receiptFirstLineRest, parseStoredReceiptSplits, receiptLinesFromForm, receiptRemainder, serializeReceiptSplits, staleReceiptSplit, validateReceiptSplits, withReceiptSplit } from './receiptSplits';

const entry = (over: Partial<Entry> = {}): Entry => ({ id: 'e1', date: '2026-12-10', type: 'expense', walletId: 'w', amount: 38000, category: 'Belanja', note: 'Struk pasar', ...over });
const lines = [{ category: 'Makan', amount: 30000 }, { category: 'Kebutuhan rumah', amount: 8000 }];

describe('MW-235a: receipt splits', () => {
  it('stores nothing without a split and sorts by transaction id', () => {
    expect(serializeReceiptSplits(null)).toBeNull();
    expect(serializeReceiptSplits(new Map())).toBeNull();
    const text = serializeReceiptSplits(new Map([['z', lines], ['a', lines]]))!;
    expect(Object.keys(JSON.parse(text))).toEqual(['a', 'z']);
    expect(parseStoredReceiptSplits(text)).toEqual(new Map([['a', lines], ['z', lines]]));
    expect(parseStoredReceiptSplits(null)).toBeNull();
  });

  it('refuses unknown or damaged values instead of dropping them', () => {
    for (const bad of [[], { e1: [] }, { e1: [lines[0]] }, { e1: [lines[0], { category: ' Makan', amount: 1 }] }, { e1: [lines[0], { category: 'Makan', amount: 1.5 }] }, { e1: [lines[0], { ...lines[1], note: 'x' }] }, { '': lines }]) {
      expect(() => validateReceiptSplits(bad)).toThrow(/Pecahan struk/);
    }
    expect(() => validateReceiptSplits({ e1: Array.from({ length: 11 }, () => lines[0]) })).toThrow(/2 sampai 10/);
    expect(() => parseStoredReceiptSplits('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredReceiptSplits('x'.repeat(256 * 1024 + 1))).toThrow('melewati batas');
  });

  it('counts a split only while it adds up to an expense', () => {
    const splits = new Map([['e1', lines]]);
    expect(activeReceiptSplit(splits, entry())).toEqual(lines);
    expect(activeReceiptSplit(splits, entry({ amount: 40000 }))).toBeNull();
    expect(staleReceiptSplit(splits, entry({ amount: 40000 }))).toBe(true);
    expect(activeReceiptSplit(splits, entry({ type: 'income' }))).toBeNull();
    expect(activeReceiptSplit(splits, entry({ id: 'e2' }))).toBeNull();
    expect(staleReceiptSplit(splits, entry({ id: 'e2' }))).toBe(false);
  });

  it('adds and removes one transaction without touching the others', () => {
    const start = new Map([['a', lines]]);
    const added = withReceiptSplit(start, 'e1', lines);
    expect([...added.keys()]).toEqual(['a', 'e1']);
    expect([...start.keys()]).toEqual(['a']);
    expect([...withReceiptSplit(added, 'a', null).keys()]).toEqual(['e1']);
  });

  it('checks the form against the transaction total', () => {
    expect(receiptRemainder(entry(), [{ amount: 30000 }, { amount: null }])).toBe(8000);
    expect(receiptLinesFromForm(entry(), [{ category: ' Makan ', amount: 30000 }, { category: 'Kebutuhan rumah', amount: 8000 }])).toEqual(lines);
    expect(() => receiptLinesFromForm(entry(), [{ category: 'Makan', amount: 30000 }, { category: '', amount: 8000 }])).toThrow('Pilih kategori');
    expect(() => receiptLinesFromForm(entry(), [{ category: 'Makan', amount: 30000 }, { category: 'Belanja', amount: null }])).toThrow('Isi nominal');
    expect(() => receiptLinesFromForm(entry(), [{ category: 'Makan', amount: 30000 }, { category: 'Belanja', amount: 7000 }])).toThrow('sisa');
    expect(() => receiptLinesFromForm(entry(), [{ category: 'Makan', amount: 30000 }, { category: 'Belanja', amount: 9000 }])).toThrow('melebihi');
    expect(() => receiptLinesFromForm(entry(), [{ category: 'Makan', amount: 38000 }])).toThrow('dua baris');
  });

  it('MW-295: the first line keeps what the other lines leave', () => {
    expect(receiptFirstLineRest(entry(), [8000])).toBe(30000);
    expect(receiptFirstLineRest(entry(), [null])).toBe(38000);
    expect(receiptFirstLineRest(entry(), [3000, 5000])).toBe(30000);
    expect(receiptFirstLineRest(entry(), [38000])).toBeNull();
    expect(receiptFirstLineRest(entry(), [40000])).toBeNull();
    expect(receiptFirstLineRest(entry(), [Number.NaN])).toBeNull();
  });
});
