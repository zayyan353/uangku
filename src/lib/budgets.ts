import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';
import { UNCATEGORIZED } from './categorySettings';

/**
 * Monthly spending limits per currency and category, in each currency's
 * minor units. Kept under its own key, outside the ledger format.
 * Example: { IDR: { 'Makan & minum': 150000000 } } = Rp1.500.000 per month.
 */
export type BudgetMap = Partial<Record<Currency, Record<string, number>>>;

export const BUDGETS_KEY = 'uangku:budgets:v1';
export const BUDGETS_LIMIT = 16 * 1024;
const MAX_CATEGORIES_PER_CURRENCY = 100;

function plainRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error(`${label}: format anggaran tidak valid.`);
  }
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw new Error(`${label}: field symbol tidak didukung.`);
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw new Error(`${label}: anggaran harus berisi nilai JSON.`);
  }
  return record;
}

function categoryName(value: string): string {
  const name = value.trim().normalize('NFC');
  if (name.length < 1 || name.length > 80 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('Nama kategori anggaran: gunakan 1–80 karakter tanpa karakter kontrol.');
  }
  if (name === UNCATEGORIZED) throw new Error('Anggaran tidak dapat dipasang untuk Belum dikategorikan.');
  return name;
}

/**
 * Validates and normalises a budget map. Currency keys must be supported
 * codes; limits are positive safe integers in minor units. Empty currency
 * sections are dropped and currencies are sorted, so equal maps serialise
 * identically. Throws on anything else rather than silently dropping data.
 */
export function validateBudgets(value: unknown): BudgetMap {
  const source = plainRecord(value, 'Anggaran');
  const result: BudgetMap = {};
  for (const code of Object.keys(source).sort()) {
    if (!isCurrencyCode(code)) throw new Error(`Anggaran: mata uang ${code} belum didukung.`);
    const section = plainRecord(source[code], `Anggaran ${code}`);
    const names = Object.keys(section);
    if (names.length > MAX_CATEGORIES_PER_CURRENCY) throw new Error(`Anggaran ${code}: maksimal ${MAX_CATEGORIES_PER_CURRENCY} kategori.`);
    const limits: Record<string, number> = {};
    const seen = new Set<string>();
    for (const raw of names) {
      const name = categoryName(raw);
      const folded = name.toLocaleLowerCase('id-ID');
      if (seen.has(folded)) throw new Error(`Anggaran ${code}: kategori ${name} tercatat lebih dari sekali.`);
      seen.add(folded);
      const limit = section[raw];
      if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) {
        throw new Error(`Anggaran ${code} · ${name}: batas harus bilangan bulat positif dalam satuan terkecil.`);
      }
      limits[name] = limit;
    }
    if (names.length) result[code] = limits;
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > BUDGETS_LIMIT) {
    throw new Error('Anggaran melewati batas 16 KiB.');
  }
  return result;
}

export function isEmptyBudgets(budgets: BudgetMap): boolean {
  return Object.keys(budgets).length === 0;
}

/** Canonical JSON for storage and backups. */
export function serializeBudgets(budgets: BudgetMap): string {
  return JSON.stringify(validateBudgets(budgets));
}

/**
 * Reads the stored value. A missing key is an empty map; a corrupt or
 * oversized value throws so callers never back up or overwrite it unseen.
 */
export function parseStoredBudgets(raw: string | null): BudgetMap {
  if (raw === null) return {};
  if (raw.length > BUDGETS_LIMIT) throw new Error('Anggaran tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Anggaran tersimpan tidak dapat dibaca.'); }
  return validateBudgets(value);
}

/**
 * Editable text per category for one currency. An empty string means the
 * category has no limit. Used by the category manager form.
 */
export function budgetInputs(budgets: BudgetMap, currency: Currency, names: readonly string[]): Record<string, string> {
  const section = budgets[currency] ?? {};
  const inputs: Record<string, string> = {};
  for (const name of names) {
    if (name === UNCATEGORIZED) continue;
    inputs[name] = Object.hasOwn(section, name) ? formatMoneyInput(section[name], currency) : '';
  }
  return inputs;
}

/**
 * Applies form text for one currency to a budget map. Blank removes that
 * category's limit; any other text must be a positive amount for the
 * currency. Categories not in inputs keep their stored limits, so limits for
 * hidden or removed categories are never dropped silently.
 */
export function applyBudgetInputs(budgets: BudgetMap, currency: Currency, inputs: Readonly<Record<string, string>>): BudgetMap {
  const section: Record<string, number> = { ...(budgets[currency] ?? {}) };
  for (const [name, text] of Object.entries(inputs)) {
    if (!text.trim()) { delete section[name]; continue; }
    const minor = parseMoney(text, currency);
    if (minor === null || minor <= 0 || !Number.isSafeInteger(minor)) {
      throw new Error(`Anggaran ${name} (${currency}): isi nominal positif, misalnya 1.500.000, atau kosongkan untuk tanpa batas.`);
    }
    section[name] = minor;
  }
  const next: BudgetMap = { ...budgets };
  if (Object.keys(section).length) next[currency] = section;
  else delete next[currency];
  return validateBudgets(next);
}

