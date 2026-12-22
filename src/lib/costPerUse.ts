import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency, type Entry, type State } from './finance';
import { formatMoneyInput } from './moneyFormatting';

/**
 * MW-214a: expensive things the owner bought, each with what it cost and how often it has been used, so the card
 * can show what one use costs. Nothing here moves money or records a transaction.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until an item is saved and is removed with
 * the last one.
 */
export interface UseItem {
  id: string;
  name: string;
  currency: Currency;
  /** What it cost, in minor units, positive. */
  price: number;
  /** YYYY-MM-DD it was bought. */
  bought: string;
  /** Times used so far, 0 or more. */
  uses: number;
}

export const COST_PER_USE_KEY = 'uangku:cost-per-use:v1';
export const COST_PER_USE_LIMIT = 16 * 1024;
const MAX_ITEMS = 50;
const MAX_NAME = 60;
const MAX_USES = 1_000_000;
const FIELDS = 'bought,currency,id,name,price,uses';

const invalid = (detail = 'format tidak valid.') => new Error(`Harga per pakai: ${detail}`);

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

function cleanName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name && [...name].length <= MAX_NAME && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

/** Validates the list; unknown fields throw rather than being dropped, so a newer list is never overwritten unseen. */
export function validateUseItems(value: unknown): UseItem[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ITEMS) throw invalid(`paling banyak ${MAX_ITEMS} barang.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { id, name, currency, price, bought, uses } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID barang tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanName(name) !== name) throw invalid('nama barang tidak valid.');
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0) throw invalid(`harga ${name} harus bilangan bulat positif dalam satuan terkecil.`);
    if (typeof bought !== 'string' || !isValidDate(bought)) throw invalid(`tanggal beli ${name} tidak valid.`);
    if (typeof uses !== 'number' || !Number.isSafeInteger(uses) || uses < 0 || uses > MAX_USES) throw invalid(`jumlah pakai ${name} tidak valid.`);
    return { id, name, currency, price, bought, uses } satisfies UseItem;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > COST_PER_USE_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeUseItems(items: readonly UseItem[]): string | null {
  const checked = validateUseItems([...items]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredUseItems(raw: string | null): UseItem[] {
  if (raw === null) return [];
  if (raw.length > COST_PER_USE_LIMIT) throw new Error('Harga per pakai tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Harga per pakai tersimpan tidak dapat dibaca.'); }
  return validateUseItems(value);
}

export interface UseItemInput { name: string; currency: Currency; price: string; bought: string; uses: string }

/** Editable texts for a stored item, or an empty form in `currency` bought `today`. */
export function useItemInput(item: UseItem | undefined, currency: Currency, today: string): UseItemInput {
  if (!item) return { name: '', currency, price: '', bought: today, uses: '0' };
  return { name: item.name, currency: item.currency, price: formatMoneyInput(item.price, item.currency), bought: item.bought, uses: String(item.uses) };
}

/** Adds an item (`id` not in the list) or replaces the one with `id`. Throws with a message for the form. */
export function applyUseItemInput(items: readonly UseItem[], id: string, input: UseItemInput, today: string): UseItem[] {
  const name = cleanName(input.name);
  if (!name) throw new Error(`Nama barang: isi 1 sampai ${MAX_NAME} karakter, misalnya “Laptop”.`);
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang barang belum dipilih.');
  const price = parseMoney(input.price, input.currency);
  if (price === null || price <= 0 || !Number.isSafeInteger(price)) throw new Error(`Harga beli (${input.currency}): isi nominal positif, misalnya 12.000.000.`);
  if (!isValidDate(input.bought) || input.bought > today) throw new Error('Tanggal beli: isi tanggal hari ini atau sebelumnya.');
  const usesText = input.uses.trim() || '0';
  if (!/^\d{1,7}$/.test(usesText) || Number(usesText) > MAX_USES) throw new Error('Sudah dipakai: isi angka bulat 0 atau lebih.');
  const existing = items.some(item => item.id === id);
  if (!existing && items.length >= MAX_ITEMS) throw new Error(`Sudah ada ${MAX_ITEMS} barang. Hapus yang sudah tidak dipakai dulu.`);
  const item: UseItem = { id, name, currency: input.currency, price, bought: input.bought, uses: Number(usesText) };
  return validateUseItems(existing ? items.map(row => row.id === id ? item : row) : [...items, item]);
}

export function removeUseItem(items: readonly UseItem[], id: string): UseItem[] {
  return validateUseItems(items.filter(item => item.id !== id));
}

/** One more use of the item with `id`. */
export function addUse(items: readonly UseItem[], id: string): UseItem[] {
  return validateUseItems(items.map(item => item.id === id ? { ...item, uses: Math.min(MAX_USES, item.uses + 1) } : item));
}

const DAY_MS = 86_400_000;

/** What one use costs (null before the first use) and what each day of owning it costs, both rounded. */
export function useCost(item: UseItem, today: string): { perUse: number | null; days: number; perDay: number } {
  const days = Math.max(1, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${item.bought}T00:00:00Z`)) / DAY_MS) + 1);
  return { perUse: item.uses > 0 ? Math.round(item.price / item.uses) : null, days, perDay: Math.round(item.price / days) };
}

/** MW-214b: how many purchases the form offers, and how far back it looks. */
const PURCHASE_CHOICES = 30;
const PURCHASE_DAYS = 400;

/**
 * MW-214b: the largest expenses in `currency` from the last 400 days up to `today`, largest first, then newest,
 * so a purchase can fill the price and the date. Only reads the ledger.
 */
export function purchaseChoices(state: State, currency: Currency, today: string): Entry[] {
  const inCurrency = new Set(state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - PURCHASE_DAYS * 86_400_000).toISOString().slice(0, 10);
  return state.entries
    .filter(entry => entry.type === 'expense' && inCurrency.has(entry.walletId) && entry.date >= start && entry.date <= today && entry.amount > 0)
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .slice(0, PURCHASE_CHOICES);
}

/** MW-214b: the form with a purchase's price and date, and its note as the name when no name is typed yet. */
export function fillFromPurchase(input: UseItemInput, entry: Entry): UseItemInput {
  const note = entry.note.trim().replace(/\s+/g, ' ');
  const name = input.name.trim() || ([...note].length <= MAX_NAME ? note : [...note].slice(0, MAX_NAME).join('').trim());
  return { ...input, name, price: formatMoneyInput(entry.amount, input.currency), bought: entry.date };
}
