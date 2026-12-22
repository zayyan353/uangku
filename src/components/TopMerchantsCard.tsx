import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate, type Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import { topMerchants } from '../lib/topMerchants';

interface Props { data: SourceDocument; currency: Currency; today: string }
const STEP = 10;

function Body({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  const [limit, setLimit] = useState(STEP);
  const result = useMemo(() => {
    try { return { value: topMerchants(data, currency, today) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Tempat belanja belum dapat dihitung.' }; }
  }, [data, currency, today]);
  if (!result.value) return <p className="notice warning" role="alert">{result.error}</p>;
  const { rows, named, unnamed } = result.value;
  if (!rows.length) return <p className="field-help" data-testid="top-merchants-empty">Belum ada tempat belanja yang dikenali dari keterangan transaksi {currency}.</p>;
  return <>
    <p className="top-merchants-note" data-testid="top-merchants-total" data-places={rows.length} data-amount={hidden ? undefined : named}>
      {`${rows.length} tempat dikenali, total `}<PrivateAmount value={named} currency={currency} />
      {unnamed > 0 && <>{' · pengeluaran tanpa nama tempat '}<PrivateAmount value={unnamed} currency={currency} /></>}
    </p>
    <ol className="routine-list top-merchants-list" data-testid="top-merchants-list">{rows.slice(0, limit).map((row, index) =>
      <li key={row.name} data-testid="top-merchant-row" data-count={row.count} data-amount={hidden ? undefined : row.total}>
        <span className="top-merchants-rank" aria-hidden="true">{index + 1}</span>
        <span className="routine-name"><strong>{hidden ? `Tempat ${index + 1}` : row.name}</strong>
          <span>{`${row.count} kali · rata-rata `}<PrivateAmount value={Math.round(row.total / row.count)} currency={currency} />{` · terakhir ${formatDate(row.last)}`}</span></span>
        <strong className="top-merchants-amount"><PrivateAmount value={row.total} currency={currency} /></strong>
      </li>)}</ol>
    {limit < rows.length && <button type="button" className="text-link" onClick={() => setLimit(limit + STEP)}>{`Tampilkan ${Math.min(STEP, rows.length - limit)} lagi`}</button>}
  </>;
}

/** MW-229a: the places with the most spending across every record, folded until opened so the work runs only when asked. */
export default function TopMerchantsCard(props: Props) {
  const [open, setOpen] = useState(false);
  const controls = useId();
  return <section className="panel top-merchants-card" data-testid="top-merchants">
    <FoldHeader mark="merchants" title="Tempat belanja teratas" description={`Sepanjang catatan · semua dompet ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <Body key={`${props.currency}-${props.today}`} {...props} />}</div>
  </section>;
}
