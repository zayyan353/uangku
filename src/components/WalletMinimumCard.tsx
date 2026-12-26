import { useMemo, useState, type FormEvent } from 'react';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { removeWalletMinimum, setWalletMinimum, walletMinimumInput, walletMinimumRows, type WalletMinimum, type WalletMinimumRow } from '../lib/walletMinimum';
import { useWalletMinimums } from '../hooks/useWalletMinimums';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; postings?: PostingContext }

/**
 * MW-227a “Saldo minimum dompet”: a minimum per wallet, with a warning when the balance is below it or close to it.
 * Only the minimums are typed here; balances are read from the ledger and nothing is recorded or moved.
 */
export default function WalletMinimumCard({ demo, ...props }: Props) {
  return <section className="panel wallet-minimum-card" aria-labelledby="wallet-minimum-title" data-testid="wallet-minimum">
    <h2 className="stat-label" id="wallet-minimum-title">Saldo minimum dompet</h2>
    {demo
      ? <p className="stat-foot">Saldo minimum per dompet bisa diatur setelah kamu memakai data sendiri.</p>
      : <WalletMinimumBody {...props} />}
  </section>;
}

type Form = { walletId: string; isNew: boolean; text: string };

function stateText(row: WalletMinimumRow): string {
  if (row.state === 'below') return 'Di bawah minimum, kurang ';
  if (row.state === 'near') return 'Hampir menyentuh minimum, tinggal ';
  return 'Aman, ';
}

function WalletMinimumBody({ data, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useWalletMinimums();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const wallets = data.state.wallets;
  const currencyOf = (walletId: string): Currency | undefined => wallets.find(wallet => wallet.id === walletId)?.currency;
  const result = useMemo((): { rows: WalletMinimumRow[]; problem: string } => {
    try { return { rows: walletMinimumRows(data, store.minimums, postings), problem: '' }; }
    catch (error) { return { rows: [], problem: error instanceof Error ? error.message : 'Saldo minimum belum dapat dihitung.' }; }
  }, [data, store.minimums, postings]);
  const below = result.rows.filter(row => row.state === 'below').length;
  const near = result.rows.filter(row => row.state === 'near').length;
  const free = wallets.filter(wallet => !store.minimums.some(item => item.walletId === wallet.id));

  async function persist(next: WalletMinimum[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Saldo minimum belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => WalletMinimum[], done: string) {
    let next: WalletMinimum[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const currency = currencyOf(form.walletId);
    if (!currency) { setMessage({ text: 'Pilih dompetnya dulu.', ok: false }); return; }
    apply(() => setWalletMinimum(store.minimums, form.walletId, currency, form.text), form.isNew ? 'Saldo minimum tersimpan di browser ini.' : 'Saldo minimum diperbarui.');
  }
  const open = (walletId?: string) => {
    const id = walletId ?? free[0]?.id ?? '';
    const currency = currencyOf(id);
    setForm({ walletId: id, isNew: !walletId, text: currency ? walletMinimumInput(store.minimums, id, currency) : '' });
    setMessage(null);
  };

  return <div className="wallet-minimum-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {result.problem && <p className="notice warning" role="alert">{result.problem}</p>}
    {below > 0 && <p className="notice warning" role="alert" data-testid="wallet-minimum-alert">{below} dompet di bawah saldo minimum.</p>}
    {below === 0 && near > 0 && <p className="notice" role="status" data-testid="wallet-minimum-alert">{near} dompet hampir menyentuh saldo minimum.</p>}
    {store.minimums.length === 0 && !form && !store.error && <PartStart><p className="stat-foot">Atur saldo yang gak boleh dilewati di satu dompet, misalnya saldo minimum rekening bank. Uangku kasih tanda kalau saldonya di bawah atau mendekati angka itu.</p></PartStart>}
    {result.rows.length > 0 && <ul className="routine-list wallet-minimum-list" data-testid="wallet-minimum-list">{result.rows.map(row =>
      <li key={row.walletId} className={`wallet-minimum-row is-${row.state}`} data-testid="wallet-minimum-row" data-state={row.state} data-margin={hidden ? undefined : row.margin}>
        <span className="routine-name"><strong>{row.name}</strong><span>Saldo <PrivateAmount value={row.balance} currency={row.currency} />{' · minimum '}<PrivateAmount value={row.minimum} currency={row.currency} /></span></span>
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah saldo minimum ${row.name}`} onClick={() => open(row.walletId)}>Ubah</button>
        </span>
        <span className="wallet-minimum-state">{stateText(row)}{row.state === 'ok' ? <><PrivateAmount value={row.margin} currency={row.currency} /> di atas minimum</> : <PrivateAmount value={Math.abs(row.margin)} currency={row.currency} />}</span>
      </li>)}</ul>}
    {form ? <form className="fi-investment-form goal-form" onSubmit={submit} noValidate data-testid="wallet-minimum-form">
      <h3 className="forecast-heading">{form.isNew ? 'Tambah saldo minimum' : 'Ubah saldo minimum'}</h3>
      {form.isNew && <label className="field"><span className="field-label">Dompet</span>
        <select className="field-input" aria-label="Dompet" value={form.walletId} disabled={pending} onChange={event => { setForm({ ...form, walletId: event.target.value }); setMessage(null); }}>
          {free.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name} ({wallet.currency})</option>)}
        </select></label>}
      <label className="field"><span className="field-label">Saldo minimum ({currencyOf(form.walletId) ?? '-'})</span>
        <input className="field-input" aria-label="Saldo minimum" inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 50.000" value={form.text} disabled={pending}
          onChange={event => { setForm({ ...form, text: event.target.value }); setMessage(null); }} />
        {currencyOf(form.walletId) && <MoneyEcho text={form.text} currency={currencyOf(form.walletId)!} />}</label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Dibandingkan dengan saldo dompet hari ini. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan saldo minimum</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
        {!form.isNew && <button type="button" className="button ghost small" disabled={pending}
          onClick={() => apply(() => removeWalletMinimum(store.minimums, form.walletId), 'Saldo minimum dihapus. Dompetnya tidak berubah.')}>Hapus saldo minimum</button>}
      </div>
    </form>
      : !store.error && free.length > 0 && <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah saldo minimum</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="wallet-minimum-message">{message.text}</p>}
  </div>;
}
