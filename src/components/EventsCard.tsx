import { useState, type FormEvent } from 'react';
import { formatDate, makeId } from '../lib/finance';
import { applyEventInput, eventDays, eventInput, eventSummary, removeEvent, toggleEventEntry, type EventInput, type EventSummary, type MoneyEvent } from '../lib/events';
import type { SourceDocument } from '../lib/sourceModel';
import { useEvents } from '../hooks/useEvents';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; today: string }

/**
 * MW-188a "Acara dan trip": spending of different categories and wallets gathered under one event by its dates,
 * with a total per currency and per category. Read-only towards the ledger: taking an expense out of an event
 * changes only the event's own list.
 */
export default function EventsCard({ demo, ...props }: Props) {
  return <section className="panel events-card" aria-labelledby="events-title" data-testid="events">
    <h2 className="stat-label" id="events-title">Acara dan trip</h2>
    {demo
      ? <p className="stat-foot">Acara dan trip bisa dibuat setelah kamu memakai data sendiri.</p>
      : <EventList {...props} />}
  </section>;
}

type Form = { editing?: string; input: EventInput };

function EventList({ data, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useEvents();
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const [form, setForm] = useState<Form | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  /** The box the person just changed shows its new state while the list saves, so a tap answers at once. */
  const [toggling, setToggling] = useState<{ event: string; entry: string; checked: boolean } | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const label = (event: MoneyEvent, index: number) => hidden ? `Acara ${index + 1}` : event.name;

  async function persist(next: MoneyEvent[], done: string, closeForm = true) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      if (closeForm) setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Acara belum tersimpan.', ok: false });
    } finally { setPending(false); setToggling(null); }
  }
  function apply(change: () => MoneyEvent[], done: string, closeForm = true) {
    let next: MoneyEvent[];
    try { next = change(); }
    catch (error) { setToggling(null); setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done, closeForm);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applyEventInput(store.events, form.editing, form.input, makeId),
      form.editing === undefined ? 'Acara tersimpan di browser ini.' : 'Perubahan acara tersimpan.');
  }
  function entryRow(event: MoneyEvent, name: string, { entry, currency, included: stored, refund, outside }: EventSummary['entries'][number]) {
    const included = toggling && toggling.event === event.id && toggling.entry === entry.id ? toggling.checked : stored;
    const what = hidden ? entry.category || 'Tanpa kategori' : [entry.category || 'Tanpa kategori', entry.note].filter(Boolean).join(' · ');
    const done = outside
      ? (checked: boolean) => checked ? 'Transaksi dari luar tanggal masuk ke acara. Transaksinya sendiri tidak berubah.' : 'Transaksi dari luar tanggal dikeluarkan lagi dari acara.'
      : (checked: boolean) => checked ? 'Transaksi masuk lagi ke acara.' : 'Transaksi dikeluarkan dari acara. Transaksinya sendiri tidak berubah.';
    return <li key={entry.id} data-testid="event-entry" data-included={included} data-refund={refund || undefined} data-outside={outside || undefined}>
      <label className="checkbox-row">
        <input type="checkbox" checked={included} disabled={pending || !!store.error}
          aria-label={`Ikut ${name}: ${formatDate(entry.date)}, ${what}`}
          onChange={change => { if (pending) return; const checked = change.target.checked; setToggling({ event: event.id, entry: entry.id, checked }); apply(() => toggleEventEntry(store.events, event.id, entry.id, checked, outside), done(checked), false); }} />
        <span>{formatDate(entry.date)} · {what}{refund ? ' · dikembalikan' : ''}</span>
        <span className="event-entry-amount">{refund ? '−' : ''}<PrivateAmount value={entry.amount} currency={currency} /></span>
      </label>
    </li>;
  }
  const set = (patch: Partial<EventInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };

  return <div className="events-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {store.events.length === 0 && !form && <PartStart><p className="stat-foot">Buat acara seperti “Trip Bali” dengan tanggal mulai dan selesai. Semua pengeluaran di rentang itu, dari dompet dan kategori mana pun, dijumlahkan jadi satu.</p></PartStart>}
    {store.events.length > 0 && <ul className="goal-list" data-testid="event-list">{store.events.map((event, index) => {
      const name = label(event, index);
      let summary: EventSummary | null = null, problem = '';
      try { summary = eventSummary(data.state, event, today, splits); }
      catch (error) { problem = error instanceof Error ? error.message : 'Total acara ini belum dapat dihitung.'; }
      const days = eventDays(event);
      const listId = `event-entries-${event.id}`;
      const expanded = open === event.id;
      return <li key={event.id} data-testid="event-row">
        <span className="routine-name"><strong>{name}</strong>
          <span>{event.from === event.to ? formatDate(event.from) : `${formatDate(event.from)} sampai ${formatDate(event.to)}`} · {days} hari{event.from > today ? ' · belum mulai' : ''}</span>
          {problem && <span role="status">{problem}</span>}
        </span>
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah acara ${name}`}
            onClick={() => { setForm({ editing: event.id, input: eventInput(event, today) }); setMessage(null); }}>Ubah</button>
        </span>
        {summary && <div className="event-totals" data-testid="event-totals">
          {summary.totals.length === 0 && <p className="stat-foot">Belum ada pengeluaran di tanggal acara ini.</p>}
          {summary.totals.map(total => <dl className="forecast-steps" key={total.currency} data-testid="event-currency" data-currency={total.currency}>
            <div className="event-total"><dt>Total {total.currency}</dt><dd data-testid="event-total" data-amount={hidden ? undefined : total.total}><PrivateAmount value={total.total} currency={total.currency} /></dd></div>
            {total.categories.map(category => <div key={category.name} data-testid="event-category">
              <dt>{category.name}</dt><dd data-amount={hidden ? undefined : category.total}><PrivateAmount value={category.total} currency={total.currency} /></dd>
            </div>)}
          </dl>)}
          {(summary.entries.length > 0 || summary.nearby.length > 0) && <button type="button" className="text-link" aria-expanded={expanded} aria-controls={listId} data-testid="event-entries-toggle"
            onClick={() => setOpen(expanded ? null : event.id)}>
            {expanded ? 'Sembunyikan transaksi' : `Lihat ${summary.entries.length} transaksi (${summary.counted} ikut acara)`}</button>}
          <div id={listId} hidden={!expanded}>{expanded && <>
            {summary.entries.length > 0 && <ul className="event-entries" data-testid="event-entries">{summary.entries.map(item => entryRow(event, name, item))}</ul>}
            {summary.nearby.length > 0 && <>
              <h3 className="forecast-heading">Di luar tanggal acara</h3>
              <p className="field-help">Tiket yang dibeli lebih awal atau uang yang dikembalikan sesudahnya bisa dimasukkan. Yang tampil: 60 hari sebelum dan sesudah acara.</p>
              <ul className="event-entries" data-testid="event-nearby">{summary.nearby.map(item => entryRow(event, name, item))}</ul>
            </>}
          </>}</div>
        </div>}
      </li>;
    })}</ul>}
    {form ? <EventForm form={form} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.editing === undefined ? undefined : () => apply(() => removeEvent(store.events, form.editing!), 'Acara dihapus. Transaksinya tetap ada.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending}
        onClick={() => { setForm({ input: eventInput(undefined, today) }); setMessage(null); }}>Tambah acara</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="events-message">{message.text}</p>}
  </div>;
}

function EventForm({ form, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; pending: boolean; onChange: (patch: Partial<EventInput>) => void;
  onSubmit: (event: FormEvent) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="event-form">
    <h3 className="forecast-heading">{form.editing === undefined ? 'Tambah acara' : 'Ubah acara'}</h3>
    <label className="field"><span className="field-label">Nama acara</span>
      <input className="field-input" aria-label="Nama acara" autoComplete="off" maxLength={60} placeholder="Contoh: Trip Bali" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    <label className="field"><span className="field-label">Tanggal mulai</span>
      <input className="field-input" type="date" aria-label="Tanggal mulai acara" value={input.from} disabled={pending}
        onChange={event => onChange({ from: event.target.value })} /></label>
    <label className="field"><span className="field-label">Tanggal selesai</span>
      <input className="field-input" type="date" aria-label="Tanggal selesai acara" value={input.to} disabled={pending}
        onChange={event => onChange({ to: event.target.value })} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Semua pengeluaran di rentang tanggal ini ikut dihitung, dikurangi pengembalian dana. Yang bukan untuk acara bisa dikeluarkan, dan yang di luar tanggal bisa dimasukkan, lewat “Lihat transaksi”. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan acara</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus acara</button>}
    </div>
  </form>;
}
