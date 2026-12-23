import { describe, expect, it } from 'vitest';
import { type Entry, type State } from './finance';
import { distanceMetres, frequentPlaces, parseStoredEntryPlaces, placeCategorySuggestion, placeFromPosition, placesOfEntries,
  serializeEntryPlaces, withEntryPlace, type EntryPlace } from './entryPlaces';

// Made-up points around a made-up square; 0.0005° of latitude is about 56 m.
const square = { lat: -7.25, lon: 112.75 };
function entry(id: string, date: string, category: string, note = 'Kopi Contoh', type: Entry['type'] = 'expense'): Entry {
  return { id, type, date, walletId: 'kas', amount: 2500000, category, note };
}
function at(entryId: string, north = 0, east = 0): EntryPlace {
  return { entryId, lat: Math.round((square.lat + north) * 1e6) / 1e6, lon: Math.round((square.lon + east) * 1e6) / 1e6, accuracy: 15 };
}
function state(entries: Entry[]): State {
  return { version: 1, entries, wallets: [{ id: 'kas', kind: 'cash', currency: 'IDR', name: 'Kas', openingBalance: 0 }] };
}

describe('transaction places (MW-348a, idea 113)', () => {
  it('keeps the browser point exactly, to 6 decimals, and round-trips through storage', () => {
    const place = placeFromPosition('a', { latitude: -7.2512345678, longitude: 112.7500001, accuracy: 14.6 });
    expect(place).toEqual({ entryId: 'a', lat: -7.251235, lon: 112.75, accuracy: 15 });
    expect(placeFromPosition('b', { latitude: Number.NaN, longitude: 1 })).toBeNull();
    expect(placeFromPosition('c', { latitude: 1, longitude: 2, accuracy: null })).toEqual({ entryId: 'c', lat: 1, lon: 2 });
    const raw = serializeEntryPlaces([place!]);
    expect(parseStoredEntryPlaces(raw)).toEqual([place]);
    expect(serializeEntryPlaces([])).toBeNull();
    expect(() => parseStoredEntryPlaces('{')).toThrow('Lokasi transaksi tersimpan tidak dapat dibaca.');
    expect(() => parseStoredEntryPlaces(JSON.stringify([{ ...place, extra: 1 }]))).toThrow('isi tidak dikenal');
  });

  it('replaces, removes and drops points of deleted transactions', () => {
    const rows = withEntryPlace([at('a'), at('b')], 'a', at('a', 0.001));
    expect(rows.map(row => row.entryId)).toEqual(['b', 'a']);
    expect(withEntryPlace(rows, 'b', null).map(row => row.entryId)).toEqual(['a']);
    expect(placesOfEntries(rows, new Set(['a']))).toEqual([at('a', 0.001)]);
  });

  it('measures distance on the globe', () => {
    expect(Math.round(distanceMetres(square, { lat: square.lat + 0.0005, lon: square.lon }))).toBe(56);
  });

  it('groups visits within 100 m into one place, most visited first, and leaves out places visited fewer than 3 times', () => {
    const entries = [entry('k1', '2026-12-01', 'Makan & minum'), entry('k2', '2026-12-03', 'Makan & minum'), entry('k3', '2026-12-05', 'Belanja'),
      entry('k4', '2026-12-07', 'Makan & minum', 'Kopi Contoh #F-000004'),
      entry('p1', '2026-12-02', 'Bahan makanan', 'Pasar Contoh'), entry('p2', '2026-12-09', 'Bahan makanan', 'Pasar Contoh'), entry('p3', '2026-12-10', 'Bahan makanan', 'Pasar Contoh'),
      entry('far', '2026-12-04', 'Makan & minum'), entry('move', '2026-12-06', 'Transfer', 'Kopi Contoh', 'transfer')];
    const rows = [at('k1'), at('k2', 0.0003), at('k3', 0, 0.0004), at('k4', -0.0002), at('p1', 0.01), at('p2', 0.0102), at('p3', 0.0098, 0.0002),
      at('far', 0.005), at('move'), at('deleted')];
    const places = frequentPlaces(state(entries), rows);
    expect(places.map(place => [place.name, place.visits, place.category, place.categoryVisits, place.lastDate])).toEqual([
      ['kopi contoh', 4, 'Makan & minum', 3, '2026-12-07'],
      ['pasar contoh', 3, 'Bahan makanan', 3, '2026-12-10'],
    ]);
    expect(places[0].entryIds).toEqual(['k1', 'k2', 'k3', 'k4']);
  });

  it('suggests the category used most at the nearest place, only with 3 matching visits', () => {
    const entries = ['1', '2', '3'].map(id => entry(id, `2026-12-0${id}`, 'Makan & minum'));
    const data = state(entries), rows = entries.map((row, index) => at(row.id, index * 0.0001));
    expect(placeCategorySuggestion(data, rows, { lat: square.lat + 0.0002, lon: square.lon }, ['Makan & minum'], 'expense')).toEqual({
      category: 'Makan & minum', matches: 3, visits: 3, name: 'kopi contoh', reason: '3 dari 3 transaksi di “kopi contoh” memakai Makan & minum.' });
    expect(placeCategorySuggestion(data, rows, { lat: square.lat + 0.01, lon: square.lon }, ['Makan & minum'], 'expense')).toBeNull();
    expect(placeCategorySuggestion(data, rows, square, ['Belanja'], 'expense')).toBeNull();
    expect(placeCategorySuggestion(data, rows, square, ['Makan & minum'], 'income')).toBeNull();
    const mixed = state([...entries.slice(0, 2), entry('3', '2026-12-03', 'Belanja')]);
    expect(placeCategorySuggestion(mixed, rows, square, ['Makan & minum', 'Belanja'], 'expense')).toBeNull();
  });
});
