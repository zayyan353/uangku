import { isValidDate } from './finance';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Per wallet: the last day (YYYY-MM-DD, device time zone) on which a new balance check found the
 * typed balance equal to the records. Kept under its own key, outside the ledger format and outside
 * backups. The key does not exist until the first matching check; a missing key means no dates.
 *
 * Limits: the date says when the check was made, not that the records are unchanged since. It stays
 * on this browser only, and a restored backup does not change it.
 */
export type BalanceChecks = Record<string, string>;

export const BALANCE_CHECKS_KEY = 'uangku:balance-checks:v1';
export const BALANCE_CHECKS_LIMIT = 32 * 1024;
export const MAX_BALANCE_CHECKS = 500;

/** Validates and normalises the map. Wallet ids are sorted, so equal maps serialise identically. Throws on anything else. */
export function validateBalanceChecks(value: unknown): BalanceChecks {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error('Tanggal cek saldo: format tidak valid.');
  }
  const source = value as Record<string, unknown>;
  const ids = Object.keys(source).sort();
  if (ids.length > MAX_BALANCE_CHECKS) throw new Error(`Tanggal cek saldo: maksimal ${MAX_BALANCE_CHECKS} dompet.`);
  const result: BalanceChecks = {};
  for (const id of ids) {
    if (id.length < 1 || id.length > 200 || id !== id.trim() || /[\u0000-\u001f\u007f]/.test(id)) throw new Error('Tanggal cek saldo: id dompet tidak valid.');
    const day = source[id];
    if (typeof day !== 'string' || !isValidDate(day)) throw new Error('Tanggal cek saldo: tanggal tidak valid.');
    // defineProperty keeps an id such as "__proto__" an ordinary own key.
    Object.defineProperty(result, id, { value: day, enumerable: true, writable: true, configurable: true });
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > BALANCE_CHECKS_LIMIT) {
    throw new Error('Tanggal cek saldo melewati batas 32 KiB.');
  }
  return result;
}

/** A missing key is an empty map; a corrupt or oversized value throws, so it is never overwritten unseen. */
export function parseStoredBalanceChecks(raw: string | null): BalanceChecks {
  if (raw === null) return {};
  if (raw.length > BALANCE_CHECKS_LIMIT) throw new Error('Tanggal cek saldo tersimpan melewati batas 32 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Tanggal cek saldo tersimpan tidak dapat dibaca.'); }
  return validateBalanceChecks(value);
}

/** The stored text with one wallet's date set. Other wallets keep theirs; an unreadable stored value throws. */
export function withBalanceCheck(raw: string | null, walletId: string, day: string): { raw: string; checks: BalanceChecks } {
  const next = { ...parseStoredBalanceChecks(raw) };
  Object.defineProperty(next, walletId, { value: day, enumerable: true, writable: true, configurable: true });
  const checks = validateBalanceChecks(next);
  return { raw: JSON.stringify(checks), checks };
}

/** The date to show for a wallet, or null: none stored, or one after `today` (the device clock was set back). */
export function balanceCheckedOn(checks: BalanceChecks, walletId: string, today: string): string | null {
  const day = Object.hasOwn(checks, walletId) ? checks[walletId] : undefined;
  return day !== undefined && day <= today ? day : null;
}

/**
 * Stores one wallet's date. The write holds the lock a full restore holds, claims the exact text it
 * replaces, and is refused while a restore is being checked. Nothing is written when the date is
 * already stored. A refusal throws and leaves storage as it was.
 */
export async function recordBalanceCheck(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  walletId: string, day: string): Promise<{ raw: string; checks: BalanceChecks }> {
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  return locks.runExclusive(CATEGORY_LOCK, async () => {
    const raw = storage.getItem(BALANCE_CHECKS_KEY);
    const message = 'Tanggal cek saldo berubah di tab lain.';
    return withMetadataClaims(storage, locks, [{ key: BALANCE_CHECKS_KEY, raw, message }], guarded => {
      if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
      const next = withBalanceCheck(raw, walletId, day);
      if (next.raw !== raw) guarded.setItem(BALANCE_CHECKS_KEY, next.raw);
      return next;
    });
  });
}
