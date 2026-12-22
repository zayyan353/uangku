import { parseMoney, type Currency } from './finance';
import { UNCATEGORIZED } from './categorySettings';
import type { TransactionTemplate } from './transactionTemplates';

/**
 * MW-185a: an address that opens a new expense or income form already filled in, for the iPhone
 * Shortcuts app ("Buka URL") and the installed app's long-press shortcut. It only fills the form:
 * nothing is recorded until the user presses Simpan, and nothing about the address is stored.
 *
 * `#/catat?jenis=keluar&nominal=25000&kategori=Makan&catatan=Kopi&dompet=Jago`
 */
const QUICK_ENTRY_HASH = '#/catat';
/** Never a stored template's id (those come from makeId), so "Rutin bulan ini" marks nothing for it. */
export const QUICK_ENTRY_ID = 'catat-cepat';
const NOTE_MAX = 2000;

export interface QuickEntry {
  /** A template for the form only. It is never saved. */
  template: TransactionTemplate;
  /** What the address asked for that the form could not fill. Shown above the form. */
  warnings: string[];
  /** MW-196b: the first sentence of the notice, when the fill comes from somewhere other than a Catat cepat address. */
  notice?: string;
}

/** '#/catat' alone or with a query; '#/catatan' or '#/catat/x' is not it. */
export function isQuickEntryHash(hash: string): boolean {
  return hash === QUICK_ENTRY_HASH || hash.startsWith(`${QUICK_ENTRY_HASH}?`);
}

const fold = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('id-ID');
const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().normalize('NFC');
const TYPES: Readonly<Record<string, 'expense' | 'income'>> = { keluar: 'expense', pengeluaran: 'expense', masuk: 'income', pemasukan: 'income' };

/**
 * Reads a quick-entry address. `wallets` are the wallets the form can record in; the first one is used
 * when `fallbackWalletId` is not among them. Returns null for any other address, or when there is no wallet.
 */
export function quickEntryFromHash(hash: string, wallets: ReadonlyArray<{ id: string; name: string; currency: Currency }>,
  categories: readonly string[], fallbackWalletId?: string): QuickEntry | null {
  if (!isQuickEntryHash(hash) || !wallets.length) return null;
  // URLSearchParams reads %20 and + as spaces, the two ways the Shortcuts app may encode them.
  const params = new URLSearchParams(hash.slice(QUICK_ENTRY_HASH.length + 1));
  const read = (key: string) => clean(params.get(key) ?? '');
  const warnings: string[] = [];

  const kind = read('jenis');
  const type = kind ? TYPES[fold(kind)] : 'expense';
  if (!type) warnings.push(`Jenis “${kind}” tidak dikenal, jadi formulir dibuka sebagai pengeluaran. Pakai jenis=keluar atau jenis=masuk.`);

  const walletName = read('dompet');
  const named = walletName ? wallets.find(wallet => fold(wallet.name) === fold(walletName) || wallet.id === walletName) : undefined;
  if (walletName && !named) warnings.push(`Dompet “${walletName}” tidak ditemukan. Periksa dompet sebelum menyimpan.`);
  const wallet = named ?? wallets.find(item => item.id === fallbackWalletId) ?? wallets[0];

  const amountText = read('nominal');
  const amount = amountText ? parseMoney(amountText, wallet.currency) : null;
  if (amountText && (amount === null || amount <= 0)) warnings.push(`Nominal “${amountText}” belum bisa dibaca. Isi nominal di formulir.`);

  const categoryName = read('kategori');
  const category = categoryName ? categories.find(name => fold(name) === fold(categoryName)) : undefined;
  if (categoryName && !category) warnings.push(`Kategori “${categoryName}” tidak ada. Pilih kategori sebelum menyimpan.`);

  const template: TransactionTemplate = {
    id: QUICK_ENTRY_ID, name: 'Catat cepat', type: type ?? 'expense', walletId: wallet.id, currency: wallet.currency,
    category: category ?? UNCATEGORIZED, note: read('catatan').slice(0, NOTE_MAX),
    ...(amount !== null && amount > 0 ? { amount } : {}),
  };
  return { template, warnings };
}

/**
 * MW-185b: the quick-entry address for this copy of Uangku, built from where the page runs now, so the
 * owner never types it. Only the kind is filled; the rest of the form stays to be picked when it opens.
 */
export function quickEntryAddress(place: { origin: string; pathname: string }, type: 'expense' | 'income'): string {
  return `${place.origin}${place.pathname}${QUICK_ENTRY_HASH}?jenis=${type === 'expense' ? 'keluar' : 'masuk'}`;
}
