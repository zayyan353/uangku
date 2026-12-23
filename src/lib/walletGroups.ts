/**
 * MW-327a (idea 110): wallets put into groups, such as Indonesia, Turki and Tabungan, so the Dompet page shows a
 * subtotal per group. A group is only a label: no balance, transaction or report changes.
 *
 * Kept under its own key beside the ledger, keyed by wallet id, so the wallet itself is not changed (the same
 * choice as the receipt splits, owner decision of 21 December 2026, “Disimpan terpisah”), and written into
 * “Cadangkan semuanya” (owner decision of 15 December 2026). The key does not exist until a wallet has a group
 * and is removed with the last one. A group for a wallet that is gone is kept, so it applies again if the
 * wallet comes back from a backup.
 */
import type { Wallet } from './finance';

export interface WalletGroup {
  walletId: string;
  /** The group's name as typed, trimmed. Wallets with the same name, ignoring case, are in one group. */
  group: string;
}

export const WALLET_GROUPS_KEY = 'uangku:wallet-groups:v1';
export const WALLET_GROUPS_LIMIT = 16 * 1024;
export const WALLET_GROUP_NAME_MAX = 30;
const MAX_GROUPED = 200;
const FIELDS = 'group,walletId';

const invalid = (detail = 'format tidak valid.') => new Error(`Kelompok dompet: ${detail}`);
const plainText = (value: string) => !/[\u0000-\u001f\u007f]/.test(value);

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

/**
 * Validates the list and returns it sorted by wallet id, so equal lists serialise identically. Unknown fields
 * throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateWalletGroups(value: unknown): WalletGroup[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_GROUPED) throw invalid(`paling banyak ${MAX_GROUPED} dompet.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { walletId, group } = item;
    if (typeof walletId !== 'string' || !walletId || walletId.length > 128 || !plainText(walletId) || ids.has(walletId)) throw invalid('dompet tidak valid.');
    ids.add(walletId);
    if (typeof group !== 'string' || !group || group !== group.trim() || group.length > WALLET_GROUP_NAME_MAX || !plainText(group)) throw invalid('nama kelompok tidak valid.');
    return { walletId, group } satisfies WalletGroup;
  }).sort((a, b) => a.walletId < b.walletId ? -1 : a.walletId > b.walletId ? 1 : 0);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > WALLET_GROUPS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeWalletGroups(groups: readonly WalletGroup[]): string | null {
  const checked = validateWalletGroups([...groups]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredWalletGroups(raw: string | null): WalletGroup[] {
  if (raw === null) return [];
  if (raw.length > WALLET_GROUPS_LIMIT) throw new Error('Kelompok dompet tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Kelompok dompet tersimpan tidak dapat dibaca.'); }
  return validateWalletGroups(value);
}

export function walletGroupOf(groups: readonly WalletGroup[], walletId: string): string {
  return groups.find(item => item.walletId === walletId)?.group ?? '';
}

/**
 * Sets the group of every wallet in `names` (wallet id → typed name); an empty name takes the wallet out of its
 * group. A name that matches an existing group, ignoring case, takes that group's spelling, so "indonesia" joins
 * "Indonesia". Throws with a message for the form.
 */
export function withWalletGroups(groups: readonly WalletGroup[], names: ReadonlyMap<string, string>): WalletGroup[] {
  const spelling = new Map<string, string>();
  for (const { walletId, group } of groups) if (!names.has(walletId)) spelling.set(group.toLocaleLowerCase('id-ID'), group);
  const next = new Map(groups.map(item => [item.walletId, item.group]));
  for (const [walletId, typed] of names) {
    const name = typed.trim().replace(/\s+/g, ' ');
    if (!name) { next.delete(walletId); continue; }
    if (name.length > WALLET_GROUP_NAME_MAX) throw new Error(`Nama kelompok paling panjang ${WALLET_GROUP_NAME_MAX} huruf.`);
    if (!plainText(name)) throw new Error('Nama kelompok berisi tanda yang tidak bisa disimpan.');
    const key = name.toLocaleLowerCase('id-ID');
    if (!spelling.has(key)) spelling.set(key, name);
    next.set(walletId, spelling.get(key)!);
  }
  if (next.size > MAX_GROUPED) throw new Error(`Paling banyak ${MAX_GROUPED} dompet yang dikelompokkan.`);
  return validateWalletGroups([...next].map(([walletId, group]) => ({ walletId, group })));
}

/** The group names in use, A to Z, for the suggestions under the name field. */
export function walletGroupNames(groups: readonly WalletGroup[]): string[] {
  return [...new Set(groups.map(item => item.group))].sort((a, b) => a.localeCompare(b, 'id-ID'));
}

export interface WalletSection { group: string | null; wallets: Wallet[] }

/**
 * The wallets in groups, A to Z, with the wallets that have no group last (`group: null`). Each group keeps the
 * wallets in the order they came. Returns null when none of these wallets has a group, so the page stays as it was.
 */
export function walletSections(wallets: readonly Wallet[], groups: readonly WalletGroup[]): WalletSection[] | null {
  const byWallet = new Map(groups.map(item => [item.walletId, item.group]));
  if (!wallets.some(wallet => byWallet.has(wallet.id))) return null;
  const sections = new Map<string, Wallet[]>();
  const loose: Wallet[] = [];
  for (const wallet of wallets) {
    const group = byWallet.get(wallet.id);
    if (!group) { loose.push(wallet); continue; }
    sections.set(group, [...(sections.get(group) ?? []), wallet]);
  }
  const named: WalletSection[] = [...sections].sort(([a], [b]) => a.localeCompare(b, 'id-ID')).map(([group, list]) => ({ group, wallets: list }));
  return loose.length ? [...named, { group: null, wallets: loose }] : named;
}

/** Sum of the balances, or null when one of them cannot be read: a subtotal is never shown short. */
export function sectionSubtotal(wallets: readonly Wallet[], balance: (walletId: string) => number | string): number | null {
  let total = 0;
  for (const wallet of wallets) {
    const value = balance(wallet.id);
    if (typeof value !== 'number') return null;
    total += value;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}
