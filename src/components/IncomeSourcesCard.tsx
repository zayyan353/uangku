import { useMemo } from 'react';
import type { Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { incomeSources, type IncomeSources, type SourceSteadiness } from '../lib/incomeSources';
import type { SourceDocument } from '../lib/sourceModel';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string }

const STEADINESS: Record<SourceSteadiness, string> = {
  steady: 'stabil tiap bulan',
  varies: 'tiap bulan, jumlahnya naik turun',
  sometimes: 'tidak tiap bulan',
};
const shareText = (bp: number) => `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(bp / 100)}%`;

/**
 * MW-336a (idea 103) “Pemasukan per sumber”: confirmed income split by its category over the last full months,
 * with each source's share, average a month and how steady it was. Only a reading; nothing is stored.
 */
export default function IncomeSourcesCard({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  const result = useMemo((): IncomeSources | null => {
    try { return incomeSources(data, currency, today); } catch { return null; }
  }, [data, currency, today]);
  const range = !result?.from || !result.to ? '' : result.from === result.to ? monthLabel(result.to) : `${monthLabel(result.from)} sampai ${monthLabel(result.to)}`;
  const ownPage = useOwnPage();
  const basis = result && <p className="stat-foot">{result.months
    ? `Dari pemasukan ${range}, dipisah menurut kategorinya. Bulan ini belum dihitung karena belum selesai.`
    : 'Belum ada bulan yang selesai. Porsi dan rata-ratanya muncul setelah bulan ini lewat.'}</p>;
  return <section className="panel income-sources-card" aria-labelledby="income-sources-title" data-testid="income-sources">
    <h2 className="stat-label" id="income-sources-title">Pemasukan per sumber</h2>
    {!result ? <p className="notice warning" role="alert">Pemasukan per sumber belum dapat dihitung.</p>
      : !result.sources.length
        ? <p className="stat-foot" data-testid="income-sources-empty">Belum ada pemasukan {currency} terkonfirmasi untuk dipisah per sumber.</p>
        : <>
          {!(ownPage && result.months > 0) && basis}
          <ul className="income-forecast-list" data-testid="income-sources-list">{result.sources.map((source, index) =>
            <li key={source.name} className="income-source-row" data-testid="income-source" data-amount={hidden ? undefined : source.total} data-share={source.share} data-steadiness={source.steadiness}>
              <span className="income-forecast-name">
                <strong>{hidden ? `Sumber ${index + 1}` : source.name}</strong>
                {result.months ? ` · ${shareText(source.share)} · ${STEADINESS[source.steadiness]}` : ''}
              </span>
              <span className="income-forecast-amount">
                {result.months ? <><PrivateAmount value={source.average} currency={currency} />{' per bulan'}</> : <PrivateAmount value={source.thisMonth} currency={currency} />}
              </span>
            </li>)}</ul>
          {result.sources.length === 1 && result.months > 0 && <p className="stat-foot" data-testid="income-sources-hint">
            Semua pemasukan ada di satu kategori. Pisahkan kategorinya, misalnya Gaji, Tip, atau Beasiswa, supaya tiap sumber kelihatan.
          </p>}
          {ownPage && result.months > 0 && <HowCounted>{basis}</HowCounted>}
        </>}
  </section>;
}
