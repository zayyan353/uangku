/**
 * MW-344a (idea 116) “Hari awal minggu”: the day a week starts on, for the weekly budget (idea 43) and the weekly
 * recap (idea 31). Senin is the default, as before; Sabtu or Minggu fit a shift rota whose week starts at the
 * weekend. Kept under its own key beside the ledger and written into “Cadangkan semuanya”. The key exists only
 * while Sabtu or Minggu is chosen: Senin removes it. Nothing here changes the ledger.
 *
 * Example: with Sabtu chosen, Wednesday 16 December 2026 falls in the week of Saturday 12 to Friday 18 December.
 */
export type FirstWeekday = 'senin' | 'sabtu' | 'minggu';
export interface WeekStart { first: FirstWeekday }

export const WEEK_START_KEY = 'uangku:week-start:v1';
export const WEEK_START_LIMIT = 256;
const FIRST_WEEKDAYS: readonly FirstWeekday[] = ['senin', 'sabtu', 'minggu'];
/** getUTCDay() of each choice: Sunday 0, Monday 1, Saturday 6. */
const UTC_DAY: Record<FirstWeekday, number> = { minggu: 0, senin: 1, sabtu: 6 };

const invalid = (detail = 'format tidak valid.') => new Error(`Hari awal minggu: ${detail}`);

/** Validates the setting. Unknown fields throw rather than being dropped, so a newer value is never overwritten unseen. */
export function validateWeekStart(value: unknown): WeekStart {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length || Object.keys(record).join() !== 'first') throw invalid('isi tidak dikenal.');
  const descriptor = Object.getOwnPropertyDescriptor(record, 'first');
  if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  if (typeof record.first !== 'string' || !(FIRST_WEEKDAYS as readonly string[]).includes(record.first)) throw invalid('pilihan tidak dikenal.');
  return { first: record.first as FirstWeekday };
}

/** Canonical JSON for storage, or null for the default Senin: the key is then removed. */
export function serializeWeekStart(setting: WeekStart | null): string | null {
  if (!setting) return null;
  const { first } = validateWeekStart({ ...setting });
  return first === 'senin' ? null : JSON.stringify({ first });
}

/** A missing key is the default; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredWeekStart(raw: string | null): WeekStart | null {
  if (raw === null) return null;
  if (raw.length > WEEK_START_LIMIT) throw new Error('Hari awal minggu tersimpan melewati batas.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Hari awal minggu tersimpan tidak dapat dibaca.'); }
  return validateWeekStart(value);
}

/** The first weekday in effect: Senin when nothing is stored. */
export const firstWeekday = (setting: WeekStart | null): FirstWeekday => setting?.first ?? 'senin';

/** Days from the start of the week to `date` (0 on the first day, 6 on the last). */
export function dayOfWeek(date: string, first: FirstWeekday = 'senin'): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() - UTC_DAY[first] + 7) % 7;
}

/** Weekday names in week order, starting with the chosen day. */
export function weekdayNames(first: FirstWeekday = 'senin'): string[] {
  const names = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return Array.from({ length: 7 }, (_, index) => names[(UTC_DAY[first] + index) % 7]);
}
