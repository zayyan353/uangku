import type { Entry, Wallet } from './finance';

/**
 * MW-181: how a new balance check records its difference.
 *
 * `adjustment` keeps the old meaning: a correction that is neither income nor spending.
 * `counted` is for a wallet without a statement (most e-wallets): the user types the balance now and
 * then, and the drop since the last check is one spending line (a rise is one income line), so the
 * wallet still shows up in the spending totals without importing anything.
 */
export type DifferenceMode = 'counted' | 'adjustment';

/** E-wallets usually give no statement, so their checks count as spending unless the user picks otherwise. */
export function defaultDifferenceMode(kind: Wallet['kind'] | undefined): DifferenceMode {
  return kind === 'ewallet' ? 'counted' : 'adjustment';
}

/** The category a counted difference starts with: "Lainnya" where the user still has it, else uncategorised. */
export function defaultDifferenceCategory(choices: readonly string[]): string {
  return choices.includes('Lainnya') ? 'Lainnya' : 'Belum dikategorikan';
}

/**
 * The entry a new balance check saves. `check` is the adjustment the form built, whose amount is the
 * signed difference (typed balance minus recorded balance). In `counted` mode it becomes an expense for
 * a drop or income for a rise, with the same date and wallet, so the balance afterwards is the typed one.
 */
export function balanceCheckEntry(check: Entry, mode: DifferenceMode, category: string, walletName: string): Entry {
  if (check.type !== 'adjustment') throw new Error('Selisih saldo hanya berasal dari cek saldo.');
  if (mode === 'adjustment' || check.amount === 0) return check;
  const result: Entry = { ...check, type: check.amount < 0 ? 'expense' : 'income', amount: Math.abs(check.amount),
    category, note: check.note.trim() || `Selisih saldo ${walletName}` };
  return result;
}
