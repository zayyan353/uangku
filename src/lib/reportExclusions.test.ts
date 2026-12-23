import { describe, expect, it } from 'vitest';
import { canExcludeFromReport, isExcludedFromReport, parseStoredReportExclusions, serializeReportExclusions, validateReportExclusions, withReportExclusion } from './reportExclusions';

// Sample ids only.
describe('MW-324a report exclusions', () => {
  it('round-trips in one sorted text and removes the key when empty', () => {
    const raw = serializeReportExclusions(['tiket', 'laptop']);
    expect(raw).toBe('["laptop","tiket"]');
    expect([...parseStoredReportExclusions(raw)]).toEqual(['laptop', 'tiket']);
    expect(serializeReportExclusions([])).toBeNull();
    expect(parseStoredReportExclusions(null).size).toBe(0);
  });

  it('refuses objects, empty or padded ids, duplicates and unreadable text', () => {
    for (const bad of [{}, [1], [''], [' laptop'], ['laptop', 'laptop'], Array.from({ length: 2001 }, (_, index) => `id-${index}`)]) {
      expect(() => validateReportExclusions(bad)).toThrow(/^Transaksi dikecualikan:/);
    }
    expect(() => parseStoredReportExclusions('{')).toThrow('Daftar transaksi dikecualikan tidak dapat dibaca.');
  });

  it('adds and removes one transaction, and counts only expenses and income', () => {
    const on = withReportExclusion(null, 'laptop', true);
    expect([...on]).toEqual(['laptop']);
    expect([...withReportExclusion(on, 'laptop', true)]).toEqual(['laptop']);
    expect(withReportExclusion(on, 'laptop', false).size).toBe(0);
    expect(isExcludedFromReport(on, { id: 'laptop', type: 'expense' })).toBe(true);
    expect(isExcludedFromReport(on, { id: 'laptop', type: 'transfer' })).toBe(false);
    expect(isExcludedFromReport(on, { id: 'lain', type: 'expense' })).toBe(false);
    expect(canExcludeFromReport({ type: 'income' })).toBe(true);
    expect(canExcludeFromReport({ type: 'adjustment' })).toBe(false);
    const full = new Set(Array.from({ length: 2000 }, (_, index) => `id-${index}`));
    expect(() => withReportExclusion(full, 'baru', true)).toThrow('Sudah ada 2000 transaksi yang dikecualikan.');
  });
});
