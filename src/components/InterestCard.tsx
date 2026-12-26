import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, formatMoney, type Currency, type State } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { applyInterestInput, interestInput, interestView, rateText, removeInterest, type InterestInput, type InterestView, type WalletInterest } from '../lib/walletInterest';
import { useWalletInterest } from '../hooks/useWalletInterest';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { data: SourceDocument; today: string; postings?: PostingContext }
type Form = { editing?: string; input: InterestInput };

/**
 * MW-334a (idea 100) "Bunga dan deposito": this month's interest estimate for each wallet with a rate, set against
 * the interest recorded this month, and a deposit's estimate to its maturity date. Read-only towards the
 * ledger: MW-334b adds the form, which only stores the rates.
 */
export default function InterestCard({ data, today, postings }: Props) {
  const store = useWalletInterest();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const accounts = useMemo(() => data.state.wallets.filter(wallet => wallet.kind !== 'cash'), [data.state.wallets]);
  const walletIds = useMemo(() => new Set(accounts.map(wallet => wallet.id)), [accounts]);
  const free = accounts.filter(wallet => !store.rows.some(row => row.walletId === wallet.id));

  async function persist(change: () => WalletInterest[], done: string) {
    if (pending) return;
    let next: WalletInterest[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Bunga dompet belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    void persist(() => applyInterestInput(store.rows, form.editing, form.input, walletIds),
      form.editing === undefined ? 'Bunga dompet tersimpan di browser ini.' : 'Perubahan bunga tersimpan.');
  }
  const set = (patch: Partial<InterestInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };
  const formWallets = form ? accounts.filter(wallet => wallet.id === form.editing || !store.rows.some(row => row.walletId === wallet.id)) : [];

  return <section className="panel interest-card" aria-labelledby="interest-title" data-testid="wallet-interest">
    <h2 className="stat-label" id="interest-title">Bunga dan deposito</h2>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!store.error && store.rows.length === 0 && !form && <PartStart><p className="stat-foot">Isi bunga per tahun dan potongan pajak dompet tabungan atau deposito. Uangku memperkirakan bunga bulan ini, lalu mencocokkannya dengan bunga yang kamu catat sebagai pemasukan.</p></PartStart>}
    {store.rows.length > 0 && <ul className="goal-list" data-testid="interest-list">
      {store.rows.map((row, index) => <InterestRow key={row.walletId} state={data.state} row={row} index={index} today={today} postings={postings}
        locked={pending || !!store.error} onEdit={() => { setForm({ editing: row.walletId, input: interestInput(row, row.walletId) }); setMessage(null); }} />)}
    </ul>}
    {form ? <InterestForm form={form} wallets={formWallets} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.editing === undefined ? undefined : () => void persist(() => removeInterest(store.rows, form.editing!), 'Bunga dompet dihapus. Dompet dan transaksinya tetap ada.')} />
      : !store.error && free.length > 0 && <button type="button" className="button secondary small" disabled={pending}
        onClick={() => { setForm({ input: interestInput(undefined, free[0].id) }); setMessage(null); }}>Tambah bunga dompet</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="interest-message">{message.text}</p>}
  </section>;
}

function InterestForm({ form, wallets, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; wallets: readonly { id: string; name: string; currency: string }[]; pending: boolean;
  onChange: (patch: Partial<InterestInput>) => void; onSubmit: (event: FormEvent) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="interest-form">
    <h3 className="forecast-heading">{form.editing === undefined ? 'Tambah bunga dompet' : 'Ubah bunga dompet'}</h3>
    <label className="field"><span className="field-label">Dompet</span>
      <select className="field-input" aria-label="Dompet yang berbunga" value={input.walletId} disabled={pending} onChange={event => onChange({ walletId: event.target.value })}>
        {wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name} · {wallet.currency}</option>)}
      </select></label>
    <label className="field"><span className="field-label">Bunga per tahun (%)</span>
      <input className="field-input" aria-label="Bunga per tahun (%)" inputMode="decimal" autoComplete="off" placeholder="Contoh: 4,5" value={input.rate} disabled={pending}
        onChange={event => onChange({ rate: event.target.value })} /></label>
    <label className="field"><span className="field-label">Potongan pajak (%)</span>
      <input className="field-input" aria-label="Potongan pajak (%)" inputMode="decimal" autoComplete="off" placeholder="Contoh: 15" value={input.tax} disabled={pending}
        onChange={event => onChange({ tax: event.target.value })} /></label>
    <label className="field"><span className="field-label">Tanggal cair deposito</span>
      <input className="field-input" type="date" aria-label="Tanggal cair deposito" value={input.maturesOn} disabled={pending}
        onChange={event => onChange({ maturesOn: event.target.value })} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Kosongkan tanggal cair untuk tabungan biasa. Pajak boleh kosong. Bunga yang masuk tetap dicatat sebagai pemasukan dengan kategori atau catatan “Bunga”. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan bunga</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus bunga</button>}
    </div>
  </form>;
}

