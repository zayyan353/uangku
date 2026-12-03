/**
 * MW-134: takes hand-typed records from a backup file into the browser's ledger without replacing anything.
 * Only income, expense and transfer entries the user typed, whose id the browser does not have, are offered.
 * Bank data, statements, decisions, wallets and every other part of the file are never taken.
 */
import { transferPostingDates, validateEntry, type Entry } from './finance';
import { applySourcedEntryEdit, saveTransferEntry } from './sourceCommands';
import { isWalletArchived } from './walletLifecycle';
import type { SourceDocument } from './sourceModel';

/** Why a file entry is not offered, in the order the reasons are checked. */
export type ManualMergeSkip = 'demo' | 'present' | 'removed' | 'bank' | 'kind' | 'wallet' | 'undated' | 'invalid';

export interface ManualMergePlan {
  /** File entries that can be added as they are, newest first. */
  candidates: Entry[];
  skipped: Record<ManualMergeSkip, number>;
}

const MERGE_REASON = 'Digabung dari file cadangan (catatan manual).';
const OFFERED_TYPES = new Set<Entry['type']>(['income', 'expense', 'transfer']);

function emptySkips(): Record<ManualMergeSkip, number> {
  return { demo: 0, present: 0, removed: 0, bank: 0, kind: 0, wallet: 0, undated: 0, invalid: 0 };
}

/**
 * Ids the browser once had and took out on purpose, where a trace is kept: a deleted bank-backed transfer, the
 * sides of a split one, or two records paired into one transfer (active or deleted). Adding such an id again would
 * count the money twice. A deleted typed record leaves no trace, so the list can offer it again.
 */
function removedIds(browser: SourceDocument): Set<string> {
  const ids = new Set<string>(), m = browser.metadata;
  const addPair = (pairing?: { sourceEntryId: string; destinationEntryId: string }) => { if (pairing) { ids.add(pairing.sourceEntryId); ids.add(pairing.destinationEntryId); } };
  for (const row of m?.deletedTransfers ?? []) { ids.add(row.entry.id); addPair(row.context?.pairing); addPair(row.link?.pairing); }
  for (const row of m?.unpairings ?? []) { ids.add(row.id); ids.add(row.sourceEntryId); ids.add(row.destinationEntryId); addPair(row.pairing); }
  for (const row of m?.transfers ?? []) addPair(row.pairing);
  for (const row of m?.links ?? []) addPair(row.pairing);
  return ids;
}

/** Whether the file ties the entry to bank data in any way: keys on the entry, a link, a bank origin or a paired bank side. */
function fromBank(file: SourceDocument, entry: Entry, linked: ReadonlySet<string>, bankOrigin: ReadonlySet<string>): boolean {
  if (entry.sourceKey || entry.toSourceKey || entry.importBatch || linked.has(entry.id) || bankOrigin.has(entry.id)) return true;
  const pairing = file.metadata?.transfers?.find(row => row.entryId === entry.id)?.pairing;
  return pairing?.sourceOrigin === 'bank' || pairing?.destinationOrigin === 'bank';
}

/** The browser wallet must exist, be active, not be cash, and hold the same currency as the file's wallet of that id. */
function walletUsable(browser: SourceDocument, file: SourceDocument, id: string | undefined): boolean {
  if (!id) return false;
  const mine = browser.state.wallets.find(wallet => wallet.id === id), theirs = file.state.wallets.find(wallet => wallet.id === id);
  return !!mine && !!theirs && mine.kind !== 'cash' && mine.currency === theirs.currency && !isWalletArchived(browser, id);
}

/** Reads both sides only. Pass the browser's own (non-sample, readable) ledger. */
export function planManualMerge(browser: SourceDocument, file: SourceDocument): ManualMergePlan {
  const skipped = emptySkips(), candidates: Entry[] = [];
  if (file.demo) { skipped.demo = file.state.entries.length; return { candidates, skipped }; }
  const present = new Set(browser.state.entries.map(entry => entry.id)), removed = removedIds(browser);
  const linked = new Set(file.metadata?.links.map(link => link.entryId) ?? []);
  const bankOrigin = new Set(file.metadata?.creationOrigins?.filter(row => row.origin === 'bank').map(row => row.entryId) ?? []);
  for (const entry of file.state.entries) {
    let reason: ManualMergeSkip | null = null;
    if (present.has(entry.id)) reason = 'present';
    else if (removed.has(entry.id)) reason = 'removed';
    else if (fromBank(file, entry, linked, bankOrigin)) reason = 'bank';
    else if (!OFFERED_TYPES.has(entry.type)) reason = 'kind';
    else if (!walletUsable(browser, file, entry.walletId) || entry.type === 'transfer' && !walletUsable(browser, file, entry.toWalletId)) reason = 'wallet';
    else if (entry.type === 'transfer') {
      const dates = transferPostingDates(entry, file.metadata);
      if (dates.source === null || dates.destination === null) reason = 'undated';
    }
    if (!reason && validateEntry(browser.state, entry)) reason = 'invalid';
    if (reason) skipped[reason] += 1; else candidates.push(entry);
  }
  candidates.sort((a, b) => b.date.localeCompare(a.date));
  return { candidates, skipped };
}

/**
 * Adds the chosen candidates through the same commands as the entry form, so each is validated and recorded
 * as a manual creation. All or nothing: one refused entry throws and nothing is returned to save.
 */
export function mergeManualEntries(browser: SourceDocument, file: SourceDocument, ids: readonly string[], at: string): SourceDocument {
  if (!ids.length) throw new Error('Pilih setidaknya satu catatan untuk digabung.');
  const offered = new Map(planManualMerge(browser, file).candidates.map(entry => [entry.id, entry]));
  let next = browser;
  for (const id of new Set(ids)) {
    const entry = offered.get(id);
    if (!entry) throw new Error('Catatan yang dipilih tidak lagi bisa digabung. Pilih file itu lagi.');
    const copy = structuredClone(entry);
    if (copy.type === 'transfer') {
      const dates = transferPostingDates(entry, file.metadata);
      next = saveTransferEntry(next, copy, [], { sourceDate: dates.source, destinationDate: dates.destination, reason: MERGE_REASON, at });
    } else next = applySourcedEntryEdit(next, copy, [], { reason: '', at });
  }
  return next;
}

/** One sentence per reason that applies, for the line under the list. */
export function manualMergeSkipLines(skipped: Record<ManualMergeSkip, number>): string[] {
  const copy: Record<ManualMergeSkip, (count: number) => string> = {
    demo: () => 'File ini berisi data contoh, jadi tidak ada yang bisa digabung.',
    present: count => `${count} sudah ada di browser ini.`,
    removed: count => `${count} sudah dihapus, dipisah, atau dipasangkan menjadi transfer di browser ini.`,
    bank: count => `${count} berasal dari data bank; data bank tidak digabung.`,
    kind: count => `${count} bukan pemasukan, pengeluaran, atau transfer (misalnya cek saldo).`,
    wallet: count => `${count} memakai dompet yang tidak ada, diarsipkan, atau bermata uang lain di browser ini.`,
    undated: count => `${count} transfer tanggalnya belum diketahui.`,
    invalid: count => `${count} tidak lolos pemeriksaan catatan di browser ini.`,
  };
  return (Object.keys(copy) as ManualMergeSkip[]).filter(reason => skipped[reason] > 0).map(reason => copy[reason](skipped[reason]));
}
