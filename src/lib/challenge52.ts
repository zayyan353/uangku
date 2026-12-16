import { isValidDate, parseMoney, type Currency } from './finance';
import { isCurrencyCode } from './currencyCatalog';

/**
 * MW-207a: the 52-week saving challenge. Week 1 sets one part aside, week 2 two parts, up to 52 parts in the
 * last week. A week left unticked carries over: ticking the current week ticks every week up to it. Kept under
 * its own key beside the ledger (owner decision of 15 December 2026, “Pengaturan terpisah”) and written into
 * “Cadangkan semuanya”. The key does not exist until a challenge is started and is removed when it is stopped.
 * Nothing here moves money or records a transaction.
 */
export interface Challenge52 {
  currency: Currency;
  /** One part, in minor units: week n sets n parts aside. */
  unit: number;
  /** Monday of week 1. */
  start: string;
  /** Weeks ticked, always weeks 1 to `done`. */
  done: number;
}

export const CHALLENGE52_KEY = 'uangku:challenge-52:v1';
export const CHALLENGE52_LIMIT = 1024;
export const CHALLENGE_WEEKS = 52;
const FIELDS = 'currency,done,start,unit';
/** 1 + 2 + … + 52 parts. */
const ALL_PARTS = CHALLENGE_WEEKS * (CHALLENGE_WEEKS + 1) / 2;

const invalid = (detail = 'format tidak valid.') => new Error(`Tantangan 52 minggu: ${detail}`);

function shiftDay(date: string, days: number): string {
  const moved = new Date(`${date}T12:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** Monday of the week holding `date`. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDay(date, -((day + 6) % 7));
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Validates the challenge. Unknown fields throw rather than being dropped, so a newer value is never overwritten unseen. */
export function validateChallenge52(value: unknown): Challenge52 {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length || Object.keys(record).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
  for (const key of Object.keys(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  if (!isCurrencyCode(record.currency)) throw invalid('mata uang tidak dikenal.');
  if (typeof record.unit !== 'number' || !Number.isSafeInteger(record.unit) || record.unit <= 0 || !Number.isSafeInteger(record.unit * ALL_PARTS)) throw invalid('nominal tidak valid.');
  if (typeof record.start !== 'string' || !isValidDate(record.start) || mondayOf(record.start) !== record.start) throw invalid('tanggal mulai harus hari Senin.');
  if (typeof record.done !== 'number' || !Number.isInteger(record.done) || record.done < 0 || record.done > CHALLENGE_WEEKS) throw invalid('jumlah minggu tidak valid.');
  return { currency: record.currency, unit: record.unit, start: record.start, done: record.done };
}

/** Canonical JSON for storage, or null with no challenge: the key is then removed. */
export function serializeChallenge52(challenge: Challenge52 | null): string | null {
  if (!challenge) return null;
  const { currency, unit, start, done } = validateChallenge52({ ...challenge });
  return JSON.stringify({ currency, unit, start, done });
}

/** A missing key is no challenge; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredChallenge52(raw: string | null): Challenge52 | null {
  if (raw === null) return null;
  if (raw.length > CHALLENGE52_LIMIT) throw new Error('Tantangan 52 minggu tersimpan melewati batas 1 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Tantangan 52 minggu tersimpan tidak dapat dibaca.'); }
  return validateChallenge52(value);
}

/** A new challenge from the form. Throws with a message for the card. */
export function startChallenge52(unitText: string, currency: Currency, startDate: string): Challenge52 {
  const unit = parseMoney(unitText, currency);
  if (unit === null || unit <= 0) throw new Error(`Isi nominal satu bagian dalam ${currency}, misalnya 10.000.`);
  if (!isValidDate(startDate)) throw new Error('Isi tanggal mulai.');
  return validateChallenge52({ currency, unit, start: mondayOf(startDate), done: 0 });
}

export interface ChallengeWeek { week: number; start: string; amount: number; state: 'done' | 'missed' | 'current' | 'later' }

export interface ChallengeStatus {
  /** The week holding today, 0 before week 1 starts, and 52 after the last week. */
  current: number;
  weeks: ChallengeWeek[];
  saved: number;
  total: number;
  /** What to set aside to tick the current week, with the missed weeks carried over; 0 when nothing is due. */
  due: number;
  /** Weeks carried over into `due` besides the current one. */
  missed: number;
  finished: boolean;
}

const parts = (weeks: number) => weeks * (weeks + 1) / 2;

export function challengeStatus(challenge: Challenge52, today: string): ChallengeStatus {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const elapsed = daysBetween(challenge.start, today);
  const current = elapsed < 0 ? 0 : Math.min(CHALLENGE_WEEKS, Math.floor(elapsed / 7) + 1);
  const weeks: ChallengeWeek[] = Array.from({ length: CHALLENGE_WEEKS }, (_, index) => {
    const week = index + 1;
    const state = week <= challenge.done ? 'done' : week < current ? 'missed' : week === current ? 'current' : 'later';
    return { week, start: shiftDay(challenge.start, index * 7), amount: week * challenge.unit, state };
  });
  const due = current > challenge.done ? (parts(current) - parts(challenge.done)) * challenge.unit : 0;
  return {
    current, weeks, due,
    saved: parts(challenge.done) * challenge.unit,
    total: ALL_PARTS * challenge.unit,
    missed: Math.max(0, current - challenge.done - 1),
    finished: challenge.done === CHALLENGE_WEEKS,
  };
}

/** Ticks every week up to the current one. Throws with a message for the card. */
export function tickChallenge52(challenge: Challenge52, today: string): Challenge52 {
  const { current } = challengeStatus(challenge, today);
  if (current === 0) throw new Error('Tantangannya belum mulai.');
  if (current <= challenge.done) throw new Error('Minggu ini sudah dicentang.');
  return validateChallenge52({ ...challenge, done: current });
}

/** Takes back the last ticked week. */
export function untickChallenge52(challenge: Challenge52): Challenge52 {
  if (!challenge.done) throw new Error('Belum ada minggu yang dicentang.');
  return validateChallenge52({ ...challenge, done: challenge.done - 1 });
}
