import { useMemo, useState } from 'react';
import { formatDate, formatMoney, type State, type Wallet } from '../lib/finance';
import type { PostingContext } from '../lib/transferPostings';
import { BALANCE_RANGES, summarizeBalances, walletBalancePoints, type BalanceRange, type BalanceSummary } from '../lib/walletBalanceHistory';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';
import { choiceStorage, readWalletChart, writeWalletChart } from '../lib/viewChoices';

const CHART_W = 320, CHART_H = 100;

function pointName(date: string, today: string): string {
  return date === today ? 'hari ini' : `akhir ${formatDate(date).replace(/^\d+ /, '')}`;
}

/** One sentence on how the balance moved, with the amounts left out in privacy mode. */
export function balanceChangeText(summary: BalanceSummary, wallet: Wallet, today: string, hidden: boolean): string {
  const money = (value: number) => hidden ? '' : ` ${formatMoney(value, wallet.currency)}`;
  const since = pointName(summary.first.date, today);
  if (summary.change === 0) return `Saldo ${wallet.name} sama dengan ${since}.`;
  return `Saldo ${wallet.name} ${summary.change > 0 ? 'naik' : 'turun'}${money(Math.abs(summary.change))} sejak ${since}.`;
}

/**
 * MW-218a: one wallet's balance at the end of each month and today, as a line. The wallet and the range are
 * picked here and remembered on this device (MW-254); a remembered wallet that is gone falls back to the first. In privacy mode only the direction is shown, without the line or amounts.
 * A wallet at zero over the whole range gets one line instead of a flat line (MW-271).
 */
export default function WalletBalanceChart({ state, wallets, today, context }: { state: State; wallets: readonly Wallet[]; today: string; context?: PostingContext }) {
  const { hidden } = usePrivacyAmounts();
  const [saved, setSaved] = useState(() => readWalletChart(choiceStorage()));
  const picked = saved.walletId, range = saved.range;
  const remember = (next: { walletId: string; range: BalanceRange }) => { setSaved(next); writeWalletChart(choiceStorage(), next); };
  const setPicked = (walletId: string) => remember({ walletId, range });
  const setRange = (next: BalanceRange) => remember({ walletId: picked, range: next });
  const wallet = wallets.find(item => item.id === picked) ?? wallets[0];
  const points = useMemo(() => wallet ? walletBalancePoints(state, wallet.id, today, range, context) : [], [state, wallet, today, range, context]);
  if (!wallet) return null;
  const summary = summarizeBalances(points);
  // MW-271: a wallet at zero all along (a new, empty one) has no line worth drawing.
  const flatZero = !!summary && summary.low.balance === 0 && summary.high.balance === 0;
  // MW-400: on a page of its own the balance of today leads.
  const own = useOwnPage(), latest = points.at(-1)?.balance ?? null;
  const known = points.flatMap(point => point.balance === null ? [] : [point.balance]);
  const top = Math.max(0, ...known), bottom = Math.min(0, ...known);
  const span = top - bottom || 1;
  const x = (index: number) => (points.length < 2 ? 0 : index / (points.length - 1) * CHART_W).toFixed(1);
  const y = (amount: number) => ((top - amount) / span * CHART_H).toFixed(1);
  const line = points.flatMap((point, index) => point.balance === null ? [] : [`${x(index)},${y(point.balance)}`]).join(' ');
  return <section className="wallet-balance-chart" data-testid="wallet-balance-chart" data-wallet-id={wallet.id} data-range={range}>
    <div className="section-heading"><div><h2 className="section-title">Grafik saldo per dompet</h2><p className="section-description">Saldo di akhir tiap bulan dan hari ini.</p></div></div>
    {own && latest !== null && <PlanHero label={`Saldo ${wallet.name}`} testId="wallet-balance-now" amount={latest} value={<PrivateAmount value={latest} currency={wallet.currency} />} />}
    <div className="wallet-balance-controls">
      {wallets.length > 1 && <label className="wallet-balance-pick"><span>Dompet</span>
        <select className="field-input" aria-label="Dompet untuk grafik saldo" value={wallet.id} onChange={event => setPicked(event.target.value)}>
          {wallets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      <div className="tab-group" role="group" aria-label="Rentang grafik saldo">
        {BALANCE_RANGES.map(months => <button key={months} type="button" className={range === months ? 'active' : ''} aria-pressed={range === months} onClick={() => setRange(months)}>{months} bulan</button>)}
      </div>
    </div>
    {flatZero && !hidden ? <p className="wallet-balance-note" data-testid="wallet-balance-zero">Saldo {wallet.name} masih nol di rentang ini. Garisnya muncul setelah ada catatan yang mengubah saldo.</p>
    : summary ? <>
      {!hidden && <figure className="fi-chart wallet-balance-figure">
        <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" role="img"
          aria-label={`Saldo ${wallet.name} dari ${pointName(summary.first.date, today)} sampai hari ini: terendah ${formatMoney(summary.low.balance, wallet.currency)}, tertinggi ${formatMoney(summary.high.balance, wallet.currency)}.`}>
          {bottom < 0 && top > 0 && <line className="fi-chart-cross" x1={0} y1={y(0)} x2={CHART_W} y2={y(0)} vectorEffect="non-scaling-stroke" />}
          <polyline className="fi-chart-income" fill="none" points={line} vectorEffect="non-scaling-stroke" data-testid="wallet-balance-line" />
        </svg>
        <figcaption className="fi-chart-axis"><span>{formatDate(points[0].date)}</span><span>Hari ini</span></figcaption>
      </figure>}
      <p className="wallet-balance-text" data-testid="wallet-balance-change" data-change={hidden ? undefined : summary.change}>{balanceChangeText(summary, wallet, today, hidden)}</p>
      {!hidden && <p className="wallet-balance-range" data-testid="wallet-balance-range">Terendah {formatMoney(summary.low.balance, wallet.currency)} ({pointName(summary.low.date, today)}), tertinggi {formatMoney(summary.high.balance, wallet.currency)} ({pointName(summary.high.date, today)}).</p>}
      {summary.missing > 0 && <p className="wallet-balance-note" data-testid="wallet-balance-missing">{summary.missing} titik belum bisa dihitung karena saldo awal yang disetujui dimulai lebih baru.</p>}
    </> : <p className="wallet-balance-note" data-testid="wallet-balance-empty">Saldo {wallet.name} belum bisa digambar untuk rentang ini.</p>}
  </section>;
}
