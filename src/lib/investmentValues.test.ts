import { describe, expect, it } from 'vitest';
import { CATEGORY_LOCK, RESTORE_JOURNAL } from './fullRestoreStorage';
import {
  applyInvestmentInput, crossoverProjection, INVESTMENT_VALUES_KEY, investmentInput, parseReturnPercent, parseStoredInvestmentValues,
  returnAfterInflation, returnPercentText,
  serializeInvestmentValues, validateInvestmentValues, type InvestmentValues,
} from './investmentValues';
import { saveInvestmentValues } from './backupExtrasStore';
import { storageClaimName } from './metadataClaims';
import type { PersistenceLocks } from './persistence';
import { STORAGE_KEY } from './storage';

class MemoryStorage {
  values = new Map<string, string>();
  writes: Array<[string, string]> = [];
  failOn: string | null = null;
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (key === this.failOn) throw new DOMException('Synthetic quota', 'QuotaExceededError');
    this.writes.push([key, value]);
    this.values.set(key, value);
  }
  removeItem(key: string) { this.writes.push([key, '(removed)']); this.values.delete(key); }
}

class MemoryLocks implements PersistenceLocks {
  exclusive: string[] = [];
  claims = new Set<string>();
  async runExclusive<T>(name: string, task: () => T | Promise<T>) { this.exclusive.push(name); return task(); }
  async claim(name: string) {
    if (this.claims.has(name)) return null;
    this.claims.add(name);
    return () => { this.claims.delete(name); };
  }
  async revoke(name: string) { this.claims.delete(name); }
}

const ledger = '{"app":"uangku","version":1,"demo":false,"state":{"version":1,"wallets":[],"entries":[]}}';
const idr: InvestmentValues = { IDR: { value: 5_000_000_000, returnBp: 300, asOf: '2026-12-03' } };

