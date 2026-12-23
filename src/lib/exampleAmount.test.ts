import { describe, expect, it } from 'vitest';
import { exampleAmount } from './exampleAmount';

describe('exampleAmount', () => {
  it('is Rp 10.000 in Rupiah and 10 of another currency, in minor units', () => {
    expect(exampleAmount('IDR')).toBe(1_000_000);
    expect(exampleAmount('TRY')).toBe(1_000);
    expect(exampleAmount('JPY')).toBe(10);
  });
});
