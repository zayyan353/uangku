import { currencyDigits, type Currency } from './currencyCatalog';
import { parseMoney } from './finance';

/**
 * MW-284: why a typed amount was not read, in words that point at the fix. parseMoney accepts grouping dots
 * ("1.500.000") and refuses a number too large to count exactly, so the message says which of the two it was.
 * Writing every digit as 0 keeps the shape and makes the value small: if that parses, only the size was wrong.
 * Returns null when the text is a readable amount.
 */
export function moneyInputProblem(text: string, currency: Currency): string | null {
  if (parseMoney(text, currency) !== null) return null;
  // MW-289: the forms no longer lean on the browser's own message, which follows the device language.
  if (!text.trim()) return 'Isi nominalnya dulu.';
  if (/\d/.test(text) && parseMoney(text.replace(/\d/g, '0'), currency) !== null) return 'Nominalnya terlalu besar untuk dihitung dengan tepat.';
  const digits = currencyDigits(currency);
  if (digits === 0) return `Nominal belum terbaca. Tulis angka bulat, misalnya 1.500.000; ${currency} tidak memakai pecahan.`;
  const decimals = digits === 2 ? '1.500.000,50' : `1500000,${'5'.padEnd(digits, '0')}`;
  return `Nominal belum terbaca. Tulis misalnya 1.500.000, atau ${decimals} kalau ada pecahan.`;
}
