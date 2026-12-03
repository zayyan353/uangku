/**
 * MW-109b, first step: a migration framework for moving the ledger to IndexedDB that is OFF by default.
 *
 * Nothing in the app imports this module yet. Even once something does, the ledger in localStorage (`uangku:v1`)
 * stays the source of truth until a later step makes the app read the copy. Rules kept here:
 * - The copy never writes, changes or removes `uangku:v1` (or any other localStorage key besides the switch).
 * - A copy counts only after it was read back and matches the source byte for byte and as a validated ledger.
 * - Copying and switching run under the ledger lock and the MW-162 base claim, as every ledger write does, so a
 *   tab whose view of localStorage trails cannot copy or switch on a text another tab has already replaced.
 * - The copy remembers the digest of the localStorage text it came from. When that text changes later (an older
 *   version of the app still open in another tab and writing to localStorage), the copy is reported as diverged,
 *   never silently preferred.
 * - Without the switch the app reads localStorage. Removing the switch is the way back.
 */
import { STORAGE_KEY, MAX_BACKUP_BYTES, readLedgerText, serializeBackup } from './storage';
import { baseClaimName, LEDGER_LOCK, RESTORE_JOURNAL } from './fullRestoreStorage';
import { digestStorageText } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/** localStorage key that turns the copy on. Absent or any other value: the ledger is read from localStorage. */
export const LEDGER_SOURCE_SWITCH = 'uangku:ledger-source:v1';
export const LEDGER_SOURCE_INDEXEDDB = 'indexeddb';
const LEDGER_COPY_DB = 'uangku-ledger';
const COPY_STORE = 'ledger';
const COPY_RECORD = STORAGE_KEY;

export interface LedgerCopy {
  format: 1;
  /** The ledger text held in IndexedDB, in the same format as `uangku:v1`. */
  raw: string;
  /** SHA-256 of the `uangku:v1` text the copy was made from. */
  sourceDigest: string;
  copiedAt: string;
}

/** Where a copy is kept. The browser one is IndexedDB; tests use memory. */
export interface LedgerCopyStore {
  read(): Promise<unknown>;
  write(copy: LedgerCopy): Promise<void>;
}

export type CopyResult =
  | { status: 'copied'; sourceDigest: string }
  | { status: 'empty' | 'unsupported' | 'conflict' | 'restore-pending' | 'unreadable' | 'mismatch' | 'failed'; message: string };

export type SwitchResult =
  | { status: 'switched' | 'off' }
  | { status: 'unsupported' | 'conflict' | 'no-copy' | 'diverged' | 'needs-write-back' | 'failed'; message: string };

export type LedgerSource =
  | { source: 'localStorage' }
  | { source: 'indexeddb'; raw: string }
  /** The switch is on but the copy cannot be trusted. The caller must block writes and show this, not pick one. */
  | { source: 'diverged' | 'unreadable'; message: string };

const unsupported = 'Browser ini tidak mendukung Web Locks lengkap. Salinan tidak dibuat; catatan tetap di penyimpanan lama.';
const conflict = 'Catatan berubah di tab lain. Salinan tidak dibuat; catatan tetap di penyimpanan lama.';
const pending = 'Pemulihan lengkap sedang diperiksa. Salinan tidak dibuat.';
const diverged = 'Catatan di penyimpanan lama berubah sesudah dipindah, kemungkinan oleh tab Uangku versi lama. Tidak ada yang ditimpa; muat ulang semua tab lalu periksa catatan.';

/** Validates a stored copy record. Anything else is treated as no usable copy. */
export function parseLedgerCopy(value: unknown): LedgerCopy | null {
  if (!value || typeof value !== 'object') return null;
  const copy = value as Record<string, unknown>;
  if (copy.format !== 1 || typeof copy.raw !== 'string' || typeof copy.copiedAt !== 'string' ||
      typeof copy.sourceDigest !== 'string' || !/^[a-f0-9]{64}$/.test(copy.sourceDigest)) return null;
  return { format: 1, raw: copy.raw, sourceDigest: copy.sourceDigest, copiedAt: copy.copiedAt };
}

