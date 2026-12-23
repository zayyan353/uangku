import { isValidDate, type Currency } from './finance';
import { activeReceiptSplit, type ReceiptSplits } from './receiptSplits';
import type { SourceDocument } from './sourceModel';
import { createPostingDateIndex, entryPostings, type PostingContext } from './transferPostings';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';

/**
 * MW-205a “Refleksi bulanan”, after the Kakeibo household ledger: once a month, four questions. How much came
 * in, how much you meant to save, how much went out (in four groups) and what you want to do better. The
 * saving target and the written answer are kept per month and currency, and each category's group once for
 * all months. Kept under its own key outside the ledger (owner decision of 15 December 2026, “Pengaturan
 * terpisah”) and written into “Cadangkan semuanya”. The key does not exist while nothing is saved.
 */
export const KAKEIBO_GROUPS = ['kebutuhan', 'keinginan', 'budaya', 'tak-terduga'] as const;
export type KakeiboGroup = typeof KAKEIBO_GROUPS[number];
export const KAKEIBO_GROUP_LABELS: Record<KakeiboGroup, string> = {
  kebutuhan: 'Kebutuhan', keinginan: 'Keinginan', budaya: 'Budaya dan belajar', 'tak-terduga': 'Tak terduga',
};

export interface KakeiboMonth {
  /** YYYY-MM. */
  month: string;
  currency: Currency;
  /** What you mean to save this month, in minor units, or null when no target was written. */
  saveGoal: number | null;
  /** Your answer to “what do you want to do better”, at most 500 characters. */
  improve: string;
}
interface KakeiboGrouping { category: string; group: KakeiboGroup }
export interface KakeiboSetting { months: KakeiboMonth[]; groups: KakeiboGrouping[] }

export const KAKEIBO_KEY = 'uangku:kakeibo:v1';
export const KAKEIBO_LIMIT = 64 * 1024;
const MAX_MONTHS = 600, MAX_GROUPS = 300, MAX_IMPROVE = 500, MAX_CATEGORY = 80;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const CURRENCY = /^[A-Z]{3}$/;
/** Transfer fees are spending without a category; they are grouped under this name. */
const FEE_CATEGORY = 'Biaya transfer';
const UNCATEGORIZED = 'Belum dikategorikan';

function checkedSum(values: Iterable<number>): number {
  let total = 0n;
  for (const value of values) total += BigInt(value);
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('Jumlah refleksi bulanan terlalu besar.');
  return Number(total);
}

const invalid = (detail = 'format tidak valid.') => new Error(`Refleksi bulanan: ${detail}`);

function plainRecord(value: unknown, fields: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length || Object.keys(record).sort().join() !== fields) throw invalid('isi tidak dikenal.');
  for (const key of Object.keys(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

function plainArray(value: unknown, max: number, what: string): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > max) throw invalid(`${what} lebih dari ${max}.`);
  return [...value];
}

/** Validates the setting. Unknown fields throw rather than being dropped, so a newer setting is never overwritten unseen. */
export function validateKakeibo(value: unknown): KakeiboSetting {
  const record = plainRecord(value, 'groups,months');
  const seenMonths = new Set<string>();
  const months = plainArray(record.months, MAX_MONTHS, 'bulan').map(item => {
    const month = plainRecord(item, 'currency,improve,month,saveGoal');
    if (typeof month.month !== 'string' || !MONTH.test(month.month) || !isValidDate(`${month.month}-01`)) throw invalid('bulan tidak valid.');
    if (typeof month.currency !== 'string' || !CURRENCY.test(month.currency)) throw invalid('mata uang tidak valid.');
    if (month.saveGoal !== null && !(typeof month.saveGoal === 'number' && Number.isSafeInteger(month.saveGoal) && month.saveGoal > 0)) throw invalid('target menabung tidak valid.');
    if (typeof month.improve !== 'string' || month.improve.length > MAX_IMPROVE || month.improve !== month.improve.trim()) throw invalid('jawaban tidak valid.');
    if (month.saveGoal === null && !month.improve) throw invalid('bulan tanpa isi.');
    const id = `${month.month}|${month.currency}`;
    if (seenMonths.has(id)) throw invalid('bulan ganda.');
    seenMonths.add(id);
    return { month: month.month, currency: month.currency as Currency, saveGoal: month.saveGoal as number | null, improve: month.improve };
  });
  const seenCategories = new Set<string>();
  const groups = plainArray(record.groups, MAX_GROUPS, 'kategori').map(item => {
    const grouping = plainRecord(item, 'category,group');
    if (typeof grouping.category !== 'string' || !grouping.category || grouping.category.length > MAX_CATEGORY || grouping.category !== grouping.category.trim()) throw invalid('kategori tidak valid.');
    if (typeof grouping.group !== 'string' || !(KAKEIBO_GROUPS as readonly string[]).includes(grouping.group)) throw invalid('kelompok tidak valid.');
    if (seenCategories.has(grouping.category)) throw invalid('kategori ganda.');
    seenCategories.add(grouping.category);
    return { category: grouping.category, group: grouping.group as KakeiboGroup };
  });
  return { months, groups };
}

