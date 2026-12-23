/**
 * MW-331a (idea 115): a copy of everything, kept just before a big step, so the step can be taken back.
 *
 * Before “Pulihkan semuanya” replaces the browser's data, and before an import of a bank statement adds to it,
 * Uangku keeps the full backup text of what is stored now: the same text “Cadangkan semuanya” downloads. Taking
 * the step back is an ordinary restore of that text, with the usual comparison and confirmation.
 *
 * Kept in this browser, in IndexedDB (owner decision of 23 December 2026, “Di browser ini”), because a full
 * backup can be several MiB and localStorage is already holding the data itself. Only the newest copy is kept:
 * each new big step replaces it. The copy is not written into “Cadangkan semuanya”, since it holds the same data
 * as the backup itself, and it goes when the browser's data is cleared.
 *
 * The store is a parameter, so the rules here are tested in memory; the browser store is `indexedDbSnapshotStore`.
 */
import { backupTimeFormat } from './backupReminder';
import { parseRestoreFile } from './fullBackup';

export type SnapshotReason = 'restore' | 'import';

export interface StepSnapshot {
  format: 1;
  reason: SnapshotReason;
  /** When the copy was made, as an ISO time. */
  savedAt: string;
  /** The full backup text of what was stored just before the step. */
  text: string;
  wallets: number;
  entries: number;
}

/** Where copies are kept. The browser one is IndexedDB; tests use memory. */
export interface SnapshotStore {
  read(key: string): Promise<unknown>;
  write(key: string, snapshot: StepSnapshot): Promise<void>;
  remove(key: string): Promise<void>;
}

const SNAPSHOT_DB = 'uangku-salinan';
const SNAPSHOT_STORE = 'salinan';
const FIRST_PROFILE = 'profil-1';
const FIELDS = 'entries,format,reason,savedAt,text,wallets';

/** One copy per profile, so a step in one profile never replaces the copy of another. */
export function snapshotKey(profileId?: string): string {
  return !profileId || profileId === FIRST_PROFILE ? 'sebelum' : `sebelum:${profileId}`;
}

export const SNAPSHOT_SAVE_FAILED = 'Salinan data sekarang belum bisa disimpan di browser ini.';

const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Builds the copy from the full backup text. The text must be a readable backup, or the copy could not be used. */
export function makeSnapshot(reason: SnapshotReason, text: string, savedAt: string): StepSnapshot {
  const { ledger } = parseRestoreFile(text);
  return { format: 1, reason, savedAt, text, wallets: ledger.state.wallets.length, entries: ledger.state.entries.length };
}

/** A stored copy, or null when there is none or it cannot be read. An unreadable copy is never offered. */
export function readSnapshot(value: unknown): StepSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).sort().join() !== FIELDS || record.format !== 1) return null;
  const { reason, savedAt, text, wallets, entries } = record;
  if ((reason !== 'restore' && reason !== 'import') || typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) return null;
  if (typeof text !== 'string' || !text || !count(wallets) || !count(entries)) return null;
  return { format: 1, reason, savedAt, text, wallets: wallets as number, entries: entries as number };
}

/**
 * Keeps the copy and reads it back. Resolves only when the copy that is stored now is this one, byte for byte;
 * otherwise throws `SNAPSHOT_SAVE_FAILED`, and the caller decides whether the step may go on without it.
 */
export async function keepSnapshot(store: SnapshotStore, key: string, snapshot: StepSnapshot): Promise<StepSnapshot> {
  try {
    await store.write(key, snapshot);
    const stored = readSnapshot(await store.read(key));
    if (stored?.text === snapshot.text && stored.savedAt === snapshot.savedAt) return stored;
  } catch { /* reported below in plain words */ }
  throw new Error(SNAPSHOT_SAVE_FAILED);
}

/** The newest copy, or null when there is none, it cannot be read, or the store cannot be opened. */
export async function latestSnapshot(store: SnapshotStore, key: string): Promise<StepSnapshot | null> {
  try { return readSnapshot(await store.read(key)); } catch { return null; }
}

/** What the copy holds and when it was made, for the menu item that takes the step back. */
export function snapshotDetail(snapshot: StepSnapshot, timeZone?: string): string {
  return `Salinan ${backupTimeFormat(timeZone).format(new Date(snapshot.savedAt))}: ${snapshot.wallets} dompet, ${snapshot.entries} transaksi. Bedanya ditunjukkan dulu sebelum isi browser ini diganti.`;
}

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
  });
}

/** The browser store. Opening it creates an empty database; it never reads or writes localStorage. */
export function indexedDbSnapshotStore(factory: IDBFactory | undefined = globalThis.indexedDB): SnapshotStore {
  const open = async (): Promise<IDBDatabase> => {
    if (!factory) throw new Error('IndexedDB tidak tersedia.');
    const request = factory.open(SNAPSHOT_DB, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(SNAPSHOT_STORE)) request.result.createObjectStore(SNAPSHOT_STORE); };
    request.onblocked = () => undefined;
    return settle(request);
  };
  async function change(run: (store: IDBObjectStore) => void): Promise<void> {
    const database = await open();
    try {
      const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite', { durability: 'strict' });
      run(transaction.objectStore(SNAPSHOT_STORE));
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
      });
    } finally { database.close(); }
  }
  return {
    async read(key) {
      const database = await open();
      try { return await settle(database.transaction(SNAPSHOT_STORE, 'readonly').objectStore(SNAPSHOT_STORE).get(key)); }
      finally { database.close(); }
    },
    write: (key, snapshot) => change(store => { store.put(snapshot, key); }),
    remove: key => change(store => { store.delete(key); }),
  };
}
