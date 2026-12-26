import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PlanHero from './PlanHero';
import { formatDate, type Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import { currencyScale } from '../lib/currencyCatalog';
import { TOP_MERCHANT_RANGES, topMerchants, topMerchantsFrom, type TopMerchantsRange } from '../lib/topMerchants';
import { useFold, useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string }
const STEP = 10;

function Body({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  // MW-398a: on a page of its own the total leads, and a row is the name, how often and how much.
  const own = useOwnPage();
  const [limit, setLimit] = useState(STEP);
  const [range, setRange] = useState<TopMerchantsRange>('all');
  const from = topMerchantsFrom(range, today);
  const result = useMemo(() => {
    try { return { value: topMerchants(data, currency, today, from) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Tempat belanja belum dapat dihitung.' }; }
  }, [data, currency, today, from]);
  // MW-299: an average is shown in whole units; cents add nothing to “how much do I spend there”.
  const scale = currencyScale(currency);
  const average = (total: number, count: number) => Math.max(scale, Math.round(total / count / scale) * scale);
  const pick = <div className="tab-group" role="group" aria-label="Rentang tempat belanja" data-testid="top-merchants-range">
    {TOP_MERCHANT_RANGES.map(option => <button key={option.value} type="button" className={range === option.value ? 'active' : ''} aria-pressed={range === option.value}
      onClick={() => { setRange(option.value); setLimit(STEP); }}>{option.label}</button>)}
  </div>;
  if (!result.value) return <>{pick}<p className="notice warning" role="alert">{result.error}</p></>;
  const { rows, named, unnamed } = result.value;
  const span = from === null ? 'sepanjang catatan' : `sejak ${formatDate(from)}`;
  if (!rows.length) return <>{pick}<p className="field-help" data-testid="top-merchants-empty">Belum ada tempat belanja yang dikenali dari keterangan transaksi {currency} {span}.</p></>;
  return <>
    {own && <PlanHero label={`Total ${span}`} testId="top-merchants-total" amount={named} value={<PrivateAmount value={named} currency={currency} />}
      note={<>{`Di ${rows.length} tempat`}{unnamed > 0 && <><span>, tanpa nama tempat </span><PrivateAmount value={unnamed} currency={currency} /></>}</>} />}
    {pick}
    {!own && <p className="top-merchants-note" data-testid="top-merchants-total" data-places={rows.length} data-amount={hidden ? undefined : named}>
      {`${rows.length} tempat dikenali ${span}, total `}<PrivateAmount value={named} currency={currency} />
      {unnamed > 0 && <>{' · pengeluaran tanpa nama tempat '}<PrivateAmount value={unnamed} currency={currency} /></>}
    </p>}
    <ol className="routine-list top-merchants-list" data-testid="top-merchants-list">{rows.slice(0, limit).map((row, index) =>
      <li key={row.name} data-testid="top-merchant-row" data-count={row.count} data-amount={hidden ? undefined : row.total}>
        <span className="top-merchants-rank" aria-hidden="true">{index + 1}</span>
        <span className="routine-name"><strong>{hidden ? `Tempat ${index + 1}` : row.name}</strong>
          <span>{`${row.count} kali · rata-rata `}<PrivateAmount value={average(row.total, row.count)} currency={currency} />{!own && ` · terakhir ${formatDate(row.last)}`}</span></span>
        <strong className="top-merchants-amount"><PrivateAmount value={row.total} currency={currency} /></strong>
      </li>)}</ol>
    {limit < rows.length && <button type="button" className="text-link" onClick={() => setLimit(limit + STEP)}>{`Tampilkan ${Math.min(STEP, rows.length - limit)} lagi`}</button>}
  </>;
}

/** MW-229a: the places with the most spending across every record, folded until opened so the work runs only when asked. */
export default function TopMerchantsCard(props: Props) {
  const [open, setOpen] = useFold();
  const controls = useId();
  return <section className="panel top-merchants-card" data-testid="top-merchants">
    <FoldHeader mark="merchants" title="Tempat belanja teratas" description={`Tempat dengan pengeluaran terbesar · semua dompet ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <Body key={`${props.currency}-${props.today}`} {...props} />}</div>
  </section>;
}
