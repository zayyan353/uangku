import type { Currency } from '../lib/finance';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { dateLocale } from '../lib/language';

export interface ValueHistoryRow {
  month: string;
  /** Null when the month's value cannot be worked out; the row then says so. */
  amount: number | null;
  /** Shown under the amount, for example the cost of the portfolio. */
  detail?: { label: string; amount: number };
}

const monthName = new Intl.DateTimeFormat(dateLocale(), { month: 'short', year: 'numeric', timeZone: 'UTC' });
const label = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));

/** How many months are listed at most, newest last. */
const VALUE_HISTORY_MONTHS = 12;

/**
 * MW-184b and MW-203b: one row per month with a bar against the largest month, as the Tren table does. A negative
 * value draws its bar in the spending colour. Bars stay in privacy mode, like the Tren bars; amounts are hidden.
 */
export default function ValueHistoryList({ rows, currency, testId, title }: { rows: readonly ValueHistoryRow[]; currency: Currency; testId: string; title: string }) {
  const { hidden } = usePrivacyAmounts();
  const shown = rows.slice(-VALUE_HISTORY_MONTHS);
  const largest = Math.max(1, ...shown.map(row => Math.abs(row.amount ?? 0)));
  return <ol className="value-history" data-testid={testId} data-currency={currency} aria-label={title}>
    {shown.map(row => <li key={row.month} className="value-history-row" data-month={row.month} data-amount={hidden ? undefined : row.amount ?? undefined}>
      <span className="value-history-month">{label(row.month)}</span>
      <span className="value-history-track" aria-hidden="true">
        {row.amount !== null && row.amount !== 0 && <span className={`value-history-bar${row.amount < 0 ? ' negative' : ''}`}
          style={{ width: `${Math.max(2, Math.abs(row.amount) / largest * 100)}%` }} />}
      </span>
      <span className="value-history-amount">
        {row.amount === null ? 'Belum diketahui' : <PrivateAmount value={row.amount} currency={currency} />}
        {row.detail && <small>{row.detail.label} <PrivateAmount value={row.detail.amount} currency={currency} /></small>}
      </span>
    </li>)}
  </ol>;
}
