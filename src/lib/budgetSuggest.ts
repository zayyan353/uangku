import { currencyScale } from './currencyCatalog';
import { UNCATEGORIZED } from './categorySettings';
import type { Currency } from './finance';
import type { BudgetMap } from './budgets';

/** One basis for suggested limits: what it is called and the limit per category, in minor units. */
export interface BudgetSuggestion { label: string; limits: Record<string, number> }
/** MW-193: the two bases offered; `null` when no earlier month has confirmed spending. */
export interface BudgetSuggestions { average: BudgetSuggestion; lastMonth: BudgetSuggestion }

/**
 * MW-193a: rounds a suggested limit up to three significant whole units, so an average of Rp1.234.567 becomes
 * Rp1.240.000 and one of TL783,45 becomes TL784. Never rounds down, so the suggestion covers the average.
 */
export function roundLimit(minor: number, currency: Currency): number {
  if (!Number.isSafeInteger(minor) || minor <= 0) throw new RangeError('Usulan anggaran harus nominal positif.');
  const scale = currencyScale(currency);
  const units = Math.ceil(minor / scale);
  const step = 10 ** Math.max(0, String(units).length - 3);
  const rounded = Math.ceil(units / step) * step * scale;
  if (!Number.isSafeInteger(rounded)) throw new RangeError('Usulan anggaran melewati batas nominal aman.');
  return rounded;
}

/**
 * One suggested monthly limit per category from earlier months' confirmed category totals: the average over the
 * months given (a category missing in a month counts as zero there), rounded up with `roundLimit`. Categories that
 * spent nothing, and “Belum dikategorikan”, get no suggestion.
 */
export function suggestBudgets(months: ReadonlyArray<ReadonlyArray<readonly [string, number]>>, currency: Currency): Record<string, number> {
  if (!months.length) return {};
  const sums = new Map<string, number>();
  for (const totals of months) for (const [name, spent] of totals) {
    if (!Number.isSafeInteger(spent) || spent < 0) throw new RangeError('Pengeluaran kategori tidak valid.');
    const next = (sums.get(name) ?? 0) + spent;
    if (!Number.isSafeInteger(next)) throw new RangeError('Pengeluaran kategori melewati batas nominal aman.');
    sums.set(name, next);
  }
  const result: Record<string, number> = {};
  for (const [name, sum] of [...sums].sort(([a], [b]) => a.localeCompare(b, 'id-ID'))) {
    if (name === UNCATEGORIZED || sum <= 0) continue;
    result[name] = roundLimit(Math.ceil(sum / months.length), currency);
  }
  return result;
}

/** The budget map with the suggested limits written over that currency's; categories without a suggestion keep theirs. */
export function applySuggestedBudgets(budgets: BudgetMap, currency: Currency, suggested: Readonly<Record<string, number>>): BudgetMap {
  return { ...budgets, [currency]: { ...(budgets[currency] ?? {}), ...suggested } };
}
