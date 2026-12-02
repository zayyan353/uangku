import { currencyDigits, isCurrencyCode, type Currency } from './currencyCatalog';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * MW-132b: reference rates the owner types to see an ESTIMATED total across currencies.
 * `rates[code]` is how many base MAJOR units one MAJOR unit of `code` is worth, as a decimal string.
 *
 * Kept under its own key, outside the ledger format and outside backups, so neither older app versions
 * nor backup files see it. The key does not exist until the first rate is saved and is removed again
 * when the last rate is cleared. Ledger amounts are never converted or changed by it.
 */
export interface ReferenceRates {
  base: Currency;
  rates: Record<string, string>;
}

export const REFERENCE_RATES_KEY = 'uangku:reference-rates:v1';
export const REFERENCE_RATES_LIMIT = 16 * 1024;
export const MAX_REFERENCE_RATES = 200;

const STORED_RATE = /^(?:0|[1-9]\d{0,14})(?:\.\d{0,11}[1-9])?$/;
const TYPED_RATE = /^(\d{1,15})(?:[.,](\d{1,12}))?$/;

/** A typed rate ("470", "0,0291", "34.5") as its stored form, or null when it is not a positive decimal without thousands separators. */
export function parseRateText(text: string): string | null {
  const match = TYPED_RATE.exec(text.trim());
  if (!match) return null;
  const whole = match[1].replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  if (/^0+$/.test(whole) && !fraction) return null;
  return fraction ? `${whole}.${fraction}` : whole;
}

/** The stored rate as it is typed in this app: comma for decimals, no thousands separators. */
export function rateInputText(rate: string): string { return rate.replace('.', ','); }

/**
 * The rates to store from the form for `base`. `inputs[code]` is the typed text; `undefined` means the
 * field was never shown or edited (for example a currency that appeared after the form was filled), so
 * its stored rate is kept rather than silently removed. Rates of currencies not on the form are kept
 * while the base stays the same. Returns the first currency whose text is not a valid rate.
 */
export function ratesFromForm(settings: ReferenceRates | null, base: Currency, others: readonly Currency[],
  inputs: Readonly<Record<string, string | undefined>>): { rates: Record<string, string> } | { invalid: Currency } {
  const rates: Record<string, string> = settings?.base === base ? { ...settings.rates } : {};
  for (const code of others) {
    const typed = inputs[code];
    if (typed === undefined) continue;
    const text = typed.trim();
    if (!text) { delete rates[code]; continue; }
    const rate = parseRateText(text);
    if (!rate) return { invalid: code };
    rates[code] = rate;
  }
  delete rates[base];
  return { rates };
}

function fail(message: string): never { throw new Error(`Kurs acuan: ${message}`); }

/** Validates and normalises the settings. Rate codes are sorted, so equal settings serialise identically. Throws on anything else. */
export function validateReferenceRates(value: unknown): ReferenceRates {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('format tidak valid.');
  const source = value as Record<string, unknown>;
  const keys = Object.keys(source).sort();
  if (keys.join() !== 'base,rates') fail('format tidak valid.');
  if (!isCurrencyCode(source.base)) fail('mata uang dasar tidak dikenal.');
  const rawRates = source.rates;
  if (!rawRates || typeof rawRates !== 'object' || Array.isArray(rawRates) || ![Object.prototype, null].includes(Object.getPrototypeOf(rawRates))) fail('daftar kurs tidak valid.');
  const codes = Object.keys(rawRates).sort();
  if (codes.length > MAX_REFERENCE_RATES) fail(`maksimal ${MAX_REFERENCE_RATES} kurs.`);
  const rates: Record<string, string> = {};
  for (const code of codes) {
    const rate = (rawRates as Record<string, unknown>)[code];
    if (!isCurrencyCode(code) || code === source.base) fail('mata uang kurs tidak valid.');
    if (typeof rate !== 'string' || !STORED_RATE.test(rate) || /^0$/.test(rate)) fail('nilai kurs tidak valid.');
    rates[code] = rate;
  }
  const result: ReferenceRates = { base: source.base, rates };
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > REFERENCE_RATES_LIMIT) fail('melewati batas 16 KiB.');
  return result;
}

