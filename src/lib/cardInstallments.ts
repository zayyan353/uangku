import { isValidDate, type Entry, type State } from './finance';
import { creditCardCycle, cycleDates, statementAfter, statementOnOrAfter, type CreditCardCycle, type CreditCardSetting, type CycleDates, type InstallmentDeferral } from './creditCards';
import type { PostingContext } from './transferPostings';

/**
 * MW-332a (idea 98): purchases on a credit card that the bank splits into monthly installments. A purchase stays one
 * ordinary expense in the card wallet, with its full amount on its own date, so balances and spending reports keep
 * counting it once. The plan only says over how many statements the bank bills it, so the card's bill shows the
 * installment of each month instead of the whole purchase.
 *
 * The amount is split equally in minor units; the first installment carries what does not divide. The first
 * installment is billed on the first statement printed on or after the purchase date, then one on each statement
 * after it. A fee on the expense is billed whole with the first installment. Interest or a fee the bank adds for
 * the plan is recorded as its own expense, as it appears on the statement.
 *
 * Example: 1.000.000 over 3 statements, bought on 10 March with the statement on the 15th: 333.334 billed on
 * 15 March, 333.333 on 15 April and 333.333 on 15 May.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya”. The key does not exist until a
 * plan is saved and is removed with the last one.
 */
export interface CardInstallment {
  /** The expense split into installments. */
  entryId: string;
  /** Number of statements it is billed over, 2 to 36. */
  months: number;
}

