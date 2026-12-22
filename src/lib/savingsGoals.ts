import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';

/**
 * MW-182a: the owner's savings goals with a date, such as a ticket home or a yearly fee. Each goal keeps the
 * target and the amount already set aside, both in minor units, the month the plan starts and the day the
 * money is needed. The money is only marked inside the existing balances: nothing is moved and no
 * transaction is recorded.
 *
 * Example: Rp12.000.000 by 2027-06-01, planned from 2026-07 → a plan of 12 months, Rp1.000.000 a month. On
 * 15 Dec 2026 (month 6 of 12) with Rp5.000.000 set aside it is on schedule; with Rp4.000.000 it is behind.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026). The key does not exist until a goal is saved and is removed with the last one.
 */
export interface SavingsGoal {
  id: string;
  name: string;
  currency: Currency;
  /** Target amount, in minor units. */
  target: number;
  /** Amount marked as set aside so far, 0 to target, in minor units. */
  saved: number;
  /** YYYY-MM the plan starts. */
  startMonth: string;
  /** YYYY-MM-DD the money is needed. Its month is the plan's last month. */
  dueOn: string;
}

export const SAVINGS_GOALS_KEY = 'uangku:savings-goals:v1';
export const SAVINGS_GOALS_LIMIT = 32 * 1024;
const MAX_SAVINGS_GOALS = 50;
const MAX_NAME = 60;
const FIELDS = 'currency,dueOn,id,name,saved,startMonth,target';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Target tabungan: ${detail}`);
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

function cleanName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name && [...name].length <= MAX_NAME && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthText = (index: number) => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;

/** Months in the plan, the start month and the due month both counted. */
function planMonths(goal: Pick<SavingsGoal, 'startMonth' | 'dueOn'>): number {
  return monthNumber(goal.dueOn.slice(0, 7)) - monthNumber(goal.startMonth) + 1;
}

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateSavingsGoals(value: unknown): SavingsGoal[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_SAVINGS_GOALS) throw invalid(`paling banyak ${MAX_SAVINGS_GOALS} target.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { id, name, currency, target, saved, startMonth, dueOn } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID target tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanName(name) !== name) throw invalid('nama target tidak valid.');
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (!wholeIn(target, 1, Number.MAX_SAFE_INTEGER)) throw invalid(`target ${name} harus bilangan bulat positif dalam satuan terkecil.`);
    if (!wholeIn(saved, 0, target)) throw invalid(`yang sudah disisihkan untuk ${name} di luar targetnya.`);
    if (!validMonth(startMonth)) throw invalid(`bulan mulai ${name} tidak valid.`);
    if (typeof dueOn !== 'string' || !isValidDate(dueOn)) throw invalid(`tanggal target ${name} tidak valid.`);
    const months = planMonths({ startMonth, dueOn });
    if (months < 1 || months > 600) throw invalid(`rentang waktu ${name} harus 1 sampai 600 bulan.`);
    return { id, name, currency, target, saved, startMonth, dueOn } satisfies SavingsGoal;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > SAVINGS_GOALS_LIMIT) throw invalid('melewati batas 32 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeSavingsGoals(goals: readonly SavingsGoal[]): string | null {
  const checked = validateSavingsGoals([...goals]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredSavingsGoals(raw: string | null): SavingsGoal[] {
  if (raw === null) return [];
  if (raw.length > SAVINGS_GOALS_LIMIT) throw new Error('Target tabungan tersimpan melewati batas 32 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Target tabungan tersimpan tidak dapat dibaca.'); }
  return validateSavingsGoals(value);
}

/** What the plan expects to be set aside after `months` of it: the target shared evenly, rounded down. */
function shareAfter(goal: SavingsGoal, months: number): number {
  const total = planMonths(goal);
  const k = Math.min(Math.max(months, 0), total);
  return Number(BigInt(goal.target) * BigInt(k) / BigInt(total));
}

export type GoalState = 'done' | 'ahead' | 'onTrack' | 'behind' | 'overdue';

export interface GoalPlan {
  state: GoalState;
  remaining: number;
  /** Amount to set aside each month from now on to reach the target on time; 0 when done. */
  perMonth: number;
  /** Months that `perMonth` is spread over; this month counts while its share is still open. */
  monthsLeft: number;
  /** Amount the even plan expects by the end of this month. */
  expected: number;
  /** What is still open this month, at most `perMonth` (0 when this month is covered or the goal is done). */
  thisMonth: number;
}

/**
 * Where a goal stands on `today` (YYYY-MM-DD). The plan shares the target evenly over its months. Behind
 * means less than the months already over expected; ahead means this month and the next are covered too.
 * `perMonth` spreads what is left over the months to go, this month included only while its share is open.
 * A due date that has passed with money still missing is overdue, and all of it is due now.
 */
export function goalPlan(goal: SavingsGoal, today: string): GoalPlan {
  const remaining = goal.target - goal.saved;
  const elapsed = monthNumber(today.slice(0, 7)) - monthNumber(goal.startMonth) + 1;
  const total = planMonths(goal);
  const expected = shareAfter(goal, elapsed);
  if (remaining <= 0) return { state: 'done', remaining: 0, perMonth: 0, monthsLeft: 0, expected, thisMonth: 0 };
  if (today > goal.dueOn) return { state: 'overdue', remaining, perMonth: remaining, monthsLeft: 1, expected, thisMonth: remaining };
  const toGo = Math.max(total - Math.max(elapsed, 1) + 1, 1);
  const thisMonthOpen = goal.saved < expected || elapsed < 1;
  const monthsLeft = thisMonthOpen || toGo === 1 ? toGo : toGo - 1;
  const perMonth = Number((BigInt(remaining) + BigInt(monthsLeft) - 1n) / BigInt(monthsLeft));
  const state: GoalState = goal.saved < shareAfter(goal, elapsed - 1) ? 'behind'
    : elapsed >= 1 && elapsed < total && goal.saved >= shareAfter(goal, elapsed + 1) ? 'ahead' : 'onTrack';
  // Never more than the monthly pace shown on the card: a goal behind schedule catches up over the months to go.
  const thisMonth = elapsed < 1 || !thisMonthOpen ? 0 : Math.min(perMonth, expected - goal.saved);
  return { state, remaining, perMonth, monthsLeft, expected, thisMonth };
}

export interface GoalPoint { month: string; amount: number }

/** The even plan, month by month from the start: the amount expected after each month, ending at the target. */
export function planSchedule(goal: SavingsGoal): GoalPoint[] {
  const start = monthNumber(goal.startMonth);
  return Array.from({ length: planMonths(goal) + 1 }, (_, k) => ({ month: monthText(start + k - 1), amount: shareAfter(goal, k) }));
}

export interface MarkedTotal { currency: Currency; marked: number; goals: number }

/** Amounts marked for goals not yet reached, per currency, in first-seen order. */
export function markedTotals(goals: readonly SavingsGoal[]): MarkedTotal[] {
  const rows = new Map<Currency, { marked: bigint; goals: number }>();
  for (const goal of goals) {
    const row = rows.get(goal.currency) ?? { marked: 0n, goals: 0 };
    row.marked += BigInt(goal.saved);
    row.goals += 1;
    rows.set(goal.currency, row);
  }
  return [...rows].map(([currency, row]) => ({ currency, marked: Number(row.marked), goals: row.goals }));
}

export interface SavingsGoalInput {
  name: string;
  currency: Currency;
  target: string;
  saved: string;
  dueOn: string;
}

/** Editable texts for a stored goal, or an empty form in `currency`. */
export function savingsGoalInput(goal: SavingsGoal | undefined, currency: Currency): SavingsGoalInput {
  if (!goal) return { name: '', currency, target: '', saved: '', dueOn: '' };
  return { name: goal.name, currency: goal.currency, target: formatMoneyInput(goal.target, goal.currency), saved: goal.saved ? formatMoneyInput(goal.saved, goal.currency) : '', dueOn: goal.dueOn };
}

/**
 * Adds a goal (`id` not in the list) or replaces the one with `id`, from form text. A new goal's plan starts in
 * the month of `today`; an edited goal keeps its start, or moves it to the due month when the new date is earlier.
 * Throws with a message for the form.
 */
export function applySavingsGoalInput(goals: readonly SavingsGoal[], id: string, input: SavingsGoalInput, today: string): SavingsGoal[] {
  const name = cleanName(input.name);
  if (!name) throw new Error(`Nama target: isi 1 sampai ${MAX_NAME} karakter, misalnya “Tiket pulang”.`);
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang target belum dipilih.');
  const target = parseMoney(input.target, input.currency);
  if (target === null || target <= 0 || !Number.isSafeInteger(target)) throw new Error(`Jumlah target (${input.currency}): isi nominal positif, misalnya 12.000.000.`);
  const saved = input.saved.trim() ? parseMoney(input.saved, input.currency) : 0;
  if (saved === null || saved < 0 || !Number.isSafeInteger(saved)) throw new Error(`Sudah disisihkan (${input.currency}): isi nominal 0 atau lebih.`);
  if (saved > target) throw new Error('Yang sudah disisihkan lebih besar dari target. Naikkan target atau kecilkan isian ini.');
  if (!isValidDate(input.dueOn)) throw new Error('Tanggal target: pilih tanggal uangnya dibutuhkan.');
  const existing = goals.find(goal => goal.id === id);
  if (!existing && input.dueOn < today) throw new Error('Tanggal target sudah lewat. Pilih tanggal hari ini atau sesudahnya.');
  const dueMonth = input.dueOn.slice(0, 7);
  const start = existing ? existing.startMonth : today.slice(0, 7);
  const startMonth = start > dueMonth ? dueMonth : start;
  if (planMonths({ startMonth, dueOn: input.dueOn }) > 600) throw new Error('Tanggal target paling jauh 50 tahun lagi.');
  const goal: SavingsGoal = { id, name, currency: input.currency, target, saved, startMonth, dueOn: input.dueOn };
  if (!existing && goals.length >= MAX_SAVINGS_GOALS) throw new Error(`Sudah ada ${MAX_SAVINGS_GOALS} target. Hapus yang sudah tercapai dulu.`);
  return validateSavingsGoals(existing ? goals.map(item => item.id === id ? goal : item) : [...goals, goal]);
}

/** Marks `amount` more as set aside, never past the target. Throws with a message for the card. */
export function addToGoal(goals: readonly SavingsGoal[], id: string, amount: number | null): SavingsGoal[] {
  const goal = goals.find(item => item.id === id);
  if (!goal) throw new Error('Target ini sudah tidak ada. Muat ulang halaman.');
  if (amount === null || amount <= 0 || !Number.isSafeInteger(amount)) throw new Error(`Isi nominal positif dalam ${goal.currency}, misalnya 500.000.`);
  if (goal.saved >= goal.target) throw new Error('Target ini sudah tercapai.');
  const saved = Math.min(goal.target, goal.saved + amount);
  return validateSavingsGoals(goals.map(item => item.id === id ? { ...item, saved } : item));
}

/** The same day a year later; 29 February falls on the 28th in a year without it. */
function nextYear(day: string): string {
  const year = Number(day.slice(0, 4)) + 1, rest = day.slice(5);
  const same = `${year}-${rest}`;
  return isValidDate(same) ? same : `${year}-02-28`;
}

/**
 * MW-182b: a yearly bill (a year's subscription, a residence fee) as a goal that comes back every year. Once its
 * date has passed, the goal starts over: the same amount, due on the same day of the next year that is not past,
 * planned from this month, with nothing marked yet. Throws with a message for the card.
 */
export function repeatGoalNextYear(goals: readonly SavingsGoal[], id: string, today: string): SavingsGoal[] {
  const goal = goals.find(item => item.id === id);
  if (!goal) throw new Error('Target ini sudah tidak ada. Muat ulang halaman.');
  if (today <= goal.dueOn) throw new Error('Tanggal target ini belum lewat.');
  let dueOn = nextYear(goal.dueOn);
  while (dueOn < today) dueOn = nextYear(dueOn);
  const next: SavingsGoal = { ...goal, saved: 0, startMonth: today.slice(0, 7), dueOn };
  return validateSavingsGoals(goals.map(item => item.id === id ? next : item));
}

export function removeSavingsGoal(goals: readonly SavingsGoal[], id: string): SavingsGoal[] {
  return validateSavingsGoals(goals.filter(item => item.id !== id));
}
