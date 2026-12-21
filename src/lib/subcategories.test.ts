import { describe, expect, it } from 'vitest';
import { type SourceDocument } from './sourceModel';
import { decodeSourceWire, encodeSourceWire, MULTICURRENCY_SOURCE_CODEC, SUBCATEGORY_SOURCE_CODEC } from './sourceCodec';
import { parseBackupText, prepareBackup, serializeBackup, validateBackup } from './storage';
import { subcategoriesOf, subcategoryPart, subcategoryProblem, validateEntry, type Entry } from './finance';
import { applySourcedBulkCategory } from './sourceCommands';

function ordinary(subcategory?: string): SourceDocument {
  const entry: Entry = { id: 'row', date: '2026-10-30', type: 'expense', walletId: 'a', amount: 100, category: 'Makan', note: 'Synthetic note' };
  if (subcategory !== undefined) entry.subcategory = subcategory;
  return { app: 'uangku', version: 1, demo: false, state: { version: 1,
    wallets: [{ id: 'a', name: 'Synthetic bank', currency: 'IDR', kind: 'bank', openingBalance: 10000 }],
    entries: [entry] } };
}
function sourced(subcategory?: string): SourceDocument {
  const data = ordinary(subcategory);
  data.state.entries[0].sourceKey = 'generic:0000000000000001';
  data.metadata = { policy: 'unverified-unless-linked',
    facts: [{ id: 'fact', walletId: 'a', currency: 'IDR', postedOn: '2026-10-30', signedAmount: -100,
      balanceAfter: 9900, description: 'Original synthetic source', reference: '000000000000000000001',
      fingerprintVersion: 'generic-v1', fingerprint: 'generic:0000000000000001' }],
    links: [{ entryId: 'row', source: 'fact' }],
    statements: [{ id: 'statement', walletId: 'a', currency: 'IDR', periodStart: '2026-10-30', periodEnd: '2026-10-30', openingBalance: 10000, closingBalance: 9900, rowIds: ['fact'] }],
    annotations: [{ sourceId: 'fact', category: 'Makan', note: 'Synthetic note', confirmedType: 'expense',
      ...(subcategory !== undefined ? { subcategory } : {}) }],
  };
  return data;
}
const olderCodecs = ['table-tuples-v1','table-tuples-v2','table-tuples-v3','table-tuples-v4','table-tuples-v5', MULTICURRENCY_SOURCE_CODEC];

describe('entry sub-categories', () => {
  it('accepts a trimmed sub-category on expense, income and unreviewed rows only', () => {
    const { state } = ordinary(), entry = ordinary('Kopi').state.entries[0], empty = { ...state, entries: [] };
    expect(validateEntry(empty, entry)).toBeNull();
    expect(validateEntry(empty, { ...entry, type: 'income' })).toBeNull();
    expect(validateEntry(empty, { ...entry, type: 'movement', amount: -100 })).toMatch(/Sub-kategori/);
    for (const bad of ['', ' Kopi', 'x'.repeat(81), 7]) expect(subcategoryProblem(bad)).toMatch(/Sub-kategori/);
    expect(subcategoryPart('expense', 'Kopi')).toEqual({ subcategory: 'Kopi' });
    expect(subcategoryPart('movement', 'Kopi')).toEqual({});
    expect(subcategoryPart('expense', undefined)).toEqual({});
  });

  it('keeps a ledger without sub-categories in its old format', () => {
    const data = ordinary();
    expect(serializeBackup(data)).toBe(JSON.stringify(data));
    expect(JSON.stringify(serializeBackup(sourced()))).not.toContain(SUBCATEGORY_SOURCE_CODEC);
  });

  it('stores a plain ledger with a sub-category in v7 and restores it exactly', () => {
    const data = ordinary('Kopi'), before = structuredClone(data);
    const prepared = prepareBackup(data);
    expect(JSON.parse(prepared.raw).codec).toBe(SUBCATEGORY_SOURCE_CODEC);
    expect(parseBackupText(prepared.raw).state).toEqual(data.state);
    expect(data).toEqual(before);
    expect(() => validateBackup(data)).toThrow(/table-tuples-v7/);
  });

  it('roundtrips sub-categories on bank evidence annotations', () => {
    const data = sourced('Kopi'), wire = encodeSourceWire(data);
    expect(wire.codec).toBe(SUBCATEGORY_SOURCE_CODEC);
    expect(decodeSourceWire(wire)).toEqual(data);
    expect(parseBackupText(serializeBackup(data))).toEqual(data);
  });

  it.each(olderCodecs)('rejects sub-categories mislabeled as %s', codec => {
    const wire = encodeSourceWire(sourced('Kopi'));
    expect(() => decodeSourceWire({ ...wire, codec })).toThrow();
  });

  it('rejects a sub-category on a movement annotation', () => {
    const data = sourced('Kopi');
    data.state.entries[0] = { ...data.state.entries[0], type: 'movement', amount: -100 };
    delete data.state.entries[0].subcategory;
    data.metadata!.annotations![0].confirmedType = 'movement';
    expect(() => prepareBackup(data)).toThrow(/Sub-kategori/);
  });

  it('clears the sub-category when a bulk edit moves rows to another category', () => {
    const next = applySourcedBulkCategory(sourced('Kopi'), ['row'], 'Transport');
    expect(next.state.entries[0]).not.toHaveProperty('subcategory');
    expect(next.metadata!.annotations![0]).not.toHaveProperty('subcategory');
    expect(next.state.entries[0].category).toBe('Transport');
  });

  it('lists the sub-categories used under one category, once each and in order', () => {
    const base = ordinary('Siang').state.entries[0];
    const entries: Entry[] = [base, { ...base, id: 'b', subcategory: 'Kopi' }, { ...base, id: 'c', subcategory: 'Kopi' },
      { ...base, id: 'd', category: 'Belanja', subcategory: 'Buku' }, { ...base, id: 'e', subcategory: undefined }];
    expect(subcategoriesOf(entries, 'Makan')).toEqual(['Kopi', 'Siang']);
    expect(subcategoriesOf(entries, 'Transport')).toEqual([]);
  });
});
