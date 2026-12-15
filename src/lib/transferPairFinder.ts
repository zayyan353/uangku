import { entrySignedAmount, type Entry } from './finance';
import type { SourceDocument } from './sourceModel';
import { isWalletArchived } from './walletLifecycle';

/**
 * MW-180: possible transfers between the user's own wallets, across the whole ledger.
 *
 * A pair is one row that leaves a wallet and one row that enters another wallet of the same currency,
 * with the same amount, at most `maxDays` apart. Rows still waiting for a check, one-sided movements
 * and confirmed income or spending are all eligible, because a transfer recorded as income on one side
 * and spending on the other inflates both totals. Read-only: nothing is joined until the user confirms
 * a pair, and the join itself goes through the existing transfer command.
 */
export interface TransferPairSuggestion {
  debitId: string;
  creditId: string;
  /** Principal in the wallets' minor units (both sides carry it). */
  amount: number;
  daysApart: number;
  /** Another unpaired row could also fit one of the two sides, so the user should look twice. */
  ambiguous: boolean;
}

const ELIGIBLE: ReadonlySet<Entry['type']> = new Set(['unreviewed', 'movement', 'income', 'expense']);
const DAY = 86_400_000;

function calendarTime(date: string): number | null {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time) ? time : null;
}

/** Suggested pairs, newest first. Rows are matched nearest dates first and each row appears in at most one pair; skipped pairs are left out. */
export function findTransferPairs(data: SourceDocument, readOnlyIds: ReadonlySet<string> = new Set(),
  options: { maxDays?: number; skipped?: ReadonlySet<string> } = {}): TransferPairSuggestion[] {
  const maxDays = options.maxDays ?? 3;
  const usable = new Map(data.state.wallets
    .filter(wallet => wallet.kind !== 'cash' && !isWalletArchived(data, wallet.id))
    .map(wallet => [wallet.id, wallet]));
  const links = new Map((data.metadata?.links ?? []).map(link => [link.entryId, link]));
  const rows = data.state.entries.flatMap(entry => {
    if (!ELIGIBLE.has(entry.type) || !usable.has(entry.walletId) || readOnlyIds.has(entry.id)) return [];
    // The transfer command refuses rows that already carry a second source side.
    if (entry.toWalletId || entry.toSourceKey || links.get(entry.id)?.destination) return [];
    const signed = entrySignedAmount(entry), time = calendarTime(entry.date);
    if (!Number.isSafeInteger(signed) || signed === 0 || time === null) return [];
    return [{ entry, signed, time, currency: usable.get(entry.walletId)!.currency }];
  });
  const credits = new Map<string, typeof rows>();
  for (const row of rows) if (row.signed > 0) {
    const key = `${row.currency}|${row.signed}`;
    credits.set(key, [...credits.get(key) ?? [], row]);
  }
  const candidates: Array<{ debit: Entry; credit: Entry; amount: number; daysApart: number }> = [];
  const counts = new Map<string, number>();
  for (const debit of rows) {
    if (debit.signed >= 0) continue;
    for (const credit of credits.get(`${debit.currency}|${-debit.signed}`) ?? []) {
      if (credit.entry.walletId === debit.entry.walletId) continue;
      const daysApart = Math.abs(credit.time - debit.time) / DAY;
      if (daysApart > maxDays) continue;
      candidates.push({ debit: debit.entry, credit: credit.entry, amount: -debit.signed, daysApart });
      counts.set(debit.entry.id, (counts.get(debit.entry.id) ?? 0) + 1);
      counts.set(credit.entry.id, (counts.get(credit.entry.id) ?? 0) + 1);
    }
  }
  candidates.sort((a, b) => a.daysApart - b.daysApart || a.debit.date.localeCompare(b.debit.date)
    || a.debit.id.localeCompare(b.debit.id) || a.credit.id.localeCompare(b.credit.id));
  const used = new Set<string>(), result: TransferPairSuggestion[] = [];
  for (const candidate of candidates) {
    const { debit, credit } = candidate;
    if (used.has(debit.id) || used.has(credit.id)) continue;
    used.add(debit.id); used.add(credit.id);
    if (options.skipped?.has(pairKey(debit.id, credit.id))) continue;
    result.push({ debitId: debit.id, creditId: credit.id, amount: candidate.amount, daysApart: candidate.daysApart,
      ambiguous: (counts.get(debit.id) ?? 0) > 1 || (counts.get(credit.id) ?? 0) > 1 });
  }
  const dates = new Map(rows.map(row => [row.entry.id, row.entry.date]));
  // Newest first, like the history list.
  return result.sort((a, b) => dates.get(b.debitId)!.localeCompare(dates.get(a.debitId)!) || a.debitId.localeCompare(b.debitId));
}

/** Stable key for a pair the user set aside in this session. */
export function pairKey(debitId: string, creditId: string): string {
  return `${debitId}→${creditId}`;
}

/** The transfer that joins a suggested pair; saved through the same command as a pair chosen by hand. */
export function transferFromPair(data: SourceDocument, pair: TransferPairSuggestion): Entry {
  const debit = data.state.entries.find(entry => entry.id === pair.debitId);
  const credit = data.state.entries.find(entry => entry.id === pair.creditId);
  if (!debit || !credit) throw new Error('Salah satu catatan sudah berubah atau dihapus. Cari ulang pasangan transfer.');
  if (entrySignedAmount(debit) !== -pair.amount || entrySignedAmount(credit) !== pair.amount) throw new Error('Nominal catatan sudah berubah. Cari ulang pasangan transfer.');
  const from = data.state.wallets.find(wallet => wallet.id === debit.walletId), to = data.state.wallets.find(wallet => wallet.id === credit.walletId);
  if (!from || !to) throw new Error('Dompet pasangan transfer tidak tersedia lagi.');
  return { id: debit.id, type: 'transfer', walletId: debit.walletId, toWalletId: credit.walletId, amount: pair.amount,
    toAmount: pair.amount, fee: 0, date: debit.date, category: '', note: `Transfer ${from.name} → ${to.name}` };
}
