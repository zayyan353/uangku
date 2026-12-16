import { indexBankWording } from './bankWording';
import { isValidDate } from './finance';
import { merchantKey } from './merchantKey';
import type { RecurringPattern } from './recurringDetection';
import type { SourceDocument } from './sourceModel';

/** The newest charge of a pattern costs more than the one before it. */
export interface PriceRise {
  /** Amount of the charge before, in minor units. */
  from: number;
  /** Amount of the newest charge, in minor units. */
  to: number;
  date: string;
}

const DAY_MS = 86_400_000;
/** How far from the expected day a charge at a new price still counts as the next one. */
const NEXT_TOLERANCE = 3;
const PERIODS_PER_YEAR = { monthly: 12, weekly: 52 } as const;
const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/**
 * Read-only, for spending patterns of `detectRecurring` and with the same rules for which entries count: compares the
 * newest charge with the one before it, any amount, in the same wallet and from the same merchant. The newest charge is
 * the pattern's own last one, or one at a new price dated within three days of the pattern's expected next day (a
 * price far from the old one is not part of the pattern). Keys are each pattern's first entry id.
 */
export function priceRises(data: SourceDocument, patterns: RecurringPattern[], today: string): Map<string, PriceRise> {
  const rises = new Map<string, PriceRise>();
  const wanted = patterns.filter(pattern => pattern.type === 'expense');
  if (!wanted.length) return rises;
  const wording = indexBankWording(data);
  const groups = new Map<string, Array<{ id: string; date: string; amount: number }>>();
  const keyOf = (walletId: string, merchant: string) => JSON.stringify([walletId, merchant]);
  const keys = new Set(wanted.map(pattern => keyOf(pattern.walletId, pattern.merchant)));
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense' || !isValidDate(entry.date) || entry.date > today) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const merchant = merchantKey(wording.get(entry.id)?.description ?? entry.note);
    const key = keyOf(entry.walletId, merchant);
    if (!merchant || !keys.has(key)) continue;
    let list = groups.get(key);
    if (!list) groups.set(key, list = []);
    list.push({ id: entry.id, date: entry.date, amount: entry.amount });
  }
  for (const list of groups.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const pattern of wanted) {
    const list = groups.get(keyOf(pattern.walletId, pattern.merchant));
    if (!list || list.length < 2) continue;
    const newest = list[list.length - 1];
    const own = newest.id === pattern.entryIds[pattern.entryIds.length - 1];
    const next = !own && newest.date > pattern.lastDate
      && Math.abs(dayNumber(newest.date) - dayNumber(pattern.nextDate)) <= NEXT_TOLERANCE;
    if (!own && !next) continue;
    const before = list[list.length - 2];
    if (newest.amount > before.amount) rises.set(pattern.entryIds[0], { from: before.amount, to: newest.amount, date: newest.date });
  }
  return rises;
}

/** A year of a spending pattern at its newest price: 12 months or 52 weeks. Null when it does not fit a safe integer. */
export function yearlyCost(pattern: RecurringPattern, rise?: PriceRise): number | null {
  const total = (rise?.to ?? pattern.amount) * PERIODS_PER_YEAR[pattern.cadence];
  return Number.isSafeInteger(total) ? total : null;
}
