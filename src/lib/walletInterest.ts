import { isValidDate, walletBalanceAt, type Entry, type State } from './finance';
import type { PostingContext } from './transferPostings';

/**
 * MW-334a (idea 100): the yearly interest (or profit share) a wallet earns and the tax taken from it, both typed by
 * hand, so Uangku can estimate this month's interest and set it against what has come in. A wallet with a maturity
 * date is a deposit: the estimate then runs to that date.
 *
 * Rates are basis points: 450 is 4,5% a year; tax 1500 is 15%. Kept under its own key, outside the ledger, and
 * written into “Cadangkan semuanya”. Nothing here is recorded: interest that lands is still recorded as income by
 * hand, and is recognised by its category or note.
 */
export interface WalletInterest {
  walletId: string;
  /** Yearly rate in basis points, 0 to 100 000 (1 000%). */
  rate: number;
  /** Tax taken from the interest in basis points, 0 to 10 000. Absent means none. */
  tax?: number;
  /** Maturity date of a deposit, YYYY-MM-DD. Absent for an ordinary savings wallet. */
  maturesOn?: string;
}

export const WALLET_INTEREST_KEY = 'uangku:wallet-interest:v1';
export const WALLET_INTEREST_LIMIT = 16 * 1024;
const MAX_ROWS = 100;
const FIELDS = ['walletId', 'rate', 'tax', 'maturesOn'] as const;
const MAX_RATE = 100_000;
const MAX_TAX = 10_000;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Bunga dompet: ${detail}`);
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

const whole = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateWalletInterest(value: unknown): WalletInterest[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ROWS) throw invalid(`paling banyak ${MAX_ROWS} dompet.`);
  const wallets = new Set<string>();
  const result = value.map((item: unknown) => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { walletId, rate, tax, maturesOn } = record;
    if (typeof walletId !== 'string' || !/^[^\u0000-\u001f\u007f]{1,200}$/.test(walletId) || wallets.has(walletId)) throw invalid('dompet tidak valid.');
    wallets.add(walletId);
    if (!whole(rate, MAX_RATE)) throw invalid('bunga per tahun tidak valid.');
    const row: WalletInterest = { walletId, rate };
    if (Object.hasOwn(record, 'tax')) {
      if (!whole(tax, MAX_TAX)) throw invalid('potongan pajak tidak valid.');
      if (tax) row.tax = tax;
    }
    if (Object.hasOwn(record, 'maturesOn')) {
      if (typeof maturesOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(maturesOn) || !isValidDate(maturesOn)) throw invalid('tanggal cair tidak valid.');
      row.maturesOn = maturesOn;
    }
    return row;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > WALLET_INTEREST_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeWalletInterest(rows: readonly WalletInterest[]): string | null {
  const checked = validateWalletInterest([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredWalletInterest(raw: string | null): WalletInterest[] {
  if (raw === null) return [];
  if (raw.length > WALLET_INTEREST_LIMIT) throw new Error('Bunga dompet tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Bunga dompet tersimpan tidak dapat dibaca.'); }
  return validateWalletInterest(value);
}

const INTEREST_WORDS = /\b(bunga|bagi hasil|interest|faiz|getiri)\b/iu;

/** Income that reads as interest: its category, subcategory or note names it. */
export function isInterestEntry(entry: Entry): boolean {
  return entry.type === 'income' && INTEREST_WORDS.test(`${entry.category} ${entry.subcategory ?? ''} ${entry.note}`);
}

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

/** Interest on `balance` for `days` days at `row`, after tax, rounded down to a whole minor unit. */
export function interestFor(balance: number, row: Pick<WalletInterest, 'rate' | 'tax'>, days: number): { gross: number; net: number } {
  if (balance <= 0 || days <= 0 || !row.rate) return { gross: 0, net: 0 };
  const gross = BigInt(balance) * BigInt(row.rate) * BigInt(days) / 3_650_000n;
  const net = gross - gross * BigInt(row.tax ?? 0) / 10_000n;
  if (gross > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Bunga dompet terlalu besar untuk dihitung dengan tepat.');
  return { gross: Number(gross), net: Number(net) };
}

export interface InterestView {
  /** The balance at the end of today that the estimate uses. */
  balance: number;
  /** This month's estimate on today's balance, after tax. */
  monthNet: number;
  /** Interest recorded in the wallet this month. */
  received: number;
  /** A deposit's estimate from today to its maturity date, after tax; null for a savings wallet. */
  deposit: { maturesOn: string; days: number; net: number; total: number; matured: boolean } | null;
}

/**
 * What the interest list shows for `row` on `today`. The month's estimate is the balance at the end of today times
 * the yearly rate for the days of this month, less tax. A deposit runs from today to its maturity date instead.
 */
export function interestView(state: State, row: WalletInterest, today: string, context?: PostingContext): InterestView {
  const balance = walletBalanceAt(state, row.walletId, today, context);
  const month = today.slice(0, 7);
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const received = state.entries.filter(entry => entry.walletId === row.walletId && entry.date.startsWith(month) && isInterestEntry(entry))
    .reduce((sum, entry) => sum + entry.amount, 0);
  let deposit: InterestView['deposit'] = null;
  if (row.maturesOn) {
    const left = Math.max(0, dayNumber(row.maturesOn) - dayNumber(today));
    const { net } = interestFor(balance, row, left);
    deposit = { maturesOn: row.maturesOn, days: left, net, total: Math.max(balance, 0) + net, matured: row.maturesOn <= today };
  }
  return { balance, monthNet: row.maturesOn ? 0 : interestFor(balance, row, days).net, received, deposit };
}

/** A rate in basis points as the forms write it: 450 is "4,5", 1500 is "15". */
export function rateText(bp: number): string {
  const whole = Math.floor(bp / 100), rest = bp % 100;
  return rest ? `${whole},${String(rest).padStart(2, '0').replace(/0$/, '')}` : String(whole);
}

/** MW-334b: the text of the interest form. `maturesOn` is blank for a savings wallet. */
export interface InterestInput { walletId: string; rate: string; tax: string; maturesOn: string }

export function interestInput(row: WalletInterest | undefined, walletId: string): InterestInput {
  return { walletId: row?.walletId ?? walletId, rate: row ? rateText(row.rate) : '', tax: row?.tax ? rateText(row.tax) : '', maturesOn: row?.maturesOn ?? '' };
}

/** A percentage with up to two decimals, comma or dot, as basis points. Blank is null. */
function readPercent(text: string, label: string, max: number): number | null {
  const value = text.trim().replace(/%$/, '').trim();
  if (!value) return null;
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(value);
  if (!match) throw new Error(`${label}: tulis persennya, misalnya 4,5.`);
  const bp = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0);
  if (bp > max) throw new Error(`${label} paling tinggi ${rateText(max)}%.`);
  return bp;
}

/**
 * The list with the form's row in place of `editing` (or added when `editing` is undefined). Throws, with the field
 * named, when a value cannot be read or the wallet is already listed.
 */
export function applyInterestInput(rows: readonly WalletInterest[], editing: string | undefined, input: InterestInput, walletIds: ReadonlySet<string>): WalletInterest[] {
  if (!walletIds.has(input.walletId)) throw new Error('Pilih dompetnya dulu.');
  if (input.walletId !== editing && rows.some(row => row.walletId === input.walletId)) throw new Error('Dompet ini sudah punya bunga. Ubah yang sudah ada.');
  const rate = readPercent(input.rate, 'Bunga per tahun', MAX_RATE);
  if (rate === null) throw new Error('Isi bunga per tahunnya dulu, misalnya 4,5.');
  const tax = readPercent(input.tax, 'Potongan pajak', MAX_TAX);
  const row: WalletInterest = { walletId: input.walletId, rate };
  if (tax) row.tax = tax;
  const date = input.maturesOn.trim();
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidDate(date)) throw new Error('Tanggal cair belum valid.');
    row.maturesOn = date;
  }
  const next = rows.map(item => item.walletId === editing ? row : item);
  return validateWalletInterest(editing === undefined ? [...next, row] : next);
}

/** The list without `walletId`'s row. */
export function removeInterest(rows: readonly WalletInterest[], walletId: string): WalletInterest[] {
  return rows.filter(row => row.walletId !== walletId);
}
