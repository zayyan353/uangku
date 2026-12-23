import { currencyScale, type Currency } from './currencyCatalog';
import { formatMoney } from './finance';

/**
 * MW-281: a round amount, in minor units, for a worked example in prose: Rp 10.000 in Rupiah, 10 of any other
 * currency, so the example fits the currency it is shown in.
 */
export function exampleAmount(currency: Currency): number {
  return (currency === 'IDR' ? 10_000 : 10) * currencyScale(currency);
}

/**
 * MW-283: text for a fixed amount that is not the user's money, such as a worked example or a rounding step. In
 * privacy mode it reads "10.000 IDR" without the currency sign, so the screen shows no money amount at all, the way
 * every amount of the user's own is hidden there.
 */
export function fixedAmountText(value: number, currency: Currency, hidden: boolean): string {
  return hidden ? `${(value / currencyScale(currency)).toLocaleString('id-ID')} ${currency}` : formatMoney(value, currency);
}
