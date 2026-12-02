import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate, type Currency } from '../lib/finance';
import { recurringOverview, type RecurringOverviewRow } from '../lib/recurringOverview';
import type { SourceDocument } from '../lib/sourceModel';

interface Props { data: SourceDocument; currency: Currency; today: string }

function statusText({ pattern, status, late }: RecurringOverviewRow, today: string): string {
  const next = `${pattern.dateExact ? '' : 'sekitar '}${formatDate(pattern.nextDate)}`;
  // A weekly pattern stays listed for a week after a missed day; that day is then behind us, not ahead.
  if (status === 'arrived') return `Sudah tercatat bulan ini · ${formatDate(pattern.lastDate)}${pattern.cadence !== 'weekly' ? '' : pattern.nextDate < today ? `, yang berikutnya belum (biasanya ${next})` : `, berikutnya ${next}`}`;
  if (status === 'later') return `Tidak jatuh bulan ini · berikutnya ${next}`;
  return late ? `Belum tercatat bulan ini · biasanya ${next}` : `Belum tercatat bulan ini · perkiraan ${next}`;
}

/** Read-only list of what looks recurring, with this month's status. Nothing here records or changes an entry. */
export function RecurringList({ rows, currency, today }: { rows: RecurringOverviewRow[]; currency: Currency; today: string }) {
  const { hidden } = usePrivacyAmounts();
  return <>
    {rows.length === 0
      ? <p className="field-help" data-testid="recurring-empty">Belum ada pola rutin yang terlihat. Pola muncul setelah tagihan atau pemasukan yang sama tercatat tiga kali berturut-turut, tiap minggu atau tiap bulan.</p>
      : <ul className="recurring-list" data-testid="recurring-list">{rows.map(row => {
        const { pattern } = row;
        return <li key={pattern.entryIds[0]} className="recurring-row" data-status={row.status} data-late={row.late || undefined} data-cadence={pattern.cadence} data-type={pattern.type}>
          <div className="recurring-main">
            <strong className="recurring-name">{pattern.merchant}</strong>
            <span className="recurring-amount" data-amount={hidden ? undefined : pattern.amount}>{pattern.amountExact ? '' : 'sekitar '}<PrivateAmount value={pattern.amount} currency={currency} /></span>
          </div>
          <p className="recurring-meta">{pattern.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} {pattern.cadence === 'weekly' ? 'tiap minggu' : 'tiap bulan'} · {row.walletName} · {pattern.occurrences} kali berturut-turut</p>
          <p className="recurring-status">{statusText(row, today)}</p>
        </li>;
      })}</ul>}
    <p className="field-help recurring-caption">Tebakan dari riwayat rekening dan e-wallet {currency}: nominal mirip pada hari yang berdekatan, tiga kali atau lebih berturut-turut. Hanya untuk dibaca; tidak ada catatan yang dibuat atau diubah. Catatan “Perlu dicek” belum ikut.</p>
  </>;
}

function RecurringBody({ data, currency, today }: Props) {
  const result = useMemo(() => {
    try { return { rows: recurringOverview(data, currency, today) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Pola rutin belum dapat dicari.' }; }
  }, [data, currency, today]);
  return result.rows ? <RecurringList rows={result.rows} currency={currency} today={today} /> : <p className="notice warning" role="alert">{result.error}</p>;
}

/** Folded until asked for: the history is only searched while the panel is open. */
export default function RecurringPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const controls = useId();
  return <section className="panel recurring-panel">
    <FoldHeader mark="recurring" title="Kelihatannya rutin" description={`Tagihan dan pemasukan yang berulang · semua rekening ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <RecurringBody {...props} />}</div>
  </section>;
}