/** The validated, normalized text of a ledger, or null when it cannot be read by this version. */
function canonicalLedger(raw: string): string | null {
  if (new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES) return null;
  try { return serializeBackup(readLedgerText(raw).data); } catch { return null; }
}

/**
 * Takes the ledger lock and the claim on the text stored now, like a save. Inside, `task` sees that text.
 * A refused claim means another tab replaced the text within the last BASE_CLAIM_MS: this tab's view trails.
 */
async function withLedgerBase<T>(storage: PersistenceStorage, locks: PersistenceLocks,
  task: (raw: string | null) => Promise<T>, onConflict: () => T): Promise<T> {
  return locks.runExclusive(LEDGER_LOCK, async () => {
    const raw = storage.getItem(STORAGE_KEY);
    const release = await locks.claim!(await baseClaimName(raw));
    if (release === null) return onConflict();
    try { return await task(raw); } finally { release(); }
  });
}

/**
 * Copies `uangku:v1` into `store` and checks the copy. localStorage is only read. Running it again replaces
 * an earlier copy with the current text, which is safe while the switch is off.
 */
export async function copyLedger(storage: PersistenceStorage | undefined, locks: PersistenceLocks | undefined,
  store: LedgerCopyStore, now = new Date()): Promise<CopyResult> {
  if (!storage || !locks?.claim) return { status: 'unsupported', message: unsupported };
  try {
    return await withLedgerBase<CopyResult>(storage, locks, async raw => {
      if (storage.getItem(RESTORE_JOURNAL) !== null) return { status: 'restore-pending', message: pending };
      // With the switch on the copy may be newer than localStorage; copying again would replace it.
      if (storage.getItem(LEDGER_SOURCE_SWITCH) !== null) return { status: 'conflict', message: 'Salinan sudah dipakai. Matikan saklar dulu sebelum menyalin ulang.' };
      if (raw === null) return { status: 'empty', message: 'Belum ada catatan tersimpan; tidak ada yang disalin.' };
      const expected = canonicalLedger(raw);
      if (expected === null) return { status: 'unreadable', message: 'Catatan tersimpan belum bisa dibaca versi ini, jadi tidak disalin. Catatan lama tidak diubah.' };
      const sourceDigest = (await digestStorageText(raw))!;
      await store.write({ format: 1, raw, sourceDigest, copiedAt: now.toISOString() });
      const back = parseLedgerCopy(await store.read());
      // Byte for byte first, then as a ledger this version validates to the same document.
      if (!back || back.raw !== raw || back.sourceDigest !== sourceDigest || canonicalLedger(back.raw) !== expected) {
        return { status: 'mismatch', message: 'Salinan yang dibaca ulang tidak sama dengan catatan asli. Catatan tetap di penyimpanan lama.' };
      }
      // Still inside the lock and the claim; this only guards against a store that is not what it claims.
      if (storage.getItem(STORAGE_KEY) !== raw) return { status: 'conflict', message: conflict };
      return { status: 'copied', sourceDigest };
    }, () => ({ status: 'conflict', message: conflict }));
  } catch {
    return { status: 'failed', message: 'Salinan gagal dibuat. Catatan tetap di penyimpanan lama dan tidak diubah.' };
  }
}

/** Checks a copy against the localStorage text it must have come from. */
async function checkCopy(store: LedgerCopyStore, raw: string | null):
  Promise<{ ok: true; copy: LedgerCopy } | { ok: false; status: 'no-copy' | 'diverged'; message: string }> {
  const copy = parseLedgerCopy(await store.read());
  if (!copy || canonicalLedger(copy.raw) === null) return { ok: false, status: 'no-copy', message: 'Belum ada salinan yang bisa dipakai.' };
  if (raw === null || await digestStorageText(raw) !== copy.sourceDigest) return { ok: false, status: 'diverged', message: diverged };
  return { ok: true, copy };
}

