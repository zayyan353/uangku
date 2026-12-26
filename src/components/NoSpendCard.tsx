import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { noSpendMonth, noSpendMonthChoices } from '../lib/noSpend';
import type { SourceDocument } from '../lib/sourceModel';
import { useNoSpend } from '../hooks/useNoSpend';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { useReportExclusions } from '../hooks/useReportExclusions';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string; categoryNames: readonly string[] }

const STATE_WORDS = { clear: 'tanpa jajan', spent: 'ada jajan', ahead: 'belum lewat', before: 'sebelum catatan pertama' } as const;
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

/** MW-311: the column of the month's first day, Monday first, so each column is one weekday. */
function firstColumn(month: string): number {
  return (new Date(`${month}-01T12:00:00Z`).getUTCDay() + 6) % 7 + 1;
}

/**
 * MW-215a “Hari tanpa jajan”: how many days this month had no expense in the categories the owner counts as jajan,
 * the current run and the longest one. Only the pick of categories is saved; nothing records or moves money.
 */
export default function NoSpendCard({ demo, ...props }: Props) {
  return <section className="panel no-spend-card" aria-labelledby="no-spend-title" data-testid="no-spend">
    <h2 className="stat-label" id="no-spend-title">Hari tanpa jajan</h2>
    {demo
      ? <p className="stat-foot">Hari tanpa jajan dihitung setelah kamu memakai data sendiri.</p>
      : <NoSpendBody {...props} />}
  </section>;
}

function NoSpendBody({ data, currency, today, categoryNames }: Omit<Props, 'demo'>) {
  const store = useNoSpend();
  const [picking, setPicking] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  // MW-215b: an earlier month can be looked at; the choice is not saved and starts at this month on every visit.
  const months = useMemo(() => noSpendMonthChoices(data, currency, today), [data, currency, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const thisMonth = today.slice(0, 7);
  const month = picked && months.includes(picked) ? picked : thisMonth;
  const current = month === thisMonth;
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const excluded = useReportExclusions().exclusions ?? undefined;
  const result = useMemo(() => {
    try { return { month: noSpendMonth(data, currency, month, today, store.categories, splits, excluded), problem: '' }; }
    catch (error) { return { month: null, problem: error instanceof Error ? error.message : 'Hari tanpa jajan belum dapat dihitung.' }; }
  }, [data, currency, month, today, store.categories, splits, excluded]);
  // Picked names first, then the rest of the category list, so a name no longer in the list can still be unticked.
  const choices = useMemo(() => [...new Set([...store.categories, ...categoryNames])], [store.categories, categoryNames]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!picking || pending) return;
    setPending(true);
    try {
      await store.save(picking);
      setMessage({ text: picking.length ? `Yang dihitung jajan: ${picking.join(', ')}.` : 'Semua pengeluaran dihitung jajan.', ok: true });
      setPicking(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Pilihan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  const toggle = (name: string, on: boolean) => {
    if (!picking) return;
    setPicking(on ? [...picking, name] : picking.filter(item => item !== name));
    setMessage(null);
  };
  const counted = store.categories.length ? store.categories.join(', ') : 'semua pengeluaran';

  return <div className="no-spend-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {result.problem && <p className="notice warning" role="alert">{result.problem}</p>}
    {months.length > 1 && <label className="field no-spend-month"><span className="field-label">Bulan</span>
      <select className="select-input" aria-label="Bulan hari tanpa jajan" value={month} onChange={event => setPicked(event.target.value)}>
        {months.map(item => <option key={item} value={item}>{monthLabel(item)}</option>)}
      </select></label>}
    {result.month && result.month.elapsed === 0 && <p className="field-help" data-testid="no-spend-empty">Hari tanpa jajan dihitung mulai dari catatan pertamamu di {currency}. Setelah ada catatan, hari-hari berikutnya muncul di sini.</p>}
    {result.month && result.month.elapsed > 0 && <>
      <p className="no-spend-total">
        <strong data-testid="no-spend-count" data-clear={result.month.clear} data-elapsed={result.month.elapsed}>{result.month.clear} dari {result.month.elapsed} hari</strong>
        <span className="stat-foot">{monthLabel(month)} tanpa jajan {currency}</span>
      </p>
      <dl className="forecast-steps">
        <div><dt>{current ? 'Berturut-turut sampai hari ini' : 'Berturut-turut di akhir bulan'}</dt><dd data-testid="no-spend-streak">{result.month.streak} hari</dd></div>
        <div><dt>{current ? 'Terpanjang bulan ini' : 'Terpanjang bulan itu'}</dt><dd data-testid="no-spend-best">{result.month.best} hari</dd></div>
      </dl>
      <div className="no-spend-weekdays" aria-hidden="true">{WEEKDAYS.map(name => <span key={name}>{name}</span>)}</div>
      <ol className="no-spend-days" aria-label={`Hari di ${monthLabel(month)}`}>
        {result.month.days.map((day, index) => <li key={day.date} className={`no-spend-day is-${day.state}${index === 0 ? ` starts-${firstColumn(month)}` : ''}`} data-state={day.state}
          aria-label={`${formatDate(day.date)}: ${STATE_WORDS[day.state]}`} title={`${formatDate(day.date)}: ${STATE_WORDS[day.state]}`}>
          {Number(day.date.slice(8))}
        </li>)}
      </ol>
      <p className="no-spend-legend" aria-hidden="true">
        <span><i className="no-spend-key is-clear" />Tanpa jajan</span>
        <span><i className="no-spend-key is-spent" />Ada jajan</span>
        {result.month.days.some(day => day.state === 'ahead') && <span><i className="no-spend-key is-ahead" />Belum lewat</span>}
      </p>
      <p className="stat-foot" data-testid="no-spend-counted">Dihitung jajan: {counted}. Hanya pengeluaran dari bank dan e-wallet.</p>
    </>}
    {picking ? <form className="goal-form no-spend-form" onSubmit={submit} noValidate data-testid="no-spend-form">
      <fieldset className="no-spend-choices" disabled={pending}>
        <legend className="field-label">Kategori yang dihitung jajan</legend>
        {choices.map(name => <label key={name} className="no-spend-choice">
          <input type="checkbox" checked={picking.includes(name)} onChange={event => toggle(name, event.target.checked)} /> {name}
        </label>)}
      </fieldset>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Tidak dicentang sama sekali berarti semua pengeluaran dihitung. Kalau kategori diganti namanya, centangnya ikut pindah. Pilihan ini ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan pilihan jajan</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setPicking(null); setMessage(null); }}>Batal</button>
      </div>
    </form>
      : !store.error && <button type="button" className="button secondary small" onClick={() => { setPicking([...store.categories]); setMessage(null); }}>Pilih yang dihitung jajan</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="no-spend-message">{message.text}</p>}
  </div>;
}
