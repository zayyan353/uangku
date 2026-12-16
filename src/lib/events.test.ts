import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import {
  applyEventInput, eventDays, eventSummary, parseStoredEvents, removeEvent, serializeEvents, toggleEventEntry, validateEvents, type MoneyEvent,
} from './events';

// Sample data only.
const entries = [
  { id: 'hotel', type: 'expense', date: '2026-10-10', walletId: 'bank', amount: 150_000_000, category: 'Penginapan', note: 'Hotel contoh' },
  { id: 'food', type: 'expense', date: '2026-10-12', walletId: 'cash', amount: 20_000_000, category: 'Makan', note: '' },
  { id: 'groceries', type: 'expense', date: '2026-10-11', walletId: 'bank', amount: 30_000_000, category: 'Belanja', note: '' },
  { id: 'snack', type: 'expense', date: '2026-10-13', walletId: 'bank', amount: 5_000_000, category: 'Makan', note: '' },
  { id: 'souvenir', type: 'expense', date: '2026-10-13', walletId: 'usd', amount: 2_500, category: '', note: '' },
  { id: 'salary', type: 'income', date: '2026-10-11', walletId: 'bank', amount: 900_000_000, category: 'Gaji', note: '' },
  { id: 'move', type: 'transfer', date: '2026-10-11', walletId: 'bank', toWalletId: 'cash', amount: 50_000_000, toAmount: 50_000_000, category: '', note: '' },
  { id: 'before', type: 'expense', date: '2026-10-09', walletId: 'bank', amount: 1_000_000, category: 'Makan', note: '' },
  { id: 'after', type: 'expense', date: '2026-10-15', walletId: 'bank', amount: 1_000_000, category: 'Makan', note: '' },
] as Entry[];
const state: State = { version: 1, entries, wallets: [
  { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
  { id: 'cash', name: 'Tunai', currency: 'IDR', kind: 'cash', openingBalance: 0 },
  { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
] } as State;
const trip: MoneyEvent = { id: 'trip', name: 'Trip contoh', from: '2026-10-10', to: '2026-10-14', excluded: ['groceries'] };

describe('MW-188a events codec', () => {
  it('round-trips a list, sorts the excluded ids and removes the key for an empty list', () => {
    const raw = serializeEvents([{ ...trip, excluded: ['z', 'a'] }]);
    expect(raw).toBe('[{"id":"trip","name":"Trip contoh","from":"2026-10-10","to":"2026-10-14","excluded":["a","z"]}]');
    expect(parseStoredEvents(raw)).toEqual([{ ...trip, excluded: ['a', 'z'] }]);
    expect(serializeEvents([])).toBeNull();
    expect(parseStoredEvents(null)).toEqual([]);
  });

  it('refuses damaged or unknown values instead of dropping them', () => {
    for (const bad of [
      {}, [{ ...trip, extra: 1 }], [{ ...trip, id: 'a b' }], [trip, trip], [{ ...trip, name: ' padded ' }],
      [{ ...trip, from: '2026-02-30' }], [{ ...trip, to: '2026-10-01' }], [{ ...trip, to: '2027-12-31' }],
      [{ ...trip, excluded: ['x', 'x'] }], [{ ...trip, excluded: [''] }], [{ ...trip, excluded: 'x' }],
    ]) expect(() => validateEvents(bad)).toThrow(/^Acara: /);
    expect(() => parseStoredEvents('{')).toThrow('Acara tersimpan tidak dapat dibaca.');
  });

  it('counts both ends of the range', () => {
    expect(eventDays(trip)).toBe(5);
    expect(eventDays({ from: '2026-10-10', to: '2026-10-10' })).toBe(1);
  });
});

describe('MW-188a event summary', () => {
  it('adds every expense in the range from every wallet, per currency and category, leaving out what was taken out', () => {
    const summary = eventSummary(state, trip, '2026-12-15');
    expect(summary.entries.map(item => [item.entry.id, item.included])).toEqual([
      ['snack', true], ['souvenir', true], ['food', true], ['groceries', false], ['hotel', true],
    ]);
    expect(summary.counted).toBe(4);
    expect(summary.totals).toEqual([
      { currency: 'IDR', total: 175_000_000, categories: [{ name: 'Penginapan', total: 150_000_000 }, { name: 'Makan', total: 25_000_000 }] },
      { currency: 'USD', total: 2_500, categories: [{ name: 'Tanpa kategori', total: 2_500 }] },
    ]);
  });

  it('stops at today while the event is still running', () => {
    const summary = eventSummary(state, trip, '2026-10-11');
    expect(summary.entries.map(item => item.entry.id)).toEqual(['groceries', 'hotel']);
    expect(summary.totals[0].total).toBe(150_000_000);
  });
});

describe('MW-188a event input', () => {
  const id = () => 'new-1';
  it('adds and changes an event, keeping what was taken out', () => {
    const added = applyEventInput([], undefined, { name: '  Trip   Bali ', from: '2026-10-10', to: '2026-10-14' }, id);
    expect(added).toEqual([{ id: 'new-1', name: 'Trip Bali', from: '2026-10-10', to: '2026-10-14', excluded: [] }]);
    const changed = applyEventInput([trip], 'trip', { name: 'Trip lain', from: '2026-10-09', to: '2026-10-14' }, id);
    expect(changed).toEqual([{ ...trip, name: 'Trip lain', from: '2026-10-09' }]);
  });

  it('explains a missing name, a wrong order of dates or a gone event', () => {
    expect(() => applyEventInput([], undefined, { name: ' ', from: '2026-10-10', to: '2026-10-14' }, id)).toThrow('Isi nama acara');
    expect(() => applyEventInput([], undefined, { name: 'Trip', from: '2026-10-10', to: '2026-10-09' }, id)).toThrow('Tanggal selesai tidak boleh sebelum tanggal mulai.');
    expect(() => applyEventInput([], undefined, { name: 'Trip', from: '', to: '2026-10-09' }, id)).toThrow('Isi tanggal mulai acara.');
    expect(() => applyEventInput([], 'gone', { name: 'Trip', from: '2026-10-10', to: '2026-10-14' }, id)).toThrow('sudah tidak ada');
  });

  it('takes an expense out and puts it back, and removes an event', () => {
    const out = toggleEventEntry([trip], 'trip', 'hotel', false);
    expect(out[0].excluded).toEqual(['groceries', 'hotel']);
    expect(toggleEventEntry(out, 'trip', 'groceries', true)[0].excluded).toEqual(['hotel']);
    expect(toggleEventEntry([trip], 'trip', 'groceries', false)[0].excluded).toEqual(['groceries']);
    expect(removeEvent([trip], 'trip')).toEqual([]);
  });
});