/** Turns the copy on, only when a checked copy of exactly the text in `uangku:v1` exists. */
export async function switchToCopy(storage: PersistenceStorage | undefined, locks: PersistenceLocks | undefined,
  store: LedgerCopyStore): Promise<SwitchResult> {
  if (!storage || !locks?.claim) return { status: 'unsupported', message: unsupported };
  try {
    return await withLedgerBase<SwitchResult>(storage, locks, async raw => {
      if (storage.getItem(RESTORE_JOURNAL) !== null) return { status: 'conflict', message: pending };
      const checked = await checkCopy(store, raw);
      if (!checked.ok) return { status: checked.status, message: checked.message };
      if (checked.copy.raw !== raw) return { status: 'diverged', message: diverged };
      storage.setItem(LEDGER_SOURCE_SWITCH, LEDGER_SOURCE_INDEXEDDB);
      return { status: 'switched' };
    }, () => ({ status: 'conflict', message: conflict }));
  } catch {
    return { status: 'failed', message: 'Saklar gagal diubah. Aplikasi tetap membaca penyimpanan lama.' };
  }
}

/**
 * The way back: the app reads localStorage again. Allowed only while the copy holds the same text as
 * `uangku:v1`, so switching back can never hide a change. A copy that moved on must first be written back
 * through the ledger controller (a later step, not done here).
 */
export async function switchToLocalStorage(storage: PersistenceStorage | undefined, locks: PersistenceLocks | undefined,
  store: LedgerCopyStore): Promise<SwitchResult> {
  if (!storage || !locks?.claim) return { status: 'unsupported', message: unsupported };
  try {
    return await withLedgerBase<SwitchResult>(storage, locks, async raw => {
      if (storage.getItem(LEDGER_SOURCE_SWITCH) === null) return { status: 'off' };
      const copy = parseLedgerCopy(await store.read());
      if (copy && copy.raw !== raw) {
        return { status: 'needs-write-back', message: 'Salinan berisi perubahan yang belum ada di penyimpanan lama. Saklar tidak diubah.' };
      }
      storage.removeItem(LEDGER_SOURCE_SWITCH);
      return { status: 'off' };
    }, () => ({ status: 'conflict', message: conflict }));
  } catch {
    return { status: 'failed', message: 'Saklar gagal diubah.' };
  }
}

/** Which ledger text the app should read. Without the switch this is always localStorage, whatever is in the store. */
export async function chooseLedgerSource(storage: PersistenceStorage, store: LedgerCopyStore): Promise<LedgerSource> {
  if (storage.getItem(LEDGER_SOURCE_SWITCH) !== LEDGER_SOURCE_INDEXEDDB) return { source: 'localStorage' };
  let checked;
  try { checked = await checkCopy(store, storage.getItem(STORAGE_KEY)); }
  catch { return { source: 'unreadable', message: 'Salinan catatan tidak bisa dibaca. Tidak ada yang ditimpa.' }; }
  if (!checked.ok) {
    return checked.status === 'diverged' ? { source: 'diverged', message: checked.message }
      : { source: 'unreadable', message: 'Saklar menyala tetapi salinan catatan tidak ada atau rusak. Tidak ada yang ditimpa.' };
  }
  return { source: 'indexeddb', raw: checked.copy.raw };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * The browser store. Opening it creates an empty database; it never reads or writes localStorage.
 * @public Belum dipakai aplikasi: MW-109b2 akan menyambungkannya (knip tidak melaporkannya).
 */
export function indexedDbLedgerCopyStore(factory: IDBFactory | undefined = globalThis.indexedDB): LedgerCopyStore {
  const open = async (): Promise<IDBDatabase> => {
    if (!factory) throw new Error('IndexedDB tidak tersedia.');
    const req = factory.open(LEDGER_COPY_DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(COPY_STORE)) req.result.createObjectStore(COPY_STORE); };
    return request(req);
  };
  return {
    async read() {
      const db = await open();
      try { return await request(db.transaction(COPY_STORE, 'readonly').objectStore(COPY_STORE).get(COPY_RECORD)); }
      finally { db.close(); }
    },
    async write(copy) {
      const db = await open();
      try {
        const tx = db.transaction(COPY_STORE, 'readwrite', { durability: 'strict' });
        tx.objectStore(COPY_STORE).put(copy, COPY_RECORD);
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
        });
      } finally { db.close(); }
    },
  };
}
