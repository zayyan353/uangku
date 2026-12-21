import type { Currency } from '../lib/finance';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

/**
 * MW-233c: under one category of Ringkasan, how much of its spending went to each sub-category.
 * Shown only when the category has at least one; the rest of the category is "Tanpa sub-kategori".
 */
export function SubcategoryTotals({ category, rows, spent, currency }: {
  category: string;
  /** [sub-category, amount], largest first, for this category only. */
  rows: ReadonlyArray<readonly [string, number]>;
  /** The category's whole confirmed spending in the period. */
  spent: number;
  currency: Currency;
}) {
  const { hidden } = usePrivacyAmounts();
  if (!rows.length) return null;
  const rest = spent - rows.reduce((sum, [, amount]) => sum + amount, 0);
  const shown: Array<readonly [string, number, boolean]> = [...rows.map(([name, amount]) => [name, amount, false] as const), ...(rest > 0 ? [['Tanpa sub-kategori', rest, true] as const] : [])];
  return <ul className="subcategory-totals" aria-label={`Sub-kategori ${category}`} data-testid="subcategory-totals">
    {shown.map(([name, amount, other]) => <li key={`${other ? '-' : '+'}${name}`} className={other ? 'subcategory-other' : undefined}>
      <span className="subcategory-name">{name}</span><span className="subcategory-value" data-amount={hidden ? undefined : amount}><PrivateAmount value={amount} currency={currency} /></span>
    </li>)}
  </ul>;
}
