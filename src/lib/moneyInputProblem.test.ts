import { describe, expect, it } from 'vitest';
import { moneyInputProblem } from './moneyInputProblem';

describe('moneyInputProblem', () => {
  it('accepts grouped and plain amounts', () => {
    expect(moneyInputProblem('1.500.000', 'IDR')).toBeNull();
    expect(moneyInputProblem('1500000,50', 'IDR')).toBeNull();
    expect(moneyInputProblem('0', 'IDR')).toBeNull();
  });

  it('says when a well-formed amount is too large to count exactly', () => {
    expect(moneyInputProblem('999.999.999.999.999', 'IDR')).toBe('Nominalnya terlalu besar untuk dihitung dengan tepat.');
    expect(moneyInputProblem('99999999999999999', 'TRY')).toBe('Nominalnya terlalu besar untuk dihitung dengan tepat.');
  });

  it('gives an example of the accepted way to write it, without telling people to drop grouping', () => {
    const text = moneyInputProblem('1,5,0', 'IDR');
    expect(text).toContain('1.500.000');
    expect(text).not.toMatch(/tanpa pengelompokan/);
    expect(moneyInputProblem('abc', 'IDR')).toContain('1.500.000,50');
    expect(moneyInputProblem('', 'IDR')).toBe('Isi nominalnya dulu.');
    expect(moneyInputProblem('  ', 'TRY')).toBe('Isi nominalnya dulu.');
  });
});
