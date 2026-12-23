import { isValidDate, type State } from './finance';
import { createPostingDateIndex, entryPostings, type PostingContext } from './transferPostings';

/**
 * MW-183a: the owner's credit cards, kept as settings beside the ledger (owner decision of 15 December 2026,
 * “Pengaturan terpisah”). The card itself stays an ordinary bank or e-wallet wallet: spending on the card is
 * recorded as expenses from that wallet, a payment as a transfer into it, so its balance runs below zero while
 * something is owed. The setting only adds the day the statement is printed and the day it is due, from which
 * the bill of the last cycle is told apart from the spending of the current one.
 *
 * Example: statement on the 15th, due on the 5th. On 20 December the last statement was 15 December; the bill
 * is what the card owed at the end of that day, less what was paid into it since, and is due on 5 January.
 * Spending from 16 December on belongs to the statement of 15 January.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya”. The key does not exist
 * until a card is saved and is removed with the last one.
 */
export interface CreditCardSetting {
  /** The wallet the card's spending and payments are recorded in. */
  walletId: string;
  /** Day of the month the statement is printed, 1 to 31; the last day of a shorter month. */
  statementDay: number;
  /** Day of the month the bill is due, 1 to 31; the last day of a shorter month. */
  dueDay: number;
}

export const CREDIT_CARDS_KEY = 'uangku:credit-cards:v1';
export const CREDIT_CARDS_LIMIT = 16 * 1024;
const MAX_CREDIT_CARDS = 20;
const FIELDS = 'dueDay,statementDay,walletId';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Kartu kredit: ${detail}`);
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

const isDay = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 31;

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateCreditCards(value: unknown): CreditCardSetting[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_CREDIT_CARDS) throw invalid(`paling banyak ${MAX_CREDIT_CARDS} kartu.`);
  const wallets = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { walletId, statementDay, dueDay } = item;
    if (typeof walletId !== 'string' || !/^[^\u0000-\u001f\u007f]{1,200}$/.test(walletId) || wallets.has(walletId)) throw invalid('dompet kartu tidak valid.');
    wallets.add(walletId);
    if (!isDay(statementDay)) throw invalid('tanggal cetak tagihan harus 1 sampai 31.');
    if (!isDay(dueDay)) throw invalid('tanggal jatuh tempo harus 1 sampai 31.');
    if (dueDay === statementDay) throw invalid('tanggal jatuh tempo harus berbeda dari tanggal cetak tagihan.');
    return { walletId, statementDay, dueDay } satisfies CreditCardSetting;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CREDIT_CARDS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeCreditCards(cards: readonly CreditCardSetting[]): string | null {
  const checked = validateCreditCards([...cards]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredCreditCards(raw: string | null): CreditCardSetting[] {
  if (raw === null) return [];
  if (raw.length > CREDIT_CARDS_LIMIT) throw new Error('Kartu kredit tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Kartu kredit tersimpan tidak dapat dibaca.'); }
  return validateCreditCards(value);
}

const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthText = (index: number) => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;

/** Day `day` of a month counted from year 0, or the last day of a shorter month. */
function dayOf(month: number, day: number): string {
  const text = monthText(month);
  const last = new Date(Date.UTC(Math.floor(month / 12), month % 12 + 1, 0)).getUTCDate();
  return `${text}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** MW-332a: the first statement printed on or after `date`, the one that bills a purchase made that day. */
export function statementOnOrAfter(statementDay: number, date: string): string {
  if (!isValidDate(date)) throw new Error('Tanggal transaksi tidak valid.');
  const sameMonth = dayOf(monthNumber(date), statementDay);
  return sameMonth >= date ? sameMonth : dayOf(monthNumber(date) + 1, statementDay);
}

/** MW-332a: the statement `count` months after `statementOn`, on the card's statement day. */
export function statementAfter(statementDay: number, statementOn: string, count: number): string {
  return dayOf(monthNumber(statementOn) + count, statementDay);
}

export interface CycleDates {
  /** The last statement printed on or before today. */
  statementOn: string;
  /** The statement before it: the current bill covers the days after it up to `statementOn`. */
  previousStatementOn: string;
  /** When the bill of `statementOn` is due: the first due day after the statement. */
  dueOn: string;
  /** The next statement: the spending after `statementOn` is billed then. */
  nextStatementOn: string;
}

export function cycleDates(setting: Pick<CreditCardSetting, 'statementDay' | 'dueDay'>, today: string): CycleDates {
  if (!isValidDate(today)) throw new Error('Tanggal hari ini tidak valid.');
  const month = monthNumber(today);
  const thisMonth = dayOf(month, setting.statementDay);
  const statementMonth = thisMonth <= today ? month : month - 1;
  const statementOn = dayOf(statementMonth, setting.statementDay);
  const sameMonthDue = dayOf(statementMonth, setting.dueDay);
  return {
    statementOn,
    previousStatementOn: dayOf(statementMonth - 1, setting.statementDay),
    dueOn: sameMonthDue > statementOn ? sameMonthDue : dayOf(statementMonth + 1, setting.dueDay),
    nextStatementOn: dayOf(statementMonth + 1, setting.statementDay),
  };
}

export type CycleState = 'none' | 'paid' | 'open' | 'overdue';

