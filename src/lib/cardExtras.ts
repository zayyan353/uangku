import type { Currency } from './currencyCatalog';
import { parseMoney } from './finance';
import { formatMoneyInput } from './moneyFormatting';
import { moneyInputProblem } from './moneyInputProblem';

/**
 * MW-333a (idea 99): the limit of a credit card, and the points and cashback it has collected, for the card list.
 * Uangku shows what is left of the limit (the limit less what the card owes today) and what the rewards are worth.
 * Nothing here is recorded in the ledger: cashback that the bank pays out is still recorded as income when it
 * lands, and the number here is lowered by hand.
 *
 * One row per card wallet, every field but `walletId` optional. Amounts are minor units of the card wallet's
 * currency; `pointValue` is what one point is worth, also in minor units. Kept under its own key, outside the
 * ledger, and written into “Cadangkan semuanya”. The key does not exist until a row is saved and is removed with the
 * last one.
 */
export interface CardExtra {
  walletId: string;
  /** The credit limit. */
  limit?: number;
  /** Points collected, a whole number. */
  points?: number;
  /** What one point is worth. */
  pointValue?: number;
  /** Cashback collected and not yet paid out. */
  cashback?: number;
}

export const CARD_EXTRAS_KEY = 'uangku:card-extras:v1';
export const CARD_EXTRAS_LIMIT = 16 * 1024;
const MAX_ROWS = 50;
const FIELDS = ['walletId', 'limit', 'points', 'pointValue', 'cashback'] as const;
const MAX_AMOUNT = 10 ** 15;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Limit dan poin kartu: ${detail}`);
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

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_AMOUNT;

/**
 * Validates and normalises the list. Fields are written in one order and empty rows are dropped, so equal lists
 * serialise identically. Unknown fields throw rather than being dropped, so a list from a newer version is never
 * overwritten unseen.
 */
export function validateCardExtras(value: unknown): CardExtra[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ROWS) throw invalid(`paling banyak ${MAX_ROWS} kartu.`);
  const wallets = new Set<string>();
  const result = value.flatMap((item: unknown) => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { walletId } = record;
    if (typeof walletId !== 'string' || !/^[^\u0000-\u001f\u007f]{1,200}$/.test(walletId) || wallets.has(walletId)) throw invalid('dompet kartu tidak valid.');
    wallets.add(walletId);
    const row: CardExtra = { walletId };
    for (const field of FIELDS.slice(1) as Array<Exclude<keyof CardExtra, 'walletId'>>) {
      if (!Object.hasOwn(record, field)) continue;
      if (!isCount(record[field])) throw invalid('nominal atau jumlah poin tidak valid.');
      row[field] = record[field] as number;
    }
    return Object.keys(row).length > 1 ? [row] : [];
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CARD_EXTRAS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeCardExtras(rows: readonly CardExtra[]): string | null {
  const checked = validateCardExtras([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredCardExtras(raw: string | null): CardExtra[] {
  if (raw === null) return [];
  if (raw.length > CARD_EXTRAS_LIMIT) throw new Error('Limit dan poin kartu tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Limit dan poin kartu tersimpan tidak dapat dibaca.'); }
  return validateCardExtras(value);
}

export interface CardExtraView {
  /** The limit less what the card owes today; below zero when the card is over its limit. Null without a limit. */
  limitLeft: number | null;
  /** The share of the limit in use, 0 to 100 and above when over it. Null without a limit above zero. */
  usedPercent: number | null;
  /** What the points are worth, null without both points and their value. */
  pointsWorth: number | null;
  /** Points worth plus cashback, null when neither is known. */
  rewards: number | null;
}

/** What the card list shows for `extra`, given what the card owes today (`owed`, minor units, 0 or more). */
export function cardExtraView(extra: CardExtra | undefined, owed: number): CardExtraView {
  const limit = extra?.limit;
  const pointsWorth = extra?.points !== undefined && extra.pointValue !== undefined ? extra.points * extra.pointValue : null;
  if (pointsWorth !== null && !Number.isSafeInteger(pointsWorth)) throw new Error('Nilai poin kartu terlalu besar untuk dihitung dengan tepat.');
  const cashback = extra?.cashback;
  return {
    limitLeft: limit === undefined ? null : limit - owed,
    usedPercent: limit ? Math.round(owed / limit * 100) : null,
    pointsWorth,
    rewards: pointsWorth === null && cashback === undefined ? null : (pointsWorth ?? 0) + (cashback ?? 0),
  };
}

/** MW-333b: the text of the limit and points form for one card. Every field is blank when nothing is stored. */
export interface CardExtraInput { limit: string; points: string; pointValue: string; cashback: string }

export function cardExtraInput(extra: CardExtra | undefined, currency: Currency): CardExtraInput {
  const money = (value: number | undefined) => value === undefined ? '' : formatMoneyInput(value, currency);
  return { limit: money(extra?.limit), points: extra?.points === undefined ? '' : String(extra.points), pointValue: money(extra?.pointValue), cashback: money(extra?.cashback) };
}

function readAmount(text: string, currency: Currency, label: string): number | undefined {
  if (!text.trim()) return undefined;
  const value = parseMoney(text, currency);
  if (value === null) throw new Error(`${label}: ${moneyInputProblem(text, currency) ?? 'nominal belum terbaca.'}`);
  if (value < 0) throw new Error(`${label} tidak boleh kurang dari nol.`);
  if (value > MAX_AMOUNT) throw new Error(`${label} terlalu besar untuk dihitung dengan tepat.`);
  return value;
}

/** Points are a whole number; dots or spaces that group thousands ("12.500") are read as grouping. */
function readPoints(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  if (!/^\d{1,3}([.\s\u00a0]\d{3})*$|^\d+$/.test(trimmed)) throw new Error('Jumlah poin: tulis angka bulat, misalnya 12.500.');
  const value = Number(trimmed.replace(/[.\s\u00a0]/g, ''));
  if (!Number.isSafeInteger(value) || value > MAX_AMOUNT) throw new Error('Jumlah poin terlalu besar untuk dihitung dengan tepat.');
  return value;
}

/**
 * The list with `walletId`'s row replaced by what the form holds. A field left blank is dropped, and a row with every
 * field blank is removed. Throws, with the field named, when a value cannot be read. The worth of the points is
 * checked too, so a row that the card list could not count is never saved.
 */
export function applyCardExtraInput(rows: readonly CardExtra[], walletId: string, input: CardExtraInput, currency: Currency): CardExtra[] {
  const row: CardExtra = { walletId };
  const limit = readAmount(input.limit, currency, 'Limit kartu');
  const points = readPoints(input.points);
  const pointValue = readAmount(input.pointValue, currency, 'Nilai satu poin');
  const cashback = readAmount(input.cashback, currency, 'Cashback');
  if (limit !== undefined) row.limit = limit;
  if (points !== undefined) row.points = points;
  if (pointValue !== undefined) row.pointValue = pointValue;
  if (cashback !== undefined) row.cashback = cashback;
  cardExtraView(row, 0);
  const rest = rows.filter(item => item.walletId !== walletId);
  return validateCardExtras(Object.keys(row).length > 1 ? [...rest, row] : rest);
}
