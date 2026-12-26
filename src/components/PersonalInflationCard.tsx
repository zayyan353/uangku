import { useState, type FormEvent } from 'react';
import type { Currency } from '../lib/finance';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { monthLabel } from '../lib/historyView';
import { inflationInput, percentText, personalInflation, setOfficialInflation, type PersonalInflation } from '../lib/personalInflation';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useOfficialInflation } from '../hooks/useOfficialInflation';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

interface Props {
  demo: boolean;
  data: SourceDocument;
  currency: Currency;
  today: string;
  postings?: PostingContext;
}

/** “September–November 2026”, or “November 2025–Januari 2026” across a year. */
function windowLabel(from: string, to: string): string {
  const start = monthLabel(from.slice(0, 7)), end = monthLabel(to.slice(0, 7));
  return from.slice(0, 4) === to.slice(0, 4) ? `${start.replace(/\s\d{4}$/u, '')}–${end}` : `${start}–${end}`;
}

/**
 * MW-202a "Inflasi pribadi": how much the prices the owner pays rose, from purchases repeated at the same places, next
 * to the official rate they type. Read-only towards the ledger; the official rate is a setting under its own key.
 */
export default function PersonalInflationCard({ demo, ...props }: Props) {
  return <section className="panel personal-inflation-card" aria-labelledby="personal-inflation-title" data-testid="personal-inflation">
    <h2 className="stat-label" id="personal-inflation-title">Inflasi pribadi · {props.currency}</h2>
    {demo
      ? <p className="stat-foot">Inflasi pribadi dihitung setelah kamu memakai data sendiri.</p>
      : <PersonalInflationBody {...props} />}
  </section>;
}

function PersonalInflationBody({ data, currency, today, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useOfficialInflation();
  const ownPage = useOwnPage();
  const [form, setForm] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const official = store.rates[currency];

  const excluded = useReportExclusions().exclusions ?? undefined;
  let result: PersonalInflation | null = null, problem = '';
  try { result = personalInflation(data, currency, today, postings, excluded); }
  catch (error) { problem = error instanceof Error ? error.message : 'Inflasi pribadi belum dapat dihitung.'; }

  async function save(basis: number | null) {
    setPending(true);
    try {
      await store.save(setOfficialInflation(store.rates, currency, basis));
      setMessage({ text: basis === null ? 'Inflasi resmi dihapus.' : `Inflasi resmi ${currency} disimpan: ${percentText(basis / 10000)} per tahun.`, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Inflasi resmi belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const basis = inflationInput(form ?? '');
    if (basis === null) { setMessage({ text: 'Isi persen per tahun, misalnya 31,1. Batasnya −50 sampai 1.000.', ok: false }); return; }
    void save(basis);
  }

  const shown = (value: number) => hidden ? undefined : value;
  const top = result ? result.places.slice(0, 3) : [];
  const difference = result && official !== undefined ? Math.round(result.annual * 1000) - Math.round(official / 10) : null;

  const basis = result && <p className="stat-foot" data-testid="inflation-window">
    Harga di tempat yang sama {result.change < 0 ? 'turun' : 'naik'} {percentText(Math.abs(result.change))} dari {windowLabel(result.before.from, result.before.to)} ke {windowLabel(result.after.from, result.after.to)}{result.gap === 3 ? ', lalu dihitung untuk setahun' : ''}.
    {' '}Dari {result.places.length} tempat yang mencakup {percentText(result.coverage)} belanja 3 bulan terakhir.
  </p>;
  return <div className="personal-inflation-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {problem && <p className="notice warning" role="status">{problem}</p>}
    {!problem && !result && <HowCounted note="Belum cukup data." label="Yang dibutuhkan"><p className="stat-foot" data-testid="inflation-empty">Belum cukup data. Inflasi pribadi butuh belanja di paling sedikit 3 tempat yang sama, baik dalam 3 bulan terakhir maupun 3 bulan sebelumnya (atau bulan yang sama tahun lalu).</p></HowCounted>}
    {result && <>
      {ownPage ? <PlanHero label={result.annual < 0 ? 'Harga yang kamu bayar turun' : 'Harga yang kamu bayar naik'} testId="inflation-annual" value={percentText(Math.abs(result.annual))} note={`Setahun, dari ${result.places.length} tempat yang sama`} />
        : <p className="inflation-annual" data-testid="inflation-annual" data-basis={Math.round(result.annual * 10000)}>{percentText(result.annual)} <span>per tahun</span></p>}
      {!ownPage && basis}
      {difference !== null && <p className="stat-foot" data-testid="inflation-official-compare">
        Inflasi resmi yang kamu isi {percentText(official! / 10000)} per tahun. Inflasimu {difference === 0 ? 'sama dengan angka itu' : `${difference > 0 ? 'lebih tinggi' : 'lebih rendah'} ${new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(difference) / 10)} poin`}.
      </p>}
      <h3 className="inflation-heading">Kenaikan terbesar</h3>
      <ul className="inflation-places">
        {top.map(place => <li key={`${place.name}|${place.category}`} data-testid="inflation-place" data-change={Math.round(place.change * 1000)}>
          <span className="inflation-name">{hidden ? place.category : place.name}</span>
          <span className="inflation-prices" data-before={shown(place.before)} data-after={shown(place.after)}>
            <PrivateAmount value={place.before} currency={currency} /> → <PrivateAmount value={place.after} currency={currency} /> ({place.change < 0 ? '' : '+'}{percentText(place.change)})
          </span>
        </li>)}
      </ul>
      <h3 className="inflation-heading">Per kategori</h3>
      <ul className="inflation-places">
        {result.categories.slice(0, 5).map(item => <li key={item.category} data-testid="inflation-category">
          <span className="inflation-name">{item.category}</span>
          <span className="inflation-prices">{item.change < 0 ? '' : '+'}{percentText(item.change)} · bobot {percentText(item.weight)}</span>
        </li>)}
      </ul>
      <HowCounted>
        {ownPage && basis}
        <p className="field-help">Harga per tempat memakai nilai tengah tiap belanja, jadi satu belanja besar tidak menentukan. Kartu kebebasan finansial meminta imbal hasil setelah inflasi: di formulir nilai investasinya, “Kurangi inflasi pribadi” menghitungnya dari angka di atas.</p>
      </HowCounted>
    </>}
    {form !== null ? <form className="fi-investment-form goal-form" onSubmit={submit} noValidate data-testid="inflation-form">
      <div className="field"><label className="field-label" htmlFor="official-inflation-input">Inflasi resmi per tahun · {currency} (%)</label>
        <input id="official-inflation-input" className="field-input" inputMode="decimal" autoComplete="off" maxLength={8} placeholder="Contoh: 31,1" value={form} disabled={pending}
          onChange={event => { setForm(event.target.value); setMessage(null); }} /></div>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Salin dari sumber resmi, misalnya TÜİK untuk Lira atau BPS untuk Rupiah. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan inflasi resmi</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form> : !store.error && <div className="fi-investment-actions">
      <button type="button" className="button secondary small" disabled={pending}
        onClick={() => { setForm(official === undefined ? '' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2, useGrouping: false }).format(official / 100)); setMessage(null); }}>{official === undefined ? 'Isi inflasi resmi' : 'Ubah inflasi resmi'}</button>
      {official !== undefined && <button type="button" className="button ghost small" disabled={pending} onClick={() => void save(null)}>Hapus inflasi resmi</button>}
    </div>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="inflation-message">{message.text}</p>}
  </div>;
}
