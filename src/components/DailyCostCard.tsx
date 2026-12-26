import { useMemo } from 'react';
import { dailyCost, dailyCostChange, type DailyCost } from '../lib/dailyCost';
import type { Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import type { SourceDocument } from '../lib/sourceModel';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string }

/** MW-302: “September 2026 sampai November 2026” only when no month in between was skipped. */
function monthsText(months: string[]): string {
  if (months.length === 1) return monthLabel(months[0]);
  const [first, last] = [months[0], months[months.length - 1]];
  const span = (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(last.slice(5, 7)) - Number(first.slice(5, 7)) + 1;
  if (span === months.length) return `${monthLabel(first)} sampai ${monthLabel(last)}`;
  const labels = months.map(monthLabel);
  return `${labels.slice(0, -1).join(', ')} dan ${labels[labels.length - 1]}`;
}

/** MW-302: from ten times up, plain words instead of a four-digit percentage. */
function changeText(change: number, perDay: number, recent: number): string {
  if (change === 0) return ' Bulan ini sama saja.';
  if (change >= 1000) return ` Bulan ini sekitar ${Math.round(perDay / recent)} kali lipat rata-ratanya.`;
  return change > 0 ? ` Bulan ini ${change}% lebih tinggi.` : ` Bulan ini ${-change}% lebih rendah.`;
}
/** Below this many days, one purchase moves the per-day cost a lot. */
const EARLY_DAYS = 7;

/**
 * MW-225a “Biaya hidup per hari”: this month's confirmed spending per day so far, beside the average of the last
 * three full months. Only a reading; nothing is stored.
 */
export default function DailyCostCard({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  const cost = useMemo((): DailyCost | null => {
    try { return dailyCost(data, currency, today); } catch { return null; }
  }, [data, currency, today]);
  const change = cost ? dailyCostChange(cost) : null;
  const range = cost?.recent ? monthsText(cost.recent.months) : '';
  const own = useOwnPage();
  return <section className="panel daily-cost-card" aria-labelledby="daily-cost-title" data-testid="daily-cost">
    <h2 className="stat-label" id="daily-cost-title">Biaya hidup per hari</h2>
    {!cost ? <p className="notice warning" role="alert">Biaya hidup per hari belum dapat dihitung.</p>
      : !cost.spent && !cost.recent
        ? <p className="stat-foot" data-testid="daily-cost-empty">Belum ada pengeluaran {currency} terkonfirmasi untuk dihitung.</p>
        : <>
          {own ? <PlanHero label="Per hari bulan ini" testId="daily-cost-now" amount={cost.perDay} value={<PrivateAmount value={cost.perDay} currency={currency} />} note={<>Total <PrivateAmount value={cost.spent} currency={currency} />{` dalam ${cost.days} hari pertama ${monthLabel(today.slice(0, 7))}.`}
            {cost.days < EARLY_DAYS && <span data-testid="daily-cost-early">{` Baru ${cost.days} hari, jadi angka per harinya masih bisa banyak berubah.`}</span>}</>} />
            : <><p className="daily-cost-now" data-testid="daily-cost-now" data-amount={hidden ? undefined : cost.perDay} data-days={cost.days}>
            <strong><PrivateAmount value={cost.perDay} currency={currency} /></strong> per hari bulan ini
          </p>
          <p className="stat-foot">Total <PrivateAmount value={cost.spent} currency={currency} />{` dalam ${cost.days} hari pertama ${monthLabel(today.slice(0, 7))}.`}
            {cost.days < EARLY_DAYS && <span data-testid="daily-cost-early">{` Baru ${cost.days} hari, jadi angka per harinya masih bisa banyak berubah.`}</span>}</p></>}
          {cost.recent && <p className="daily-cost-recent" data-testid="daily-cost-recent" data-amount={hidden ? undefined : cost.recent.perDay} data-change={hidden ? undefined : change ?? undefined}>
            {`Rata-rata ${range}: `}<PrivateAmount value={cost.recent.perDay} currency={currency} />{' per hari.'}
            {!hidden && change !== null && changeText(change, cost.perDay, cost.recent.perDay)}
          </p>}
        </>}
    <HowCounted><p className="field-help">Dari pengeluaran terkonfirmasi, tanpa pindah uang antar dompetmu. Hari ini ikut dihitung.</p></HowCounted>
  </section>;
}
