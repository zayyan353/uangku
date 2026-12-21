import { describe, expect, it } from 'vitest';
import { parseStoredSavingTargets, putSavingTarget, removeSavingTarget, savingTargetProgress, serializeSavingTargets } from './savingTargets';

// Sample data only.
const makan = { currency: 'IDR' as const, category: 'Makan', percent: 20 };

describe('MW-232a: saving targets', () => {
  it('round-trips sorted targets and removes the key for none', () => {
    const list = putSavingTarget(putSavingTarget([], makan), { currency: 'IDR', category: 'Kopi', percent: 10 });
    expect(list.map(item => item.category)).toEqual(['Kopi', 'Makan']);
    expect(parseStoredSavingTargets(serializeSavingTargets(list))).toEqual(list);
    expect(serializeSavingTargets([])).toBeNull();
    expect(parseStoredSavingTargets(null)).toEqual([]);
    expect(putSavingTarget(list, { ...makan, percent: 30 }).find(item => item.category === 'Makan')?.percent).toBe(30);
    expect(removeSavingTarget(list, 'IDR', 'Kopi')).toEqual([makan]);
  });

  it('refuses damaged or unknown values', () => {
    expect(() => parseStoredSavingTargets('{')).toThrow('tidak dapat dibaca');
    for (const bad of [{}, [{ ...makan, percent: 0 }], [{ ...makan, percent: 91 }], [{ ...makan, percent: 2.5 }], [{ ...makan, extra: 1 }],
      [{ ...makan, category: ' Makan' }], [{ ...makan, category: 'Belum dikategorikan' }], [{ ...makan, currency: 'XXX' }], [makan, makan]]) {
      expect(() => parseStoredSavingTargets(JSON.stringify(bad))).toThrow('Target hemat');
    }
  });

  it('cuts the usual amount and reads the pace of the month', () => {
    // Usual: (300.000 + 0 + 600.000) / 3 = 300.000; 20% less is 240.000.
    const earlier = [[['Makan', 30_000_000], ['Kopi', 5_000]] as const, [['Kopi', 1]] as const, [['Makan', 60_000_000]] as const];
    const progress = savingTargetProgress(earlier, 12_000_000, makan, 15, 30)!;
    expect(progress).toMatchObject({ usual: 30_000_000, months: 3, limit: 24_000_000, spent: 12_000_000, left: 12_000_000, used: 50, pace: 12_000_000, state: 'ok' });
    expect(savingTargetProgress(earlier, 12_000_001, makan, 15, 30)!.state).toBe('fast');
    expect(savingTargetProgress(earlier, 25_000_000, makan, 15, 30)).toMatchObject({ left: -1_000_000, state: 'over' });
    expect(savingTargetProgress(earlier.slice(0, 1), 0, makan, 1, 31)).toMatchObject({ months: 1, usual: 30_000_000 });
  });

  it('has nothing to cut without earlier spending on the category', () => {
    expect(savingTargetProgress([], 0, makan, 1, 31)).toBeNull();
    expect(savingTargetProgress([[['Kopi', 5_000]]], 0, makan, 1, 31)).toBeNull();
    expect(() => savingTargetProgress([[['Makan', 5_000]]], -1, makan, 1, 31)).toThrow(RangeError);
  });
});
