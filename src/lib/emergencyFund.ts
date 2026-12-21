import { isCurrencyCode } from './currencyCatalog';
import { walletBalance, type Currency } from './finance';
import type { PostingContext } from './transferPostings';
import type { SourceDocument } from './sourceModel';

/**
 * MW-200a “Dana darurat”: per currency, how many months of the owner's own spending the emergency fund should hold
 * and which accounts hold it. The target is that many months of the median monthly spending the
 * “Angka kebebasan finansial” card already reads; the progress is the current balance of the chosen accounts.
 * Example: { IDR: { months: 6, wallets: ['bank-2'] } }.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decisions of
 * 15 December 2026, “Pengaturan terpisah” and “Semuanya ke file cadangan”). The key does not exist until a target is saved.
 */
export interface EmergencyFundSetting { months: number; wallets: string[] }
export type EmergencyFund = Partial<Record<Currency, EmergencyFundSetting>>;

export const EMERGENCY_FUND_KEY = 'uangku:emergency-fund:v1';
export const EMERGENCY_FUND_LIMIT = 8 * 1024;
export const EMERGENCY_MAX_MONTHS = 24;
const MAX_WALLETS = 50;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Dana darurat: ${detail}`);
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
 * Validates and normalises the map. Currencies and account ids are sorted, so equal maps serialise identically.
 * Unknown fields throw rather than being dropped, so a value from a newer version is never overwritten unseen.
 */
export function validateEmergencyFund(value: unknown): EmergencyFund {
  const source = plainRecord(value);
  const result: EmergencyFund = {};
  for (const code of Object.keys(source).sort()) {
    if (!isCurrencyCode(code)) throw invalid(`mata uang ${code} belum didukung.`);
    const item = plainRecord(source[code]);
    if (Object.keys(item).sort().join() !== 'months,wallets') throw invalid(`isi ${code} tidak dikenal.`);
    const { months, wallets } = item;
    if (!Number.isSafeInteger(months) || (months as number) < 1 || (months as number) > EMERGENCY_MAX_MONTHS) {
      throw invalid(`target ${code} harus 1 sampai ${EMERGENCY_MAX_MONTHS} bulan.`);
    }
    if (!Array.isArray(wallets) || Object.getPrototypeOf(wallets) !== Array.prototype || wallets.length > MAX_WALLETS) throw invalid(`rekening ${code} tidak valid.`);
    for (const id of wallets) if (typeof id !== 'string' || !id || id.length > 100) throw invalid(`rekening ${code} tidak valid.`);
    const ids = [...wallets as string[]].sort();
    if (ids.some((id, index) => index > 0 && ids[index - 1] === id)) throw invalid(`rekening ${code} dobel.`);
    result[code] = { months: months as number, wallets: ids };
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > EMERGENCY_FUND_LIMIT) throw invalid('melewati batas 8 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty map: the key is then removed. */
export function serializeEmergencyFund(value: EmergencyFund): string | null {
  const checked = validateEmergencyFund(value);
  return Object.keys(checked).length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty map; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredEmergencyFund(raw: string | null): EmergencyFund {
  if (raw === null) return {};
  if (raw.length > EMERGENCY_FUND_LIMIT) throw new Error('Dana darurat tersimpan melewati batas 8 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Dana darurat tersimpan tidak dapat dibaca.'); }
  return validateEmergencyFund(value);
}

/** Sets or removes (null) the target for one currency. */
export function setEmergencyFund(current: EmergencyFund, currency: Currency, setting: EmergencyFundSetting | null): EmergencyFund {
  const next: EmergencyFund = { ...current };
  if (setting) next[currency] = setting; else delete next[currency];
  return validateEmergencyFund(next);
}

export interface EmergencyProgress {
  /** months × the monthly spending, in minor units. */
  target: number;
  /** Current balance of the chosen accounts in this currency. */
  saved: number;
  /** Whole percent of the target, 0 to 100. */
  percent: number;
  /** What is still missing, 0 once the target is reached. */
  missing: number;
  /** Months of spending the saved amount covers, to one decimal; 0 when nothing is saved. */
  covered: number;
  /** Chosen accounts that no longer exist or hold another currency; they are not counted. */
  skipped: number;
}

/** Progress of one currency's fund against `monthlySpending`, a positive amount in minor units. */
export function emergencyProgress(data: SourceDocument, currency: Currency, setting: EmergencyFundSetting, monthlySpending: number,
  context?: PostingContext): EmergencyProgress {
  if (!Number.isSafeInteger(monthlySpending) || monthlySpending <= 0) throw new RangeError('Pengeluaran bulanan belum dapat dibaca.');
  const target = monthlySpending * setting.months;
  if (!Number.isSafeInteger(target)) throw new RangeError('Target dana darurat melewati batas nominal aman.');
  let saved = 0, skipped = 0;
  for (const id of setting.wallets) {
    const wallet = data.state.wallets.find(item => item.id === id);
    if (!wallet || wallet.currency !== currency) { skipped += 1; continue; }
    saved += walletBalance(data.state, id, context);
    if (!Number.isSafeInteger(saved)) throw new RangeError('Saldo dana darurat melewati batas nominal aman.');
  }
  const counted = Math.max(0, saved);
  return {
    target, saved, skipped,
    percent: Math.min(100, Math.floor(counted * 100 / target)),
    missing: Math.max(0, target - counted),
    covered: Math.floor(counted * 10 / monthlySpending) / 10,
  };
}
