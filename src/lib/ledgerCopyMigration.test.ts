import { describe, expect, it } from 'vitest';
import {
  chooseLedgerSource, copyLedger, LEDGER_SOURCE_INDEXEDDB, LEDGER_SOURCE_SWITCH, parseLedgerCopy,
  switchToCopy, switchToLocalStorage, type LedgerCopy, type LedgerCopyStore,
} from './ledgerCopyMigration';
import { commitCandidate, type PersistenceLocks, type PersistenceStorage } from './persistence';
import { STORAGE_KEY, readLedgerText, serializeBackup, type StoredData } from './storage';
import { baseClaimName, RESTORE_JOURNAL } from './fullRestoreStorage';

function ledger(ids: string[] = []): StoredData {
  return { app: 'uangku', version: 1, demo: false, state: {
    version: 1,
    wallets: [{ id: 'bank', name: 'Bank', currency: 'TRY', kind: 'bank', openingBalance: 100_000 }],
    entries: ids.map(id => ({ id, date: '2026-10-30', type: 'expense', walletId: 'bank', amount: 100, category: '', note: id })),
  } };
}

/** Records every write so a test can prove the ledger key was never touched. */
class MemoryStorage implements PersistenceStorage {
  values = new Map<string, string>();
  writes: string[] = [];
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.writes.push(`set ${key}`); this.values.set(key, value); }
  removeItem(key: string) { this.writes.push(`remove ${key}`); this.values.delete(key); }
}

class ClaimLocks implements PersistenceLocks {
  private tail: Promise<void> = Promise.resolve();
  held = new Set<string>();
  async runExclusive<T>(_name: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try { return await task(); } finally { release(); }
  }
  async claim(name: string) {
    if (this.held.has(name)) return null;
    this.held.add(name);
    return () => { this.held.delete(name); };
  }
  async revoke(name: string) { this.held.delete(name); }
}

class MemoryCopyStore implements LedgerCopyStore {
  value: unknown = undefined;
  writes = 0;
  /** Simulates a store that loses or changes what it was given. */
  corrupt?: (copy: LedgerCopy) => unknown;
  failWrite = false;
  async read() { return this.value; }
  async write(copy: LedgerCopy) {
    if (this.failWrite) throw new Error('QuotaExceededError');
    this.writes += 1;
    this.value = this.corrupt ? this.corrupt(copy) : structuredClone(copy);
  }
}

function env(raw: string | null = serializeBackup(ledger(['a', 'b']))) {
  const storage = new MemoryStorage();
  if (raw !== null) storage.values.set(STORAGE_KEY, raw);
  return { storage, locks: new ClaimLocks(), store: new MemoryCopyStore(), raw };
}

