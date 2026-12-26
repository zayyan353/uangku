import { useState, type FormEvent } from 'react';
import { addUse, applyUseItemInput, fillFromPurchase, purchaseChoices, removeUseItem, useCost, useItemInput, type UseItem, type UseItemInput } from '../lib/costPerUse';
import { formatDate, formatMoney, makeId, type Currency, type State } from '../lib/finance';
import { useCostPerUse } from '../hooks/useCostPerUse';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; currency: Currency; currencies: readonly Currency[]; today: string; state?: State }

/**
 * MW-214a “Harga per pakai”: an expensive thing the owner bought, with how often it has been used, so the card shows
 * what one use costs and what each day of owning it costs. The items are typed here and nothing records or moves money.
 */
export default function CostPerUseCard({ demo, ...props }: Props) {
  return <section className="panel cost-per-use-card" aria-labelledby="cost-per-use-title" data-testid="cost-per-use">
    <h2 className="stat-label" id="cost-per-use-title">Harga per pakai</h2>
    {demo
      ? <p className="stat-foot">Harga per pakai bisa dicatat setelah kamu memakai data sendiri.</p>
      : <CostPerUseBody {...props} />}
  </section>;
}

type Form = { id: string; isNew: boolean; input: UseItemInput };

function CostPerUseBody({ currency, currencies, today, state }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useCostPerUse();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const choices = currencies.length ? currencies : [currency];

  async function persist(next: UseItem[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Harga per pakai belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => UseItem[], done: string) {
    let next: UseItem[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applyUseItemInput(store.items, form.id, form.input, today), form.isNew ? 'Barang tersimpan di browser ini.' : 'Barang diperbarui.');
  }
  const open = (item?: UseItem) => {
    setForm(item ? { id: item.id, isNew: false, input: useItemInput(item, item.currency, today) }
      : { id: makeId().replace(/[^A-Za-z0-9_-]/g, ''), isNew: true, input: useItemInput(undefined, currency, today) });
    setMessage(null);
  };
  const set = (patch: Partial<UseItemInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };

  return <div className="cost-per-use-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {store.items.length === 0 && !form && !store.error && <PartStart><p className="stat-foot">Catat barang mahal yang kamu beli, misalnya laptop atau sepatu, lalu tekan “+1 pakai” tiap kali memakainya. Makin sering dipakai, makin murah harga sekali pakainya.</p></PartStart>}
    {store.items.length > 0 && <ul className="goal-list" data-testid="cost-per-use-list">{store.items.map((item, index) => {
      const name = hidden ? `Barang ${index + 1}` : item.name;
      const cost = useCost(item, today);
      return <li key={item.id} data-testid="cost-per-use-row">
        <span className="routine-name"><strong>{name}</strong>
          <span>dibeli {formatDate(item.bought)} · <PrivateAmount value={item.price} currency={item.currency} /> · <span data-testid="cost-per-use-uses">{item.uses}</span> kali dipakai</span>
        </span>
        <span className="cost-per-use-figures">
          <span data-testid="cost-per-use-each" data-amount={hidden || cost.perUse === null ? undefined : cost.perUse}>
            {cost.perUse === null ? 'Belum dipakai' : <><PrivateAmount value={cost.perUse} currency={item.currency} /> per pakai</>}
          </span>
          <span className="stat-foot" data-testid="cost-per-use-day" data-amount={hidden ? undefined : cost.perDay}>
            <PrivateAmount value={cost.perDay} currency={item.currency} />{` per hari selama ${cost.days} hari`}
          </span>
        </span>
        <span className="debt-actions">
          <button type="button" className="button secondary small" disabled={pending || !!store.error} aria-label={`Tambah satu pakai ${name}`}
            onClick={() => apply(() => addUse(store.items, item.id), `${name}: ${item.uses + 1} kali dipakai.`)}>+1 pakai</button>
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah barang ${name}`} onClick={() => open(item)}>Ubah</button>
        </span>
      </li>;
    })}</ul>}
    {form ? <UseItemForm form={form} choices={choices} today={today} state={state} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.isNew ? undefined : () => apply(() => removeUseItem(store.items, form.id), 'Barang dihapus dari daftar.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah barang</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="cost-per-use-message">{message.text}</p>}
  </div>;
}

function UseItemForm({ form, choices, today, state, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; choices: readonly Currency[]; today: string; state?: State; pending: boolean; onChange: (patch: Partial<UseItemInput>) => void;
  onSubmit: (event: FormEvent) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  const { hidden } = usePrivacyAmounts();
  const purchases = state ? purchaseChoices(state, input.currency, today) : [];
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="cost-per-use-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah barang' : 'Ubah barang'}</h3>
    {purchases.length > 0 && <label className="field"><span className="field-label">Isi dari transaksi pembelian, boleh dilewati</span>
      <select className="field-input" aria-label="Isi dari transaksi pembelian" value="" disabled={pending} data-testid="cost-per-use-purchase"
        onChange={event => { const entry = purchases.find(item => item.id === event.target.value); if (entry) onChange(fillFromPurchase(input, entry)); }}>
        <option value="">Pilih pengeluaran terbesar…</option>
        {purchases.map(entry => <option key={entry.id} value={entry.id}>
          {[formatDate(entry.date), entry.category || 'Tanpa kategori', hidden ? '' : entry.note.trim(), hidden ? '' : formatMoney(entry.amount, input.currency)].filter(Boolean).join(' · ')}
        </option>)}
      </select></label>}
    <label className="field"><span className="field-label">Nama</span>
      <input className="field-input" aria-label="Nama barang" autoComplete="off" maxLength={60} placeholder="Contoh: Laptop" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang barang" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Harga beli ({input.currency})</span>
      <input className="field-input" aria-label={`Harga beli (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 12.000.000" value={input.price} disabled={pending}
        onChange={event => onChange({ price: event.target.value })} />
      <MoneyEcho text={input.price} currency={input.currency} /></label>
    <label className="field"><span className="field-label">Tanggal beli</span>
      <input className="field-input" type="date" aria-label="Tanggal beli" max={today} value={input.bought} disabled={pending}
        onChange={event => onChange({ bought: event.target.value })} /></label>
    <label className="field"><span className="field-label">Sudah dipakai (kali)</span>
      <input className="field-input" aria-label="Sudah dipakai" inputMode="numeric" autoComplete="off" maxLength={7} value={input.uses} disabled={pending}
        onChange={event => onChange({ uses: event.target.value })} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Tidak mencatat transaksi apa pun; memilih transaksi pembelian hanya mengisi harga, tanggal, dan nama yang masih kosong. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan barang</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus barang</button>}
    </div>
  </form>;
}
