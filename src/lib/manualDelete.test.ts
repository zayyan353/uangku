import { describe, it, expect } from 'vitest';
import { applySourcedEntryEdit, deleteSourcedEntry, saveTransferEntry } from './sourceCommands';
import { validateSourceDocument, type SourceDocument } from './sourceModel';
import { executeTransferCommand } from './transferCommands';
import { serializeBackup, parseBackupText } from './storage';
import type { Entry, Wallet } from './finance';
import { LedgerPersistenceController, type PersistenceLocks, type PersistenceStorage } from './persistence';
import { STORAGE_KEY, validateBackup, type StoredRead } from './storage';

const at = '2026-11-18T10:00:00.000Z';
const decision = { reason: '', at };
const wallets: Wallet[] = [
  { id: 'a', name: 'Synthetic A', kind: 'cash', currency: 'IDR', openingBalance: 500_000 },
  { id: 'b', name: 'Synthetic B', kind: 'cash', currency: 'IDR', openingBalance: 0 },
];
const transfer: Entry = { id: 'transfer-1', date: '2026-11-01', type: 'transfer', walletId: 'a', amount: 100_000, category: '', note: 'Synthetic transfer', toWalletId: 'b', toAmount: 100_000 };
const expense: Entry = { id: 'expense-1', date: '2026-11-02', type: 'expense', walletId: 'a', amount: 25_000, category: 'Makan', note: 'Synthetic lunch' };
const adjustment: Entry = { id: 'adjust-1', date: '2026-11-03', type: 'adjustment', walletId: 'a', amount: -5_000, category: 'Penyesuaian', note: 'Cek saldo' };

/** A manual transfer is what first gives a document source metadata. */
function withMetadata(): SourceDocument {
  const empty: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: structuredClone(wallets), entries: [] } };
  const data = saveTransferEntry(empty, transfer, [], { sourceDate: transfer.date, destinationDate: transfer.date, reason: 'Pengguna mencatat atau mencocokkan transfer.', at });
  expect(data.metadata).toBeDefined();
  return data;
}

describe('MW-87 manual entries stay deletable once the document has source metadata', () => {
  it.each([['expense', expense], ['balance-check adjustment', adjustment]] as const)('deletes a manual %s and leaves no row behind', (_label, entry) => {
    const before = withMetadata();
    const added = applySourcedEntryEdit(before, entry, [], decision);
    expect(added.metadata!.creationOrigins).toContainEqual({ entryId: entry.id, origin: 'manual' });
    const snapshot = structuredClone(added);

    const removed = deleteSourcedEntry(added, entry.id, decision);

    expect(added).toEqual(snapshot);
    expect(removed.state.entries).toEqual(before.state.entries);
    expect(removed.metadata).toEqual(before.metadata);
    expect(() => validateSourceDocument(removed, { allowMovement: true })).not.toThrow();
    expect(parseBackupText(serializeBackup(removed))).toEqual(removed);
  });

  it('removes only the deleted entry rows when several manual entries exist', () => {
    const both = applySourcedEntryEdit(applySourcedEntryEdit(withMetadata(), expense, [], decision), adjustment, [], decision);
    const removed = deleteSourcedEntry(both, expense.id, decision);
    expect(removed.state.entries.map(entry => entry.id)).toEqual([transfer.id, adjustment.id]);
    expect(removed.metadata!.creationOrigins!.map(row => row.entryId)).not.toContain(expense.id);
    expect(removed.metadata!.creationOrigins).toContainEqual({ entryId: adjustment.id, origin: 'manual' });
    expect(removed.metadata!.transfers).toEqual(both.metadata!.transfers);
  });
});

describe('MW-126b: undoing a manual deletion restores the stored document exactly', () => {
  function tab(raw: string) {
    const kept = new Map([[STORAGE_KEY, raw]]);
    const storage: PersistenceStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); }, removeItem: key => { kept.delete(key); } };
    const locks: PersistenceLocks = { runExclusive: async (_name, task) => task() };
    const read = (): StoredRead => ({ data: validateBackup(JSON.parse(kept.get(STORAGE_KEY)!)), token: kept.get(STORAGE_KEY)!, persisted: true, blocked: false, error: null });
    return { stored: () => kept.get(STORAGE_KEY)!, controller: new LedgerPersistenceController(read(), { read, storage: () => storage, locks: () => locks }) };
  }

  it.each([['expense', expense], ['balance-check adjustment', adjustment], ['transfer', { ...transfer, id: 'transfer-2', note: 'Synthetic second transfer' }]] as const)('a deleted manual %s comes back with its metadata rows', async (_label, entry) => {
    const withEntry = entry.type === 'transfer'
      ? saveTransferEntry(withMetadata(), entry, [], { sourceDate: entry.date, destinationDate: entry.date, reason: 'Pengguna mencatat atau mencocokkan transfer.', at })
      : applySourcedEntryEdit(withMetadata(), entry, [], decision);
    const before = serializeBackup(withEntry);
    const { stored, controller } = tab(before);
    const shown = controller.getSnapshot().data as SourceDocument;
    const removed = entry.type === 'transfer'
      ? executeTransferCommand(shown, { kind: 'delete', entryId: entry.id, reason: 'Pengguna menghapus transfer.', at })
      : deleteSourcedEntry(shown, entry.id, decision);
    expect(await controller.setCandidate(removed)).toBe(true);
    const afterDelete = stored();
    expect(afterDelete).toBe(serializeBackup(removed));
    expect(parseBackupText(afterDelete).state.entries.map(item => item.id)).not.toContain(entry.id);

    expect(await controller.restorePrevious(shown, afterDelete)).toEqual({ status: 'saved' });

    expect(stored()).toBe(before);
    expect(parseBackupText(stored())).toEqual(withEntry);
    expect(() => validateSourceDocument(parseBackupText(stored()), { allowMovement: true })).not.toThrow();
  });
});