/** Canonical JSON for storage, sorted, or null when nothing is saved: the key is then removed. */
export function serializeKakeibo(setting: KakeiboSetting | null): string | null {
  if (!setting) return null;
  const valid = validateKakeibo({ months: [...setting.months], groups: [...setting.groups] });
  if (!valid.months.length && !valid.groups.length) return null;
  const months = [...valid.months].sort((a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency))
    .map(({ month, currency, saveGoal, improve }) => ({ month, currency, saveGoal, improve }));
  const groups = [...valid.groups].sort((a, b) => a.category.localeCompare(b.category)).map(({ category, group }) => ({ category, group }));
  const raw = JSON.stringify({ months, groups });
  if (raw.length > KAKEIBO_LIMIT) throw new Error('Refleksi bulanan melewati batas 64 KiB.');
  return raw;
}

/** A missing key is no setting; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredKakeibo(raw: string | null): KakeiboSetting | null {
  if (raw === null) return null;
  if (raw.length > KAKEIBO_LIMIT) throw new Error('Refleksi bulanan tersimpan melewati batas 64 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Refleksi bulanan tersimpan tidak dapat dibaca.'); }
  return validateKakeibo(value);
}

export function previousMonthOf(month: string): string {
  const year = Number(month.slice(0, 4)), index = Number(month.slice(5, 7)) - 1;
  return index === 0 ? `${year - 1}-12` : `${year}-${String(index).padStart(2, '0')}`;
}

export function kakeiboMonth(setting: KakeiboSetting | null, month: string, currency: Currency): KakeiboMonth | null {
  return setting?.months.find(item => item.month === month && item.currency === currency) ?? null;
}

function groupOf(setting: KakeiboSetting | null, category: string): KakeiboGroup | null {
  return setting?.groups.find(item => item.category === category)?.group ?? null;
}

/** The setting with one month's answers replaced, or removed when both are empty, and the given groups changed. */
export function withMonth(setting: KakeiboSetting | null, answer: KakeiboMonth,
  groups: Readonly<Record<string, KakeiboGroup | null>> = {}): KakeiboSetting {
  const months = (setting?.months ?? []).filter(item => item.month !== answer.month || item.currency !== answer.currency);
  const improve = answer.improve.trim();
  if (improve.length > MAX_IMPROVE) throw new Error(`Jawaban paling banyak ${MAX_IMPROVE} huruf.`);
  if (answer.saveGoal !== null || improve) months.push({ ...answer, improve });
  const grouped = new Map((setting?.groups ?? []).map(item => [item.category, item.group]));
  for (const [category, group] of Object.entries(groups)) {
    if (group) grouped.set(category, group); else grouped.delete(category);
  }
  return validateKakeibo({ months, groups: [...grouped].map(([category, group]) => ({ category, group })) });
}

interface KakeiboCategory { category: string; amount: number; group: KakeiboGroup | null }
export interface KakeiboReport {
  income: number;
  expense: number;
  /** Income minus spending: what is left to save this month. Can be negative. */
  left: number;
  /** Spending per group; `null` holds the categories not grouped yet. */
  groups: Array<{ group: KakeiboGroup | null; amount: number }>;
  categories: KakeiboCategory[];
}

/**
 * The month's income and confirmed spending in `currency`, on the same basis as the month's summary: every
 * wallet of that currency, income postings in, expense postings and transfer fees out. Spending is split per
 * category and per group. A receipt split counts each line under its own category (MW-253), as on the main report.
 */
export function kakeiboReport(data: SourceDocument, currency: Currency, month: string, setting: KakeiboSetting | null,
  context?: PostingContext, splits?: ReceiptSplits, excluded?: ReportExclusions): KakeiboReport {
  if (!MONTH.test(month)) throw new RangeError('Bulan refleksi tidak valid.');
  const ids = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const index = createPostingDateIndex(context);
  const income: number[] = [], perCategory = new Map<string, number[]>();
  for (const entry of data.state.entries) {
    // MW-324b: rows left out of reports stay out of the reflection, as on the month's summary.
    if (isExcludedFromReport(excluded, entry)) continue;
    for (const posting of entryPostings(entry, index)) {
      if (!ids.has(posting.walletId) || posting.date === null || posting.date.slice(0, 7) !== month) continue;
      if (entry.type === 'income' && posting.role === 'ordinary') income.push(posting.signedAmount);
      const fee = posting.role === 'fee';
      if (entry.type === 'expense' || fee) {
        const lines = posting.role === 'ordinary' ? activeReceiptSplit(splits, entry) : null;
        if (lines) { for (const line of lines) perCategory.set(line.category, [...perCategory.get(line.category) ?? [], line.amount]); continue; }
        const category = fee ? FEE_CATEGORY : entry.category?.trim() || UNCATEGORIZED;
        perCategory.set(category, [...perCategory.get(category) ?? [], -posting.signedAmount]);
      }
    }
  }
  const categories = [...perCategory].map(([category, amounts]) => ({ category, amount: checkedSum(amounts), group: groupOf(setting, category) }))
    .filter(item => item.amount !== 0).sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
  const groups = [...KAKEIBO_GROUPS, null].map(group => ({ group, amount: checkedSum(categories.filter(item => item.group === group).map(item => item.amount)) }))
    .filter(item => item.group !== null || item.amount !== 0);
  const incomeTotal = checkedSum(income), expense = checkedSum(categories.map(item => item.amount));
  return { income: incomeTotal, expense, left: checkedSum([incomeTotal, -expense]), groups, categories };
}
