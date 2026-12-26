import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import PartStart from './PartStart';
import { usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import { frequentPlaces, type EntryPlace } from '../lib/entryPlaces';
import { useFold } from '../hooks/useFold';

interface Props { data: SourceDocument; rows: readonly EntryPlace[]; error: string }
const STEP = 10;

export function FrequentPlacesBody({ data, rows, error }: Props) {
  const { hidden } = usePrivacyAmounts();
  const [limit, setLimit] = useState(STEP);
  const places = useMemo(() => frequentPlaces(data.state, rows), [data.state, rows]);
  if (error) return <p className="notice warning" role="alert">{error}</p>;
  if (!places.length) return <PartStart><p className="field-help" data-testid="frequent-places-empty">{rows.length
    ? 'Belum ada tempat dengan 3 transaksi atau lebih. Tempat muncul di sini setelah 3 transaksi dicatat dalam jarak 100 m.'
    : 'Belum ada lokasi tersimpan. Saat mencatat pengeluaran atau pemasukan, tekan “Simpan lokasi sekarang” di bagian Lokasi.'}</p></PartStart>;
  return <>
    <ol className="routine-list frequent-places-list" data-testid="frequent-places-list">{places.slice(0, limit).map((place, index) =>
      <li key={place.entryIds[0]} data-testid="frequent-place-row" data-visits={place.visits}>
        <span className="top-merchants-rank" aria-hidden="true">{index + 1}</span>
        <span className="routine-name"><strong>{hidden || !place.name ? `Tempat ${index + 1}` : place.name}</strong>
          <span>{`${place.visits} transaksi · paling sering ${place.category} (${place.categoryVisits} dari ${place.visits}) · terakhir ${formatDate(place.lastDate)}`}</span></span>
      </li>)}</ol>
    {limit < places.length && <button type="button" className="text-link" onClick={() => setLimit(limit + STEP)}>{`Tampilkan ${Math.min(STEP, places.length - limit)} lagi`}</button>}
  </>;
}

/** MW-348c (idea 113): the places the owner records most often, from the locations saved with transactions. No map, no network. */
export default function FrequentPlacesCard(props: Props) {
  const [open, setOpen] = useFold();
  const controls = useId();
  return <section className="panel frequent-places-card" data-testid="frequent-places">
    <FoldHeader mark="merchants" title="Tempat yang sering didatangi" description="Dari lokasi yang kamu simpan di transaksi · tanpa peta"
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <FrequentPlacesBody {...props} />}</div>
  </section>;
}
