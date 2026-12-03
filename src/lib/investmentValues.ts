import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import { formatMoneyInput } from './moneyFormatting';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * MW-159b: the owner's own estimate of what their investments are worth, one per currency, in minor units,
 * with the yearly return after inflation they expect (basis points: 300 = 3%) and the day it was typed.
 * Example: { IDR: { value: 5000000000, returnBp: 300, asOf: '2026-12-03' } } = Rp50.000.000 at 3% per year.
 *
 * Kept under its own key, outside the ledger, the category settings and backups. The key does not exist
 * until a value is saved and is removed with the last one, so an app version that does not know it never
 * reads or rewrites it, and the ledger format is unchanged. Wallet kinds stay bank, e-wallet and cash.
 */
export interface InvestmentValue { value: number; returnBp: number; asOf: string }
export type InvestmentValues = Partial<Record<Currency, InvestmentValue>>;

export const INVESTMENT_VALUES_KEY = 'uangku:investments:v1';
const INVESTMENT_VALUES_LIMIT = 8 * 1024;
/** Highest expected yearly return accepted: 20%. */
const MAX_RETURN_BP = 2000;
/** Years projected at most. */
const CROSSOVER_YEARS = 50;

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error('Nilai investasi: format tidak valid.');
  }
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw new Error('Nilai investasi: format tidak valid.');
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw new Error('Nilai investasi: format tidak valid.');
  }
  return record;
}

/**
 * Validates and normalises the map. Currencies are sorted and fields written in one order, so equal maps
 * serialise identically. Unknown fields throw rather than being dropped: a value written by a newer version
 * is then left as it is instead of being overwritten without its extra fields.
 */
export function validateInvestmentValues(value: unknown): InvestmentValues {
  const source = plainRecord(value);
  const result: InvestmentValues = {};
  for (const code of Object.keys(source).sort()) {
    if (!isCurrencyCode(code)) throw new Error(`Nilai investasi: mata uang ${code} belum didukung.`);
    const item = plainRecord(source[code]);
    const keys = Object.keys(item).sort();
    if (keys.join() !== 'asOf,returnBp,value') throw new Error(`Nilai investasi ${code}: isi tidak dikenal.`);
    const { value: amount, returnBp, asOf } = item;
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error(`Nilai investasi ${code}: nilai harus bilangan bulat positif dalam satuan terkecil.`);
    }
    if (typeof returnBp !== 'number' || !Number.isSafeInteger(returnBp) || returnBp < 0 || returnBp > MAX_RETURN_BP) {
      throw new Error(`Nilai investasi ${code}: imbal hasil harus 0 sampai 20%.`);
    }
    if (typeof asOf !== 'string' || !isValidDate(asOf)) throw new Error(`Nilai investasi ${code}: tanggal tidak valid.`);
    result[code] = { value: amount, returnBp, asOf };
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > INVESTMENT_VALUES_LIMIT) {
    throw new Error('Nilai investasi melewati batas 8 KiB.');
  }
  return result;
}

/** Canonical JSON for storage, or null for an empty map: the key is then removed instead of holding "{}". */
export function serializeInvestmentValues(values: InvestmentValues): string | null {
  const checked = validateInvestmentValues(values);
  return Object.keys(checked).length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty map; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredInvestmentValues(raw: string | null): InvestmentValues {
  if (raw === null) return {};
  if (raw.length > INVESTMENT_VALUES_LIMIT) throw new Error('Nilai investasi tersimpan melewati batas 8 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Nilai investasi tersimpan tidak dapat dibaca.'); }
  return validateInvestmentValues(value);
}

/** Editable texts for one currency; empty when nothing is stored. The return is in percent with a comma. */
export function investmentInput(values: InvestmentValues, currency: Currency): { value: string; returnPct: string } {
  const item = Object.hasOwn(values, currency) ? values[currency] : undefined;
  if (!item) return { value: '', returnPct: '' };
  const whole = Math.trunc(item.returnBp / 100), rest = item.returnBp % 100;
  return { value: formatMoneyInput(item.value, currency), returnPct: rest ? `${whole},${String(rest).padStart(2, '0').replace(/0$/, '')}` : `${whole}` };
}