export const CARD_INSTALLMENTS_KEY = 'uangku:card-installments:v1';
export const CARD_INSTALLMENTS_LIMIT = 32 * 1024;
const MAX_PLANS = 200;
const MIN_MONTHS = 2;
const MAX_MONTHS = 36;
const FIELDS = 'entryId,months';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Cicilan kartu: ${detail}`);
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

const isMonths = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= MIN_MONTHS && value <= MAX_MONTHS;

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateCardInstallments(value: unknown): CardInstallment[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_PLANS) throw invalid(`paling banyak ${MAX_PLANS} cicilan.`);
  const entries = new Set<string>();
  const result = value.map((item: unknown) => {
    const record = plainRecord(item);
    if (Object.keys(record).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { entryId, months } = record;
    if (typeof entryId !== 'string' || !/^[^\u0000-\u001f\u007f]{1,200}$/.test(entryId) || entries.has(entryId)) throw invalid('transaksi cicilan tidak valid.');
    entries.add(entryId);
    if (!isMonths(months)) throw invalid(`lama cicilan harus ${MIN_MONTHS} sampai ${MAX_MONTHS} bulan.`);
    return { entryId, months } satisfies CardInstallment;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CARD_INSTALLMENTS_LIMIT) throw invalid('melewati batas 32 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeCardInstallments(plans: readonly CardInstallment[]): string | null {
  const checked = validateCardInstallments([...plans]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredCardInstallments(raw: string | null): CardInstallment[] {
  if (raw === null) return [];
  if (raw.length > CARD_INSTALLMENTS_LIMIT) throw new Error('Cicilan kartu tersimpan melewati batas 32 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Cicilan kartu tersimpan tidak dapat dibaca.'); }
  return validateCardInstallments(value);
}

/** Whether `entry` can be split: an expense with a valid date and an amount of at least one minor unit per installment. */
export function canSplit(entry: Entry, months = MIN_MONTHS): boolean {
  return entry.type === 'expense' && isValidDate(entry.date) && Number.isSafeInteger(entry.amount) && entry.amount >= months;
}

export interface InstallmentStep {
  /** The statement that bills this installment. */
  statementOn: string;
  /** Minor units. */
  amount: number;
}

/** The installments of `entry` over `months` statements of a card printed on `statementDay`. */
export function installmentSchedule(entry: Pick<Entry, 'date' | 'amount' | 'fee'>, months: number, statementDay: number): InstallmentStep[] {
  if (!isMonths(months)) throw invalid(`lama cicilan harus ${MIN_MONTHS} sampai ${MAX_MONTHS} bulan.`);
  if (!Number.isSafeInteger(entry.amount) || entry.amount < months) throw new Error('Nominalnya terlalu kecil untuk dicicil.');
  const part = Math.floor(entry.amount / months);
  const first = statementOnOrAfter(statementDay, entry.date);
  return Array.from({ length: months }, (_, index) => ({
    statementOn: statementAfter(statementDay, first, index),
    amount: index === 0 ? entry.amount - part * (months - 1) + (entry.fee ?? 0) : part,
  }));
}

/** The plans that apply to `card`: each one's expense still exists, is still in the card wallet and can still be split. */
function plansOfCard(state: State, plans: readonly CardInstallment[], card: Pick<CreditCardSetting, 'walletId'>): Array<{ plan: CardInstallment; entry: Entry }> {
  const byId = new Map(state.entries.map(entry => [entry.id, entry]));
  return plans.flatMap(plan => {
    const entry = byId.get(plan.entryId);
    return entry && entry.walletId === card.walletId && canSplit(entry, plan.months) ? [{ plan, entry }] : [];
  });
}

/** What the plans of `card` leave out of its bill on the cycle `dates`, for `creditCardCycle`. */
export function installmentDeferral(state: State, plans: readonly CardInstallment[], card: CreditCardSetting,
  dates: Pick<CycleDates, 'statementOn' | 'nextStatementOn'>, today: string): InstallmentDeferral {
  let atStatement = 0, later = 0;
  for (const { plan, entry } of plansOfCard(state, plans, card)) {
    if (entry.date > today) continue;
    for (const step of installmentSchedule(entry, plan.months, card.statementDay)) {
      if (entry.date <= dates.statementOn && step.statementOn > dates.statementOn) atStatement += step.amount;
      if (step.statementOn > dates.nextStatementOn) later += step.amount;
    }
  }
  return { atStatement, later };
}

/** The cycle of `card` on `today`, with the installments of its plans not billed yet left out of the bill. */
export function cardCycle(state: State, card: CreditCardSetting, plans: readonly CardInstallment[], today: string, context?: PostingContext): CreditCardCycle {
  return creditCardCycle(state, card, today, context, installmentDeferral(state, plans, card, cycleDates(card, today), today));
}
export interface InstallmentRow {
  entry: Entry;
  months: number;
  /** Installments billed on statements up to today. */
  billedCount: number;
  /** What is still to be billed after today, in minor units. */
  remaining: number;
  /** The next installment, or null when all are billed. */
  next: InstallmentStep | null;
}

/** One row per plan of `card`, newest purchase first. */
export function installmentRows(state: State, plans: readonly CardInstallment[], card: CreditCardSetting, today: string): InstallmentRow[] {
  return plansOfCard(state, plans, card)
    .map(({ plan, entry }) => {
      const steps = installmentSchedule(entry, plan.months, card.statementDay);
      const billed = steps.filter(step => step.statementOn <= today);
      return {
        entry, months: plan.months, billedCount: billed.length,
        remaining: steps.slice(billed.length).reduce((sum, step) => sum + step.amount, 0),
        next: steps[billed.length] ?? null,
      };
    })
    .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || a.entry.id.localeCompare(b.entry.id));
}

/** Adds, changes (`months` a number) or removes (`months` null) the plan of `entryId`. */
export function setInstallment(plans: readonly CardInstallment[], entryId: string, months: number | null): CardInstallment[] {
  const rest = plans.filter(plan => plan.entryId !== entryId);
  return validateCardInstallments(months === null ? rest : [...rest, { entryId, months }]);
}

/** Parses the months typed in the form, with a message for it. */
export function monthsInput(text: string): number {
  const value = text.trim();
  if (!/^\d{1,2}$/.test(value) || !isMonths(Number(value))) throw new Error(`Isi lama cicilan dengan angka ${MIN_MONTHS} sampai ${MAX_MONTHS} bulan.`);
  return Number(value);
}

/** Card purchases that can still become installments, newest first; at most `limit`, so the picker stays short. */
export function splittableEntries(state: State, plans: readonly CardInstallment[], card: Pick<CreditCardSetting, 'walletId'>, limit = 60): Entry[] {
  const planned = new Set(plans.map(plan => plan.entryId));
  return state.entries
    .filter(entry => entry.walletId === card.walletId && !planned.has(entry.id) && canSplit(entry))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .slice(0, limit);
}
