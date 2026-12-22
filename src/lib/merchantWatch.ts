import { indexBankWording } from './bankWording';
import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';
import type { SourceDocument } from './sourceModel';

/**
 * MW-195a: a monthly limit for one shop or service, such as GoFood or the canteen, apart from the category
 * budgets. A watch matches confirmed expenses whose note or bank wording contains its keyword; nothing is
 * recorded, recategorised or moved.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until a watch is saved and is removed
 * with the last one.
 */
export interface MerchantWatch {
  id: string;
  /** Name shown on the card. */
  name: string;
  /** Text looked for in the note or bank wording, case-insensitively. */
  keyword: string;
  currency: Currency;
  /** Monthly limit in minor units, positive. */
  limit: number;
}

export const MERCHANT_WATCH_KEY = 'uangku:merchant-watch:v1';
export const MERCHANT_WATCH_LIMIT = 8 * 1024;
const MAX_WATCHES = 20;
const MAX_NAME = 40;
const FIELDS = 'currency,id,keyword,limit,name';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Pantauan tempat belanja: ${detail}`);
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

function cleanText(text: string, min: number): string | null {
  const value = text.trim().replace(/\s+/g, ' ');
  const length = [...value].length;
  return length >= min && length <= MAX_NAME && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;
}

const fold = (text: string) => text.toLocaleLowerCase('id-ID').replace(/\s+/g, ' ');

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateMerchantWatches(value: unknown): MerchantWatch[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_WATCHES) throw invalid(`paling banyak ${MAX_WATCHES} tempat.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { id, name, keyword, currency, limit } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID pantauan tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanText(name, 1) !== name) throw invalid('nama tempat tidak valid.');
    if (typeof keyword !== 'string' || cleanText(keyword, 2) !== keyword) throw invalid(`kata pencarian ${name} tidak valid.`);
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) throw invalid(`batas ${name} harus bilangan bulat positif dalam satuan terkecil.`);
    return { id, name, keyword, currency, limit } satisfies MerchantWatch;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > MERCHANT_WATCH_LIMIT) throw invalid('melewati batas 8 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeMerchantWatches(watches: readonly MerchantWatch[]): string | null {
  const checked = validateMerchantWatches([...watches]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredMerchantWatches(raw: string | null): MerchantWatch[] {
  if (raw === null) return [];
  if (raw.length > MERCHANT_WATCH_LIMIT) throw new Error('Pantauan tempat belanja tersimpan melewati batas 8 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Pantauan tempat belanja tersimpan tidak dapat dibaca.'); }
  return validateMerchantWatches(value);
}

export interface MerchantWatchInput {
  name: string;
  /** Empty means the name itself is looked for. */
  keyword: string;
  currency: Currency;
  limit: string;
}

/** Editable texts for a stored watch, or an empty form in `currency`. */
export function merchantWatchInput(watch: MerchantWatch | undefined, currency: Currency): MerchantWatchInput {
  if (!watch) return { name: '', keyword: '', currency, limit: '' };
  return { name: watch.name, keyword: watch.keyword === watch.name ? '' : watch.keyword, currency: watch.currency, limit: formatMoneyInput(watch.limit, watch.currency) };
}

/** Adds a watch (`id` not in the list) or replaces the one with `id`. Throws with a message for the form. */
export function applyMerchantWatchInput(watches: readonly MerchantWatch[], id: string, input: MerchantWatchInput): MerchantWatch[] {
  const name = cleanText(input.name, 1);
  if (!name) throw new Error(`Nama tempat: isi 1 sampai ${MAX_NAME} karakter, misalnya “GoFood”.`);
  const keyword = input.keyword.trim() ? cleanText(input.keyword, 2) : cleanText(name, 2);
  if (!keyword) throw new Error(`Kata yang dicari: isi 2 sampai ${MAX_NAME} karakter yang muncul di catatan transaksinya.`);
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang pantauan belum dipilih.');
  const limit = parseMoney(input.limit, input.currency);
  if (limit === null || limit <= 0 || !Number.isSafeInteger(limit)) throw new Error(`Batas per bulan (${input.currency}): isi nominal positif, misalnya 300.000.`);
  const existing = watches.some(watch => watch.id === id);
  if (!existing && watches.length >= MAX_WATCHES) throw new Error(`Sudah ada ${MAX_WATCHES} tempat yang dipantau. Hapus salah satu dulu.`);
  const watch: MerchantWatch = { id, name, keyword, currency: input.currency, limit };
  return validateMerchantWatches(existing ? watches.map(item => item.id === id ? watch : item) : [...watches, watch]);
}

export function removeMerchantWatch(watches: readonly MerchantWatch[], id: string): MerchantWatch[] {
  return validateMerchantWatches(watches.filter(item => item.id !== id));
}

export interface MerchantSpending {
  watch: MerchantWatch;
  /** Minor units spent this month. */
  spent: number;
  count: number;
  /** Limit minus spent; negative when over. */
  left: number;
}

/**
 * This month's confirmed expenses at each watched place: expense rows in a wallet of the watch's currency, dated in
 * `month` (YYYY-MM), whose note or bank wording contains the keyword. Cash wallets count too, since a canteen is often
 * paid in cash. Fees and transfers are left out.
 */
export function merchantSpending(data: SourceDocument, watches: readonly MerchantWatch[], month: string): MerchantSpending[] {
  if (!/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) throw new RangeError('Bulan pantauan tidak valid.');
  const currencyOf = new Map(data.state.wallets.map(wallet => [wallet.id, wallet.currency]));
  const wording = indexBankWording(data);
  const rows = data.state.entries.filter(entry => entry.type === 'expense' && entry.date.startsWith(`${month}-`))
    .map(entry => ({ entry, currency: currencyOf.get(entry.walletId), text: fold(`${entry.note} ${wording.get(entry.id)?.description ?? ''}`) }));
  return watches.map(watch => {
    const keyword = fold(watch.keyword);
    let spent = 0, count = 0;
    for (const row of rows) {
      if (row.currency !== watch.currency || !row.text.includes(keyword)) continue;
      if (!Number.isSafeInteger(row.entry.amount) || row.entry.amount < 0 || row.entry.amount > Number.MAX_SAFE_INTEGER - spent) throw new RangeError('Total pantauan melewati batas nominal aman.');
      spent += row.entry.amount;
      count += 1;
    }
    return { watch, spent, count, left: watch.limit - spent };
  });
}

/** MW-195b: the expense being typed in the form, before it is saved. */
export interface MerchantDraft {
  /** The saved entry being edited, if any; its old amount is left out so it is not counted twice. */
  id?: string;
  currency: Currency;
  /** YYYY-MM-DD; the draft counts toward its own month. */
  date: string;
  note: string;
  /** Minor units, positive. */
  amount: number;
}

/**
 * The watched places that this expense matches and that end up past their limit once it is counted, with the month's
 * spending including it. Matches the note (and an edited entry's bank wording) the same way the card does.
 */
export function merchantsOverAfter(data: SourceDocument, watches: readonly MerchantWatch[], draft: MerchantDraft): MerchantSpending[] {
  if (!watches.length || !isValidDate(draft.date) || !Number.isSafeInteger(draft.amount) || draft.amount <= 0) return [];
  const text = fold(`${draft.note} ${draft.id ? indexBankWording(data).get(draft.id)?.description ?? '' : ''}`);
  const matched = watches.filter(watch => watch.currency === draft.currency && text.includes(fold(watch.keyword)));
  if (!matched.length) return [];
  const others = { ...data, state: { ...data.state, entries: data.state.entries.filter(entry => entry.id !== draft.id) } };
  return merchantSpending(others, matched, draft.date.slice(0, 7)).flatMap(row => {
    if (draft.amount > Number.MAX_SAFE_INTEGER - row.spent) return [];
    const spent = row.spent + draft.amount;
    return spent > row.watch.limit ? [{ watch: row.watch, spent, count: row.count + 1, left: row.watch.limit - spent }] : [];
  });
}
