import { currencyScale, type Currency } from './currencyCatalog';

/**
 * MW-281: a round amount, in minor units, for a worked example in prose: Rp 10.000 in Rupiah, 10 of any other
 * currency, so the example fits the currency it is shown in.
 */
export function exampleAmount(currency: Currency): number {
  return (currency === 'IDR' ? 10_000 : 10) * currencyScale(currency);
}
