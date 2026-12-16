import { indexBankWording } from './bankWording';
import { isValidDate, type Currency } from './finance';
import { merchantKey } from './merchantKey';
import type { SourceDocument } from './sourceModel';

interface MerchantTotal { name: string; total: number; count: number; first: string; last: string }

function add(left: number, right: number): number {
  if (!Number.isSafeInteger(right) || right < 0 || right > Number.MAX_SAFE_INTEGER - left) {
    throw new RangeError('Total tempat belanja melewati batas nominal aman.');
  }
  return left + right;
}

/**
 * MW-229a: every recognisable place across all confirmed expenses in one currency up to `through`, biggest total first.
 * The place comes from the bank wording when the row was imported, else from its note, read the same way as the year
 * recap. Cash wallets count too. A transfer fee is not a place, so fees are left out.
 */
export function topMerchants(data: SourceDocument, currency: Currency, through: string) {
  if (!isValidDate(through)) throw new RangeError('Tanggal acuan tempat belanja tidak valid.');
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const wording = indexBankWording(data);
  const places = new Map<string, MerchantTotal>();
  let named = 0, unnamed = 0;
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense' || !wallets.has(entry.walletId) || !isValidDate(entry.date) || entry.date > through || entry.amount <= 0) continue;
    const name = merchantKey(wording.get(entry.id)?.description ?? entry.note);
    if (!name) { unnamed = add(unnamed, entry.amount); continue; }
    named = add(named, entry.amount);
    const place = places.get(name);
    if (!place) { places.set(name, { name, total: entry.amount, count: 1, first: entry.date, last: entry.date }); continue; }
    place.total = add(place.total, entry.amount);
    place.count++;
    if (entry.date < place.first) place.first = entry.date;
    if (entry.date > place.last) place.last = entry.date;
  }
  const rows = [...places.values()].sort((a, b) => b.total - a.total || b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { rows, named, unnamed };
}
