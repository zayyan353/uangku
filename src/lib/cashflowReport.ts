import type { Currency, Entry } from './finance';
import { isCurrencyCode } from './currencyCatalog';
import type { SourceDocument, SourceFact } from './sourceModel';
import { interpretBankDescription, normalizeBankDescription } from './bankDescription';
import { memoizeString } from './stringMemo';
import { entryFingerprintVersion, indexBankWording } from './bankWording';
import { payPeriodRange } from './payPeriod';
import { actualBalanceProblem, createPostingDateIndex, entryPostings, isExpensePosting, type EntryPosting } from './transferPostings';
import { activeReceiptSplit, type ReceiptSplits } from './receiptSplits';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';

export interface CashflowQuery {
  currency: Currency;
  month: string;
  today: string;
  period: 'month' | 'all';
  walletId?: string;
  /** MW-189a: payday, 1 to 31. A month then runs from that day to the day before the next payday. Default 1. */
  startDay?: number;
  /** MW-235a: split receipts. An expense whose lines still add up to it counts each line in that line's category. */
  splits?: ReceiptSplits;
  /**
   * MW-324a: transactions left out of the report. They still move money in and out of the account and count in every
   * balance, but not in the category totals, the spending by day or the income total, so budgets and trends ignore them.
   */
  excluded?: ReportExclusions;
}
interface CashflowBreakdown {
  id: string;
  label: string;
  inflow: number;
  outflow: number;
  /** Distinct entries in this operation group, not an additional money total. */
  entryCount: number;
}
export interface CashflowReport {
  inflow: number;
  outflow: number;
  openingBalance: number | null;
  closingBalance: number | null;
  allRecordsBalance: number;
  internalInflow: number;
  internalOutflow: number;
  internalNet: number;
  adjustment: number;
  difference: number | null;
  /** Book arithmetic and dates are available; this does not certify bank history. */
  isComplete: boolean;
  balanceWarning: string | null;
  unknownDatePostings: number;
  periodStart: string | null;
  periodEnd: string;
  notStarted: boolean;
  scopeWalletIds: string[];
  breakdown: CashflowBreakdown[];
  /** Confirmed expense purpose only; deliberately narrower than all bank debits. */
  categoryTotals: Array<[string, number]>;
  categoryExpenseTotal: number;
  /** MW-233c: [category, sub-category, amount] for spending that has a sub-category; by category, then largest first. */
  subcategoryTotals: Array<[string, string, number]>;
  /** MW-186a: the same confirmed spending by posting date, oldest first; only days with spending. Sums to categoryExpenseTotal. */
  expenseByDay: Array<[string, number]>;
  /** MW-186b: [category, date, amount] for the same spending, by category then date; split lines count in their own category. */
  categoryExpenseByDay: Array<[string, string, number]>;
  /** Confirmed income only: no transfers in, no one-sided movements, no rows that still wait for a check. */
  incomeTotal: number;
  /** MW-324a: confirmed spending left out of the totals above. It is still part of `outflow` and the balances. */
  excludedExpense: number;
  /** MW-324a: confirmed income left out of `incomeTotal`. It is still part of `inflow` and the balances. */
  excludedIncome: number;
}

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
function safeNumber(value: bigint): number {
  if (value > MAX || value < -MAX) throw new RangeError('Total laporan arus rekening melewati batas nominal aman.');
  return Number(value);
}
function money(value: number): bigint {
  if (!Number.isSafeInteger(value)) throw new RangeError('Nominal laporan arus rekening harus berupa safe integer.');
  return BigInt(value);
}
// MW-236a: a long history repeats the same few hundred dates, so each is checked once.
const calendarDay = memoizeString((value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
function calendar(value: string): boolean {
  return typeof value === 'string' && calendarDay(value);
}
function monthEnd(month: string): string {
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = number === 2 ? leap ? 29 : 28 : [4, 6, 9, 11].includes(number) ? 30 : 31;
  return `${month}-${days}`;
}
function previousDay(value: string): string {
  const parsed = new Date(`${value}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() - 1);
  const previous = parsed.toISOString().slice(0, 10);
  if (!calendar(previous)) throw new RangeError('Batas awal periode tidak dapat dihitung.');
  return previous;
}
const GROUPS = [
  ['payments', 'Belanja & pembayaran'], ['transfer', 'Transfer bank'],
  ['atm-deposit', 'Setor tunai'], ['atm-withdrawal', 'Tarik tunai'],
  ['fees', 'Biaya bank'], ['refund', 'Refund & Cashback'], ['other', 'Mutasi lain'],
] as const;
type GroupId = typeof GROUPS[number][0];
const contains = (text: string, phrase: string): boolean => (` ${text} `).includes(` ${phrase} `);

/** Operation wording describes bank flow, independently of its spending category. */
function operationGroup(entry: Entry, posting: EntryPosting, wording: string, fingerprintVersion?: SourceFact['fingerprintVersion']): GroupId {
  if (posting.role === 'fee') return 'fees';
  if (entry.type === 'transfer') return 'transfer';
  const amount = posting.signedAmount;
  const operation = interpretBankDescription(wording, { signedAmount: amount, fingerprintVersion });
  if (fingerprintVersion === 'generic-v1' && operation.kind === 'none') return entry.type === 'expense' ? 'payments' : 'other';
  const text = normalizeBankDescription(wording);
  const refund = ['iade', 'iadesi', 'refund', 'reversal', 'iptal', 'iptali'].some(word => contains(text, word));
  if (amount > 0 && (contains(text, 'prepaid') || refund)) return 'refund';
  // A reversal or contradictory direction must not masquerade as a new ATM/fee operation.
  if (refund) return 'other';
  if (operation.kind === 'atm-deposit' || operation.kind === 'atm-withdrawal') {
    return operation.pending ? 'other' : operation.kind;
  }
  const purchase = contains(text, 'pos alisveris') || contains(text, 'pos harcama');
  const fee = operation.kind === 'transfer-fee' || operation.kind === 'atm-fee'
    || ['komisyon tutari', 'bsmv tutari', 'mesaj ucreti tutari', 'islem toplam masrafi'].some(phrase => contains(text, phrase));
  if (!purchase && fee) return amount < 0 ? 'fees' : 'other';
  if (operation.kind === 'bank-transfer') return operation.pending ? 'other' : 'transfer';
  if (purchase || operation.kind === 'online-purchase') return amount < 0 ? 'payments' : 'other';
  if (entry.type === 'expense') return 'payments';
  return 'other';
}

/**
 * Read-only account-flow projection. One posting pass retains full transfer
 * context, exact sums, and the same cutoff/baseline rules as walletBalanceAt.
 * It does not infer ownership, create pairs, or rewrite financial entries.
 */
export function buildCashflowReport(data: SourceDocument, query: CashflowQuery): CashflowReport {
  if (!isCurrencyCode(query.currency) || !['month', 'all'].includes(query.period)
    || typeof query.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(query.month)
    || !calendar(query.today)
    || (query.startDay !== undefined && (!Number.isInteger(query.startDay) || query.startDay < 1 || query.startDay > 31))) throw new RangeError('Cakupan atau tanggal laporan arus rekening tidak valid.');
  const walletById = new Map(data.state.wallets.map(wallet => [wallet.id, wallet]));
  if (walletById.size !== data.state.wallets.length) throw new RangeError('Identitas dompet laporan berulang.');
  if (query.walletId !== undefined) {
    const wallet = walletById.get(query.walletId);
    if (!wallet || wallet.kind === 'cash' || wallet.currency !== query.currency) {
      throw new RangeError('Dompet laporan harus rekening aktif dengan mata uang yang dipilih.');
    }
  }
  const wallets = data.state.wallets.filter(wallet => wallet.kind !== 'cash' && wallet.currency === query.currency
    && (query.walletId === undefined || wallet.id === query.walletId));
  const scopeWalletIds = wallets.map(wallet => wallet.id), scope = new Set(scopeWalletIds);
  const index = createPostingDateIndex(data.metadata);
  const payRange = query.period === 'month' && query.startDay !== undefined && query.startDay > 1 ? payPeriodRange(query.month, query.startDay) : null;
  const periodStart = query.period === 'month' ? payRange?.start ?? `${query.month}-01` : null;
  const notStarted = periodStart !== null && periodStart > query.today;
  const end = query.period === 'month' ? payRange?.end ?? monthEnd(query.month) : query.today;
  const periodEnd = end < query.today ? end : query.today;
  const openingThrough = periodStart === null || notStarted ? null : previousDay(periodStart);
  const warnings = new Set<string>();
  let opening = 0n, closing = 0n, all = 0n;
  let inflow = 0n, outflow = 0n, internalInflow = 0n, internalOutflow = 0n, adjustment = 0n;
  let unknownDatePostings = 0, openingUnavailable = false, closingUnavailable = false;
  const groups = new Map<GroupId, { inflow: bigint; outflow: bigint; entries: Set<string> }>();
  const categories = new Map<string, bigint>();
  const expenseDays = new Map<string, bigint>();
  const categoryDays = new Map<string, bigint>();
  const addCategoryDay = (category: string, day: string, amount: bigint) => {
    const key = JSON.stringify([category, day]);
    categoryDays.set(key, (categoryDays.get(key) ?? 0n) + amount);
  };
  const subcategories = new Map<string, [string, string, bigint]>();
  let income = 0n, excludedExpense = 0n, excludedIncome = 0n;
  const descriptions = indexBankWording(data);
  for (const wallet of wallets) {
    const initial = money(wallet.openingBalance);
    opening += initial; closing += initial; all += initial;
    if (!notStarted) {
      const closingProblem = actualBalanceProblem(index, wallet.id, periodEnd);
      if (closingProblem) { closingUnavailable = true; warnings.add(closingProblem); }
      if (openingThrough !== null) {
        const openingProblem = actualBalanceProblem(index, wallet.id, openingThrough);
        if (openingProblem) { openingUnavailable = true; warnings.add(openingProblem); }
      }
    }
  }
  for (const entry of data.state.entries) {
    if (!scope.has(entry.walletId) && !(entry.type === 'transfer' && scope.has(entry.toWalletId!))) continue;
    money(entry.amount);
    if (entry.fee !== undefined && money(entry.fee) < 0n) throw new RangeError('Biaya laporan tidak boleh negatif.');
    if (entry.type === 'transfer' && (!walletById.has(entry.walletId) || !walletById.has(entry.toWalletId!)
      || entry.walletId === entry.toWalletId || money(entry.toAmount ?? 0) < 0n || entry.amount < 0)) {
      throw new RangeError('Pasangan transfer laporan tidak valid.');
    }
    if ((entry.type === 'income' || entry.type === 'expense') && entry.amount < 0) throw new RangeError('Arah nominal transaksi laporan tidak valid.');
    const internal = entry.type === 'transfer' && scope.has(entry.walletId) && scope.has(entry.toWalletId!);
    const source = descriptions.get(entry.id);
    const leftOut = isExcludedFromReport(query.excluded, entry);
    for (const posting of entryPostings(entry, index)) {
      if (!scope.has(posting.walletId)) continue;
      const amount = money(posting.signedAmount);
      all += amount;
      if (posting.date === null) { unknownDatePostings++; continue; }
      if (!calendar(posting.date)) throw new RangeError('Tanggal posting laporan tidak valid.');
      if (openingThrough !== null && posting.date <= openingThrough) opening += amount;
      if (posting.date <= periodEnd) closing += amount;
      if (notStarted || posting.date > periodEnd || (periodStart !== null && posting.date < periodStart)) continue;
      if (entry.type === 'adjustment') { adjustment += amount; continue; }
      if (internal && posting.role !== 'fee') {
        if (amount > 0n) internalInflow += amount;
        if (amount < 0n) internalOutflow -= amount;
        continue;
      }
      if (amount === 0n) continue;
      if (amount > 0n) inflow += amount; else outflow -= amount;
      const id = operationGroup(entry, posting, source?.description ?? entry.note, entryFingerprintVersion(entry, source));
      const group = groups.get(id) ?? { inflow: 0n, outflow: 0n, entries: new Set<string>() };
      if (amount > 0n) group.inflow += amount; else group.outflow -= amount;
      group.entries.add(entry.id); groups.set(id, group);
      if (leftOut) {
        if (isExpensePosting(entry, posting)) excludedExpense -= amount;
        else if (amount > 0n && posting.role === 'ordinary' && entry.type === 'income') excludedIncome += amount;
        continue;
      }
      if (isExpensePosting(entry, posting)) {
        const lines = posting.role === 'ordinary' ? activeReceiptSplit(query.splits, entry) : null;
        const category = posting.role === 'fee' ? 'Biaya transfer' : entry.category.trim() || 'Belum dikategorikan';
        if (lines) {
          // The lines add up to the posting, so the category total and the period's spending stay the same sum.
          for (const line of lines) {
            categories.set(line.category, (categories.get(line.category) ?? 0n) + BigInt(line.amount));
            addCategoryDay(line.category, posting.date, BigInt(line.amount));
          }
        } else {
          categories.set(category, (categories.get(category) ?? 0n) - amount);
          addCategoryDay(category, posting.date, -amount);
        }
        if (!lines && posting.role !== 'fee' && entry.subcategory) {
          const key = JSON.stringify([category, entry.subcategory]), row = subcategories.get(key);
          subcategories.set(key, [category, entry.subcategory, (row?.[2] ?? 0n) - amount]);
        }
        expenseDays.set(posting.date, (expenseDays.get(posting.date) ?? 0n) - amount);
      }
      if (amount > 0n && posting.role === 'ordinary' && entry.type === 'income') income += amount;
    }
  }
  if (unknownDatePostings && !notStarted) {
    openingUnavailable = closingUnavailable = true;
    warnings.add(`${unknownDatePostings} posting belum memiliki tanggal. Arus bertanggal tetap ditampilkan; saldo periode belum dapat direkonsiliasi.`);
  }
  const openingBalance = notStarted || openingUnavailable ? null : safeNumber(opening);
  const closingBalance = notStarted || closingUnavailable ? null : safeNumber(closing);
  const internalNet = internalInflow - internalOutflow;
  const difference = openingBalance === null || closingBalance === null ? null
    : safeNumber(closing - (opening + inflow - outflow + internalNet + adjustment));
  return {
    inflow: safeNumber(inflow), outflow: safeNumber(outflow), openingBalance, closingBalance,
    allRecordsBalance: safeNumber(all), internalInflow: safeNumber(internalInflow), internalOutflow: safeNumber(internalOutflow),
    internalNet: safeNumber(internalNet), adjustment: safeNumber(adjustment), difference,
    isComplete: difference === 0, balanceWarning: warnings.size ? [...warnings].join(' ') : null,
    unknownDatePostings, periodStart, periodEnd, notStarted, scopeWalletIds,
    breakdown: GROUPS.flatMap(([id, label]) => {
      const group = groups.get(id);
      return group ? [{ id, label, inflow: safeNumber(group.inflow), outflow: safeNumber(group.outflow), entryCount: group.entries.size }] : [];
    }),
    categoryTotals: [...categories].map(([name, amount]): [string, number] => [name, safeNumber(amount)])
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    categoryExpenseTotal: safeNumber([...categories.values()].reduce((sum, amount) => sum + amount, 0n)),
    subcategoryTotals: [...subcategories.values()].map(([category, name, amount]): [string, string, number] => [category, name, safeNumber(amount)])
      .sort((a, b) => a[0].localeCompare(b[0]) || b[2] - a[2] || a[1].localeCompare(b[1])),
    categoryExpenseByDay: [...categoryDays].map(([key, amount]): [string, string, number] => {
      const [category, day] = JSON.parse(key) as [string, string];
      return [category, day, safeNumber(amount)];
    }).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
    expenseByDay: [...expenseDays].sort((a, b) => a[0].localeCompare(b[0])).map(([day, amount]): [string, number] => [day, safeNumber(amount)]),
    incomeTotal: safeNumber(income), excludedExpense: safeNumber(excludedExpense), excludedIncome: safeNumber(excludedIncome),
  };
}
