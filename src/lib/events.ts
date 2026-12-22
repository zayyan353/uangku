import { isValidDate, type Currency, type Entry, type State } from './finance';
import { activeReceiptSplit, type ReceiptSplits } from './receiptSplits';

/**
 * MW-188a: events such as a trip or a wedding, kept as settings beside the ledger like the other side values
 * (owner decision of 15 December 2026, “Pengaturan terpisah”). An event is a name and a date range. Every
 * expense recorded in that range counts towards it, in every wallet and category, unless it was taken out of
 * the event by its id. Nothing in the ledger changes: no column is added to a transaction.
 *
 * Example: “Trip Bali”, 2026-10-10 to 2026-10-14. A hotel booked from the bank on the 10th and meals paid in
 * cash on the 12th both count; the groceries of the 11th that were not for the trip are taken out once and
 * stay out.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026). The key does not exist until an event is saved and is removed with the last one.
 */
export interface MoneyEvent {
  id: string;
  name: string;
  /** First day of the event, YYYY-MM-DD. */
  from: string;
  /** Last day of the event, YYYY-MM-DD, on or after `from`. */
  to: string;
  /** Ids of expenses in the range that do not belong to the event, sorted. */
  excluded: string[];
  /**
   * MW-188b: ids of expenses or refunds outside the range that belong to the event (a ticket bought early, a deposit
   * returned later), sorted. Left out of the stored value when empty, so events saved before MW-188b keep their bytes.
   */
  added?: string[];
}

export const EVENTS_KEY = 'uangku:events:v1';
export const EVENTS_LIMIT = 64 * 1024;
const MAX_EVENTS = 50;
const MAX_EXCLUDED = 500;
const MAX_ADDED = 200;
/** MW-188b: the category Uangku gives a refund; such income in the event counts against its total. */
const REFUND_CATEGORY = 'Pengembalian dana';
/** MW-188b: how many days before the start and after the end an entry can still be added to the event. */
const NEARBY_DAYS = 60;
const MAX_NAME = 60;
/** The longest event, in days, both ends counted: a little over a year. */
const MAX_DAYS = 400;
const FIELDS = 'excluded,from,id,name,to';
const FIELDS_ADDED = 'added,excluded,from,id,name,to';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Acara: ${detail}`);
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

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
/** Days in the event, both ends counted. */
export const eventDays = (event: Pick<MoneyEvent, 'from' | 'to'>) => dayNumber(event.to) - dayNumber(event.from) + 1;

const entryId = (value: unknown): value is string => typeof value === 'string' && /^[^\u0000-\u001f\u007f]{1,200}$/.test(value);

/**
 * Validates and normalises the list. Fields are written in one order and the excluded ids sorted, so equal
 * lists serialise identically. Unknown fields throw rather than being dropped, so a list from a newer version
 * is never overwritten unseen.
 */
export function validateEvents(value: unknown): MoneyEvent[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_EVENTS) throw invalid(`paling banyak ${MAX_EVENTS} acara.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    const keys = Object.keys(item).sort().join();
    if (keys !== FIELDS && keys !== FIELDS_ADDED) throw invalid('isi tidak dikenal.');
    const { id, name, from, to, excluded, added } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID acara tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanName(name) !== name) throw invalid('nama acara tidak valid.');
    if (typeof from !== 'string' || !isValidDate(from)) throw invalid(`tanggal mulai ${name} tidak valid.`);
    if (typeof to !== 'string' || !isValidDate(to)) throw invalid(`tanggal selesai ${name} tidak valid.`);
    if (to < from) throw invalid(`tanggal selesai ${name} sebelum tanggal mulainya.`);
    if (eventDays({ from, to }) > MAX_DAYS) throw invalid(`${name} paling lama ${MAX_DAYS} hari.`);
    if (!Array.isArray(excluded) || Object.getPrototypeOf(excluded) !== Array.prototype) throw invalid();
    if (excluded.length > MAX_EXCLUDED) throw invalid(`paling banyak ${MAX_EXCLUDED} transaksi dikeluarkan dari ${name}.`);
    if (!excluded.every(entryId) || new Set(excluded).size !== excluded.length) throw invalid(`transaksi yang dikeluarkan dari ${name} tidak valid.`);
    if (added !== undefined) {
      if (!Array.isArray(added) || Object.getPrototypeOf(added) !== Array.prototype || added.length === 0) throw invalid();
      if (added.length > MAX_ADDED) throw invalid(`paling banyak ${MAX_ADDED} transaksi dimasukkan ke ${name} dari luar tanggalnya.`);
      if (!added.every(entryId) || new Set(added).size !== added.length) throw invalid(`transaksi yang dimasukkan ke ${name} tidak valid.`);
    }
    const base = { id, name, from, to, excluded: [...excluded].sort() };
    return (added === undefined ? base : { ...base, added: [...(added as string[])].sort() }) satisfies MoneyEvent;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > EVENTS_LIMIT) throw invalid('melewati batas 64 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeEvents(events: readonly MoneyEvent[]): string | null {
  const checked = validateEvents([...events]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredEvents(raw: string | null): MoneyEvent[] {
  if (raw === null) return [];
  if (raw.length > EVENTS_LIMIT) throw new Error('Acara tersimpan melewati batas 64 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Acara tersimpan tidak dapat dibaca.'); }
  return validateEvents(value);
}

interface EventEntry {
  entry: Entry;
  currency: Currency;
  /** False when the entry was taken out of the event, or (outside the dates) not added to it. */
  included: boolean;
  /** MW-188b: a refund counts against the total. */
  refund: boolean;
  /** MW-188b: dated outside the event. */
  outside: boolean;
}

interface EventCurrencyTotal {
  currency: Currency;
  /** Expenses less refunds; below zero when more came back than went out. */
  total: number;
  /** Category totals, largest first, then by name; refunds are one negative line under their category. */
  categories: Array<{ name: string; total: number }>;
}

export interface EventSummary {
  /** Every expense and refund in the range up to today, and those added from outside it, newest first. */
  entries: EventEntry[];
  /** MW-188b: expenses and refunds within 60 days of the event, up to today, that could be added, newest first. */
  nearby: EventEntry[];
  /** One total per currency of the counted entries, the largest count first. */
  totals: EventCurrencyTotal[];
  /** How many entries count. */
  counted: number;
}

const isRefund = (entry: Entry) => entry.type === 'income' && entry.category.trim().toLocaleLowerCase('id-ID') === REFUND_CATEGORY.toLocaleLowerCase('id-ID');
const shiftDay = (date: string, days: number) => new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);

