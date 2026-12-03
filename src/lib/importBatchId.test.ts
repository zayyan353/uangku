import { describe, expect, it } from 'vitest';
import { IMPORT_BATCH_ID_LENGTH, makeImportBatchId, usedImportBatchIds } from './importBatchId';
import { prepareSourcedImport } from './sourceCommands';
import { decodeSourceWire, serializeSourceWire } from './sourceCodec';
import { parseBackupText, serializeBackup, type StoredData } from './storage';
import { UNCATEGORIZED } from './categorySettings';
import type { Wallet } from './finance';
import type { ImportPreview, ImportRow } from './importer';

/** MW-109a: new imports get a short batch id; stored ids keep their form. Synthetic data only. */
const at = '2026-12-03T10:00:00.000Z';
const bank: Wallet = { id: 'bank', name: 'Synthetic bank', kind: 'bank', currency: 'TRY', openingBalance: 0 };
const empty = (): StoredData => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [structuredClone(bank)], entries: [] } });
const oldUuid = '0f8fad5b-d9cb-469f-a165-70867728950e';

function statement(count: number, start = 0, opening = 0): ImportPreview {
  let running = opening;
  const rows: ImportRow[] = Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(2022, 0, 1 + start + i)).toISOString().slice(0, 10);
    const amount = -(100 + i);
    return { id: `row-${start + i}`, date, amount, balance: running += amount, description: `Synthetic row ${start + i}`, reference: `REF-${start + i}`,
      sourceKey: `ziraat:${(start + i + 1).toString(16).padStart(16, '0')}`, classification: 'expense', category: UNCATEGORIZED, selected: true, duplicate: false };
  });
  return { currency: 'TRY', openingBalance: opening, closingBalance: running, rows, period: { start: rows[0].date, end: rows.at(-1)!.date }, warnings: [], sourceOrder: 'oldest' };
}

function importInto(data: StoredData, preview: ImportPreview, batch: string): StoredData {
  const result = prepareSourcedImport(data, bank, preview, {}, true, batch, at);
  if (result.status !== 'ready') throw new Error(`import not ready: ${result.status}`);
  return result.data;
}

/** Deterministic bytes for tests: each call returns the next queued buffer. */
const queued = (...ids: string[]) => {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const buffers = ids.map(id => Uint8Array.from([...id].map(ch => alphabet.indexOf(ch))));
  return (count: number) => { const next = buffers.shift(); if (!next) throw new Error('no bytes left'); const out = new Uint8Array(count).fill(255); out.set(next); return out; };
};

describe('MW-109a short import batch ids', () => {
  it('makes 12 lowercase base-36 characters, different each time', () => {
    const ids = Array.from({ length: 200 }, () => makeImportBatchId(empty()));
    for (const id of ids) expect(id).toMatch(new RegExp(`^[0-9a-z]{${IMPORT_BATCH_ID_LENGTH}}$`));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('skips bytes 252 and above so every character stays equally likely', () => {
    const bytes = (count: number) => { const out = new Uint8Array(count); out.fill(253); out.set([252, 255, 36, 71, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); return out; };
    expect(makeImportBatchId(empty(), bytes)).toBe('0z0123456789');
  });

  it('never reuses a batch id the stored document already has', () => {
    const data = importInto(empty(), statement(2), 'aaaaaaaaaaaa');
    expect([...usedImportBatchIds(data)]).toEqual(['aaaaaaaaaaaa']);
    expect(makeImportBatchId(data, queued('aaaaaaaaaaaa', 'bbbbbbbbbbbb'))).toBe('bbbbbbbbbbbb');
    expect(() => makeImportBatchId(data, queued(...Array(16).fill('aaaaaaaaaaaa')))).toThrow('ID impor baru tidak bisa dibuat');
  });

  it('collects old UUID batches from statements, facts, baselines and entries too', () => {
    const data = importInto(empty(), statement(2), oldUuid);
    expect(data.metadata!.statements.map(s => s.id)).toEqual([`stmt:${oldUuid}`]);
    expect(usedImportBatchIds(data).has(oldUuid)).toBe(true);
    const withoutEntries: StoredData = { ...data, state: { ...data.state, entries: [] } };
    expect(usedImportBatchIds(withoutEntries).has(oldUuid)).toBe(true);
  });

  it('a short-id import next to an old UUID import keeps the old ids and reads back in both formats', () => {
    const old = importInto(empty(), statement(3), oldUuid);
    const oldIds = { entries: old.state.entries.map(e => e.id), facts: old.metadata!.facts.map(f => f.id) };
    const batch = makeImportBatchId(old);
    const both = importInto(old, statement(3, 3, old.metadata!.statements[0].closingBalance), batch);
    expect(both.state.entries.filter(e => e.importBatch === oldUuid).map(e => e.id)).toEqual(oldIds.entries);
    expect(both.metadata!.facts.filter(f => f.id.includes(oldUuid)).map(f => f.id)).toEqual(oldIds.facts);
    expect(both.state.entries.filter(e => e.importBatch === batch)).toHaveLength(3);
    expect(both.metadata!.statements.map(s => s.id)).toEqual([`stmt:${oldUuid}`, `stmt:${batch}`]);
    expect(parseBackupText(serializeBackup(both))).toEqual(both);
    expect(decodeSourceWire(JSON.parse(serializeSourceWire(both)))).toEqual(both);
  });

  it('stores a 1.000-row import in far fewer characters than with a UUID batch', () => {
    const preview = statement(1_000);
    const withUuid = serializeSourceWire(importInto(empty(), preview, oldUuid)).length;
    const withShort = serializeSourceWire(importInto(empty(), preview, makeImportBatchId(empty()))).length;
    // The batch id appears in each fact id and each entry id: 24 characters saved twice per row.
    expect(withUuid - withShort).toBeGreaterThanOrEqual(1_000 * 24 * 2);
  });
});
