import { describe, expect, it } from 'vitest';
import { manualMergeSkipLines, mergeManualEntries, planManualMerge } from './manualMerge';
import { parseRestoreFile, serializeFullBackup } from './fullBackup';
import { UNCATEGORIZED, type CategorySettings } from './categorySettings';
import { applySourcedEntryEdit, prepareSourcedImport, saveTransferEntry } from './sourceCommands';
import { executeTransferCommand } from './transferCommands';
import { archiveWallet } from './walletLifecycle';
import { serializeBackup, type StoredData } from './storage';
import { transferPostingDates, walletBalance, type Entry, type Wallet } from './finance';
import type { ImportPreview } from './importer';
import { SOURCE_POLICY } from './sourceModel';

const at = '2026-11-30T10:00:00.000Z';
const wallets: Wallet[] = [
  { id: 'a', name: 'Synthetic bank A', kind: 'bank', currency: 'TRY', openingBalance: 0 },
  { id: 'b', name: 'Synthetic bank B', kind: 'bank', currency: 'TRY', openingBalance: 0 },
];
const settings: CategorySettings = { version: 1, keywordPackVersion: 5, names: [UNCATEGORIZED], rules: [] };

function ledger(entries: Entry[] = [], walletList: Wallet[] = wallets): StoredData {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: structuredClone(walletList), entries } };
}
function typed(id: string, date: string, type: 'expense' | 'income' = 'expense', walletId = 'a', amount = 1_000): Entry {
  return { id, date, type, walletId, amount, category: UNCATEGORIZED, note: `Synthetic ${id}` };
}
/** Records saved the way the entry form saves them, so the manual creation origin is recorded. */
function typedIn(data: StoredData, entries: Entry[]): StoredData {
  return entries.reduce((next, entry) => applySourcedEntryEdit(next, entry, [], { reason: '', at }), data);
}
function statement(amounts: number[], opening: number): ImportPreview {
  let running = opening;
  const rows = amounts.map((amount, index) => ({
    id: `r${index}`, date: `2026-10-0${index + 1}`, amount, balance: running += amount, description: `Synthetic row ${index}`, reference: `REF${index}`,
    sourceKey: `ziraat:${index.toString(16).padStart(16, '0')}`, classification: 'unreviewed' as const, category: UNCATEGORIZED, selected: true, duplicate: false,
  }));
  return { currency: 'TRY', openingBalance: opening, closingBalance: running, rows, period: { start: rows[0].date, end: rows.at(-1)!.date }, warnings: [] };
}
function imported(data: StoredData): StoredData {
  const result = prepareSourcedImport(data, data.state.wallets[0], statement([10_000, -2_000], 10_000), {}, true, 'device-b', at);
  if (result.status !== 'ready') throw new Error('Unexpected import result');
  return result.data;
}
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
  return value;
}