describe('MW-109b: ledger copy migration (off by default)', () => {
  it('copies the ledger byte for byte and never writes localStorage', async () => {
    const { storage, locks, store, raw } = env();
    const result = await copyLedger(storage, locks, store, new Date('2026-12-03T00:00:00Z'));
    expect(result.status).toBe('copied');
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    const copy = parseLedgerCopy(store.value)!;
    expect(copy.raw).toBe(raw);
    expect(copy.copiedAt).toBe('2026-12-03T00:00:00.000Z');
    // Semantic roundtrip: the copy validates to the same document as the source.
    expect(serializeBackup(readLedgerText(copy.raw).data)).toBe(serializeBackup(readLedgerText(raw!).data));
    expect(locks.held.size).toBe(0);
  });

  it('keeps legacy formatting exactly (pretty-printed v1 text)', async () => {
    const pretty = JSON.stringify(ledger(['x']), null, 2);
    const { storage, locks, store } = env(pretty);
    expect((await copyLedger(storage, locks, store)).status).toBe('copied');
    expect(parseLedgerCopy(store.value)!.raw).toBe(pretty);
    expect(storage.getItem(STORAGE_KEY)).toBe(pretty);
  });

  it('does nothing for an empty browser, and the app keeps reading localStorage', async () => {
    const { storage, locks, store } = env(null);
    expect((await copyLedger(storage, locks, store)).status).toBe('empty');
    expect(store.writes).toBe(0);
    expect(storage.writes).toEqual([]);
    expect(await chooseLedgerSource(storage, store)).toEqual({ source: 'localStorage' });
  });

  it('refuses to copy a ledger this version cannot read, or one from a newer version', async () => {
    for (const raw of ['{rusak', JSON.stringify({ ...ledger(), version: 99 })]) {
      const { storage, locks, store } = env(raw);
      expect((await copyLedger(storage, locks, store)).status).toBe('unreadable');
      expect(store.writes).toBe(0);
      expect(storage.getItem(STORAGE_KEY)).toBe(raw);
      expect(storage.writes).toEqual([]);
    }
  });

  it('reports a mismatch when the read-back copy differs, and then the switch stays off', async () => {
    const { storage, locks, store } = env();
    store.corrupt = copy => ({ ...copy, raw: copy.raw.replace('"a"', '"z"') });
    expect((await copyLedger(storage, locks, store)).status).toBe('mismatch');
    expect((await switchToCopy(storage, locks, store)).status).toBe('diverged');
    expect(storage.getItem(LEDGER_SOURCE_SWITCH)).toBeNull();
    store.corrupt = () => 'bukan salinan';
    expect((await copyLedger(storage, locks, store)).status).toBe('mismatch');
    expect((await switchToCopy(storage, locks, store)).status).toBe('no-copy');
    expect(storage.writes).toEqual([]);
  });

  it('a failed store write leaves localStorage as it was', async () => {
    const { storage, locks, store, raw } = env();
    store.failWrite = true;
    expect((await copyLedger(storage, locks, store)).status).toBe('failed');
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.writes).toEqual([]);
    expect(locks.held.size).toBe(0);
  });

  it('refuses while another tab holds the claim on the stored text (MW-162: a trailing view)', async () => {
    const { storage, locks, store, raw } = env();
    locks.held.add(await baseClaimName(raw));
    expect((await copyLedger(storage, locks, store)).status).toBe('conflict');
    expect((await switchToCopy(storage, locks, store)).status).toBe('conflict');
    expect(store.writes).toBe(0);
    expect(storage.writes).toEqual([]);
  });

  it('refuses while a full restore journal is pending, and without claim support', async () => {
    const a = env();
    a.storage.values.set(RESTORE_JOURNAL, '{}');
    expect((await copyLedger(a.storage, a.locks, a.store)).status).toBe('restore-pending');
    const b = env();
    const plain: PersistenceLocks = { runExclusive: (_n, task) => Promise.resolve(task()) };
    expect((await copyLedger(b.storage, plain, b.store)).status).toBe('unsupported');
    expect((await copyLedger(b.storage, undefined, b.store)).status).toBe('unsupported');
    expect(a.store.writes + b.store.writes).toBe(0);
  });

  it('will not switch on while a full restore journal is pending; switching off when already off writes nothing', async () => {
    const { storage, locks, store } = env();
    expect((await copyLedger(storage, locks, store)).status).toBe('copied');
    storage.values.set(RESTORE_JOURNAL, '{}');
    expect((await switchToCopy(storage, locks, store)).status).toBe('conflict');
    expect(storage.getItem(LEDGER_SOURCE_SWITCH)).toBeNull();
    expect(await switchToLocalStorage(storage, locks, store)).toEqual({ status: 'off' });
    expect(storage.writes).toEqual([]);
    expect(locks.held.size).toBe(0);
  });

  it('ignores the copy unless the switch is on', async () => {
    const { storage, locks, store } = env();
    await copyLedger(storage, locks, store);
    expect(await chooseLedgerSource(storage, store)).toEqual({ source: 'localStorage' });
    storage.values.set(LEDGER_SOURCE_SWITCH, 'lain');
    expect(await chooseLedgerSource(storage, store)).toEqual({ source: 'localStorage' });
  });

  it('switches on, and back off, without touching uangku:v1', async () => {
    const { storage, locks, store, raw } = env();
    expect((await copyLedger(storage, locks, store)).status).toBe('copied');
    expect(await switchToCopy(storage, locks, store)).toEqual({ status: 'switched' });
    expect(storage.getItem(LEDGER_SOURCE_SWITCH)).toBe(LEDGER_SOURCE_INDEXEDDB);
    expect(await chooseLedgerSource(storage, store)).toEqual({ source: 'indexeddb', raw });
    // Copying again while the copy is in use could replace newer data in it.
    expect((await copyLedger(storage, locks, store)).status).toBe('conflict');
    expect(await switchToLocalStorage(storage, locks, store)).toEqual({ status: 'off' });
    expect(await chooseLedgerSource(storage, store)).toEqual({ source: 'localStorage' });
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.writes).toEqual([`set ${LEDGER_SOURCE_SWITCH}`, `remove ${LEDGER_SOURCE_SWITCH}`]);
  });

  it('detects an older app tab that writes uangku:v1 after the move, and overwrites nothing', async () => {
    const { storage, locks, store, raw } = env();
    await copyLedger(storage, locks, store);
    await switchToCopy(storage, locks, store);
    // An older version knows nothing of the switch and saves to localStorage as before.
    const saved = await commitCandidate(ledger(['a', 'b', 'lama']), raw, storage, locks);
    expect(saved.status).toBe('saved');
    const choice = await chooseLedgerSource(storage, store);
    expect(choice.source).toBe('diverged');
    expect(parseLedgerCopy(store.value)!.raw).toBe(raw);
    expect(storage.getItem(STORAGE_KEY)).toBe(saved.status === 'saved' ? saved.token : null);
  });

  it('a copy made before a later save is stale and cannot be switched on', async () => {
    const { storage, locks, store, raw } = env();
    await copyLedger(storage, locks, store);
    const saved = await commitCandidate(ledger(['a', 'b', 'c']), raw, storage, locks);
    expect(saved.status).toBe('saved');
    // The save's claim on the replaced text is still held; release it as BASE_CLAIM_MS would.
    locks.held.clear();
    expect((await switchToCopy(storage, locks, store)).status).toBe('diverged');
    expect(storage.getItem(LEDGER_SOURCE_SWITCH)).toBeNull();
  });

  it('will not switch back while the copy holds changes localStorage lacks', async () => {
    const { storage, locks, store } = env();
    await copyLedger(storage, locks, store);
    await switchToCopy(storage, locks, store);
    const copy = parseLedgerCopy(store.value)!;
    store.value = { ...copy, raw: serializeBackup(ledger(['a', 'b', 'baru'])) };
    expect((await switchToLocalStorage(storage, locks, store)).status).toBe('needs-write-back');
    expect(storage.getItem(LEDGER_SOURCE_SWITCH)).toBe(LEDGER_SOURCE_INDEXEDDB);
  });

  it('reports an unreadable copy instead of falling back silently when the switch is on', async () => {
    const { storage, store } = env();
    storage.values.set(LEDGER_SOURCE_SWITCH, LEDGER_SOURCE_INDEXEDDB);
    expect((await chooseLedgerSource(storage, store)).source).toBe('unreadable');
    store.read = async () => { throw new Error('blocked'); };
    expect((await chooseLedgerSource(storage, store)).source).toBe('unreadable');
  });

  it('validates copy records strictly', () => {
    const digest = 'a'.repeat(64);
    expect(parseLedgerCopy({ format: 1, raw: '{}', sourceDigest: digest, copiedAt: 'x' })).not.toBeNull();
    expect(parseLedgerCopy({ format: 2, raw: '{}', sourceDigest: digest, copiedAt: 'x' })).toBeNull();
    expect(parseLedgerCopy({ format: 1, raw: '{}', sourceDigest: 'kurang', copiedAt: 'x' })).toBeNull();
    expect(parseLedgerCopy(null)).toBeNull();
  });
});
