import { currencyScale } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import type { SourceDocument } from './sourceModel';

/**
 * MW-197a: “what if every purchase were rounded up”. For one month and one currency, how much would be set aside if
 * each confirmed expense were rounded up to the next multiple of a step, as round-up savings apps do. Nothing is saved
 * or moved; it is only a sum shown on the Ringkasan.
 */

/** Steps in whole units of the currency: Rupiah in thousands, other currencies in single units. */
export function roundUpSteps(currency: Currency): number[] {
  const scale = currencyScale(currency);
  return (currency === 'IDR' ? [1_000, 5_000, 10_000] : [1, 5, 10]).map(step => step * scale);
}

export interface RoundUpResult {
  /** Minor units that the round-ups add up to. */
  saved: number;
  /** Expenses that were not already a multiple of the step. */
  count: number;
}

/** Round-ups of the confirmed expenses in wallets of `currency` dated in `month` (YYYY-MM), to `step` minor units. */
export function roundUpSavings(data: SourceDocument, currency: Currency, month: string, step: number): RoundUpResult {
  if (!/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) throw new RangeError('Bulan pembulatan tidak valid.');
  if (!Number.isSafeInteger(step) || step <= 0) throw new RangeError('Kelipatan pembulatan tidak valid.');
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  let saved = 0, count = 0;
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense' || !wallets.has(entry.walletId) || !entry.date.startsWith(`${month}-`)) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const extra = (step - entry.amount % step) % step;
    if (!extra) continue;
    if (saved > Number.MAX_SAFE_INTEGER - extra) throw new RangeError('Hitungan pembulatan melewati batas nominal aman.');
    saved += extra;
    count += 1;
  }
  return { saved, count };
}
