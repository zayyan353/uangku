import { describe, expect, it } from 'vitest';
import { exampleAmount, fixedAmountText } from './exampleAmount';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('exampleAmount', () => {
  it('is Rp 10.000 in Rupiah and 10 of another currency, in minor units', () => {
    expect(exampleAmount('IDR')).toBe(1_000_000);
    expect(exampleAmount('TRY')).toBe(1_000);
    expect(exampleAmount('JPY')).toBe(10);
  });
});

describe('fixedAmountText', () => {
  it('formats money normally and drops the currency sign in privacy mode', () => {
    expect(plain(fixedAmountText(1_000_000, 'IDR', false))).toBe('Rp 10.000');
    expect(fixedAmountText(1_000_000, 'IDR', true)).toBe('10.000 IDR');
    expect(fixedAmountText(1_000, 'TRY', true)).toBe('10 TRY');
    // MW-283: the privacy browser check treats "Rp" or "IDR" followed by a digit as an exposed amount.
    expect(fixedAmountText(137_800_000, 'IDR', true)).not.toMatch(/(?:Rp\.?|\bIDR)[ \u00a0\u202f]*[+−-]?[ \u00a0\u202f]*\d/i);
  });
});