describe('MW-134 manual merge from a backup file', () => {
  it('offers only the typed records the browser does not have and adds the chosen ones next to its own', () => {
    const shared = typed('shared', '2026-10-02');
    const browser = typedIn(ledger(), [shared, typed('here', '2026-10-03')]);
    const file = typedIn(ledger(), [shared, typed('there-1', '2026-10-04'), typed('there-2', '2026-10-06', 'income', 'b', 7_500)]);
    deepFreeze(browser); deepFreeze(file);
    const plan = planManualMerge(browser, file);
    expect(plan.candidates.map(entry => entry.id)).toEqual(['there-2', 'there-1']);
    expect(plan.skipped).toMatchObject({ present: 1, bank: 0, kind: 0 });
    const merged = mergeManualEntries(browser, file, ['there-1'], at);
    expect(merged.state.entries.map(entry => entry.id)).toEqual(['shared', 'here', 'there-1']);
    expect(merged.state.entries[2]).toEqual(file.state.entries[1]);
    const withMetadata = mergeManualEntries(typedIn(imported(ledger()), [shared]), file, ['there-1'], at);
    expect(withMetadata.metadata?.creationOrigins).toContainEqual({ entryId: 'there-1', origin: 'manual' });
    expect(walletBalance(merged.state, 'a', merged.metadata)).toBe(-3_000);
    // Inputs untouched (frozen), wallets and the browser's own record unchanged.
    expect(merged.state.wallets).toEqual(browser.state.wallets);
    expect(planManualMerge(merged, file).candidates.map(entry => entry.id)).toEqual(['there-2']);
  });

  it('never takes bank data, balance checks or entries of other kinds', () => {
    const file = typedIn(imported(ledger()), [typed('typed', '2026-10-05')]);
    file.state.entries.push({ id: 'check', date: '2026-10-07', type: 'adjustment', walletId: 'b', amount: 500, category: UNCATEGORIZED, note: 'Synthetic check' });
    file.state.entries.push({ ...typed('legacy-alias', '2026-10-08'), sourceKey: 'ziraat:00000000000000ff' });
    const plan = planManualMerge(ledger(), file);
    expect(plan.candidates.map(entry => entry.id)).toEqual(['typed']);
    expect(plan.skipped).toMatchObject({ bank: 3, kind: 1 });
    const merged = mergeManualEntries(ledger(), file, ['typed'], at);
    expect(merged.metadata?.facts ?? []).toEqual([]);
    expect(merged.metadata?.statements ?? []).toEqual([]);
    expect(() => mergeManualEntries(ledger(), file, [file.state.entries[0].id], at)).toThrow('tidak lagi bisa digabung');
    expect(() => mergeManualEntries(ledger(), file, [], at)).toThrow('Pilih setidaknya');
  });

  it('skips records whose wallet is missing, archived, cash or in another currency in the browser', () => {
    const usd: Wallet = { id: 'b', name: 'Synthetic USD', kind: 'bank', currency: 'USD', openingBalance: 0 };
    const cash: Wallet = { id: 'c', name: 'Synthetic cash', kind: 'cash', currency: 'TRY', openingBalance: 0 };
    const file = ledger([typed('x1', '2026-10-01', 'expense', 'a'), typed('x2', '2026-10-01', 'expense', 'b'), typed('x3', '2026-10-01', 'expense', 'c')], [...wallets, cash]);
    expect(planManualMerge(ledger([], [wallets[0]]), file).skipped.wallet).toBe(2);
    expect(planManualMerge(ledger([], [wallets[0], usd, cash]), file)).toMatchObject({ candidates: [{ id: 'x1' }], skipped: { wallet: 2 } });
    const archived = archiveWallet(ledger(), 'a', at);
    expect(planManualMerge(archived, ledger([typed('x1', '2026-10-01')])).skipped.wallet).toBe(1);
  });

  it('keeps both posting dates of a typed transfer and skips one with an unknown side', () => {
    const transfer: Entry = { id: 't1', date: '2026-10-10', type: 'transfer', walletId: 'a', amount: 4_000, toWalletId: 'b', toAmount: 4_000, fee: 100, category: '', note: 'Synthetic transfer' };
    const file = saveTransferEntry(ledger(), transfer, [], { sourceDate: '2026-10-10', destinationDate: '2026-10-12', reason: 'Synthetic', at });
    const merged = mergeManualEntries(ledger(), file, ['t1'], at);
    expect(transferPostingDates(merged.state.entries[0], merged.metadata)).toMatchObject({ source: '2026-10-10', destination: '2026-10-12' });
    expect(walletBalance(merged.state, 'a', merged.metadata)).toBe(-4_100);
    const unknown: StoredData = { ...file, metadata: { ...file.metadata!, transfers: [{ entryId: 't1', sourceDate: '2026-10-10', destinationDate: null }] } };
    expect(planManualMerge(ledger(), unknown)).toMatchObject({ candidates: [], skipped: { undated: 1 } });
  });

  it('does not bring back a transfer the browser deleted or split, nor anything from a sample file', () => {
    const transfer: Entry = { id: 't1', date: '2026-10-10', type: 'transfer', walletId: 'a', amount: 4_000, toWalletId: 'b', toAmount: 4_000, category: '', note: 'Synthetic transfer' };
    const file = saveTransferEntry(ledger(), transfer, [], { sourceDate: '2026-10-10', destinationDate: '2026-10-10', reason: 'Synthetic', at });
    // Only a transfer with bank data leaves a tombstone when deleted; a typed one leaves nothing to compare.
    expect(executeTransferCommand(file, { kind: 'delete', entryId: 't1', reason: 'Synthetic delete', at }).metadata?.deletedTransfers ?? []).toEqual([]);
    const deleted: StoredData = { ...ledger(), metadata: { policy: SOURCE_POLICY, facts: [], links: [], statements: [], deletedTransfers: [{ entry: transfer, reason: 'Synthetic delete', at }] } };
    expect(planManualMerge(deleted, file).skipped.removed).toBe(1);
    expect(planManualMerge(ledger(), { ...file, demo: true })).toMatchObject({ candidates: [], skipped: { demo: 1 } });
    expect(manualMergeSkipLines(planManualMerge(deleted, file).skipped)).toEqual(['1 sudah dihapus, dipisah, atau dipasangkan menjadi transfer di browser ini.']);
  });

  it('does not offer a typed record the browser already paired into a transfer', () => {
    const debit = typed('debit', '2026-10-03', 'expense', 'a', 2_000), credit = typed('credit', '2026-10-03', 'income', 'b', 2_000);
    const file = typedIn(ledger(), [debit, credit]);
    const browser = executeTransferCommand(file, { kind: 'pair', debitId: 'debit', creditId: 'credit', fee: 0, reason: 'Synthetic pair', at });
    expect(browser.state.entries.map(entry => entry.id)).toEqual(['debit']);
    expect(planManualMerge(browser, file)).toMatchObject({ candidates: [], skipped: { present: 1, removed: 1 } });
    expect(() => mergeManualEntries(browser, file, ['credit'], at)).toThrow('tidak lagi bisa digabung');
  });

  it('reads both file kinds and the merged ledger survives a backup round trip', () => {
    const file = typedIn(imported(ledger()), [typed('typed', '2026-10-05'), typed('typed-2', '2026-10-09', 'income', 'b')]);
    for (const text of [serializeBackup(file), serializeFullBackup(file, settings)]) {
      const parsed = parseRestoreFile(text).ledger;
      const merged = mergeManualEntries(typedIn(ledger(), [typed('mine', '2026-10-01')]), parsed, ['typed', 'typed-2'], at);
      expect(merged.state.entries.map(entry => entry.id)).toEqual(['mine', 'typed', 'typed-2']);
      expect(parseRestoreFile(serializeBackup(merged)).ledger).toEqual(merged);
    }
  });
});
