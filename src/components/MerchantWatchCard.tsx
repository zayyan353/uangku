import { useMemo, useState, type FormEvent } from 'react';
import { makeId, type Currency } from '../lib/finance';
import { applyMerchantWatchInput, merchantSpending, merchantWatchInput, removeMerchantWatch, type MerchantSpending, type MerchantWatch, type MerchantWatchInput } from '../lib/merchantWatch';
import type { SourceDocument } from '../lib/sourceModel';
import { useMerchantWatches } from '../hooks/useMerchantWatches';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; currencies: readonly Currency[]; today: string }

/**
 * MW-195a “Pantau tempat belanja”: a monthly limit for one shop or service, apart from the category budgets.
 * Only the watches are typed here; the spending is read from the ledger and nothing is recorded or changed.
 */
export default function MerchantWatchCard({ demo, ...props }: Props) {
  return <section className="panel merchant-watch-card" aria-labelledby="merchant-watch-title" data-testid="merchant-watch">
    <h2 className="stat-label" id="merchant-watch-title">Pantau tempat belanja</h2>
    {demo
      ? <p className="stat-foot">Batas per tempat belanja bisa diatur setelah kamu memakai data sendiri.</p>
      : <MerchantWatchBody {...props} />}
  </section>;
}

type Form = { id: string; isNew: boolean; input: MerchantWatchInput };

function MerchantWatchBody({ data, currency, currencies, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useMerchantWatches();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const month = today.slice(0, 7);
  const result = useMemo((): { rows: MerchantSpending[]; problem: string } => {
    try { return { rows: merchantSpending(data, store.watches, month), problem: '' }; }
    catch (error) { return { rows: [], problem: error instanceof Error ? error.message : 'Pantauan belum dapat dihitung.' }; }
  }, [data, store.watches, month]);
  const choices = currencies.length ? currencies : [currency];

  async function persist(next: MerchantWatch[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Pantauan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => MerchantWatch[], done: string) {
    let next: MerchantWatch[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applyMerchantWatchInput(store.watches, form.id, form.input), form.isNew ? 'Pantauan tersimpan di browser ini.' : 'Pantauan diperbarui.');
  }
  const open = (watch?: MerchantWatch) => {
    setForm(watch ? { id: watch.id, isNew: false, input: merchantWatchInput(watch, watch.currency) }
      : { id: makeId().replace(/[^A-Za-z0-9_-]/g, ''), isNew: true, input: merchantWatchInput(undefined, currency) });
    setMessage(null);
  };
  const set = (patch: Partial<MerchantWatchInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };

  return <div className="merchant-watch-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {result.problem && <p className="notice warning" role="alert">{result.problem}</p>}
    {store.watches.length === 0 && !form && !store.error && <PartStart><p className="stat-foot">Kasih batas sendiri buat satu tempat, misalnya GoFood atau kantin, di luar anggaran kategori. Transaksi yang catatannya memuat nama tempat itu dihitung bulan ini.</p></PartStart>}
    {result.rows.length > 0 && <ul className="routine-list merchant-list" data-testid="merchant-list">{result.rows.map((row, index) => {
      const { watch } = row;
      const name = hidden ? `Tempat ${index + 1}` : watch.name;
      const over = row.left < 0;
      const width = Math.min(100, Math.round(row.spent / watch.limit * 100));
      return <li key={watch.id} className={over ? 'merchant-row over-budget' : 'merchant-row'} data-testid="merchant-row" data-over={over ? 'true' : undefined}>
        <span className="routine-name"><strong>{name}</strong><span>{row.count} transaksi bulan ini{hidden || watch.keyword === watch.name ? '' : ` · mencari “${watch.keyword}”`}</span></span>
        <span className="merchant-amount" data-testid="merchant-spent" data-amount={hidden ? undefined : row.spent}><PrivateAmount value={row.spent} currency={watch.currency} /> / <PrivateAmount value={watch.limit} currency={watch.currency} /></span>
        {!hidden && <span className="category-track merchant-track" role="progressbar" aria-label={`Batas ${watch.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width}><span className="category-fill" style={{ width: `${width}%` }} /></span>}
        <span className="category-budget-note" data-testid="merchant-left" data-amount={hidden ? undefined : row.left}>{over ? 'Lewat ' : 'Sisa '}<PrivateAmount value={Math.abs(row.left)} currency={watch.currency} /></span>
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah pantauan ${name}`} onClick={() => open(watch)}>Ubah</button>
        </span>
      </li>;
    })}</ul>}
    {form ? <WatchForm form={form} choices={choices} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.isNew ? undefined : () => apply(() => removeMerchantWatch(store.watches, form.id), 'Pantauan dihapus. Transaksinya tidak berubah.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah pantauan</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="merchant-message">{message.text}</p>}
  </div>;
}

function WatchForm({ form, choices, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; choices: readonly Currency[]; pending: boolean; onChange: (patch: Partial<MerchantWatchInput>) => void; onSubmit: (event: FormEvent) => void;
  onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="merchant-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah pantauan' : 'Ubah pantauan'}</h3>
    <label className="field"><span className="field-label">Nama tempat</span>
      <input className="field-input" aria-label="Nama tempat" autoComplete="off" maxLength={40} placeholder="Contoh: GoFood" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    <label className="field"><span className="field-label">Kata yang dicari (opsional)</span>
      <input className="field-input" aria-label="Kata yang dicari" autoComplete="off" maxLength={40} placeholder="Kosongkan untuk memakai nama tempat" value={input.keyword} disabled={pending}
        onChange={event => onChange({ keyword: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang pantauan" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Batas per bulan ({input.currency})</span>
      <input className="field-input" aria-label={`Batas per bulan (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 300.000" value={input.limit} disabled={pending}
        onChange={event => onChange({ limit: event.target.value })} />
      <MoneyEcho text={input.limit} currency={input.currency} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Dihitung dari pengeluaran terkonfirmasi yang catatan atau keterangan banknya memuat kata itu, tanpa membedakan huruf besar kecil. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan pantauan</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus pantauan</button>}
    </div>
  </form>;
}
