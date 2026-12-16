import { useMemo } from 'react';
import { dailyCost, dailyCostChange, type DailyCost } from '../lib/dailyCost';
import type { Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import type { SourceDocument } from '../lib/sourceModel';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; currency: Currency; today: string }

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
  const range = cost?.recent ? cost.recent.from === cost.recent.to ? monthLabel(cost.recent.to) : `${monthLabel(cost.recent.from)} sampai ${monthLabel(cost.recent.to)}` : '';
  return <section className="panel daily-cost-card" aria-labelledby="daily-cost-title" data-testid="daily-cost">
    <h2 className="stat-label" id="daily-cost-title">Biaya hidup per hari</h2>
    {!cost ? <p className="notice warning" role="alert">Biaya hidup per hari belum dapat dihitung.</p>
      : !cost.spent && !cost.recent
        ? <p className="stat-foot" data-testid="daily-cost-empty">Belum ada pengeluaran {currency} terkonfirmasi untuk dihitung.</p>
        : <>
          <p className="daily-cost-now" data-testid="daily-cost-now" data-amount={hidden ? undefined : cost.perDay} data-days={cost.days}>
            <strong><PrivateAmount value={cost.perDay} currency={currency} /></strong> per hari bulan ini
          </p>
          <p className="stat-foot">Total <PrivateAmount value={cost.spent} currency={currency} />{` dalam ${cost.days} hari pertama ${monthLabel(today.slice(0, 7))}.`}</p>
          {cost.recent && <p className="daily-cost-recent" data-testid="daily-cost-recent" data-amount={hidden ? undefined : cost.recent.perDay} data-change={hidden ? undefined : change ?? undefined}>
            {`Rata-rata ${range}: `}<PrivateAmount value={cost.recent.perDay} currency={currency} />{' per hari.'}
            {!hidden && change !== null && (change === 0 ? ' Bulan ini sama saja.' : ` Bulan ini ${Math.abs(change)}% lebih ${change > 0 ? 'tinggi' : 'rendah'}.`)}
          </p>}
        </>}
    <p className="field-help">Dari pengeluaran terkonfirmasi, tanpa pindah uang antar dompetmu. Hari ini ikut dihitung.</p>
  </section>;
}
