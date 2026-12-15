import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';

/**
 * MW-184a: other things the owner owns that no wallet records, such as gold or crypto, each with the value the
 * owner last typed in one currency (minor units) and the day it was typed. Nothing here moves money or records a
 * transaction; the values only count toward “Kekayaan bersih”.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until an asset is saved and is removed
 * with the last one.
 */
export interface ManualAsset {
  id: string;
  name: string;
  currency: Currency;
  /** Value in minor units, positive. */
  value: number;
  /** YYYY-MM-DD the value was typed. */
  asOf: string;
}

export const ASSETS_KEY = 'uangku:assets:v1';
export const ASSETS_LIMIT = 16 * 1024;
const MAX_ASSETS = 50;
const MAX_NAME = 60;
const FIELDS = 'asOf,currency,id,name,value';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Aset lain: ${detail}`);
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

function cleanName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name && [...name].length <= MAX_NAME && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateAssets(value: unknown): ManualAsset[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ASSETS) throw invalid(`paling banyak ${MAX_ASSETS} aset.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { id, name, currency, value: amount, asOf } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID aset tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanName(name) !== name) throw invalid('nama aset tidak valid.');
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) throw invalid(`nilai ${name} harus bilangan bulat positif dalam satuan terkecil.`);
    if (typeof asOf !== 'string' || !isValidDate(asOf)) throw invalid(`tanggal nilai ${name} tidak valid.`);
    return { id, name, currency, value: amount, asOf } satisfies ManualAsset;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > ASSETS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeAssets(assets: readonly ManualAsset[]): string | null {
  const checked = validateAssets([...assets]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredAssets(raw: string | null): ManualAsset[] {
  if (raw === null) return [];
  if (raw.length > ASSETS_LIMIT) throw new Error('Aset lain tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Aset lain tersimpan tidak dapat dibaca.'); }
  return validateAssets(value);
}

export interface AssetInput {
  name: string;
  currency: Currency;
  value: string;
}

/** Editable texts for a stored asset, or an empty form in `currency`. */
export function assetInput(asset: ManualAsset | undefined, currency: Currency): AssetInput {
  if (!asset) return { name: '', currency, value: '' };
  return { name: asset.name, currency: asset.currency, value: formatMoneyInput(asset.value, asset.currency) };
}

/** Adds an asset (`id` not in the list) or replaces the one with `id`, valued `today`. Throws with a message for the form. */
export function applyAssetInput(assets: readonly ManualAsset[], id: string, input: AssetInput, today: string): ManualAsset[] {
  const name = cleanName(input.name);
  if (!name) throw new Error(`Nama aset: isi 1 sampai ${MAX_NAME} karakter, misalnya “Emas”.`);
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang aset belum dipilih.');
  const value = parseMoney(input.value, input.currency);
  if (value === null || value <= 0 || !Number.isSafeInteger(value)) throw new Error(`Nilai sekarang (${input.currency}): isi nominal positif, misalnya 5.000.000.`);
  if (!isValidDate(today)) throw new Error('Tanggal hari ini tidak valid.');
  const existing = assets.some(asset => asset.id === id);
  if (!existing && assets.length >= MAX_ASSETS) throw new Error(`Sudah ada ${MAX_ASSETS} aset. Hapus yang sudah tidak dimiliki dulu.`);
  const asset: ManualAsset = { id, name, currency: input.currency, value, asOf: today };
  return validateAssets(existing ? assets.map(item => item.id === id ? asset : item) : [...assets, asset]);
}

export function removeAsset(assets: readonly ManualAsset[], id: string): ManualAsset[] {
  return validateAssets(assets.filter(item => item.id !== id));
}