export interface CreditCardCycle extends CycleDates {
  /** What the card owed at the end of the statement day: the bill. 0 when the wallet was not below zero. */
  billed: number;
  /** Money that came into the card wallet after the statement day, up to today. */
  paidSince: number;
  /** The part of the bill still unpaid. */
  due: number;
  /** Spending after the statement day not covered by the payments beyond the bill: billed at `nextStatementOn`. */
  current: number;
  /** MW-332a: installments of purchases split into installments that are billed after `nextStatementOn`. */
  later: number;
  /** What the card owes today: `due + current + later`, unless a payment beyond the bill came first. */
  owed: number;
  state: CycleState;
}

const toSafe = (value: bigint): number => {
  if (!Number.isSafeInteger(Number(value))) throw new Error('Nominal kartu kredit terlalu besar untuk dihitung dengan tepat.');
  return Number(value);
};

/**
 * MW-332a: the installments of purchases split into installments (`src/lib/cardInstallments.ts`) that are not
 * billed yet. `atStatement` is what is still to be billed after `statementOn` of purchases made up to that day;
 * `later` is what is billed after `nextStatementOn` of purchases made up to today.
 */
export interface InstallmentDeferral { atStatement: number; later: number }

/**
 * The bill and the running spending of one card on `today`, from the postings of its wallet. A posting without a
 * known date (an unfinished transfer) makes the cycle unknowable and throws. Installments not billed yet
 * (`deferral`) are left out of the bill and of the running spending; they stay in what the card owes.
 */
export function creditCardCycle(state: State, setting: CreditCardSetting, today: string, context?: PostingContext,
  deferral: InstallmentDeferral = { atStatement: 0, later: 0 }): CreditCardCycle {
  const dates = cycleDates(setting, today);
  const wallet = state.wallets.find(item => item.id === setting.walletId);
  if (!wallet) throw new Error('Dompet kartu ini sudah tidak ada.');
  const index = createPostingDateIndex(context);
  let atStatement = BigInt(wallet.openingBalance), paid = 0n, spent = 0n;
  for (const entry of state.entries) for (const posting of entryPostings(entry, index)) {
    if (posting.walletId !== setting.walletId) continue;
    if (posting.date === null) throw new Error('Ada transfer kartu yang tanggalnya belum diketahui, jadi tagihannya belum dapat dihitung.');
    if (posting.date <= dates.statementOn) atStatement += BigInt(posting.signedAmount);
    else if (posting.date <= today) {
      if (posting.signedAmount > 0) paid += BigInt(posting.signedAmount);
      else spent -= BigInt(posting.signedAmount);
    }
  }
  const billable = -atStatement - BigInt(deferral.atStatement);
  const billed = billable > 0n ? billable : 0n;
  const due = billed > paid ? billed - paid : 0n;
  const owedNow = -(atStatement + paid - spent);
  const owed = owedNow > 0n ? owedNow : 0n;
  const afterBill = owed > due ? owed - due : 0n;
  const later = afterBill < BigInt(deferral.later) ? afterBill : BigInt(deferral.later);
  const current = afterBill - later;
  const cycleState: CycleState = due > 0n ? (today > dates.dueOn ? 'overdue' : 'open') : billed > 0n ? 'paid' : 'none';
  return { ...dates, billed: toSafe(billed), paidSince: toSafe(paid), due: toSafe(due), current: toSafe(current), later: toSafe(later), owed: toSafe(owed), state: cycleState };
}

export interface CreditCardInput {
  walletId: string;
  statementDay: string;
  dueDay: string;
}

export function creditCardInput(setting: CreditCardSetting | undefined, walletId: string): CreditCardInput {
  return setting ? { walletId: setting.walletId, statementDay: String(setting.statementDay), dueDay: String(setting.dueDay) }
    : { walletId, statementDay: '', dueDay: '' };
}

function dayInput(text: string, label: string): number {
  const value = text.trim();
  if (!/^\d{1,2}$/.test(value) || !isDay(Number(value))) throw new Error(`Isi ${label} dengan angka 1 sampai 31.`);
  return Number(value);
}

/** Adds the card (`editing` undefined) or replaces the setting of the wallet `editing`. Throws with a message for the form. */
export function applyCreditCardInput(cards: readonly CreditCardSetting[], editing: string | undefined, input: CreditCardInput,
  walletIds: ReadonlySet<string>): CreditCardSetting[] {
  if (!walletIds.has(input.walletId)) throw new Error('Pilih dompet kartu kredit.');
  if (cards.some(card => card.walletId === input.walletId && card.walletId !== editing)) throw new Error('Dompet ini sudah dipakai untuk kartu lain.');
  const statementDay = dayInput(input.statementDay, 'tanggal cetak tagihan');
  const dueDay = dayInput(input.dueDay, 'tanggal jatuh tempo');
  if (statementDay === dueDay) throw new Error('Tanggal jatuh tempo harus berbeda dari tanggal cetak tagihan.');
  const next = { walletId: input.walletId, statementDay, dueDay };
  if (editing === undefined) return validateCreditCards([...cards, next]);
  if (!cards.some(card => card.walletId === editing)) throw new Error('Kartu ini sudah tidak ada. Muat ulang halaman.');
  return validateCreditCards(cards.map(card => card.walletId === editing ? next : card));
}

export function removeCreditCard(cards: readonly CreditCardSetting[], walletId: string): CreditCardSetting[] {
  return cards.filter(card => card.walletId !== walletId);
}
