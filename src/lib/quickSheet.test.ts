import { describe, expect, it } from 'vitest';
import type { Currency } from './finance';
import { amountKeys, amountText, BACKSPACE, pressAmountKey, quickCategories, typedAmount } from './quickSheet';

const type = (keys: string[], currency: Currency = 'TRY') => keys.reduce((text, key) => pressAmountKey(text, key, currency), '');

describe('MW-370: the amount keys', () => {
  it('build an amount that parses, comma and all', () => {
    expect(type(['8', '5'])).toBe('85');
    expect(type(['8', '5', ',', '5'])).toBe('85,5');
    expect(typedAmount('85,5', 'TRY')).toBe(85_50);
    expect(typedAmount('85,', 'TRY')).toBe(85_00);
    expect(type([',', '5'])).toBe('0,5');
    expect(typedAmount('0,5', 'TRY')).toBe(50);
  });

  it('ignore what would not be an amount', () => {
    expect(type(['0', '0', '7'])).toBe('7');
    expect(type(['8', ',', ',', '1', '2', '3'])).toBe('8,12');
    expect(type(Array(14).fill('9'))).toBe('9'.repeat(10));
    expect(type([BACKSPACE])).toBe('');
    expect(type(['8', ',', BACKSPACE, BACKSPACE])).toBe('');
    expect(pressAmountKey('8', 'x', 'TRY')).toBe('8');
    for (const text of ['', '0', '0,', '0,00']) expect(typedAmount(text, 'TRY')).toBeNull();
  });

  it('give rupiah thousands instead of a comma', () => {
    expect(amountKeys('IDR')[9]).toBe('000');
    expect(amountKeys('TRY')[9]).toBe(',');
    expect(amountKeys('TRY')).toHaveLength(12);
    expect(type(['2', '5', '000'], 'IDR')).toBe('25000');
    expect(type(['000'], 'IDR')).toBe('0');
    expect(type(['2', ','], 'IDR')).toBe('2');
    expect(typedAmount('25000', 'IDR')).toBe(25_000_00);
  });

  it('show the amount as it is typed', () => {
    expect(amountText('', 'TRY')).toBe('₺0');
    expect(amountText('1234', 'TRY')).toBe('₺1.234');
    expect(amountText('85,', 'TRY')).toBe('₺85,');
    expect(amountText('85,50', 'TRY')).toBe('₺85,50');
  });
});

describe('MW-370: quickCategories', () => {
  const entry = (date: string, category: string, kind = 'expense') => ({ date, category, type: kind }) as never;
  const names = ['Belum dikategorikan', 'Makan', 'Belanja', 'Transportasi', 'Gaji', 'Hiburan', 'Buku'];

  it('puts what was used lately first, then ever, then the list', () => {
    const entries = [...Array(5).fill(entry('2025-01-10', 'Hiburan')), entry('2026-12-01', 'Transportasi'), entry('2026-12-02', 'Transportasi'), entry('2026-12-03', 'Makan'), entry('2026-12-01', 'Gaji', 'income')];
    expect(quickCategories(names, entries, '2026-12-10')).toEqual(['Transportasi', 'Makan', 'Hiburan', 'Belanja']);
    // A category only ever used for income comes last.
    expect(quickCategories(names, entries, '2026-12-10', 6)).toEqual(['Transportasi', 'Makan', 'Hiburan', 'Belanja', 'Buku', 'Gaji']);
    expect(quickCategories(names, [], '2026-12-10')).toEqual(['Makan', 'Belanja', 'Transportasi', 'Gaji']);
  });
});
