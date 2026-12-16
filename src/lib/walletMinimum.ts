import { parseMoney, walletBalance, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';
import type { SourceDocument } from './sourceModel';
import type { PostingContext } from './transferPostings';

/**
 * MW-227a: a minimum balance for a wallet, such as the amount a bank account must keep. The card warns when the
 * balance is below it or close to it; nothing is recorded or moved.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until a minimum is saved and is removed
 * with the last one.
 */
export interface WalletMinimum {
  walletId: string;
  /** Minimum balance in the wallet's minor units, positive. */
  minimum: number;
}

export const WALLET_MINIMUM_KEY = 'uangku:wallet-minimum:v1';
export const WALLET_MINIMUM_LIMIT = 4 * 1024;
const MAX_MINIMUMS = 50;
const FIELDS = 'minimum,walletId';
/** “Close to” means within this share of the minimum above it, in percent. */
const NEAR_PERCENT = 10;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Saldo minimum dompet: ${detail}`);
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

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 * A minimum for a wallet that no longer exists is kept: it is only left out of the card.
 */
export function validateWalletMinimums(value: unknown): WalletMinimum[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_MINIMUMS) throw invalid(`paling banyak ${MAX_MINIMUMS} dompet.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { walletId, minimum } = item;
    if (typeof walletId !== 'string' || !walletId || walletId.length > 128 || /[\u0000-\u001f\u007f]/.test(walletId) || ids.has(walletId)) throw invalid('dompet tidak valid.');
    ids.add(walletId);
    if (typeof minimum !== 'number' || !Number.isSafeInteger(minimum) || minimum <= 0) throw invalid('saldo minimum harus bilangan bulat positif dalam satuan terkecil.');
    return { walletId, minimum } satisfies WalletMinimum;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > WALLET_MINIMUM_LIMIT) throw invalid('melewati batas 4 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeWalletMinimums(minimums: readonly WalletMinimum[]): string | null {
  const checked = validateWalletMinimums([...minimums]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredWalletMinimums(raw: string | null): WalletMinimum[] {
  if (raw === null) return [];
  if (raw.length > WALLET_MINIMUM_LIMIT) throw new Error('Saldo minimum dompet tersimpan melewati batas 4 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Saldo minimum dompet tersimpan tidak dapat dibaca.'); }
  return validateWalletMinimums(value);
}

/** The editable text of a wallet's minimum, or an empty text when it has none. */
export function walletMinimumInput(minimums: readonly WalletMinimum[], walletId: string, currency: Currency): string {
  const found = minimums.find(item => item.walletId === walletId);
  return found ? formatMoneyInput(found.minimum, currency) : '';
}

/** Sets the minimum of one wallet, replacing an earlier one. Throws with a message for the form. */
export function setWalletMinimum(minimums: readonly WalletMinimum[], walletId: string, currency: Currency, text: string): WalletMinimum[] {
  if (!walletId) throw new Error('Pilih dompetnya dulu.');
  const minimum = parseMoney(text, currency);
  if (minimum === null || minimum <= 0 || !Number.isSafeInteger(minimum)) throw new Error(`Saldo minimum (${currency}): isi nominal positif, misalnya 50.000.`);
  const existing = minimums.some(item => item.walletId === walletId);
  if (!existing && minimums.length >= MAX_MINIMUMS) throw new Error(`Sudah ada ${MAX_MINIMUMS} dompet dengan saldo minimum. Hapus salah satu dulu.`);
  const next = { walletId, minimum };
  return validateWalletMinimums(existing ? minimums.map(item => item.walletId === walletId ? next : item) : [...minimums, next]);
}

export function removeWalletMinimum(minimums: readonly WalletMinimum[], walletId: string): WalletMinimum[] {
  return validateWalletMinimums(minimums.filter(item => item.walletId !== walletId));
}

export interface WalletMinimumRow {
  walletId: string;
  name: string;
  currency: Currency;
  minimum: number;
  balance: number;
  /** Balance minus minimum: negative when below. */
  margin: number;
  state: 'below' | 'near' | 'ok';
}

/**
 * Each saved minimum beside its wallet's balance today, the lowest margin first. Wallets that no longer exist are
 * left out. A balance that cannot be read throws, as the other balance cards do.
 */
export function walletMinimumRows(data: SourceDocument, minimums: readonly WalletMinimum[], postings?: PostingContext): WalletMinimumRow[] {
  const wallets = new Map(data.state.wallets.map(wallet => [wallet.id, wallet]));
  const rows: WalletMinimumRow[] = [];
  for (const { walletId, minimum } of minimums) {
    const wallet = wallets.get(walletId);
    if (!wallet) continue;
    const balance = walletBalance(data.state, walletId, postings);
    const margin = balance - minimum;
    if (!Number.isSafeInteger(margin)) throw new RangeError('Saldo melewati batas nominal aman.');
    const state = margin < 0 ? 'below' : margin * 100 <= minimum * NEAR_PERCENT ? 'near' : 'ok';
    rows.push({ walletId, name: wallet.name, currency: wallet.currency, minimum, balance, margin, state });
  }
  const rank = { below: 0, near: 1, ok: 2 } as const;
  return rows.sort((a, b) => rank[a.state] - rank[b.state] || a.margin - b.margin);
}
