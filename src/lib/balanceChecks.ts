import { isValidDate } from './finance';

/**
 * Per wallet: the last day (YYYY-MM-DD, device time zone) on which a new balance check found the
 * typed balance equal to the records. Kept under its own key, outside the ledger format, and written
 * into “Cadangkan semuanya” (MW-252, owner decision of 15 December 2026, “Semuanya ke file cadangan”).
 * The key does not exist until the first matching check; a missing key means no dates.
 *
 * Limits: the date says when the check was made, not that the records are unchanged since. A restored
 * full backup replaces the dates with the file's.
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

/** The stored text, or null for no dates, so an empty map leaves no key and no backup section. */
export function serializeBalanceChecks(checks: BalanceChecks): string | null {
  const checked = validateBalanceChecks(checks);
  return Object.keys(checked).length ? JSON.stringify(checked) : null;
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
