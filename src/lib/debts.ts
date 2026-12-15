import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';

/**
 * MW-178a: the owner's list of debts paid in fixed monthly installments (pay-later, online loans, store
 * installments). Each debt keeps the installment in minor units, how many installments there are, how many
 * are paid, the day of the month they fall due and the month of the first one. Example: Rp500.000 a month,
 * 6 installments, 2 paid, due on the 8th, first due in 2026-11 → the next one is due 8 Jan 2027.
 *
 * Kept under its own key, outside the ledger, the category settings and the backup file, like the investment
 * values of MW-159b before MW-174. The key does not exist until a debt is saved and is removed with the last
 * one, so an app version that does not know it never reads or rewrites it. "Sudah bayar" only counts an
 * installment; it never records a transaction.
 */
export interface Debt {
  id: string;
  name: string;
  currency: Currency;
  /** Amount of one installment, in minor units. */
  installment: number;
  /** Number of installments in all. */
  total: number;
  /** Installments already paid, 0 to total. */
  paid: number;
  /** Day of the month an installment is due, 1–31; shorter months use their last day. */
  dueDay: number;
  /** YYYY-MM of the first installment. */
  firstMonth: string;
}

export const DEBTS_KEY = 'uangku:debts:v1';
export const DEBTS_LIMIT = 32 * 1024;
export const MAX_DEBTS = 50;
const MAX_INSTALLMENTS = 600;
const MAX_NAME = 60;
const FIELDS = 'currency,dueDay,firstMonth,id,installment,name,paid,total';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Daftar utang: ${detail}`);
}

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

const wholeIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

function validMonth(month: unknown): month is string {
  return typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && isValidDate(`${month}-01`);
}

/** A trimmed name of 1–60 characters without control characters, or null. */
function cleanName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name && [...name].length <= MAX_NAME && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped: a list written by a newer version is then left as it is
 * instead of being overwritten without its extra fields.
 */
export function validateDebts(value: unknown): Debt[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_DEBTS) throw invalid(`paling banyak ${MAX_DEBTS} utang.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { id, name, currency, installment, total, paid, dueDay, firstMonth } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID utang tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanName(name) !== name) throw invalid('nama utang tidak valid.');
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (!wholeIn(installment, 1, Number.MAX_SAFE_INTEGER)) throw invalid(`cicilan ${name} harus bilangan bulat positif dalam satuan terkecil.`);
    if (!wholeIn(total, 1, MAX_INSTALLMENTS)) throw invalid(`jumlah cicilan ${name} harus 1 sampai ${MAX_INSTALLMENTS}.`);
    if (!wholeIn(paid, 0, total)) throw invalid(`cicilan terbayar ${name} di luar jumlah cicilan.`);
    if (!wholeIn(dueDay, 1, 31)) throw invalid(`tanggal jatuh tempo ${name} harus 1 sampai 31.`);
    if (!validMonth(firstMonth)) throw invalid(`bulan cicilan pertama ${name} tidak valid.`);
    if (BigInt(installment) * BigInt(total) > BigInt(Number.MAX_SAFE_INTEGER)) throw invalid(`total cicilan ${name} terlalu besar.`);
    return { id, name, currency, installment, total, paid, dueDay, firstMonth } satisfies Debt;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > DEBTS_LIMIT) throw invalid('melewati batas 32 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeDebts(debts: readonly Debt[]): string | null {
  const checked = validateDebts([...debts]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredDebts(raw: string | null): Debt[] {
  if (raw === null) return [];
  if (raw.length > DEBTS_LIMIT) throw new Error('Daftar utang tersimpan melewati batas 32 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Daftar utang tersimpan tidak dapat dibaca.'); }
  return validateDebts(value);
}

const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthText = (index: number) => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;

/** YYYY-MM `count` months after `month` (negative goes back). */
export function addMonths(month: string, count: number): string {
  return monthText(monthNumber(month) + count);
}

/** The due date of installment `index` (0 = the first), on the due day or the last day of a shorter month. */
export function installmentDueOn(debt: Pick<Debt, 'dueDay' | 'firstMonth'>, index: number): string {
  const month = addMonths(debt.firstMonth, index);
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(Math.min(debt.dueDay, lastDay)).padStart(2, '0')}`;
}

export interface DebtStatus {
  /** Installments left to pay. */
  left: number;
  /** Amount still to pay: installment × installments left. */
  remaining: number;
  /** Due date of the next unpaid installment; null when paid off. */
  nextDueOn: string | null;
  /** Due date of the last installment: the expected payoff day. */
  lastDueOn: string;
  /** The next installment's due date has passed. */
  overdue: boolean;
  /** Unpaid installments whose due date has passed. */
  overdueCount: number;
}

export function debtStatus(debt: Debt, today: string): DebtStatus {
  if (!isValidDate(today)) throw new Error('Tanggal hari ini tidak valid.');
  const left = debt.total - debt.paid;
  const nextDueOn = left ? installmentDueOn(debt, debt.paid) : null;
  let overdueCount = 0;
  for (let index = debt.paid; index < debt.total && installmentDueOn(debt, index) < today; index += 1) overdueCount += 1;
  return { left, remaining: debt.installment * left, nextDueOn, lastDueOn: installmentDueOn(debt, debt.total - 1), overdue: overdueCount > 0, overdueCount };
}

export interface DueInstallment {
  debt: Debt;
  /** Installment number, 1 = the first. */
  installment: number;
  dueOn: string;
  overdue: boolean;
  /** The first unpaid installment of its debt: the only one that "Sudah bayar" can mark next. */
  next: boolean;
}

/**
 * MW-178b: unpaid installments due up to the last day of `today`'s month (late ones from earlier months included),
 * earliest first, for "Rutin bulan ini".
 */
export function installmentsDueThisMonth(debts: readonly Debt[], today: string): DueInstallment[] {
  if (!isValidDate(today)) throw new Error('Tanggal hari ini tidak valid.');
  const monthEnd = installmentDueOn({ dueDay: 31, firstMonth: today.slice(0, 7) }, 0);
  const rows: DueInstallment[] = [];
  for (const debt of debts) {
    for (let index = debt.paid; index < debt.total; index += 1) {
      const dueOn = installmentDueOn(debt, index);
      if (dueOn > monthEnd) break;
      rows.push({ debt, installment: index + 1, dueOn, overdue: dueOn < today, next: index === debt.paid });
    }
  }
  // `sort` is stable: installments of one debt stay in order on the same day.
  return rows.sort((a, b) => a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0);
}

export interface DebtTotals {
  currency: Currency;
  /** Sum still to pay over the debts not yet paid off. */
  remaining: number;
  /** Sum of the installments of the debts not yet paid off: what leaves each month now. */
  monthly: number;
  /** Debts not yet paid off. */
  open: number;
}

/** Totals per currency, in the order the currencies first appear in the list. */
export function debtTotals(debts: readonly Debt[]): DebtTotals[] {
  const byCurrency = new Map<Currency, { remaining: bigint; monthly: bigint; open: number }>();
  for (const debt of debts) {
    const row = byCurrency.get(debt.currency) ?? { remaining: 0n, monthly: 0n, open: 0 };
    const left = debt.total - debt.paid;
    if (left > 0) {
      row.remaining += BigInt(debt.installment) * BigInt(left);
      row.monthly += BigInt(debt.installment);
      row.open += 1;
    }
    byCurrency.set(debt.currency, row);
  }
  return [...byCurrency].map(([currency, row]) => {
    if (row.remaining > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Jumlah utang melebihi batas angka yang dapat dihitung dengan tepat.');
    return { currency, remaining: Number(row.remaining), monthly: Number(row.monthly), open: row.open };
  });
}

export interface RemainingPoint {
  /** YYYY-MM. The first point is the month of the earliest unpaid installment, before it is paid. */
  month: string;
  /** Amount still to pay after the installments due in the months before this one. */
  remaining: number;
}

/**
 * How the amount still to pay in one currency falls month by month if every installment is paid on time:
 * one point per month from the earliest unpaid installment to the month after the last one, which is 0.
 * Empty when nothing is left to pay.
 */
export function remainingSchedule(debts: readonly Debt[], currency: Currency): RemainingPoint[] {
  const open = debts.filter(debt => debt.currency === currency && debt.paid < debt.total);
  if (!open.length) return [];
  const due = new Map<number, bigint>();
  let start = Infinity, end = -Infinity, total = 0n;
  for (const debt of open) {
    const first = monthNumber(debt.firstMonth);
    for (let index = debt.paid; index < debt.total; index += 1) {
      const month = first + index;
      due.set(month, (due.get(month) ?? 0n) + BigInt(debt.installment));
      total += BigInt(debt.installment);
      start = Math.min(start, month);
      end = Math.max(end, month);
    }
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Jumlah utang melebihi batas angka yang dapat dihitung dengan tepat.');
  const points: RemainingPoint[] = [];
  let left = total;
  for (let month = start; month <= end + 1; month += 1) {
    points.push({ month: monthText(month), remaining: Number(left) });
    left -= due.get(month) ?? 0n;
  }
  return points;
}

export interface ExtraPaymentPlan {
  /** Months needed paying installment + extra each month; the last month may be smaller. */
  months: number;
  /** Due date of the last of those months. */
  lastDueOn: string;
  /** Months earlier than paying only the installment. */
  monthsSaved: number;
}

/**
 * "Kalau bayar lebih Rp X tiap bulan, lunas kapan": the amount still to pay divided by installment + extra,
 * rounded up, starting at the next unpaid installment. A rough estimate: it does not know about interest
 * that a lender may waive on early payment. Null when the debt is paid off or the extra is not positive.
 */
export function extraPaymentPlan(debt: Debt, extra: number): ExtraPaymentPlan | null {
  const left = debt.total - debt.paid;
  if (!left || !Number.isSafeInteger(extra) || extra <= 0) return null;
  const remaining = BigInt(debt.installment) * BigInt(left);
  const perMonth = BigInt(debt.installment) + BigInt(extra);
  const months = Number((remaining + perMonth - 1n) / perMonth);
  return { months, lastDueOn: installmentDueOn(debt, debt.paid + months - 1), monthsSaved: left - months };
}

export interface DebtInput {
  name: string;
  currency: Currency;
  installment: string;
  total: string;
  paid: string;
  /** YYYY-MM-DD of the next unpaid installment. */
  nextDueOn: string;
}

/** Editable texts for a stored debt, or an empty form in `currency`. */
export function debtInput(debt: Debt | undefined, currency: Currency): DebtInput {
  if (!debt) return { name: '', currency, installment: '', total: '', paid: '0', nextDueOn: '' };
  return {
    name: debt.name, currency: debt.currency, installment: formatMoneyInput(debt.installment, debt.currency),
    total: String(debt.total), paid: String(debt.paid), nextDueOn: installmentDueOn(debt, Math.min(debt.paid, debt.total - 1)),
  };
}

function wholeText(text: string, min: number, max: number): number | null {
  const value = /^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/**
 * Adds a debt (`id` not in the list) or replaces the one with `id`, from form text. The next due date and the
 * number already paid give the month of the first installment. Throws with a message for the form.
 */
export function applyDebtInput(debts: readonly Debt[], id: string, input: DebtInput): Debt[] {
  const name = cleanName(input.name);
  if (!name) throw new Error(`Nama utang: isi 1 sampai ${MAX_NAME} karakter, misalnya “Paylater toko”.`);
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang utang belum dipilih.');
  const installment = parseMoney(input.installment, input.currency);
  if (installment === null || installment <= 0 || !Number.isSafeInteger(installment)) throw new Error(`Cicilan per bulan (${input.currency}): isi nominal positif, misalnya 500.000.`);
  const total = wholeText(input.total, 1, MAX_INSTALLMENTS);
  if (total === null) throw new Error(`Jumlah cicilan: isi angka 1 sampai ${MAX_INSTALLMENTS}, misalnya 6.`);
  const paid = wholeText(input.paid || '0', 0, total);
  if (paid === null) throw new Error(`Cicilan yang sudah dibayar: isi angka 0 sampai ${total}.`);
  if (paid === total && !debts.some(debt => debt.id === id)) throw new Error('Semua cicilan sudah dibayar, jadi utang ini tidak perlu dicatat.');
  if (!isValidDate(input.nextDueOn)) throw new Error('Jatuh tempo cicilan berikutnya: pilih tanggalnya.');
  const step = paid === total ? total - 1 : paid;
  const debt: Debt = { id, name, currency: input.currency, installment, total, paid, dueDay: Number(input.nextDueOn.slice(8, 10)), firstMonth: addMonths(input.nextDueOn.slice(0, 7), -step) };
  const index = debts.findIndex(item => item.id === id);
  if (index < 0 && debts.length >= MAX_DEBTS) throw new Error(`Daftar utang sudah berisi ${MAX_DEBTS} utang. Hapus yang sudah lunas dulu.`);
  const next = index < 0 ? [...debts, debt] : debts.map(item => item.id === id ? debt : item);
  try { return validateDebts(next); }
  catch (error) {
    if (error instanceof Error && /terlalu besar/.test(error.message)) throw new Error('Total cicilan terlalu besar untuk dihitung dengan tepat.');
    throw error;
  }
}

/** One more (or, with -1, one fewer) installment counted as paid. Throws when that leaves the range. */
export function markInstallment(debts: readonly Debt[], id: string, change: 1 | -1): Debt[] {
  const debt = debts.find(item => item.id === id);
  if (!debt) throw new Error('Utang ini sudah tidak ada. Muat ulang halaman.');
  const paid = debt.paid + change;
  if (paid < 0 || paid > debt.total) throw new Error(change > 0 ? 'Semua cicilan utang ini sudah dibayar.' : 'Belum ada cicilan yang dibayar.');
  return validateDebts(debts.map(item => item.id === id ? { ...item, paid } : item));
}

export function removeDebt(debts: readonly Debt[], id: string): Debt[] {
  return validateDebts(debts.filter(item => item.id !== id));
}
