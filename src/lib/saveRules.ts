import { isValidDate, parseMoney, type Currency } from './finance';
import { merchantKey } from './merchantKey';
import type { SavingsGoal } from './savingsGoals';
import { activeReceiptSplit, type ReceiptSplits } from './receiptSplits';
import type { SourceDocument } from './sourceModel';
import { createPostingDateIndex, entryPostings, type PostingContext } from './transferPostings';

/**
 * MW-206a “Aturan nabung kecil”: small saving rules tied to a savings goal.
 *
 * - `habit`: every purchase in a category or at a place sets a fixed amount aside, such as Rp10.000 for each
 *   coffee.
 * - `under`: each finished week (Monday to Sunday) that a category's spending stays under its usual level, the
 *   difference is set aside. The usual level is the average of the eight weeks before that week.
 *
 * The rule only counts. Nothing is moved and no transaction is recorded: “Tandai ke target” adds the counted
 * amount to the goal's “saved”, as “Tambah setoran” does, and moves the rule's `markedThrough` day so the
 * same purchase or week is not counted twice. Only wallets in the goal's currency are read; cash wallets
 * count too, since buying a coffee with cash is still the habit.
 *
 * Kept under its own key outside the ledger (owner decision of 15 December 2026, “Pengaturan terpisah”) and
 * written into “Cadangkan semuanya”. The key does not exist while there is no rule.
 */
export type SaveRule =
  | { id: string; kind: 'habit'; goalId: string; match: 'category' | 'place'; value: string; amount: number; markedThrough: string }
  | { id: string; kind: 'under'; goalId: string; match: 'category'; value: string; amount: null; markedThrough: string };

export const SAVE_RULES_KEY = 'uangku:save-rules:v1';
export const SAVE_RULES_LIMIT = 16 * 1024;
const MAX_RULES = 30, MAX_VALUE = 60;
const USUAL_WEEKS = 8;
const FIELDS = 'amount,goalId,id,kind,markedThrough,match,value';

const invalid = (detail = 'format tidak valid.') => new Error(`Aturan nabung: ${detail}`);

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length || Object.keys(record).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
  for (const key of Object.keys(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

const idText = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const cleanValue = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Validates the list. Unknown fields throw rather than being dropped, so a newer list is never overwritten unseen. */
export function validateSaveRules(value: unknown): SaveRule[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_RULES) throw invalid(`aturan lebih dari ${MAX_RULES}.`);
  const ids = new Set<string>();
  return [...value].map(item => {
    const rule = plainRecord(item);
    if (!idText(rule.id) || ids.has(rule.id)) throw invalid('kode aturan tidak valid.');
    ids.add(rule.id);
    if (!idText(rule.goalId)) throw invalid('target tabungan tidak valid.');
    if (typeof rule.value !== 'string' || !rule.value || rule.value.length > MAX_VALUE || rule.value !== cleanValue(rule.value)) throw invalid('nama kategori atau tempat tidak valid.');
    if (typeof rule.markedThrough !== 'string' || !isValidDate(rule.markedThrough)) throw invalid('tanggal tidak valid.');
    if (rule.kind === 'habit') {
      if (rule.match !== 'category' && rule.match !== 'place') throw invalid('jenis cocokan tidak valid.');
      if (typeof rule.amount !== 'number' || !Number.isSafeInteger(rule.amount) || rule.amount <= 0) throw invalid('nominal tidak valid.');
      if (rule.match === 'place' && !merchantKey(rule.value)) throw invalid('nama tempat tidak valid.');
      return { id: rule.id, kind: 'habit', goalId: rule.goalId, match: rule.match, value: rule.value, amount: rule.amount, markedThrough: rule.markedThrough };
    }
    if (rule.kind === 'under') {
      if (rule.match !== 'category' || rule.amount !== null) throw invalid('aturan hemat tidak valid.');
      return { id: rule.id, kind: 'under', goalId: rule.goalId, match: 'category', value: rule.value, amount: null, markedThrough: rule.markedThrough };
    }
    throw invalid('jenis aturan tidak valid.');
  });
}

/** Canonical JSON for storage, or null with no rule: the key is then removed. */
export function serializeSaveRules(rules: readonly SaveRule[]): string | null {
  const valid = validateSaveRules([...rules]);
  if (!valid.length) return null;
  const raw = JSON.stringify(valid.map(({ id, kind, goalId, match, value, amount, markedThrough }) => ({ id, kind, goalId, match, value, amount, markedThrough })));
  if (raw.length > SAVE_RULES_LIMIT) throw new Error('Aturan nabung melewati batas 16 KiB.');
  return raw;
}

/** A missing key is no rule; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredSaveRules(raw: string | null): SaveRule[] {
  if (raw === null) return [];
  if (raw.length > SAVE_RULES_LIMIT) throw new Error('Aturan nabung tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Aturan nabung tersimpan tidak dapat dibaca.'); }
  return validateSaveRules(value);
}

function shiftDay(date: string, days: number): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

/** Monday of the week holding `date`. */
function mondayOf(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDay(date, -((day + 6) % 7));
}

export interface SaveRuleInput { kind: 'habit' | 'under'; goalId: string; match: 'category' | 'place'; value: string; amount: string }

/**
 * A new rule from the form, counting from today: purchases on today itself count, and for a `under` rule the
 * week in progress counts once it is over. Throws with a message for the card.
 */
export function newSaveRule(rules: readonly SaveRule[], input: SaveRuleInput, goal: SavingsGoal | undefined, today: string, id: string): SaveRule[] {
  if (!goal) throw new Error('Pilih target tabungan.');
  const value = cleanValue(input.value);
  if (!value) throw new Error(input.match === 'place' && input.kind === 'habit' ? 'Isi nama tempatnya.' : 'Isi nama kategorinya.');
  if (value.length > MAX_VALUE) throw new Error(`Nama paling banyak ${MAX_VALUE} huruf.`);
  if (rules.length >= MAX_RULES) throw new Error(`Paling banyak ${MAX_RULES} aturan.`);
  let rule: SaveRule;
  if (input.kind === 'habit') {
    const amount = parseMoney(input.amount, goal.currency);
    if (amount === null || amount <= 0) throw new Error(`Isi nominal positif dalam ${goal.currency}, misalnya 10.000.`);
    if (input.match === 'place' && !merchantKey(value)) throw new Error('Nama tempat ini belum bisa dicocokkan. Coba tulis seperti di catatan transaksinya.');
    rule = { id, kind: 'habit', goalId: goal.id, match: input.match, value, amount, markedThrough: shiftDay(today, -1) };
  } else {
    rule = { id, kind: 'under', goalId: goal.id, match: 'category', value, amount: null, markedThrough: shiftDay(mondayOf(today), -1) };
  }
  return validateSaveRules([...rules, rule]);
}

export function removeSaveRule(rules: readonly SaveRule[], id: string): SaveRule[] {
  return validateSaveRules(rules.filter(rule => rule.id !== id));
}

interface RuleWeek { start: string; spent: number; usual: number; saved: number }
export interface RuleProgress {
  /** Amount counted since `markedThrough`, in minor units of the goal's currency. */
  amount: number;
  /** Matching purchases (habit) or weeks under the usual level (under). */
  count: number;
  /** The day the next mark moves `markedThrough` to. */
  through: string;
  /** For `under`: the finished weeks counted. */
  weeks: RuleWeek[];
}

/** Spending per day of one category or place, in the goal's currency, from every wallet of that currency. */
function matchingSpending(data: SourceDocument, rule: SaveRule, currency: Currency, context?: PostingContext, splits?: ReceiptSplits): Array<{ date: string; amount: number }> {
  const ids = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const index = createPostingDateIndex(context);
  const place = rule.match === 'place' ? merchantKey(rule.value) : '';
  const out: Array<{ date: string; amount: number }> = [];
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense') continue;
    // MW-253: for a category, a receipt split counts only its lines in that category.
    const lines = rule.match === 'category' ? activeReceiptSplit(splits, entry)?.filter(line => line.category === rule.value) : undefined;
    if (lines ? !lines.length : rule.match === 'category' ? entry.category?.trim() !== rule.value : merchantKey(entry.note ?? '') !== place) continue;
    const lineAmount = lines?.reduce((sum, line) => sum + line.amount, 0);
    for (const posting of entryPostings(entry, index)) {
      if (posting.role !== 'ordinary' || posting.signedAmount >= 0 || posting.date === null || !ids.has(posting.walletId)) continue;
      out.push({ date: posting.date, amount: lineAmount ?? -posting.signedAmount });
    }
  }
  return out;
}