export interface CategoryBudgetRow {
  name: string;
  /** Confirmed spending in minor units for the shown month. */
  spent: number;
  /** Monthly limit in minor units; absent when the category has no budget. */
  limit?: number;
  /** limit - spent; negative when the budget is exceeded. */
  remaining?: number;
  over: boolean;
  /** Set when 80% or more of the limit is used but it is not passed yet, the same level as the month's warning. */
  near?: true;
}

/**
 * Rows for the confirmed-category summary. Every budgeted category is shown,
 * including ones with no spending yet; other categories fill up to
 * `unbudgetedSlots` by spending. `hidden` counts the categories left out.
 */
export function categoryBudgetRows(totals: ReadonlyArray<readonly [string, number]>, limits: Readonly<Record<string, number>> | undefined,
  unbudgetedSlots = 4): { rows: CategoryBudgetRow[]; hidden: number } {
  const section = limits ?? {};
  const rows: CategoryBudgetRow[] = [];
  let plain = 0, hidden = 0;
  for (const [name, spent] of totals) {
    if (Object.hasOwn(section, name)) {
      const limit = section[name];
      const over = spent > limit;
      rows.push({ name, spent, limit, remaining: limit - spent, over, ...(!over && BigInt(spent) * 5n >= BigInt(limit) * 4n ? { near: true as const } : {}) });
    } else if (plain < unbudgetedSlots) {
      plain += 1;
      rows.push({ name, spent, over: false });
    } else hidden += 1;
  }
  const listed = new Set(totals.map(([name]) => name));
  for (const name of Object.keys(section).sort((a, b) => a.localeCompare(b, 'id-ID'))) {
    if (!listed.has(name)) rows.push({ name, spent: 0, limit: section[name], remaining: section[name], over: false });
  }
  return { rows, hidden };
}

/** Fractions of the monthly limit spent and of the selected calendar month elapsed, including today. */
export function budgetProgress(spent: number, limit: number, month: string, today: string) {
  if (!Number.isSafeInteger(spent) || spent < 0 || !Number.isSafeInteger(limit) || limit <= 0) {
    throw new RangeError('Pengeluaran dan batas anggaran harus berupa nominal aman; batas harus positif.');
  }
  if (!isValidDate(month + '-01') || !isValidDate(today)) throw new RangeError('Bulan atau tanggal anggaran tidak valid.');
  const currentMonth = today.slice(0, 7);
  let elapsed = month < currentMonth ? 1 : 0;
  if (month === currentMonth) {
    const lastDay = new Date(today + 'T12:00:00Z');
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
    elapsed = Number(today.slice(-2)) / lastDay.getUTCDate();
  }
  const status = spent > limit ? 'over' : BigInt(spent) * 5n >= BigInt(limit) * 4n ? 'near' : 'safe';
  return { used: spent / limit, elapsed, status } as const;
}

export interface BudgetRemaining {
  limit: number;
  /** Confirmed spending already recorded for the month, in minor units. */
  spent: number;
  /** limit - spent; negative when the budget is already exceeded. */
  remaining: number;
  /** remaining minus the amount being entered; absent when that amount is not usable. */
  after?: number;
}

/**
 * What is left of one category's monthly limit, for the expense form. `totals`
 * are the month's confirmed category totals. Returns null when the category
 * has no limit or the numbers cannot be compared safely.
 */
export function budgetRemaining(limits: Readonly<Record<string, number>> | undefined, totals: ReadonlyArray<readonly [string, number]>,
  category: string, pending?: number | null): BudgetRemaining | null {
  if (!limits || !Object.hasOwn(limits, category)) return null;
  const limit = limits[category];
  const spent = totals.find(([name]) => name === category)?.[1] ?? 0;
  if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(spent) || spent < 0) return null;
  const remaining = limit - spent;
  const result: BudgetRemaining = { limit, spent, remaining };
  if (typeof pending === 'number' && Number.isSafeInteger(pending) && pending > 0 && Number.isSafeInteger(remaining - pending)) {
    result.after = remaining - pending;
  }
  return result;
}

/**
 * Whether a saved entry is already inside the confirmed total that
 * `budgetRemaining` reads for this category, month and currency. Cash wallets
 * and dates after today are outside the account-flow report, so they are not.
 * MW-189c: `period` is a calendar month (YYYY-MM) or a pay period's first and last day.
 */
export function countedInBudget(entry: { type: string; category: string; date: string } | undefined,
  wallet: { kind: string; currency: string } | undefined, category: string, period: string | { start: string; end: string }, currency: string, today: string): boolean {
  const inPeriod = (date: string) => typeof period === 'string' ? date.slice(0, 7) === period : date >= period.start && date <= period.end;
  return !!entry && !!wallet && entry.type === 'expense' && entry.category === category
    && inPeriod(entry.date) && entry.date <= today && wallet.kind !== 'cash' && wallet.currency === currency;
}

