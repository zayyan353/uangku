import { describe, expect, it } from 'vitest';
import { NEEDS_WANTS_LIMIT, needsWantsSplit, parseStoredNeedsWants, serializeNeedsWants, setNeedsWants, shareOfIncome, validateNeedsWants } from './needsWants';

describe('MW-220a: 50/30/20 marks', () => {
  it('keeps one mark per category, sorted by name, and removes the key when empty', () => {
    const marks = setNeedsWants(setNeedsWants([], 'Sewa', 'need'), 'Hiburan', 'want');
    expect(marks).toEqual([{ name: 'Hiburan', kind: 'want' }, { name: 'Sewa', kind: 'need' }]);
    expect(serializeNeedsWants(marks)).toBe('[{"name":"Hiburan","kind":"want"},{"name":"Sewa","kind":"need"}]');
    expect(setNeedsWants(marks, 'Hiburan', 'need')).toEqual([{ name: 'Hiburan', kind: 'need' }, { name: 'Sewa', kind: 'need' }]);
    expect(setNeedsWants(marks, 'Sewa', null)).toEqual([{ name: 'Hiburan', kind: 'want' }]);
    expect(serializeNeedsWants([])).toBeNull();
    expect(parseStoredNeedsWants(null)).toEqual([]);
    expect(parseStoredNeedsWants('[{"kind":"need","name":"Sewa"}]')).toEqual([{ name: 'Sewa', kind: 'need' }]);
  });

  it('refuses anything else instead of dropping it', () => {
    for (const bad of [{}, [{ name: 'Sewa' }], [{ name: 'Sewa', kind: 'lain' }], [{ name: ' Sewa', kind: 'need' }],
      [{ name: 'Sewa', kind: 'need' }, { name: 'Sewa', kind: 'want' }], [{ name: 'Sewa', kind: 'need', extra: 1 }]]) {
      expect(() => validateNeedsWants(bad), JSON.stringify(bad)).toThrow(/Pembagian 50\/30\/20/);
    }
    expect(() => parseStoredNeedsWants('[bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredNeedsWants(' '.repeat(NEEDS_WANTS_LIMIT + 1))).toThrow(/16 KiB/);
  });
});

describe('MW-220a: the split', () => {
  const marks = [{ name: 'Sewa', kind: 'need' as const }, { name: 'Makan', kind: 'need' as const }, { name: 'Hiburan', kind: 'want' as const }];

  it('adds each category to its side and leaves the rest as saved', () => {
    const split = needsWantsSplit(1_000_000, [['Sewa', 400_000], ['Makan', 150_000], ['Hiburan', 100_000], ['Lain', 50_000], ['Kosong', 0]], marks);
    expect(split).toEqual({
      income: 1_000_000, needs: 550_000, wants: 100_000, unsorted: 50_000, unsortedNames: ['Lain'], saved: 300_000,
      targets: { needs: 500_000, wants: 300_000, saved: 200_000 },
    });
    expect(shareOfIncome(split.needs, split.income)).toBe(55);
  });

  it('keeps the three targets adding up to the income and lets saved go below zero', () => {
    const split = needsWantsSplit(3, [['Sewa', 5]], marks);
    expect(split.targets.needs + split.targets.wants + split.targets.saved).toBe(3);
    expect(split.saved).toBe(-2);
    expect(shareOfIncome(1, 0)).toBeNull();
  });

  it('sets the targets in whole units of the currency (MW-308)', () => {
    // Rp 3.333.333 (sen): 50% and 30% round to whole rupiah, and the three still add up to the income.
    const split = needsWantsSplit(333_333_300, [], marks, 100);
    expect(split.targets).toEqual({ needs: 166_666_700, wants: 100_000_000, saved: 66_666_600 });
    expect(split.targets.needs + split.targets.wants + split.targets.saved).toBe(333_333_300);
  });

  it('refuses amounts it cannot add safely', () => {
    expect(() => needsWantsSplit(-1, [], marks)).toThrow(RangeError);
    expect(() => needsWantsSplit(1, [['Sewa', 0.5]], marks)).toThrow(RangeError);
  });
});