/** A missing key means no rates (null); a corrupt or oversized value throws, so it is never overwritten unseen. */
export function parseStoredReferenceRates(raw: string | null): ReferenceRates | null {
  if (raw === null) return null;
  if (raw.length > REFERENCE_RATES_LIMIT) fail('nilai tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { fail('nilai tersimpan tidak dapat dibaca.'); }
  return validateReferenceRates(value);
}

/** The text to store for these settings, or null (remove the key) when no rate is left. */
export function serializeReferenceRates(settings: ReferenceRates | null): string | null {
  if (!settings) return null;
  const valid = validateReferenceRates(settings);
  return Object.keys(valid.rates).length ? JSON.stringify(valid) : null;
}

export type ReferenceEstimate =
  | { kind: 'ok'; total: number }
  | { kind: 'missing'; currencies: Currency[] }
  | { kind: 'unknown'; currencies: Currency[] }
  | { kind: 'too-large' };

/**
 * Estimated total of the per-currency balances in the base currency. Exact BigInt arithmetic with one
 * rounding at the end (half away from zero, to base minor units). Never partial: a currency without a
 * rate or with an unknown balance gives no total.
 */
export function estimateReferenceTotal(balances: ReadonlyMap<Currency, number | null>, settings: ReferenceRates): ReferenceEstimate {
  const unknown: Currency[] = [], missing: Currency[] = [];
  const terms: Array<{ numerator: bigint; exponent: number }> = [];
  const baseDigits = currencyDigits(settings.base);
  for (const [code, balance] of balances) {
    const rate = code === settings.base ? '1' : Object.hasOwn(settings.rates, code) ? settings.rates[code] : undefined;
    if (rate === undefined) { missing.push(code); continue; }
    if (balance === null || !Number.isSafeInteger(balance)) { unknown.push(code); continue; }
    const [whole, fraction = ''] = rate.split('.');
    // balance [code minor] * rate * 10^baseDigits / 10^codeDigits = base minor, kept as numerator / 10^exponent.
    terms.push({ numerator: BigInt(balance) * BigInt(whole + fraction) * 10n ** BigInt(baseDigits), exponent: fraction.length + currencyDigits(code) });
  }
  if (unknown.length) return { kind: 'unknown', currencies: unknown };
  if (missing.length) return { kind: 'missing', currencies: missing };
  const exponent = Math.max(0, ...terms.map(term => term.exponent));
  const sum = terms.reduce((total, term) => total + term.numerator * 10n ** BigInt(exponent - term.exponent), 0n);
  const scale = 10n ** BigInt(exponent);
  const magnitude = (2n * (sum < 0n ? -sum : sum) + scale) / (2n * scale);
  if (magnitude > BigInt(Number.MAX_SAFE_INTEGER)) return { kind: 'too-large' };
  return { kind: 'ok', total: Number(sum < 0n ? -magnitude : magnitude) };
}

/**
 * Replaces the stored settings, or removes the key when `next` has no rate. `expectedRaw` is the stored
 * text the form was built from: if another tab changed it since, nothing is written. The write holds
 * the lock a full restore holds, claims the exact text it replaces, and is refused while a restore is
 * being checked. A refusal throws and leaves storage as it was.
 */
export async function saveReferenceRates(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  expectedRaw: string | null, next: ReferenceRates | null): Promise<{ raw: string | null; settings: ReferenceRates | null }> {
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const raw = serializeReferenceRates(next);
  return locks.runExclusive(CATEGORY_LOCK, async () => {
    const message = 'Kurs acuan berubah di tab lain. Isian diganti dengan kurs terbaru; periksa lalu simpan lagi.';
    return withMetadataClaims(storage, locks, [{ key: REFERENCE_RATES_KEY, raw: expectedRaw, message }], guarded => {
      if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
      if (raw !== expectedRaw) {
        if (raw === null) guarded.removeItem(REFERENCE_RATES_KEY);
        else guarded.setItem(REFERENCE_RATES_KEY, raw);
      }
      return { raw, settings: parseStoredReferenceRates(raw) };
    });
  });
}
