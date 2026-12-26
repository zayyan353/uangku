import { useMemo } from 'react';
import type { Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { incomeForecast, type IncomeForecast } from '../lib/incomeForecast';
import type { SourceDocument } from '../lib/sourceModel';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string }

/**
 * MW-226a “Perkiraan pemasukan bulan depan”: recurring income expected next month, or the recent average when
 * nothing looks recurring yet. Only a reading; nothing is stored.
 */
export default function IncomeForecastCard({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  const forecast = useMemo((): IncomeForecast | null => {
    try { return incomeForecast(data, currency, today); } catch { return null; }
  }, [data, currency, today]);
  const range = forecast?.recent ? forecast.recent.from === forecast.recent.to ? monthLabel(forecast.recent.to) : `${monthLabel(forecast.recent.from)} sampai ${monthLabel(forecast.recent.to)}` : '';
  const ownPage = useOwnPage();
  const basis = forecast && <p className="stat-foot">{forecast.basis === 'recurring'
    ? `Hanya dari pemasukan yang tampak rutin di rekening dan e-wallet. Pemasukan sekali-sekali, seperti bonus atau kerja lepas, tidak dihitung${forecast.recent ? '; rata-rata di bawah memasukkan semuanya sebagai pembanding' : ''}.`
    : 'Belum ada pemasukan yang tampak rutin, jadi ini rata-rata pemasukan beberapa bulan terakhir.'}</p>;
  return <section className="panel income-forecast-card" aria-labelledby="income-forecast-title" data-testid="income-forecast">
    <h2 className="stat-label" id="income-forecast-title">Perkiraan pemasukan bulan depan</h2>
    {!forecast ? <p className="notice warning" role="alert">Perkiraan pemasukan belum dapat dihitung.</p>
      : forecast.basis === 'none'
        ? <p className="stat-foot" data-testid="income-forecast-empty">Belum ada pemasukan {currency} terkonfirmasi untuk diperkirakan.</p>
        : <>
          {ownPage ? <PlanHero label={`Kira-kira masuk ${monthLabel(forecast.month)}`} testId="income-forecast-total" amount={forecast.estimate} value={<PrivateAmount value={forecast.estimate} currency={currency} />} />
            : <p className="income-forecast-total" data-testid="income-forecast-total" data-amount={hidden ? undefined : forecast.estimate} data-basis={forecast.basis}>
            <strong><PrivateAmount value={forecast.estimate} currency={currency} /></strong>{` di ${monthLabel(forecast.month)}`}
          </p>}
          {!(ownPage && forecast.basis === 'recurring') && basis}
          {forecast.sources.length > 0 && <ul className="income-forecast-list" data-testid="income-forecast-list">{forecast.sources.map(source =>
            <li key={`${source.walletName}:${source.merchant}:${source.cadence}`} className="income-forecast-row" data-amount={hidden ? undefined : source.amount * source.times} data-times={source.times}>
              <span className="income-forecast-name"><strong>{source.merchant}</strong>{` · ${source.walletName} · ${source.cadence === 'weekly' ? `${source.times}× tiap minggu` : 'tiap bulan'}`}</span>
              <span className="income-forecast-amount"><PrivateAmount value={source.amount * source.times} currency={currency} /></span>
            </li>)}</ul>}
          {forecast.recent && <p className="income-forecast-recent" data-testid="income-forecast-recent" data-amount={hidden ? undefined : forecast.recent.average} data-months={forecast.recent.months}>
            {`Rata-rata pemasukan ${range}: `}<PrivateAmount value={forecast.recent.average} currency={currency} />{' per bulan.'}
          </p>}
        </>}
    <HowCounted>
      {ownPage && forecast?.basis === 'recurring' && basis}
      <p className="field-help">Hanya perkiraan dari riwayat. Pemasukan yang belum pernah tercatat tiga kali berturut-turut tidak ikut di daftar rutin.</p>
    </HowCounted>
  </section>;
}
