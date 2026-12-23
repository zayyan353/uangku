import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, formatMoney, makeId, type Currency, type State } from '../lib/finance';
import { applySemesterCostInput, removeSemesterCost, semesterCategories, semesterCostInput, semesterCostView, semesterTotals, SEMESTER_WINDOW_DAYS,
  type SemesterCost, type SemesterCostInput } from '../lib/semesterCosts';
import type { SourceDocument } from '../lib/sourceModel';
import { useSemesterCosts } from '../hooks/useSemesterCosts';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; today: string }
type Form = { id: string; isNew: boolean; input: SemesterCostInput };

/**
 * MW-335a (idea 102) "Biaya awal semester": the costs that come at the start of each semester, with the days left
 * and, where a category and last semester's due day are set, what was spent in that category last time.
 * Read-only towards the ledger: MW-335b adds the form, which only stores the costs.
 */
export default function SemesterCostsCard({ data, today }: Props) {
  const store = useSemesterCosts();
  const { hidden } = usePrivacyAmounts();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const currencies = useMemo(() => [...new Set(data.state.wallets.map(wallet => wallet.currency))], [data.state.wallets]);
  const categories = useMemo(() => semesterCategories(data.state), [data.state]);
  const totals = store.error ? [] : semesterTotals(data.state, store.rows, today);
  const locked = pending || !!store.error;

  async function persist(change: () => SemesterCost[], done: string) {
    if (pending) return;
    let next: SemesterCost[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Biaya awal semester belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    void persist(() => applySemesterCostInput(store.rows, form.id, form.input),
      form.isNew ? 'Biaya semester tersimpan di browser ini.' : 'Perubahan biaya semester tersimpan.');
  }
  const set = (patch: Partial<SemesterCostInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };
  const open = (row?: SemesterCost) => {
    setForm(row ? { id: row.id, isNew: false, input: semesterCostInput(row, row.currency) }
      : { id: makeId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80), isNew: true, input: semesterCostInput(undefined, (currencies[0] ?? 'IDR') as Currency) });
    setMessage(null);
  };

  return <section className="panel semester-card" aria-labelledby="semester-title" data-testid="semester-costs">
    <h2 className="stat-label" id="semester-title">Biaya awal semester</h2>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!store.error && store.rows.length === 0 && !form && <p className="stat-foot">Catat biaya yang datang tiap awal semester, misalnya biaya kuliah, buku, alat, atau perpanjang izin tinggal. Pilih kategorinya supaya Uangku bisa menunjukkan angka semester lalu sebagai patokan.</p>}
    {totals.length > 0 && <dl className="forecast-steps semester-steps" data-testid="semester-totals">
      {totals.map(total => <div key={total.currency}>
        <dt>{`Perkiraan semester berikutnya · ${total.currency}`}</dt>
        <dd data-testid="semester-total" data-amount={hidden ? undefined : total.amount}><PrivateAmount value={total.amount} currency={total.currency} /></dd>
        {total.known > 0 && <dd className="stat-foot" data-testid="semester-total-last" data-amount={hidden ? undefined : total.last}>
          {`Semester lalu ${hidden ? maskedMoney(total.currency) : formatMoney(total.last, total.currency)} untuk ${total.known} dari ${total.costs} biaya`}</dd>}
      </div>)}
    </dl>}
    {store.rows.length > 0 && <ul className="goal-list" data-testid="semester-list">
      {store.rows.map((row, index) => <SemesterRow key={row.id} state={data.state} row={row} index={index} today={today} hidden={hidden}
        locked={locked} onEdit={() => open(row)} />)}
    </ul>}
    {form ? <SemesterForm form={form} currencies={currencies} categories={categories} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.isNew ? undefined : () => void persist(() => removeSemesterCost(store.rows, form.id), 'Biaya semester dihapus. Transaksinya tetap ada.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah biaya semester</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="semester-message">{message.text}</p>}
  </section>;
}

function SemesterForm({ form, currencies, categories, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; currencies: readonly string[]; categories: readonly string[]; pending: boolean;
  onChange: (patch: Partial<SemesterCostInput>) => void; onSubmit: (event: FormEvent) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  const listed = input.category && !categories.includes(input.category) ? [input.category, ...categories] : categories;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="semester-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah biaya semester' : 'Ubah biaya semester'}</h3>
    <label className="field"><span className="field-label">Nama biaya</span>
      <input className="field-input" aria-label="Nama biaya" maxLength={60} autoComplete="off" placeholder="Contoh: Buku" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    <label className="field"><span className="field-label">Perkiraan jumlah</span>
      <input className="field-input" aria-label="Perkiraan jumlah" inputMode="decimal" autoComplete="off" value={input.amount} disabled={pending}
        onChange={event => onChange({ amount: event.target.value })} /></label>
    {currencies.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang biaya" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {currencies.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Jatuh tempo berikutnya</span>
      <input className="field-input" type="date" aria-label="Jatuh tempo berikutnya" value={input.dueOn} disabled={pending}
        onChange={event => onChange({ dueOn: event.target.value })} /></label>
    <label className="field"><span className="field-label">Tanggal semester lalu <span className="optional">opsional</span></span>
      <input className="field-input" type="date" aria-label="Tanggal semester lalu" value={input.lastDueOn} disabled={pending}
        onChange={event => onChange({ lastDueOn: event.target.value })} /></label>
    <label className="field"><span className="field-label">Kategori pengeluaran <span className="optional">opsional</span></span>
      <select className="field-input" aria-label="Kategori pengeluaran" value={input.category} disabled={pending} onChange={event => onChange({ category: event.target.value })}>
        <option value="">Tanpa kategori</option>
        {listed.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>
    <p className="field-help">Angka semester lalu dihitung dari pengeluaran di kategori itu, 30 hari sebelum sampai 30 hari sesudah tanggal semester lalu. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan biaya</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus biaya</button>}
    </div>
  </form>;
}

function SemesterRow({ state, row, index, today, hidden, locked, onEdit }: {
  state: State; row: SemesterCost; index: number; today: string; hidden: boolean; locked: boolean; onEdit: () => void;
}) {
  const view = semesterCostView(state, row, today);
  const name = hidden ? `Biaya ${index + 1}` : row.name;
  const when = view.daysLeft > 0 ? `${view.daysLeft} hari lagi` : view.daysLeft === 0 ? 'hari ini' : 'sudah lewat';
  return <li data-testid="semester-row">
    <span className="routine-name"><strong>{name}</strong>
      <span>{`${formatDate(row.dueOn)} · ${when}${row.category && !hidden ? ` · ${row.category}` : ''}`}</span>
    </span>
    <span data-testid="semester-amount" data-amount={hidden ? undefined : row.amount}><PrivateAmount value={row.amount} currency={row.currency} /></span>
    <span className="debt-actions">
      <button type="button" className="button ghost small" disabled={locked} aria-label={`Ubah biaya ${name}`} onClick={onEdit}>Ubah</button>
    </span>
    <p className="stat-foot semester-note" data-testid="semester-status">{statusText(row, view.last, hidden)}</p>
  </li>;
}

function statusText(row: SemesterCost, last: number | null, hidden: boolean): string {
  if (!row.category || !row.lastDueOn) return 'Isi kategori dan tanggal semester lalu untuk melihat angka semester lalu.';
  if (last === null || last === 0) return hidden ? `Tidak ada pengeluaran di kategori ini sekitar ${formatDate(row.lastDueOn)}.` : `Tidak ada pengeluaran ${row.category} sekitar ${formatDate(row.lastDueOn)}.`;
  const shown = hidden ? maskedMoney(row.currency) : formatMoney(last, row.currency);
  const diff = row.amount - last, gap = hidden ? '' : formatMoney(Math.abs(diff), row.currency);
  const change = diff === 0 ? 'Perkiraan sekarang sama.'
    : diff > 0 ? (hidden ? 'Perkiraan sekarang lebih tinggi.' : `Perkiraan sekarang ${gap} lebih tinggi.`)
      : (hidden ? 'Perkiraan sekarang lebih rendah.' : `Perkiraan sekarang ${gap} lebih rendah.`);
  return `${`Semester lalu ${shown} (${SEMESTER_WINDOW_DAYS} hari sebelum dan sesudah ${formatDate(row.lastDueOn)}).`} ${change}`;
}
