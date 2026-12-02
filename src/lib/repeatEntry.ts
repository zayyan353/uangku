import type { Currency, Entry } from './finance';

/** A new-transaction form filled from an earlier entry ("Catat lagi seperti ini"). Nothing here writes anything. */
export interface RepeatFill {
  type: 'expense' | 'income' | 'transfer';
  walletId: string;
  /** Transfers only. */
  toWalletId?: string;
  /** Minor units of the source wallet, always above zero. */
  amount: number;
  /** Transfers only; 0 when the earlier transfer had no fee. */
  fee: number;
  category: string;
  note: string;
  date: string;
  /** Things the user has to look at before saving. */
  warnings: string[];
}

type ActiveWallet = { id: string; currency: Currency };

/**
 * Whether an entry can be recorded again as a new manual one. Only the kinds a
 * person types by hand qualify: a balance check, a one-sided movement and an
 * unreviewed bank row describe one moment at the bank and are never copied.
 * Every wallet involved must still be active.
 */
export function canRepeatEntry(entry: Entry, wallets: readonly ActiveWallet[]): boolean {
  if (entry.type !== 'expense' && entry.type !== 'income' && entry.type !== 'transfer') return false;
  if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) return false;
  if (!wallets.some(wallet => wallet.id === entry.walletId)) return false;
  if (entry.type !== 'transfer') return true;
  return entry.toWalletId !== undefined && entry.toWalletId !== entry.walletId && wallets.some(wallet => wallet.id === entry.toWalletId);
}

/**
 * The form values for recording `entry` again on `day`. Copies kind, wallets,
 * amount, fee, category and note. Never copied: the id, the dates, the bank
 * source of an imported entry, and the rate or received amount of a transfer
 * between currencies (a rate belongs to one transaction).
 */
export function repeatEntryFill(entry: Entry, wallets: readonly ActiveWallet[], categories: readonly string[],
  day: string, uncategorized = 'Belum dikategorikan'): RepeatFill | null {
  if (!canRepeatEntry(entry, wallets)) return null;
  const type = entry.type as RepeatFill['type'];
  const warnings: string[] = [];
  if (type === 'transfer') {
    const source = wallets.find(wallet => wallet.id === entry.walletId)!;
    const destination = wallets.find(wallet => wallet.id === entry.toWalletId)!;
    if (source.currency !== destination.currency) warnings.push('Kurs tidak ikut disalin. Isi kurs atau jumlah yang diterima untuk transaksi ini.');
    const fee = typeof entry.fee === 'number' && Number.isSafeInteger(entry.fee) && entry.fee > 0 ? entry.fee : 0;
    return { type, walletId: source.id, toWalletId: destination.id, amount: entry.amount, fee, category: '', note: entry.note, date: day, warnings };
  }
  const wanted = entry.category || uncategorized;
  const category = wanted === uncategorized || categories.includes(wanted) ? wanted : uncategorized;
  if (category !== wanted) warnings.push(`Kategori “${wanted}” sudah tidak aktif, jadi kategori dikosongkan.`);
  return { type, walletId: entry.walletId, amount: entry.amount, fee: 0, category, note: entry.note, date: day, warnings };
}
