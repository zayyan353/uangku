import { budgetProgress } from './budgets';
import { isCurrencyCode } from './currencyCatalog';
import { runReport } from './customReports';
import type { Currency } from './finance';
import type { ReceiptSplits } from './receiptSplits';
import type { ReportExclusions } from './reportExclusions';
import type { SourceDocument } from './sourceModel';
import { noteTags } from './tags';

/**
 * MW-341a (idea 109) “Anggaran per tag atau dompet”: a monthly spending limit for one tag written in the note
 * (#pipit) or for one wallet, beside the limits per category. Spending is read as in “Laporan buatan sendiri”:
 * confirmed spending this month in wallets of the limit's currency, without the transactions left out of reports.
 * A tag limit reads every wallet of its currency, cash included; a wallet limit reads only that wallet.
 *
 * Example: #pipit at 500.000 a month, with 320.000 spent by the 20th: 180.000 left, 64% used, 67% of the month gone.
 *
 * The limits are kept under their own key, outside the ledger and the category limits, and written into
 * “Cadangkan semuanya”. The ledger is only read.
 */

export type ScopeKind = 'tag' | 'wallet';
export interface ScopeBudget {
  id: string;
  kind: ScopeKind;
  /** A tag in lower case without “#”, or a wallet id. */
  target: string;
  currency: Currency;
  /** Monthly limit in minor units, above zero. */
  limit: number;
}

export const SCOPE_BUDGETS_KEY = 'uangku:scope-budgets:v1';
export const SCOPE_BUDGETS_LIMIT = 16 * 1024;
const MAX_SCOPE_BUDGETS = 40;
const KINDS: readonly ScopeKind[] = ['tag', 'wallet'];
const FIELDS = ['id', 'kind', 'target', 'currency', 'limit'] as const;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Anggaran per tag atau dompet: ${detail}`);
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

/** A tag as `noteTags` reads it from “#tag”; null when it is not one. */
export function cleanBudgetTag(text: string): string | null {
  const bare = text.trim().replace(/^#/, '');
  const [tag] = noteTags(`#${bare}`);
  return tag !== undefined && tag === bare.toLocaleLowerCase('id-ID') ? tag : null;
}

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateScopeBudgets(value: unknown): ScopeBudget[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_SCOPE_BUDGETS) throw invalid(`paling banyak ${MAX_SCOPE_BUDGETS} batas.`);
  const ids = new Set<string>(), scopes = new Set<string>();
  const result = value.map((item: unknown): ScopeBudget => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { id, kind, target, currency, limit } = record;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids.has(id)) throw invalid('id tidak valid.');
    ids.add(id);
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) throw invalid('jenis tidak valid.');
    if (typeof target !== 'string' || (kind === 'tag' ? cleanBudgetTag(target) !== target : !/^[A-Za-z0-9_-]{1,80}$/.test(target))) throw invalid('tag atau dompet tidak valid.');
    if (typeof currency !== 'string' || !isCurrencyCode(currency)) throw invalid('mata uang tidak valid.');
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) throw invalid('batas harus nominal positif.');
    const scope = `${kind}|${target}|${currency}`;
    if (scopes.has(scope)) throw invalid('ada dua batas untuk tag atau dompet yang sama.');
    scopes.add(scope);
    return { id, kind: kind as ScopeKind, target, currency: currency as Currency, limit };
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > SCOPE_BUDGETS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeScopeBudgets(rows: readonly ScopeBudget[]): string | null {
  const checked = validateScopeBudgets([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredScopeBudgets(raw: string | null): ScopeBudget[] {
  if (raw === null) return [];
  if (raw.length > SCOPE_BUDGETS_LIMIT) throw new Error('Anggaran per tag atau dompet tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Anggaran per tag atau dompet tersimpan tidak dapat dibaca.'); }
  return validateScopeBudgets(value);
}

/** Adds the limit, or replaces the one with the same id or for the same tag or wallet in that currency. */
export function putScopeBudget(rows: readonly ScopeBudget[], budget: ScopeBudget): ScopeBudget[] {
  const same = (row: ScopeBudget) => row.id === budget.id || (row.kind === budget.kind && row.target === budget.target && row.currency === budget.currency);
  const index = rows.findIndex(same);
  if (index < 0 && rows.length >= MAX_SCOPE_BUDGETS) throw new Error(`Batas per tag atau dompet paling banyak ${MAX_SCOPE_BUDGETS}. Hapus satu dulu.`);
  const next = index < 0 ? [...rows, budget]
    : rows.flatMap((row, at) => at === index ? [{ ...budget, id: row.id }] : same(row) ? [] : [row]);
  return validateScopeBudgets(next);
}

/** The list without that limit. */
export function removeScopeBudget(rows: readonly ScopeBudget[], id: string): ScopeBudget[] {
  return rows.filter(row => row.id !== id);
}

export interface ScopeBudgetRow {
  budget: ScopeBudget;
  /** “#pipit”, or the wallet's name; a wallet that is gone keeps its id. */
  label: string;
  /** The wallet of a wallet limit is gone or now in another currency: nothing is read for it. */
  missing: boolean;
  spent: number;
  /** limit − spent; negative when the limit is passed. */
  remaining: number;
  used: number;
  elapsed: number;
  status: 'safe' | 'near' | 'over';
}

/** This month's spending against each limit of one currency, in the order they were added. */
export function scopeBudgetRows(data: SourceDocument, budgets: readonly ScopeBudget[], currency: Currency, today: string,
  options: { splits?: ReceiptSplits | null; excluded?: ReportExclusions | null } = {}): ScopeBudgetRow[] {
  const mine = budgets.filter(budget => budget.currency === currency);
  if (!mine.length) return [];
  const read = (group: 'tag' | 'wallet') => new Map(runReport(data, { measure: 'expense', group, currency, range: { last: 1 }, shape: 'bars' }, today, options)
    .rows.map(row => [row.key, row.value]));
  const spentBy = { tag: mine.some(b => b.kind === 'tag') ? read('tag') : new Map<string, number>(), wallet: mine.some(b => b.kind === 'wallet') ? read('wallet') : new Map<string, number>() };
  const wallets = new Map(data.state.wallets.map(wallet => [wallet.id, wallet]));
  const month = today.slice(0, 7);
  return mine.map(budget => {
    const wallet = budget.kind === 'wallet' ? wallets.get(budget.target) : undefined;
    const missing = budget.kind === 'wallet' && wallet?.currency !== currency;
    const label = budget.kind === 'tag' ? `#${budget.target}` : wallet?.name ?? budget.target;
    const spent = missing ? 0 : spentBy[budget.kind].get(budget.target) ?? 0;
    const progress = budgetProgress(spent, budget.limit, month, today);
    return { budget, label, missing, spent, remaining: budget.limit - spent, used: progress.used, elapsed: progress.elapsed, status: progress.status };
  });
}