describe('MW-159b investment values', () => {
  it('serialises in one order and reads back the same map', () => {
    const raw = serializeInvestmentValues({ USD: { asOf: '2026-12-01', returnBp: 0, value: 1 } as never, ...idr });
    expect(raw).toBe('{"IDR":{"value":5000000000,"returnBp":300,"asOf":"2026-12-03"},"USD":{"value":1,"returnBp":0,"asOf":"2026-12-01"}}');
    expect(serializeInvestmentValues(parseStoredInvestmentValues(raw))).toBe(raw);
    expect(serializeInvestmentValues({})).toBeNull();
    expect(parseStoredInvestmentValues(null)).toEqual({});
  });

  it('rejects anything else instead of dropping it, including fields of a newer version', () => {
    const good = { value: 1, returnBp: 0, asOf: '2026-12-01' };
    const bad: unknown[] = [null, [], 'x', 1, { XYZ: good }, { IDR: null }, { IDR: [] }, { IDR: { ...good, value: 0 } },
      { IDR: { ...good, value: -1 } }, { IDR: { ...good, value: 1.5 } }, { IDR: { ...good, value: '1' } },
      { IDR: { ...good, value: Number.MAX_SAFE_INTEGER + 1 } }, { IDR: { ...good, returnBp: -1 } }, { IDR: { ...good, returnBp: 2001 } },
      { IDR: { ...good, returnBp: 1.5 } }, { IDR: { ...good, asOf: '2026-02-30' } }, { IDR: { value: 1, returnBp: 0 } },
      { IDR: { ...good, contributions: 0 } }];
    for (const item of bad) expect(() => validateInvestmentValues(item), JSON.stringify(item)).toThrow(/Nilai investasi/);
    expect(() => parseStoredInvestmentValues('{bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredInvestmentValues(' '.repeat(8 * 1024 + 1))).toThrow(/8 KiB/);
  });

  it('reads form text: money in the currency, a yearly percent up to 20, and blank to remove', () => {
    expect(parseReturnPercent('3')).toBe(300);
    expect(parseReturnPercent('3,5')).toBe(350);
    expect(parseReturnPercent('3.25 %')).toBe(325);
    expect(parseReturnPercent('0')).toBe(0);
    expect(parseReturnPercent('20')).toBe(2000);
    for (const text of ['', '20,01', '21', '-1', '3,555', 'abc', '1e1']) expect(parseReturnPercent(text), text).toBeNull();
    const next = applyInvestmentInput({ USD: { value: 1, returnBp: 0, asOf: '2026-01-01' } }, 'IDR', '50.000.000', '3,5', '2026-12-03');
    expect(next).toEqual({ IDR: { value: 5_000_000_000, returnBp: 350, asOf: '2026-12-03' }, USD: { value: 1, returnBp: 0, asOf: '2026-01-01' } });
    expect(investmentInput(next, 'IDR')).toEqual({ value: '50000000', returnPct: '3,5' });
    expect(investmentInput({ IDR: { value: 100, returnBp: 305, asOf: '2026-12-03' } }, 'IDR').returnPct).toBe('3,05');
    expect(investmentInput(next, 'EUR')).toEqual({ value: '', returnPct: '' });
    expect(applyInvestmentInput(next, 'IDR', '  ', '', '2026-12-04')).toEqual({ USD: next.USD });
    expect(() => applyInvestmentInput({}, 'IDR', '0', '3', '2026-12-03')).toThrow(/nominal positif/);
    expect(() => applyInvestmentInput({}, 'IDR', '1.000', '', '2026-12-03')).toThrow(/imbal hasil/);
  });

  it('saves under the restore lock with a claim on the text the form was built on, and removes the key when empty', async () => {
    const storage = new MemoryStorage(), locks = new MemoryLocks();
    storage.values.set(STORAGE_KEY, ledger);
    const saved = await saveInvestmentValues(storage, locks, idr, null);
    expect(saved.values).toEqual(idr);
    expect(storage.getItem(INVESTMENT_VALUES_KEY)).toBe(saved.raw);
    expect(locks.exclusive).toEqual([CATEGORY_LOCK]);
    // The claim on the text it replaced stays held for other tabs; nothing else was written, the ledger is untouched.
    expect(locks.claims.has(await storageClaimName(null, INVESTMENT_VALUES_KEY))).toBe(true);
    expect(storage.writes.map(([key]) => key)).toEqual([INVESTMENT_VALUES_KEY]);
    expect(storage.getItem(STORAGE_KEY)).toBe(ledger);
    // Same text again: no write.
    await saveInvestmentValues(storage, locks, idr, saved.raw);
    expect(storage.writes).toHaveLength(1);
    const removed = await saveInvestmentValues(storage, locks, {}, saved.raw);
    expect(removed).toEqual({ raw: null, values: {} });
    expect(storage.values.has(INVESTMENT_VALUES_KEY)).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBe(ledger);
  });

  it('refuses when another tab changed the value, during a restore, without Web Locks, or with an invalid map, leaving storage as it was', async () => {
    const storage = new MemoryStorage();
    const other = serializeInvestmentValues({ IDR: { value: 7, returnBp: 0, asOf: '2026-12-02' } })!;
    storage.values.set(INVESTMENT_VALUES_KEY, other);
    await expect(saveInvestmentValues(storage, new MemoryLocks(), idr, null)).rejects.toThrow(/berubah di tab lain/);
    expect(storage.getItem(INVESTMENT_VALUES_KEY)).toBe(other);
    storage.values.set(RESTORE_JOURNAL, '{}');
    await expect(saveInvestmentValues(storage, new MemoryLocks(), idr, other)).rejects.toThrow(/Pemulihan lengkap/);
    storage.values.delete(RESTORE_JOURNAL);
    await expect(saveInvestmentValues(storage, undefined, idr, other)).rejects.toThrow(/Web Locks/);
    await expect(saveInvestmentValues(storage, new MemoryLocks(), { IDR: { value: 0, returnBp: 0, asOf: '2026-12-02' } }, other)).rejects.toThrow(/positif/);
    storage.failOn = INVESTMENT_VALUES_KEY;
    await expect(saveInvestmentValues(storage, new MemoryLocks(), idr, other)).rejects.toThrow(/quota/i);
    expect(storage.getItem(INVESTMENT_VALUES_KEY)).toBe(other);
    expect(storage.writes).toEqual([]);
  });

  it('projects yearly growth without deposits and finds the first year 4% a year covers monthly spending', () => {
    // Target 5.000 × 300 = 1.500.000; at 10% a year: 1.000.000 → 1.100.000 → 1.210.000 → 1.331.000 → 1.464.100 → 1.610.510.
    const grown = crossoverProjection(1_000_000, 1_000, 5_000);
    expect(grown.crossoverYear).toBe(5);
    expect(grown.points.slice(0, 6).map(point => point.value)).toEqual([1_000_000, 1_100_000, 1_210_000, 1_331_000, 1_464_100, 1_610_510]);
    expect(grown.points[0].monthlyIncome).toBe(3_333);
    expect(grown.points[5].monthlyIncome).toBe(5_368);
    expect(grown.points).toHaveLength(51);
    expect(crossoverProjection(1_500_000, 0, 5_000).crossoverYear).toBe(0);
    const flat = crossoverProjection(1_499_999, 0, 5_000);
    expect(flat.crossoverYear).toBeNull();
    expect(flat.points.every(point => point.value === 1_499_999)).toBe(true);
    // Half a unit is rounded up each year: 1 at 20% stays 1 (1,2 → 1); 3 at 20% becomes 4 (3,6 → 4).
    expect(crossoverProjection(3, 2_000, 1_000_000, 1).points.map(point => point.value)).toEqual([3, 4]);
    // The projection stops before passing the safe integer range.
    const huge = crossoverProjection(Number.MAX_SAFE_INTEGER - 1, 2_000, 1);
    expect(huge.points).toHaveLength(1);
    expect(huge.crossoverYear).toBe(0);
    for (const args of [[0, 0, 1], [1, -1, 1], [1, 2_001, 1], [1, 0, -1], [1.5, 0, 1]] as const) {
      expect(() => crossoverProjection(args[0], args[1], args[2])).toThrow(RangeError);
    }
  });
});

describe('MW-202b: return after personal inflation', () => {
  it('subtracts the yearly inflation from a return before inflation', () => {
    expect(returnAfterInflation('15', 0.12)).toBe(300);
    expect(returnAfterInflation('15,5%', 0.114)).toBe(410);
    expect(returnAfterInflation(' 45 ', 0.311)).toBe(1390);
    expect(returnAfterInflation('3', -0.02)).toBe(500);
    expect(returnPercentText(410)).toBe('4,1');
    expect(returnPercentText(1390)).toBe('13,9');
    expect(returnPercentText(325)).toBe('3,25');
  });
  it('refuses text it cannot read and results outside 0 to 20%', () => {
    expect(() => returnAfterInflation('abc', 0.1)).toThrow('dari 0 sampai 200');
    expect(() => returnAfterInflation('201', 0.1)).toThrow('dari 0 sampai 200');
    expect(() => returnAfterInflation('5', 0.12)).toThrow('di bawah 0%');
    expect(() => returnAfterInflation('40', 0.1)).toThrow('di atas 20%');
    expect(() => returnAfterInflation('10', Number.NaN)).toThrow('belum dapat dipakai');
  });
});
