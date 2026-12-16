import { isValidDate } from './finance';

/**
 * MW-189a: the day pay comes in, so a budget month can run from one payday to the day before the next instead
 * of from the 1st. Kept as a setting beside the ledger (owner decision of 15 December 2026, “Pengaturan
 * terpisah”) under its own key, and written into “Cadangkan semuanya”. The key does not exist until a day is
 * saved and is removed when the setting goes back to the 1st.
 *
 * A pay period is named after the month it starts in: with payday on the 25th, “Desember” runs from 25 December
 * to 24 January. A payday past the last day of a shorter month falls on that month's last day.
 */
export interface PayPeriodSetting {
  /** Day of the month pay comes in, 2 to 31. The 1st is the plain calendar month and is not stored. */
  startDay: number;
}

export const PAY_PERIOD_KEY = 'uangku:pay-period:v1';
export const PAY_PERIOD_LIMIT = 1024;
const FIELDS = 'startDay';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Periode gajian: ${detail}`);
}

const isStartDay = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 31;

/** Validates the setting. Unknown fields throw rather than being dropped, so a newer setting is never overwritten unseen. */
export function validatePayPeriod(value: unknown): PayPeriodSetting {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length || Object.keys(record).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
  const descriptor = Object.getOwnPropertyDescriptor(record, 'startDay');
  if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  if (!isStartDay(record.startDay)) throw invalid('tanggal gajian harus 2 sampai 31.');
  return { startDay: record.startDay };
}

/** Canonical JSON for storage, or null when there is no setting: the key is then removed. */
export function serializePayPeriod(setting: PayPeriodSetting | null): string | null {
  return setting ? JSON.stringify(validatePayPeriod({ ...setting })) : null;
}

/** A missing key is no setting; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredPayPeriod(raw: string | null): PayPeriodSetting | null {
  if (raw === null) return null;
  if (raw.length > PAY_PERIOD_LIMIT) throw new Error('Periode gajian tersimpan melewati batas 1 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Periode gajian tersimpan tidak dapat dibaca.'); }
  return validatePayPeriod(value);
}

const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthText = (index: number) => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;

function dayOf(month: number, day: number): string {
  const last = new Date(Date.UTC(Math.floor(month / 12), month % 12 + 1, 0)).getUTCDate();
  return `${monthText(month)}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

function previousDay(date: string): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() - 1);
  return parsed.toISOString().slice(0, 10);
}

export interface PayPeriodRange {
  /** The month the period is named after, YYYY-MM. */
  month: string;
  /** Payday: the first day of the period. */
  start: string;
  /** The day before the next payday: the last day of the period. */
  end: string;
  /** The next payday. */
  next: string;
}

/** The pay period named after `month`, YYYY-MM. With `startDay` 1 it is the calendar month. */
export function payPeriodRange(month: string, startDay: number): PayPeriodRange {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError('Bulan periode gajian tidak valid.');
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > 31) throw new RangeError('Tanggal gajian tidak valid.');
  const index = monthNumber(month);
  const start = dayOf(index, startDay), next = dayOf(index + 1, startDay);
  return { month, start, end: previousDay(next), next };
}

/** The pay period `date` falls in. */
export function payPeriodOf(date: string, startDay: number): PayPeriodRange {
  if (!isValidDate(date)) throw new RangeError('Tanggal periode gajian tidak valid.');
  const range = payPeriodRange(date.slice(0, 7), startDay);
  return date >= range.start ? range : payPeriodRange(monthText(monthNumber(date.slice(0, 7)) - 1), startDay);
}

/** Days from `today` to the next payday: 1 on the day before it. */
export function daysUntil(today: string, next: string): number {
  return Math.round((Date.parse(`${next}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
}

/** Reads the form's day: empty or 1 removes the setting. Throws with a message for the form. */
export function payPeriodInput(text: string): PayPeriodSetting | null {
  const value = text.trim();
  if (!value || value === '1') return null;
  if (!/^\d{1,2}$/.test(value) || !isStartDay(Number(value))) throw new Error('Isi tanggal gajian dengan angka 1 sampai 31.');
  return { startDay: Number(value) };
}