/** "3", "3,5", "3.25" or "0" → basis points; null for anything else or above 20%. */
export function parseReturnPercent(text: string): number | null {
  const match = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(text.trim().replace(/\s*%$/, ''));
  if (!match) return null;
  const bp = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return bp <= MAX_RETURN_BP ? bp : null;
}

/**
 * Applies form text for one currency. A blank value removes that currency's entry; other currencies keep
 * theirs. The day typed is stored with it. Throws with a message for the form on invalid text.
 */
export function applyInvestmentInput(values: InvestmentValues, currency: Currency, valueText: string, returnText: string, today: string): InvestmentValues {
  const next: InvestmentValues = { ...values };
  if (!valueText.trim()) delete next[currency];
  else {
    const minor = parseMoney(valueText, currency);
    if (minor === null || minor <= 0 || !Number.isSafeInteger(minor)) {
      throw new Error(`Nilai investasi (${currency}): isi nominal positif, misalnya 50.000.000, atau kosongkan untuk menghapus.`);
    }
    const returnBp = parseReturnPercent(returnText);
    if (returnBp === null) throw new Error('Perkiraan imbal hasil: isi persen per tahun dari 0 sampai 20, misalnya 3 atau 3,5.');
    next[currency] = { value: minor, returnBp, asOf: today };
  }
  return validateInvestmentValues(next);
}

/**
 * Stores the whole map. The write holds the lock a full restore holds, claims the exact text the form was
 * built on (`expectedRaw`) and is refused when that text has changed in the meantime or while a restore is
 * being checked. Nothing is written when the text would stay the same. A refusal throws and leaves storage
 * as it was.
 */
export async function saveInvestmentValues(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: InvestmentValues, expectedRaw: string | null): Promise<{ raw: string | null; values: InvestmentValues }> {
  const raw = serializeInvestmentValues(next);
  const values = parseStoredInvestmentValues(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Nilai investasi berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: INVESTMENT_VALUES_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(INVESTMENT_VALUES_KEY);
      else guarded.setItem(INVESTMENT_VALUES_KEY, raw);
    }
    return { raw, values };
  }));
}

interface CrossoverPoint {
  /** Years from the day the value was typed. */
  year: number;
  value: number;
  /** value × 4% ÷ 12, rounded half up. */
  monthlyIncome: number;
}
export interface CrossoverProjection {
  /** Year 0 (the value as typed) up to CROSSOVER_YEARS, or fewer when the value would pass the safe range. */
  points: CrossoverPoint[];
  /** First year whose value reaches monthly spending × 12 ÷ 4%; 0 when already reached, null when not within the points. */
  crossoverYear: number | null;
}

/**
 * The value grows by the expected yearly return, compounded once a year, without new deposits; spending stays
 * as it is (the return is meant after inflation). Crossover: the first year in which 4% of the value a year
 * covers the monthly spending. Integer arithmetic; each year is rounded half up to the minor unit.
 */
export function crossoverProjection(value: number, returnBp: number, monthlySpending: number, years = CROSSOVER_YEARS): CrossoverProjection {
  if (!Number.isSafeInteger(value) || value <= 0 || !Number.isSafeInteger(returnBp) || returnBp < 0 || returnBp > MAX_RETURN_BP ||
      !Number.isSafeInteger(monthlySpending) || monthlySpending < 0) throw new RangeError('Proyeksi investasi: angka tidak valid.');
  const target = BigInt(monthlySpending) * 300n;
  const points: CrossoverPoint[] = [];
  let crossoverYear: number | null = null;
  let current = BigInt(value);
  for (let year = 0; year <= years && current <= BigInt(Number.MAX_SAFE_INTEGER); year += 1) {
    points.push({ year, value: Number(current), monthlyIncome: Number((current + 150n) / 300n) });
    if (crossoverYear === null && current >= target) crossoverYear = year;
    current = (current * BigInt(10_000 + returnBp) + 5_000n) / 10_000n;
  }
  return { points, crossoverYear };
}
