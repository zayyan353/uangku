import { categoryPickerOrder } from './categoryOrder';
import { isUncategorized } from './categorySettings';
import { currencyDigits } from './currencyCatalog';
import { formatMoney, isValidDate, parseMoney, type Currency, type Entry } from './finance';
import { addDays } from './upcoming';

/**
 * MW-370: the amount of “Catat”, typed on its own keys. The text is what `parseMoney` reads: digits, then at most one
 * comma with the decimals the currency has. Every key either gives such a text or leaves it as it was.
 */
export const BACKSPACE = 'hapus';
/** Digits before the comma; a longer amount goes through the full form. */
const WHOLE_DIGITS = 10;
/** Currencies whose prices have no small change, so the corner key adds thousands instead of a comma. */
const NO_CHANGE = new Set<string>(['IDR', 'JPY', 'KRW', 'VND']);

const hasComma = (currency: Currency) => currencyDigits(currency) > 0 && !NO_CHANGE.has(currency);

/** The twelve keys, row by row. */
export function amountKeys(currency: Currency): string[] {
  return ['1', '2', '3', '4', '5', '6', '7', '8', '9', hasComma(currency) ? ',' : '000', '0', BACKSPACE];
}

export function pressAmountKey(text: string, key: string, currency: Currency): string {
  if (key === BACKSPACE) return text.slice(0, -1);
  const [whole, change] = text.split(',') as [string, string | undefined];
  if (key === ',') return !hasComma(currency) || change !== undefined ? text : `${whole || '0'},`;
  if (!/^\d+$/.test(key)) return text;
  if (change !== undefined) return change.length + key.length > currencyDigits(currency) ? text : text + key;
  const next = `${whole}${key}`.replace(/^0+(?=\d)/, '');
  return next.length > WHOLE_DIGITS || (next === '0' && whole === '0') ? text : /^0+$/.test(next) ? '0' : next;
}

/** The typed amount in minor units, or null while it is empty or zero. */
export function typedAmount(text: string, currency: Currency): number | null {
  const minor = parseMoney(text.replace(/,$/, ''), currency);
  return minor !== null && Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/** The typed amount as money while it is still being typed: “₺85,” and “₺85,5” keep what was pressed. */
export function amountText(text: string, currency: Currency): string {
  const [whole, change] = text.split(',') as [string, string | undefined];
  return formatMoney(parseMoney(whole || '0', currency) ?? 0, currency) + (change === undefined ? '' : `,${change}`);
}

const RECENT_DAYS = 90;

/** The categories offered as buttons: the ones used most for spending in the last 90 days, then ever, then the rest of the list. */
export function quickCategories(names: readonly string[], entries: readonly Pick<Entry, 'type' | 'category' | 'date'>[], today: string, count = 4): string[] {
  const choices = names.filter(name => !isUncategorized(name));
  const from = isValidDate(today) ? addDays(today, -RECENT_DAYS) : '';
  const recent = categoryPickerOrder(choices, entries.filter(entry => entry.date >= from), 'expense').frequent;
  const ever = categoryPickerOrder(choices, entries, 'expense');
  return [...new Set([...recent, ...ever.frequent, ...ever.rest])].slice(0, count);
}
