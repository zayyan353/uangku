import { walletBalance, type Entry, type State, type Wallet } from './finance';
import type { PostingContext } from './transferPostings';

/** MW-210a: what "Cek kerapian data" finds. Read only: nothing here changes or stores an entry. */
export interface TidyReport {
  /** Rows on the same wallet, day, type and amount, where at least one was typed by hand. Each group oldest first. */
  duplicates: Entry[][];
  /** Rows dated after today. */
  future: Entry[];
  /** Rows that move nothing. */
  zero: Entry[];
  /** Wallets whose recorded balance is below zero, which usually means a row is missing. */
  negative: { wallet: Wallet; balance: number }[];
  total: number;
}

export function findTidyIssues(state: State, today: string, context?: PostingContext, readOnly: ReadonlySet<string> = new Set()): TidyReport {
  const groups = new Map<string, Entry[]>();
  for (const entry of state.entries) {
    if (readOnly.has(entry.id) || entry.type === 'adjustment') continue;
    const key = [entry.walletId, entry.toWalletId ?? '', entry.date, entry.type, entry.amount, entry.toAmount ?? ''].join('|');
    const group = groups.get(key);
    if (group) group.push(entry); else groups.set(key, [entry]);
  }
  // Two rows from the bank are two payments the bank saw; a hand-typed twin of either may be the same one twice.
  const duplicates = [...groups.values()].filter(group => group.length > 1 && group.some(entry => !entry.sourceKey))
    .sort((a, b) => b[0].date.localeCompare(a[0].date));
  const editable = state.entries.filter(entry => !readOnly.has(entry.id));
  const future = editable.filter(entry => entry.date > today).sort((a, b) => a.date.localeCompare(b.date));
  const zero = editable.filter(entry => entry.amount === 0 && entry.type !== 'adjustment' && !(entry.toAmount ?? 0) && !(entry.fee ?? 0));
  const negative = state.wallets.flatMap(wallet => {
    const balance = walletBalance(state, wallet.id, context);
    return balance < 0 ? [{ wallet, balance }] : [];
  });
  return { duplicates, future, zero, negative, total: duplicates.length + future.length + zero.length + negative.length };
}