function InterestRow({ state, row, index, today, postings, locked, onEdit }: {
  state: State; row: WalletInterest; index: number; today: string; postings?: PostingContext; locked: boolean; onEdit: () => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const wallet = state.wallets.find(item => item.id === row.walletId);
  const name = hidden ? `Dompet ${index + 1}` : wallet?.name ?? 'Dompet yang sudah dihapus';
  let view: InterestView | null = null, problem = '';
  if (wallet) {
    try { view = interestView(state, row, today, postings); }
    catch (error) { problem = error instanceof Error ? error.message : 'Bunga dompet ini belum dapat dihitung.'; }
  }
  const amount = (value: number) => wallet ? <PrivateAmount value={value} currency={wallet.currency} /> : null;
  const shown = (value: number) => hidden ? undefined : value;
  const terms = row.tax ? `${rateText(row.rate)}% per tahun · pajak ${rateText(row.tax)}%` : `${rateText(row.rate)}% per tahun`;
  return <li data-testid="interest-row">
    <span className="routine-name"><strong>{name}</strong>
      <span>{row.maturesOn ? `Deposito · ${terms} · cair ${formatDate(row.maturesOn)}` : terms}</span>
      {problem && <span role="status">{problem}</span>}
    </span>
    <span className="debt-actions">
      <button type="button" className="button ghost small" disabled={locked} aria-label={`Ubah bunga ${name}`} onClick={onEdit}>Ubah</button>
    </span>
    {view && (view.deposit
      ? <dl className="forecast-steps interest-steps">
        <div><dt>Saldo hari ini</dt><dd data-testid="interest-balance" data-amount={shown(view.balance)}>{amount(view.balance)}</dd></div>
        <div><dt>{`Perkiraan bunga bersih sampai cair · ${view.deposit.days} hari`}</dt><dd data-testid="interest-deposit" data-amount={shown(view.deposit.net)}>{amount(view.deposit.net)}</dd></div>
        <div><dt>Perkiraan total saat cair</dt><dd data-testid="interest-total" data-amount={shown(view.deposit.total)}>{amount(view.deposit.total)}</dd></div>
      </dl>
      : <dl className="forecast-steps interest-steps">
        <div><dt>{`Perkiraan bunga bersih ${monthLabel(today.slice(0, 7))}`}</dt><dd data-testid="interest-month" data-amount={shown(view.monthNet)}>{amount(view.monthNet)}</dd></div>
        <div><dt>Bunga yang sudah dicatat bulan ini</dt><dd data-testid="interest-received" data-amount={shown(view.received)}>{amount(view.received)}</dd></div>
      </dl>)}
    {view && <p className="stat-foot" data-testid="interest-status">{statusText(view, row, wallet!.currency, hidden)}</p>}
  </li>;
}

function statusText(view: InterestView, row: WalletInterest, currency: Currency, hidden: boolean): string {
  if (view.deposit) return view.deposit.matured
    ? `Sudah jatuh tempo ${formatDate(view.deposit.maturesOn)}. Ubah tanggal cairnya kalau depositonya diperpanjang.`
    : 'Dihitung dari saldo hari ini sampai tanggal cair, dikurangi pajak.';
  if (view.balance <= 0 || !row.rate) return 'Saldonya kosong, jadi belum ada bunga yang diperkirakan.';
  if (view.received === 0) return 'Belum ada bunga yang dicatat bulan ini. Catat sebagai pemasukan dengan kategori atau catatan “Bunga”.';
  if (view.received >= view.monthNet) return 'Bunga yang dicatat bulan ini sudah mencapai perkiraan.';
  const short = hidden ? maskedMoney(currency) : formatMoney(view.monthNet - view.received, currency);
  return `Bunga yang dicatat bulan ini masih kurang ${short} dari perkiraan.`;
}
