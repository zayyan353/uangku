import { UNCATEGORIZED } from './categorySettings';
import { isValidDate, type Currency } from './finance';
import { previousMonth } from './historyView';
import type { SourceDocument } from './sourceModel';

/**
 * MW-336a (idea 103) “Pemasukan per sumber”: confirmed income in wallets of one currency, split by its category
 * (salary, tips, a scholarship, money from family, a side job), over the last full months. Each source shows its
 * share of the total, its average a month and how steady it was. Only a reading; nothing is stored.
 *
 * Example over 6 months: Gaji 1.000 every month (share 80%, steady), Tip 150 to 350 every month (varies), Beasiswa
 * 1.500 once (now and then).
 */

/** Full months read, at most. Months before the first confirmed income are left out. */
const SOURCE_MONTHS = 6;
/** Below this spread between the highest and lowest month, against the average, a source counts as steady. */
const STEADY_SPREAD_BP = 2_000;

export type SourceSteadiness = 'steady' | 'varies' | 'sometimes';
interface IncomeSource {
  name: string;
  total: number;
  /** Share of all income in the months read, in basis points. */
  share: number;
  /** Total divided by the months read. */
  average: number;
  /** Months with income from this source. */
  monthsWith: number;
  steadiness: SourceSteadiness;
  /** Income from this source so far this month. */
  thisMonth: number;
}
export interface IncomeSources {
  /** Oldest and newest month read, `YYYY-MM`; null when no full month has income. */
  from: string | null;
  to: string | null;
  months: number;
  total: number;
  sources: IncomeSource[];
}

/** The income sources for wallets of `currency`, read on `today`. */
export function incomeSources(data: SourceDocument, currency: Currency, today: string): IncomeSources {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const thisMonth = today.slice(0, 7);
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  const byName = new Map<string, Map<string, number>>();
  let first: string | null = null;
  for (const entry of data.state.entries) {
    if (entry.type !== 'income' || !wallets.has(entry.walletId) || !isValidDate(entry.date) || entry.date > today) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    const month = entry.date.slice(0, 7), name = entry.category.trim() || UNCATEGORIZED;
    if (!first || month < first) first = month;
    const months = byName.get(name) ?? new Map<string, number>();
    months.set(month, (months.get(month) ?? 0) + entry.amount);
    byName.set(name, months);
  }
  const read: string[] = [];
  for (let at = previousMonth(thisMonth); at && first && at >= first && read.length < SOURCE_MONTHS; at = previousMonth(at)) read.unshift(at);
  const sources: IncomeSource[] = [];
  let total = 0;
  for (const [name, months] of byName) {
    const amounts = read.map(month => months.get(month) ?? 0);
    const sum = amounts.reduce((a, b) => a + b, 0);
    const now = months.get(thisMonth) ?? 0;
    if (sum === 0 && now === 0) continue;
    total += sum;
    if (!Number.isSafeInteger(total)) throw new RangeError('Pemasukan melewati batas nominal aman.');
    const monthsWith = amounts.filter(amount => amount > 0).length;
    const average = read.length ? Math.round(sum / read.length) : 0;
    const spread = monthsWith ? Math.max(...amounts) - Math.min(...amounts) : 0;
    const steadiness: SourceSteadiness = monthsWith < read.length || !read.length ? 'sometimes'
      : spread * 10_000 <= average * STEADY_SPREAD_BP ? 'steady' : 'varies';
    sources.push({ name, total: sum, share: 0, average, monthsWith, steadiness, thisMonth: now });
  }
  for (const source of sources) source.share = total ? Math.round(source.total * 10_000 / total) : 0;
  sources.sort((a, b) => b.total - a.total || b.thisMonth - a.thisMonth || a.name.localeCompare(b.name, 'id-ID'));
  return { from: read[0] ?? null, to: read.at(-1) ?? null, months: read.length, total, sources };
}