/** What a rule has counted from the day after `markedThrough` up to `today`. */
export function ruleProgress(data: SourceDocument, rule: SaveRule, currency: Currency, today: string, context?: PostingContext, splits?: ReceiptSplits): RuleProgress {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const spending = matchingSpending(data, rule, currency, context, splits);
  if (rule.kind === 'habit') {
    const count = spending.filter(item => item.date > rule.markedThrough && item.date <= today).length;
    const amount = count * rule.amount;
    if (!Number.isSafeInteger(amount)) throw new RangeError('Jumlah aturan nabung terlalu besar.');
    return { amount, count, through: today, weeks: [] };
  }
  const weekly = new Map<string, number>();
  for (const item of spending) {
    const start = mondayOf(item.date);
    weekly.set(start, (weekly.get(start) ?? 0) + item.amount);
  }
  const weeks: RuleWeek[] = [];
  let through = rule.markedThrough;
  // Finished weeks only: from the Monday after `markedThrough` to the week before the one holding today.
  for (let start = mondayOf(shiftDay(rule.markedThrough, 1)); shiftDay(start, 6) < today; start = shiftDay(start, 7)) {
    if (shiftDay(start, 6) <= rule.markedThrough) continue;
    let before = 0;
    for (let back = 1; back <= USUAL_WEEKS; back++) before += weekly.get(shiftDay(start, -7 * back)) ?? 0;
    const usual = Math.round(before / USUAL_WEEKS), spent = weekly.get(start) ?? 0;
    weeks.push({ start, spent, usual, saved: usual > spent ? usual - spent : 0 });
    through = shiftDay(start, 6);
  }
  const amount = weeks.reduce((total, week) => total + week.saved, 0);
  if (!Number.isSafeInteger(amount)) throw new RangeError('Jumlah aturan nabung terlalu besar.');
  return { amount, count: weeks.filter(week => week.saved > 0).length, through, weeks };
}

/** The rules after marking one: its `markedThrough` moves to what was counted. */
export function markRule(rules: readonly SaveRule[], id: string, through: string): SaveRule[] {
  if (!rules.some(rule => rule.id === id)) throw new Error('Aturan ini sudah tidak ada. Muat ulang halaman.');
  return validateSaveRules(rules.map(rule => rule.id === id ? { ...rule, markedThrough: through } : rule));
}
