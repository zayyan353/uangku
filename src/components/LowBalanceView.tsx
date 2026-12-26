import { useMemo, useState } from 'react';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { useDebts } from '../hooks/useDebts';
import { useSavingsGoals } from '../hooks/useSavingsGoals';
import { formatDate, formatMoney, type Currency } from '../lib/finance';
import { balancePath, LOW_POINT_MONTHS, type BalancePath, type LowPointMonths } from '../lib/lowBalance';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';

const CHART_W = 320, CHART_H = 100;
const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/** What fed the path, as a short list in words: “2 rutin, 1 cicilan dan 3 pola rutin”. */
function sourcesText(counts: BalancePath['counts']): string {
  const parts = [
    counts.routine && `${counts.routine} rutin`,
    counts.debt && `${counts.debt} cicilan`,
    counts.goal && `${counts.goal} target tabungan`,
    counts.pattern && `${counts.pattern} pola rutin dari riwayat`,
  ].filter((part): part is string => !!part);
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} dan ${parts[parts.length - 1]}`;
}

/** A step line: the balance holds until the next day something changes it. */
function PathChart({ path, start, currency }: { path: BalancePath; start: number; currency: Currency }) {
  const first = dayNumber(path.from), span = Math.max(dayNumber(path.to) - first, 1);
  const balances = [start, ...path.points.map(point => point.balance)];
  const top = Math.max(0, ...balances), bottom = Math.min(0, ...balances), height = top - bottom || 1;
  const x = (date: string) => ((dayNumber(date) - first) / span * CHART_W).toFixed(1);
  const y = (amount: number) => ((top - amount) / height * CHART_H).toFixed(1);
  let level = start;
  const steps = [`0,${y(start)}`];
  for (const point of path.points) {
    steps.push(`${x(point.date)},${y(level)}`, `${x(point.date)},${y(point.balance)}`);
    level = point.balance;
  }
  steps.push(`${CHART_W},${y(level)}`);
  const lowest = path.lowest!;
  return <figure className="fi-chart low-point-figure">
    <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" role="img"
      aria-label={`Perkiraan saldo ${currency} dari hari ini sampai ${formatDate(path.to)}: paling tipis ${formatMoney(lowest.balance, currency)} pada ${formatDate(lowest.date)}.`}>
      {bottom < 0 && top > 0 && <line className="fi-chart-cross" x1={0} y1={y(0)} x2={CHART_W} y2={y(0)} vectorEffect="non-scaling-stroke" />}
      <polyline className="fi-chart-income" fill="none" points={steps.join(' ')} vectorEffect="non-scaling-stroke" data-testid="low-point-line" />
      <line className="low-point-mark" x1={x(lowest.date)} y1={0} x2={x(lowest.date)} y2={CHART_H} vectorEffect="non-scaling-stroke" data-testid="low-point-mark" />
    </svg>
    <figcaption className="fi-chart-axis"><span>Hari ini</span><span>{formatDate(path.to)}</span></figcaption>
  </figure>;
}

/**
 * MW-340a (idea 108): the balance day by day for the next 3, 6 or 12 months, from routines, installments,
 * savings goals and patterns, with the thinnest day marked. In privacy mode only the date is shown.
 */
export default function LowBalanceView({ data, currency, today, postings, routines }: {
  data: SourceDocument; currency: Currency; today: string; postings?: PostingContext; routines?: readonly MonthlyRoutine[];
}) {
  const { hidden } = usePrivacyAmounts();
  const [months, setMonths] = useState<LowPointMonths>(3);
  const debts = useDebts().debts;
  const goals = useSavingsGoals().goals;
  const result = useMemo(() => {
    const plans = data.demo ? { context: postings } : { routines, debts, goals, context: postings };
    try { return { path: balancePath(data, currency, today, months, plans) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Titik saldo terendah belum dapat dihitung.' }; }
  }, [data, currency, today, months, postings, routines, debts, goals]);
  const path = result.path;
  const negative = path?.points.find(point => point.balance < 0);
  return <div className="forecast-year low-point" data-testid="low-point" data-months={months}>
    <h3 className="forecast-heading"><span className="forecast-badge">Perkiraan</span> Titik saldo terendah ke depan</h3>
    <div className="tab-group" role="group" aria-label="Rentang titik saldo terendah">
      {LOW_POINT_MONTHS.map(value => <button key={value} type="button" className={months === value ? 'active' : ''} aria-pressed={months === value} onClick={() => setMonths(value)}>{value} bulan</button>)}
    </div>
    {!path ? <p className="notice warning" role="alert">{result.error}</p>
    : path.start === null || !path.lowest ? <p className="field-help" data-testid="low-point-unknown">Saldo {currency} hari ini belum dapat dipastikan, jadi titik terendahnya belum bisa dihitung.</p>
    : !path.events.length ? <p className="field-help" data-testid="low-point-none">Belum ada rutin, cicilan, target tabungan, atau pola rutin {currency} sampai {formatDate(path.to)}, jadi saldo dianggap tetap seperti hari ini.</p>
    : <>
      {!hidden && <PathChart path={path} start={path.start} currency={currency} />}
      <p className="low-point-lowest" data-testid="low-point-lowest" data-date={path.lowest.date} data-amount={hidden ? undefined : path.lowest.balance}>
        Paling tipis {path.lowest.date === today ? 'hari ini' : formatDate(path.lowest.date)}{hidden ? '.' : <>: <strong><PrivateAmount value={path.lowest.balance} currency={currency} /></strong>.</>}
      </p>
      {negative && <p className="notice warning" data-testid="low-point-negative" data-date={negative.date}>Saldo diperkirakan minus mulai {formatDate(negative.date)}. Ada yang perlu digeser atau disiapkan sebelum tanggal itu.</p>}
      <HowCounted><p className="field-help forecast-daily-caption">Saldo rekening bank dan dompet digital hari ini, ditambah {sourcesText(path.counts)} sampai {formatDate(path.to)}. Belanja sekali jalan belum masuk, jadi saldo aslinya biasanya lebih rendah.</p></HowCounted>
    </>}
  </div>;
}
