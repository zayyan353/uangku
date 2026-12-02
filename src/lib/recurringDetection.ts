import { indexBankWording } from './bankWording';
import { isValidDate } from './finance';
import { merchantKey } from './merchantKey';
import type { SourceDocument } from './sourceModel';
import { deviceDay } from './today';

export type RecurringCadence = 'weekly' | 'monthly';
export interface RecurringPattern {
  walletId: string;
  type: 'income' | 'expense';
  /** Comparison key from `merchantKey`, not a display name. */
  merchant: string;
  cadence: RecurringCadence;
  /** Typical amount in minor units: the median of the run, always one that occurred. */
  amount: number;
  /** Every occurrence has the same amount. */
  amountExact: boolean;
  /** Every occurrence is on its expected day: the same weekday, or the same day of the month. */
  dateExact: boolean;
  /** Expected day after the last occurrence. Earlier than `today` when that occurrence is late. */
  nextDate: string;
  lastDate: string;
  /** How many periods in a row, at least 3. */
  occurrences: number;
  /** The run's entries, oldest first. */
  entryIds: string[];
}
export interface RecurringDetectionOptions {
  /** Last day read. Defaults to the device's day. */
  today?: string;
}

const DAY_MS = 86_400_000;
const DATE_TOLERANCE = 2;
const MIN_OCCURRENCES = 3;

interface Occurrence { id: string; day: number; month: number; amount: number }
/** Expected day number of a period: 0 is the newest occurrence's, 1 the one after it. */
type Slots = (period: number) => number;
interface Run { cadence: RecurringCadence; slots: Slots; length: number; deviation: number }

const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const dayText = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** `month` counts months from year 0; a day past the month's end means its last day. */
function dayInMonth(month: number, day: number): number {
  const offset = month - 2000 * 12;
  const last = new Date(Date.UTC(2000, offset + 1, 0)).getUTCDate();
  return Date.UTC(2000, offset, Math.min(day, last)) / DAY_MS;
}
/** Within 7.5% of the newest occurrence, in exact integer arithmetic. */
const similarAmount = (amount: number, reference: number): boolean =>
  BigInt(Math.abs(amount - reference)) * 40n <= BigInt(reference) * 3n;

function measure(list: Occurrence[], end: number, cadence: RecurringCadence, slots: Slots, best: Run | null): Run | null {
  let length = 0, deviation = 0;
  for (let i = end; i >= 0; i--, length++) {
    const off = Math.abs(list[i].day - slots(-length));
    if (off > DATE_TOLERANCE) break;
    deviation += off;
  }
  return !best || length > best.length || (length === best.length && deviation < best.deviation)
    ? { cadence, slots, length, deviation } : best;
}

/** The longest run of periods in a row that ends with `list[end]`; the closest fit among equals. */
function longestRun(list: Occurrence[], end: number): Run | null {
  const newest = list[end];
  let best: Run | null = null;
  for (const month of [newest.month, newest.month - 1, newest.month + 1]) {
    for (let day = 1; day <= 31; day++) {
      if (Math.abs(dayInMonth(month, day) - newest.day) > DATE_TOLERANCE) continue;
      best = measure(list, end, 'monthly', period => dayInMonth(month + period, day), best);
    }
  }
  for (const shift of [0, -1, 1, -2, 2]) {
    best = measure(list, end, 'weekly', period => newest.day + shift + 7 * period, best);
  }
  return best;
}

/**
 * Read-only: finds what looks like a weekly or monthly bill or income in the
 * history, after `findSchedules` in Actual. Per wallet, direction and merchant
 * key, a pattern is at least three periods in a row whose amounts are within
 * 7.5% of the newest one and whose days are at most two days from one expected
 * day (the weekday or day of the month that fits best, so two occurrences can
 * be four days apart). Only confirmed income and spending up to `today` count: transfers,
 * adjustments and rows that still wait for a check never do. A fee is not part
 * of the amount.
 *
 * "In a row" also means nothing similar in between: an occurrence with a
 * similar amount that fits no period ends the run there, so a daily purchase
 * is not weekly. A pattern is dropped once a whole period was missed, that is
 * from the expected day after `nextDate`.
 */
export function detectRecurring(data: SourceDocument, options: RecurringDetectionOptions = {}): RecurringPattern[] {
  const today = options.today ?? deviceDay();
  if (typeof today !== 'string' || !isValidDate(today)) throw new RangeError('Tanggal acuan pola rutin tidak valid.');
  const todayNumber = dayNumber(today);
  const wording = indexBankWording(data);
  const wallets = new Set(data.state.wallets.map(wallet => wallet.id));

  const groups = new Map<string, { walletId: string; type: 'income' | 'expense'; merchant: string; list: Occurrence[] }>();
  for (const entry of data.state.entries) {
    if (entry.type !== 'income' && entry.type !== 'expense') continue;
    if (!wallets.has(entry.walletId) || !isValidDate(entry.date) || entry.date > today) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const merchant = merchantKey(wording.get(entry.id)?.description ?? entry.note);
    if (!merchant) continue;
    const key = JSON.stringify([entry.walletId, entry.type, merchant]);
    let group = groups.get(key);
    if (!group) groups.set(key, group = { walletId: entry.walletId, type: entry.type, merchant, list: [] });
    group.list.push({
      id: entry.id, day: dayNumber(entry.date), amount: entry.amount,
      month: Number(entry.date.slice(0, 4)) * 12 + Number(entry.date.slice(5, 7)) - 1,
    });
  }

  const patterns: RecurringPattern[] = [];
  for (const group of groups.values()) {
    if (group.list.length < MIN_OCCURRENCES) continue;
    group.list.sort((a, b) => a.day - b.day || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const used = new Set<string>();
    for (let i = group.list.length - 1; i >= MIN_OCCURRENCES - 1; i--) {
      const newest = group.list[i];
      if (used.has(newest.id)) continue;
      const similar = group.list.filter(occurrence => similarAmount(occurrence.amount, newest.amount));
      const end = similar.indexOf(newest);
      const run = longestRun(similar, end);
      if (!run || run.length < MIN_OCCURRENCES) continue;
      const members = similar.slice(end - run.length + 1, end + 1);
      // One entry belongs to one pattern: a run that borrows from a newer pattern is the same bill again.
      if (members.some(member => used.has(member.id))) continue;
      for (const member of members) used.add(member.id);
      if (todayNumber >= run.slots(2)) continue;
      const amounts = members.map(member => member.amount).sort((a, b) => a - b);
      patterns.push({
        walletId: group.walletId, type: group.type, merchant: group.merchant, cadence: run.cadence,
        amount: amounts[Math.floor((amounts.length - 1) / 2)],
        amountExact: amounts[0] === amounts[amounts.length - 1],
        dateExact: run.deviation === 0,
        nextDate: dayText(run.slots(1)), lastDate: dayText(newest.day),
        occurrences: run.length, entryIds: members.map(member => member.id),
      });
    }
  }
  const order = (pattern: RecurringPattern): string =>
    JSON.stringify([pattern.nextDate, pattern.walletId, pattern.merchant, pattern.type, pattern.entryIds[0]]);
  return patterns.sort((a, b) => { const x = order(a), y = order(b); return x < y ? -1 : x > y ? 1 : 0; });
}