/**
 * One optional monthly limit per currency for all confirmed spending together,
 * in minor units. Example: { IDR: 500000000 } = Rp5.000.000 per month.
 *
 * Kept under its own key, outside the ledger and the category limits. MW-174:
 * full backups carry it as their optional `totalBudgets` section. The key does
 * not exist until a limit is saved and is removed with the last one, so an app
 * version that does not know it never reads or rewrites it.
 */
export type TotalBudgets = Partial<Record<Currency, number>>;

export const TOTAL_BUDGETS_KEY = 'uangku:budget-total:v1';
export const TOTAL_BUDGETS_LIMIT = 8 * 1024;

/** Validates and normalises the map. Currencies are sorted, so equal maps serialise identically. Throws on anything else. */
export function validateTotalBudgets(value: unknown): TotalBudgets {
  const source = plainRecord(value, 'Batas seluruh pengeluaran');
  const result: TotalBudgets = {};
  for (const code of Object.keys(source).sort()) {
    if (!isCurrencyCode(code)) throw new Error(`Batas seluruh pengeluaran: mata uang ${code} belum didukung.`);
    const limit = source[code];
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) {
      throw new Error(`Batas seluruh pengeluaran ${code}: batas harus bilangan bulat positif dalam satuan terkecil.`);
    }
    result[code] = limit;
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > TOTAL_BUDGETS_LIMIT) {
    throw new Error('Batas seluruh pengeluaran melewati batas 8 KiB.');
  }
  return result;
}

/** Canonical JSON for storage, or null for an empty map: the key is then removed instead of holding "{}". */
export function serializeTotalBudgets(totals: TotalBudgets): string | null {
  const checked = validateTotalBudgets(totals);
  return Object.keys(checked).length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty map; a corrupt or oversized value throws, so it is never overwritten unseen. */
export function parseStoredTotalBudgets(raw: string | null): TotalBudgets {
  if (raw === null) return {};
  if (raw.length > TOTAL_BUDGETS_LIMIT) throw new Error('Batas seluruh pengeluaran tersimpan melewati batas 8 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Batas seluruh pengeluaran tersimpan tidak dapat dibaca.'); }
  return validateTotalBudgets(value);
}

/** Editable text for one currency; empty when it has no overall limit. */
export function totalBudgetInput(totals: TotalBudgets, currency: Currency): string {
  const limit = Object.hasOwn(totals, currency) ? totals[currency] : undefined;
  return limit === undefined ? '' : formatMoneyInput(limit, currency);
}

/** Applies form text for one currency. Blank removes that currency's limit; other currencies keep theirs. */
export function applyTotalBudgetInput(totals: TotalBudgets, currency: Currency, text: string): TotalBudgets {
  const next: TotalBudgets = { ...totals };
  if (!text.trim()) delete next[currency];
  else {
    const minor = parseMoney(text, currency);
    if (minor === null || minor <= 0 || !Number.isSafeInteger(minor)) {
      throw new Error(`Batas seluruh pengeluaran (${currency}): isi nominal positif, misalnya 5.000.000, atau kosongkan untuk tanpa batas.`);
    }
    next[currency] = minor;
  }
  return validateTotalBudgets(next);
}

export interface BudgetAlert {
  /** Category name; absent for the overall limit. */
  name?: string;
  spent: number;
  limit: number;
  status: 'near' | 'over';
  /** Other limits that also reached 80% or more. */
  others: number;
  /** True when the overall limit is this alert or one of the others. */
  withTotal: boolean;
}

/**
 * The one budget warning to show for a month, or null. A limit that is passed
 * comes before one that is nearly used up; at the same level the overall limit
 * comes before a category. `totalSpent` is all confirmed spending of the month.
 * Throws when a number cannot be compared safely.
 */
export function budgetAlert(totals: ReadonlyArray<readonly [string, number]>, limits: Readonly<Record<string, number>> | undefined,
  totalSpent: number, totalLimit: number | undefined, month: string, today: string): BudgetAlert | null {
  const found: Array<Omit<BudgetAlert, 'others' | 'withTotal'>> = [];
  if (totalLimit !== undefined) {
    const { status } = budgetProgress(totalSpent, totalLimit, month, today);
    if (status !== 'safe') found.push({ spent: totalSpent, limit: totalLimit, status });
  }
  const withTotal = found.length > 0;
  for (const [name, spent] of totals) {
    if (!limits || !Object.hasOwn(limits, name)) continue;
    const { status } = budgetProgress(spent, limits[name], month, today);
    if (status !== 'safe') found.push({ name, spent, limit: limits[name], status });
  }
  const first = found.find(item => item.status === 'over') ?? found[0];
  return first ? { ...first, others: found.length - 1, withTotal } : null;
}
