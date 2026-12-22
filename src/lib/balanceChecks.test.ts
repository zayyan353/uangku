import { describe, expect, it } from 'vitest';
import { BALANCE_CHECKS_KEY, BALANCE_CHECKS_LIMIT, MAX_BALANCE_CHECKS, balanceCheckedOn, parseStoredBalanceChecks, validateBalanceChecks, withBalanceCheck } from './balanceChecks';
import { recordBalanceCheck } from './balanceCheckStore';
import { CATEGORY_LOCK, RESTORE_JOURNAL } from './fullRestoreStorage';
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

/** Records the exclusive names taken; a claim lasts until released. */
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

describe('MW-116b balance check dates', () => {
  it('accepts wallet ids with valid dates and serialises them in a stable order', () => {
    expect(JSON.stringify(validateBalanceChecks({ b: '2026-12-01', a: '2026-11-30' }))).toBe('{"a":"2026-11-30","b":"2026-12-01"}');
    expect(validateBalanceChecks({})).toEqual({});
  });

  it('rejects anything else instead of dropping it', () => {
    const bad: unknown[] = [null, [], 'x', 1, { a: '2026-02-30' }, { a: '2026-1-1' }, { a: 20261201 }, { a: null },
      { '': '2026-12-01' }, { ' a': '2026-12-01' }, { ['x'.repeat(201)]: '2026-12-01' }, { 'a\u0000': '2026-12-01' }, new Date()];
    for (const item of bad) expect(() => validateBalanceChecks(item), JSON.stringify(item)).toThrow(/Tanggal cek saldo/);
    const many = Object.fromEntries(Array.from({ length: MAX_BALANCE_CHECKS + 1 }, (_, i) => [`w${i}`, '2026-12-01']));
    expect(() => validateBalanceChecks(many)).toThrow(/maksimal 500/);
    const wide = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`${i}`.padStart(4, '0') + 'x'.repeat(196), '2026-12-01']));
    expect(() => validateBalanceChecks(wide)).toThrow(/32 KiB/);
  });

  it('keeps a wallet id that is also an Object.prototype name as plain data', () => {
    const checks = parseStoredBalanceChecks('{"__proto__":"2026-12-01","constructor":"2026-11-30"}');
    expect(Object.keys(checks)).toEqual(['__proto__', 'constructor']);
    expect(balanceCheckedOn(checks, '__proto__', '2026-12-02')).toBe('2026-12-01');
    expect(balanceCheckedOn({}, 'constructor', '2026-12-02')).toBeNull();
    expect(withBalanceCheck(null, '__proto__', '2026-12-02').raw).toBe('{"__proto__":"2026-12-02"}');
  });

  it('treats a missing key as empty and throws on unreadable stored text', () => {
    expect(parseStoredBalanceChecks(null)).toEqual({});
    expect(() => parseStoredBalanceChecks('{bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredBalanceChecks('[]')).toThrow(/format/);
    expect(() => parseStoredBalanceChecks(' '.repeat(BALANCE_CHECKS_LIMIT + 1))).toThrow(/32 KiB/);
  });

  it('sets one wallet and keeps the others; text written by this code reads back the same', () => {
    const first = withBalanceCheck(null, 'bank', '2026-11-30');
    expect(first.raw).toBe('{"bank":"2026-11-30"}');
    const second = withBalanceCheck(first.raw, 'cash', '2026-12-01');
    expect(second.checks).toEqual({ bank: '2026-11-30', cash: '2026-12-01' });
    expect(withBalanceCheck(second.raw, 'bank', '2026-12-02').checks).toEqual({ bank: '2026-12-02', cash: '2026-12-01' });
    expect(withBalanceCheck(second.raw, 'cash', '2026-12-01').raw).toBe(second.raw);
    expect(JSON.stringify(parseStoredBalanceChecks(second.raw))).toBe(second.raw);
    expect(() => withBalanceCheck('{bad', 'bank', '2026-12-01')).toThrow(/tidak dapat dibaca/);
    expect(() => withBalanceCheck(null, 'bank', 'kemarin')).toThrow(/tanggal/);
  });

  it('shows no date for a wallet without one or for a date after today', () => {
    const checks = { bank: '2026-12-01' };
    expect(balanceCheckedOn(checks, 'bank', '2026-12-01')).toBe('2026-12-01');
    expect(balanceCheckedOn(checks, 'bank', '2026-11-30')).toBeNull();
    expect(balanceCheckedOn(checks, 'cash', '2026-12-01')).toBeNull();
  });
});

describe('MW-116b recordBalanceCheck', () => {
  const ledger = '{"synthetic":"ledger"}';
  function origin() {
    const storage = new MemoryStorage();
    storage.values.set(STORAGE_KEY, ledger);
    return { storage, locks: new MemoryLocks() };
  }

  it('creates the key on the first matching check, under the shared lock, and writes nothing else', async () => {
    const { storage, locks } = origin();
    expect((await recordBalanceCheck(storage, locks, 'bank', '2026-12-01')).checks).toEqual({ bank: '2026-12-01' });
    expect(storage.writes).toEqual([[BALANCE_CHECKS_KEY, '{"bank":"2026-12-01"}']]);
    expect(locks.exclusive).toEqual([CATEGORY_LOCK]);
    expect(storage.getItem(STORAGE_KEY)).toBe(ledger);
  });

  it('does not write the same date twice', async () => {
    const { storage, locks } = origin();
    await recordBalanceCheck(storage, locks, 'bank', '2026-12-01');
    await recordBalanceCheck(storage, locks, 'bank', '2026-12-01');
    expect(storage.writes).toHaveLength(1);
  });

  it('refuses without Web Locks, during a full restore, and over unreadable stored text', async () => {
    const { storage, locks } = origin();
    await expect(recordBalanceCheck(storage, undefined, 'bank', '2026-12-01')).rejects.toThrow(/Web Locks/);
    storage.values.set(RESTORE_JOURNAL, '{}');
    await expect(recordBalanceCheck(storage, locks, 'bank', '2026-12-01')).rejects.toThrow(/Pemulihan lengkap/);
    storage.values.delete(RESTORE_JOURNAL);
    storage.values.set(BALANCE_CHECKS_KEY, '{bad');
    await expect(recordBalanceCheck(storage, locks, 'bank', '2026-12-01')).rejects.toThrow(/tidak dapat dibaca/);
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(BALANCE_CHECKS_KEY)).toBe('{bad');
    expect(locks.claims.size).toBe(0);
  });

  it('refuses when another tab holds the text it would replace', async () => {
    const { storage, locks } = origin();
    const release = await locks.claim(await storageClaimName(null, BALANCE_CHECKS_KEY));
    await expect(recordBalanceCheck(storage, locks, 'bank', '2026-12-01')).rejects.toThrow(/tab lain/);
    expect(storage.writes).toEqual([]);
    release!();
    await recordBalanceCheck(storage, locks, 'bank', '2026-12-01');
    expect(storage.getItem(BALANCE_CHECKS_KEY)).toBe('{"bank":"2026-12-01"}');
  });

  it('leaves the stored dates as they were when the write fails', async () => {
    const { storage, locks } = origin();
    await recordBalanceCheck(storage, locks, 'bank', '2026-11-30');
    storage.failOn = BALANCE_CHECKS_KEY;
    await expect(recordBalanceCheck(storage, locks, 'bank', '2026-12-01')).rejects.toThrow(/quota/i);
    expect(storage.getItem(BALANCE_CHECKS_KEY)).toBe('{"bank":"2026-11-30"}');
    expect(storage.getItem(STORAGE_KEY)).toBe(ledger);
  });
});
