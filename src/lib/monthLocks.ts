import { isValidDate, walletBalanceAt } from './finance';
import { monthLabel } from './historyView';
import type { SourceDocument } from './sourceModel';
import { createPostingDateIndex, entryPostings } from './transferPostings';

/**
 * MW-343a (idea 114) “Kunci bulan”: once a wallet's month matches the bank statement, the month can be locked.
 * A lock protects the money of that month: each posting into the wallet dated in the month (amount, date, sign)
 * and the balance at the end of the month. Category, note and review changes still go through, because they
 * leave the balance as the bank shows it. Anything else waits until the lock is taken off on purpose.
 *
 * Example: October 2026 of the bank wallet is locked at a closing balance of 1.250.000. Moving an October
 * coffee from the bank to cash, deleting it, or editing a September transfer that shifts October's closing
 * balance is refused; renaming its category is not.
 *
 * The locks are kept under their own key, outside the ledger, and written into “Cadangkan semuanya”.
 */
export interface MonthLock {
  id: string;
  walletId: string;
  /** YYYY-MM, a month that has ended. */
  month: string;
  /** The day the lock was set. */
  lockedOn: string;
  /** The wallet's balance at the end of the month when it was locked, in minor units. */
  closing: number;
}

export const MONTH_LOCKS_KEY = 'uangku:month-locks:v1';
export const MONTH_LOCKS_LIMIT = 64 * 1024;
const MAX_MONTH_LOCKS = 600;
const FIELDS = ['id', 'walletId', 'month', 'lockedOn', 'closing'] as const;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Kunci bulan: ${detail}`);
}

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateMonthLocks(value: unknown): MonthLock[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_MONTH_LOCKS) throw invalid(`paling banyak ${MAX_MONTH_LOCKS} bulan.`);
  const ids = new Set<string>(), scopes = new Set<string>();
  const result = value.map((item: unknown): MonthLock => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { id, walletId, month, lockedOn, closing } = record;
    if (typeof id !== 'string' || !ID.test(id) || ids.has(id)) throw invalid('id tidak valid.');
    ids.add(id);
    if (typeof walletId !== 'string' || !ID.test(walletId)) throw invalid('dompet tidak valid.');
    if (typeof month !== 'string' || !MONTH.test(month)) throw invalid('bulan tidak valid.');
    if (typeof lockedOn !== 'string' || !isValidDate(lockedOn) || lockedOn.slice(0, 7) <= month) throw invalid('tanggal kunci harus sesudah bulannya.');
    if (typeof closing !== 'number' || !Number.isSafeInteger(closing)) throw invalid('saldo akhir tidak valid.');
    const scope = `${walletId}|${month}`;
    if (scopes.has(scope)) throw invalid('ada dua kunci untuk bulan dan dompet yang sama.');
    scopes.add(scope);
    return { id, walletId, month, lockedOn, closing };
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > MONTH_LOCKS_LIMIT) throw invalid('melewati batas 64 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeMonthLocks(rows: readonly MonthLock[]): string | null {
  const checked = validateMonthLocks([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredMonthLocks(raw: string | null): MonthLock[] {
  if (raw === null) return [];
  if (raw.length > MONTH_LOCKS_LIMIT) throw new Error('Kunci bulan tersimpan melewati batas 64 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Kunci bulan tersimpan tidak dapat dibaca.'); }
  return validateMonthLocks(value);
}

function monthEnd(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** The wallet's balance at the end of the month, or null when the ledger cannot give an exact one. */
export function monthClosing(data: SourceDocument, walletId: string, month: string): number | null {
  if (!data.state.wallets.some(wallet => wallet.id === walletId)) return null;
  try { return walletBalanceAt(data.state, walletId, monthEnd(month), data.metadata); }
  catch { return null; }
}

/** A lock for this wallet and ended month, taken from the ledger as it is now. Throws when it cannot be locked. */
export function makeMonthLock(data: SourceDocument, walletId: string, month: string, today: string, id: string): MonthLock {
  if (!MONTH.test(month) || month >= today.slice(0, 7)) throw new Error('Hanya bulan yang sudah lewat yang bisa dikunci.');
  const closing = monthClosing(data, walletId, month);
  if (closing === null) throw new Error('Saldo akhir bulan itu belum bisa dihitung tepat, jadi bulannya belum bisa dikunci.');
  return { id, walletId, month, lockedOn: today, closing };
}

/** Adds the lock, or replaces the one for the same wallet and month. */
export function putMonthLock(rows: readonly MonthLock[], lock: MonthLock): MonthLock[] {
  const rest = rows.filter(row => row.id !== lock.id && !(row.walletId === lock.walletId && row.month === lock.month));
  if (rest.length >= MAX_MONTH_LOCKS) throw new Error(`Kunci bulan paling banyak ${MAX_MONTH_LOCKS}. Buka satu dulu.`);
  return validateMonthLocks([...rest, lock].sort((a, b) => a.walletId.localeCompare(b.walletId) || a.month.localeCompare(b.month)));
}

/** The list without that lock. */
export function removeMonthLock(rows: readonly MonthLock[], id: string): MonthLock[] {
  return rows.filter(row => row.id !== id);
}

/** Every posting into the wallet dated in the month, as entry, role, date and signed amount, in a fixed order. */
function monthPostings(data: SourceDocument, lock: MonthLock): string {
  const index = createPostingDateIndex(data.metadata), rows: string[] = [];
  for (const entry of data.state.entries) for (const posting of entryPostings(entry, index)) {
    if (posting.walletId === lock.walletId && posting.date?.slice(0, 7) === lock.month) rows.push(`${entry.id}|${posting.role}|${posting.date}|${posting.signedAmount}`);
  }
  return rows.sort().join('\n');
}

/** The first lock a change would break, with the reason, or null when the change leaves every locked month as it was. */
export function brokenMonthLock(previous: SourceDocument, next: SourceDocument, locks: readonly MonthLock[]): { lock: MonthLock; reason: 'postings' | 'closing' } | null {
  for (const lock of locks) {
    // Only a wallet with no records can be deleted, so a lock on a wallet that is gone afterwards protects nothing.
    if (!previous.state.wallets.some(wallet => wallet.id === lock.walletId) || !next.state.wallets.some(wallet => wallet.id === lock.walletId)) continue;
    if (monthPostings(previous, lock) !== monthPostings(next, lock)) return { lock, reason: 'postings' };
    if (monthClosing(previous, lock.walletId, lock.month) !== monthClosing(next, lock.walletId, lock.month)) return { lock, reason: 'closing' };
  }
  return null;
}

/** Throws a message for the screen when a change would break a lock. A restore of a whole backup does not come here. */
export function assertLockedMonthsUnchanged(previous: SourceDocument, next: SourceDocument, locks: readonly MonthLock[]): void {
  const broken = brokenMonthLock(previous, next, locks);
  if (!broken) return;
  const wallet = previous.state.wallets.find(item => item.id === broken.lock.walletId)?.name ?? 'dompet ini';
  const month = monthLabel(broken.lock.month);
  throw new Error(broken.reason === 'postings'
    ? `${month} di ${wallet} dikunci karena saldonya sudah cocok dengan bank. Nominal, tanggal, dan dompet transaksi bulan itu tidak bisa diubah, tapi kategori dan catatannya tetap bisa. Buka kuncinya dulu di “Kunci bulan”, lalu ulangi.`
    : `Perubahan ini menggeser saldo akhir ${month} di ${wallet}, padahal bulan itu dikunci karena saldonya sudah cocok dengan bank. Buka kuncinya dulu di “Kunci bulan”, lalu ulangi.`);
}

/** Whether the ledger still gives the closing balance the month was locked at. */
export function lockStillMatches(data: SourceDocument, lock: MonthLock): boolean {
  return monthClosing(data, lock.walletId, lock.month) === lock.closing;
}

/** MW-343c: the ended months offered for a lock, newest first: the `count` months before the month of `today`. */
export function lockableMonths(today: string, count = 12): string[] {
  let year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  const months: string[] = [];
  for (let index = 0; index < count; index += 1) {
    month -= 1;
    if (month === 0) { month = 12; year -= 1; }
    months.push(`${year}-${String(month).padStart(2, '0')}`);
  }
  return months;
}