/**
 * The expenses of one event: every expense dated from `from` to `to` and not after `today`, in every wallet, less the
 * refunds in that range, plus whatever was added from outside it (MW-188b). Amounts are added per currency, never
 * converted. A total beyond the safe integer range throws.
 */
export function eventSummary(state: State, event: MoneyEvent, today: string, splits?: ReceiptSplits): EventSummary {
  const out = new Set(event.excluded);
  const added = new Set(event.added ?? []);
  const last = event.to < today ? event.to : today;
  const nearFrom = shiftDay(event.from, -NEARBY_DAYS);
  const nearTo = shiftDay(event.to, NEARBY_DAYS) < today ? shiftDay(event.to, NEARBY_DAYS) : today;
  const currencies = new Map(state.wallets.map(wallet => [wallet.id, wallet.currency]));
  const entries: EventEntry[] = [], nearby: EventEntry[] = [];
  const sums = new Map<Currency, { total: bigint; count: number; categories: Map<string, bigint> }>();
  for (const entry of state.entries) {
    const refund = isRefund(entry);
    if (entry.type !== 'expense' && !refund) continue;
    if (entry.date > today) continue;
    const currency = currencies.get(entry.walletId);
    if (!currency) continue;
    const outside = entry.date < event.from || entry.date > last;
    if (outside && !added.has(entry.id)) {
      if (entry.date >= nearFrom && entry.date <= nearTo) nearby.push({ entry, currency, included: false, refund, outside });
      continue;
    }
    const included = outside || !out.has(entry.id);
    entries.push({ entry, currency, included, refund, outside });
    if (!included) continue;
    const sum = sums.get(currency) ?? { total: 0n, count: 0, categories: new Map() };
    sum.count += 1;
    if (refund) {
      const name = entry.category.trim();
      sum.total -= BigInt(entry.amount);
      sum.categories.set(name, (sum.categories.get(name) ?? 0n) - BigInt(entry.amount));
    } else {
      sum.total += BigInt(entry.amount);
      // MW-253: a receipt split adds each line under its own category; the lines add up to the expense.
      for (const part of activeReceiptSplit(splits, entry) ?? [{ category: entry.category.trim() || 'Tanpa kategori', amount: entry.amount }]) {
        sum.categories.set(part.category, (sum.categories.get(part.category) ?? 0n) + BigInt(part.amount));
      }
    }
    sums.set(currency, sum);
  }
  const safe = (value: bigint) => {
    if (!Number.isSafeInteger(Number(value))) throw new Error('Total acara terlalu besar untuk dihitung dengan tepat.');
    return Number(value);
  };
  const totals = [...sums].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])).map(([currency, sum]) => ({
    currency, total: safe(sum.total),
    categories: [...sum.categories].map(([name, total]) => ({ name, total: safe(total) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
  }));
  const newest = (a: EventEntry, b: EventEntry) => b.entry.date.localeCompare(a.entry.date) || a.entry.id.localeCompare(b.entry.id);
  entries.sort(newest);
  nearby.sort(newest);
  return { entries, nearby, totals, counted: entries.filter(item => item.included).length };
}

export interface EventInput {
  name: string;
  from: string;
  to: string;
}

export function eventInput(event: MoneyEvent | undefined, today: string): EventInput {
  return event ? { name: event.name, from: event.from, to: event.to } : { name: '', from: today, to: today };
}

/** Adds an event (`editing` undefined) or changes the name and dates of event `editing`. Throws with a message for the form. */
export function applyEventInput(events: readonly MoneyEvent[], editing: string | undefined, input: EventInput, newId: () => string): MoneyEvent[] {
  const name = cleanName(input.name);
  if (!name) throw new Error(`Isi nama acara, paling banyak ${MAX_NAME} huruf.`);
  if (!isValidDate(input.from)) throw new Error('Isi tanggal mulai acara.');
  if (!isValidDate(input.to)) throw new Error('Isi tanggal selesai acara.');
  if (input.to < input.from) throw new Error('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  if (eventDays(input) > MAX_DAYS) throw new Error(`Acara paling lama ${MAX_DAYS} hari.`);
  if (editing === undefined) {
    if (events.length >= MAX_EVENTS) throw new Error(`Paling banyak ${MAX_EVENTS} acara. Hapus acara lama dulu.`);
    return validateEvents([...events, { id: newId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'acara', name, from: input.from, to: input.to, excluded: [] }]);
  }
  if (!events.some(event => event.id === editing)) throw new Error('Acara ini sudah tidak ada. Muat ulang halaman.');
  return validateEvents(events.map(event => event.id === editing ? { ...event, name, from: input.from, to: input.to } : event));
}

/**
 * Takes one entry out of the event, or puts it back. With `outside` (MW-188b) the entry is dated outside the event
 * and is added to it, or taken off the added list.
 */
export function toggleEventEntry(events: readonly MoneyEvent[], eventId: string, entryId: string, include: boolean, outside = false): MoneyEvent[] {
  const event = events.find(item => item.id === eventId);
  if (!event) throw new Error('Acara ini sudah tidak ada. Muat ulang halaman.');
  if (outside) {
    const current = event.added ?? [];
    const added = include ? (current.includes(entryId) ? current : [...current, entryId]) : current.filter(id => id !== entryId);
    const { added: _old, ...rest } = event;
    return validateEvents(events.map(item => item.id === eventId ? (added.length ? { ...rest, added } : rest) : item));
  }
  const excluded = include ? event.excluded.filter(id => id !== entryId)
    : event.excluded.includes(entryId) ? event.excluded : [...event.excluded, entryId];
  return validateEvents(events.map(item => item.id === eventId ? { ...item, excluded } : item));
}

export function removeEvent(events: readonly MoneyEvent[], eventId: string): MoneyEvent[] {
  return events.filter(event => event.id !== eventId);
}
