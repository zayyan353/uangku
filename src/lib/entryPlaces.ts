import { type Entry, type State } from './finance';
import { merchantKey } from './merchantKey';

/**
 * MW-348a (idea 113): where a transaction was recorded, kept only when the owner presses the location button while
 * recording it and the browser grants the location. The owner chose to keep the exact position (“Persis”), so the
 * point is stored as the browser gave it, rounded to 6 decimals (about 0.1 m), together with the accuracy the browser
 * reported.
 *
 * From these points Uangku lists the places the owner records most often and, at a place with enough history, the
 * category used there most. Positions never leave the browser except in the owner's own “Cadangkan semuanya” file.
 *
 * Example: three coffees recorded within 60 m of each other form one place “kopi contoh”, 3 visits, mostly
 * Makan & minum.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya”. Nothing in the ledger changes.
 */
export interface EntryPlace {
  entryId: string;
  /** Latitude in degrees, at most 6 decimals. */
  lat: number;
  /** Longitude in degrees, at most 6 decimals. */
  lon: number;
  /** Accuracy the browser reported, in whole metres. */
  accuracy?: number;
}

export const ENTRY_PLACES_KEY = 'uangku:entry-places:v1';
export const ENTRY_PLACES_LIMIT = 512 * 1024;
const MAX_ROWS = 5000;
const MAX_ACCURACY = 100_000;
/** Points this close together, in metres, count as one place. */
const PLACE_RADIUS_M = 100;
/** Visits a place needs before it is listed, and before its category is suggested. */
const PLACE_MIN_VISITS = 3;
const FIELDS = ['entryId', 'lat', 'lon', 'accuracy'] as const;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Lokasi transaksi: ${detail}`);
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

const sixDecimals = (value: number) => Math.round(value * 1e6) / 1e6;
const degree = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max && sixDecimals(value) === value;

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateEntryPlaces(value: unknown): EntryPlace[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ROWS) throw invalid(`paling banyak ${MAX_ROWS} lokasi.`);
  const ids = new Set<string>();
  const result = value.map((item: unknown) => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { entryId, lat, lon, accuracy } = record;
    if (typeof entryId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(entryId) || ids.has(entryId)) throw invalid('transaksi tidak valid.');
    ids.add(entryId);
    if (!degree(lat, 90) || !degree(lon, 180)) throw invalid('titik lokasi tidak valid.');
    const row: EntryPlace = { entryId, lat, lon };
    if (Object.hasOwn(record, 'accuracy')) {
      if (typeof accuracy !== 'number' || !Number.isSafeInteger(accuracy) || accuracy < 0 || accuracy > MAX_ACCURACY) throw invalid('akurasi tidak valid.');
      row.accuracy = accuracy;
    }
    return row;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > ENTRY_PLACES_LIMIT) throw invalid('melewati batas 512 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeEntryPlaces(rows: readonly EntryPlace[]): string | null {
  const checked = validateEntryPlaces([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredEntryPlaces(raw: string | null): EntryPlace[] {
  if (raw === null) return [];
  if (raw.length > ENTRY_PLACES_LIMIT) throw new Error('Lokasi transaksi tersimpan melewati batas 512 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Lokasi transaksi tersimpan tidak dapat dibaca.'); }
  return validateEntryPlaces(value);
}

/** The place row for a browser position, or null when the browser gave no usable point. */
export function placeFromPosition(entryId: string, coords: { latitude: number; longitude: number; accuracy?: number | null }): EntryPlace | null {
  const lat = sixDecimals(coords.latitude), lon = sixDecimals(coords.longitude);
  if (!degree(lat, 90) || !degree(lon, 180)) return null;
  const accuracy = typeof coords.accuracy === 'number' && Number.isFinite(coords.accuracy) && coords.accuracy >= 0
    ? Math.min(MAX_ACCURACY, Math.round(coords.accuracy)) : undefined;
  return { entryId, lat, lon, ...(accuracy === undefined ? {} : { accuracy }) };
}

/** The list with `entryId`'s point replaced by `place`, or removed when `place` is null. */
export function withEntryPlace(rows: readonly EntryPlace[], entryId: string, place: EntryPlace | null): EntryPlace[] {
  const rest = rows.filter(row => row.entryId !== entryId);
  return place ? [...rest, { ...place, entryId }] : rest;
}

/** Only the points of transactions that still exist, as the backup keeps them. */
export function placesOfEntries(rows: readonly EntryPlace[], entryIds: ReadonlySet<string>): EntryPlace[] {
  return rows.filter(row => entryIds.has(row.entryId));
}

/** Great-circle distance in metres. */
export function distanceMetres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface FrequentPlace {
  /** Centre of the visits, rounded to 6 decimals. */
  lat: number;
  lon: number;
  visits: number;
  /** The merchant name written most often there, or '' when the notes name none. */
  name: string;
  /** The category used most there, and how many visits used it. */
  category: string;
  categoryVisits: number;
  /** The most recent visit, YYYY-MM-DD. */
  lastDate: string;
  entryIds: string[];
}

const LISTED = new Set<Entry['type']>(['expense', 'income']);

function mostCommon(values: readonly string[]): [string, number] {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: [string, number] = ['', 0];
  for (const [value, count] of counts) if (count > best[1] || (count === best[1] && value < best[0])) best = [value, count];
  return best;
}

/**
 * The places with at least `minVisits` recorded expenses or incomes, most visited first. Points within
 * PLACE_RADIUS_M of a place's first point join it, taken oldest first, so the same visits always give the same places.
 */
export function frequentPlaces(state: State, rows: readonly EntryPlace[], minVisits = PLACE_MIN_VISITS): FrequentPlace[] {
  const entries = new Map(state.entries.filter(entry => LISTED.has(entry.type)).map(entry => [entry.id, entry]));
  const points = rows.flatMap(row => { const entry = entries.get(row.entryId); return entry ? [{ row, entry }] : []; })
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.entry.id.localeCompare(b.entry.id));
  const groups: { anchor: EntryPlace; members: typeof points }[] = [];
  for (const point of points) {
    const group = groups.find(candidate => distanceMetres(candidate.anchor, point.row) <= PLACE_RADIUS_M);
    if (group) group.members.push(point); else groups.push({ anchor: point.row, members: [point] });
  }
  return groups.filter(group => group.members.length >= minVisits).map(({ members }) => {
    const [category, categoryVisits] = mostCommon(members.map(member => member.entry.category));
    return {
      lat: sixDecimals(members.reduce((sum, member) => sum + member.row.lat, 0) / members.length),
      lon: sixDecimals(members.reduce((sum, member) => sum + member.row.lon, 0) / members.length),
      visits: members.length,
      name: mostCommon(members.map(member => merchantKey(member.entry.note ?? '')))[0],
      category, categoryVisits,
      lastDate: members[members.length - 1].entry.date,
      entryIds: members.map(member => member.entry.id),
    };
  }).sort((a, b) => b.visits - a.visits || b.lastDate.localeCompare(a.lastDate));
}

export interface PlaceCategorySuggestion { category: string; matches: number; visits: number; name: string; reason: string }

/**
 * The category to suggest for a new transaction recorded at `point`: the category used most at the nearest listed
 * place within PLACE_RADIUS_M, when at least PLACE_MIN_VISITS visits there used it and it is still a category.
 */
export function placeCategorySuggestion(state: State, rows: readonly EntryPlace[], point: { lat: number; lon: number },
  categories: readonly string[], type: 'expense' | 'income'): PlaceCategorySuggestion | null {
  const typed = { ...state, entries: state.entries.filter(entry => entry.type === type) };
  const near = frequentPlaces(typed, rows).map(place => ({ place, distance: distanceMetres(place, point) }))
    .filter(candidate => candidate.distance <= PLACE_RADIUS_M).sort((a, b) => a.distance - b.distance)[0]?.place;
  if (!near || near.categoryVisits < PLACE_MIN_VISITS || !categories.includes(near.category)) return null;
  const where = near.name ? `“${near.name}”` : 'tempat ini';
  return { category: near.category, matches: near.categoryVisits, visits: near.visits, name: near.name,
    reason: `${near.categoryVisits} dari ${near.visits} transaksi di ${where} memakai ${near.category}.` };
}
