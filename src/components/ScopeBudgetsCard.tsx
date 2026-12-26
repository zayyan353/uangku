import { useId, useMemo, useState, type FormEvent } from 'react';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { useScopeBudgets } from '../hooks/useScopeBudgets';
import { makeId, parseMoney, type Currency } from '../lib/finance';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import { cleanBudgetTag, putScopeBudget, removeScopeBudget, scopeBudgetRows, type ScopeBudget, type ScopeBudgetRow, type ScopeKind } from '../lib/scopeBudgets';
import type { SourceDocument } from '../lib/sourceModel';
import { tagsInUse } from '../lib/tags';

interface Props { data: SourceDocument; currency: Currency; today: string; splits?: ReceiptSplits; excluded?: ReportExclusions }

const cleanId = () => makeId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

function RowView({ row, label, currency, hidden, pending, onRemove }: { row: ScopeBudgetRow; label: string; currency: Currency; hidden: boolean; pending: boolean; onRemove: () => void }) {
  const used = Math.min(100, Math.round(row.used * 100));
  const over = row.remaining < 0;
  return <li className="scope-budget-row" data-testid="scope-budget-row" data-kind={row.budget.kind} data-target={row.budget.target} data-status={row.status}
    data-spent={hidden ? undefined : row.spent}>
    <div className="scope-budget-head">
      <strong>{label}</strong>
      <button type="button" className="button ghost small" disabled={pending} aria-label={`Hapus batas ${label}`} onClick={onRemove}>Hapus</button>
    </div>
    {row.missing ? <p className="stat-foot">Dompet ini sudah tidak ada atau mata uangnya berubah, jadi belanjanya tidak dihitung.</p> : <>
      <div className="weekly-budget-bar" role="progressbar" aria-label={`Pemakaian batas ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} data-over={over}>
        <span className="weekly-budget-fill" style={{ width: `${used}%` }} />
      </div>
      <p className="stat-foot">Terpakai <PrivateAmount value={row.spent} currency={currency} /> dari <PrivateAmount value={row.budget.limit} currency={currency} />. {over
        ? <>Lewat <PrivateAmount value={-row.remaining} currency={currency} />.</>
        : <>Sisa <PrivateAmount value={row.remaining} currency={currency} />{row.used > row.elapsed ? ', lebih cepat dari jalannya bulan' : ''}.</>}</p>
    </>}
  </li>;
}

/** MW-341b (idea 109): monthly limits for one tag or one wallet, beside the limits per category. The ledger is only read. */
export default function ScopeBudgetsCard({ data, currency, today, splits, excluded }: Props) {
  const { hidden } = usePrivacyAmounts();
  const store = useScopeBudgets();
  const [kind, setKind] = useState<ScopeKind>('tag');
  const [tag, setTag] = useState('');
  const wallets = data.state.wallets.filter(wallet => wallet.currency === currency);
  const [walletId, setWalletId] = useState('');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const listId = useId();
  const tags = useMemo(() => tagsInUse(data.state.entries.map(entry => entry.note)).slice(0, 30).map(item => item.tag), [data]);
  const result = useMemo(() => {
    try { return { rows: scopeBudgetRows(data, store.rows, currency, today, { splits, excluded }) }; }
    catch (error) { return { rows: [], error: error instanceof Error ? error.message : 'Batas per tag atau dompet belum dapat dihitung.' }; }
  }, [data, store.rows, currency, today, splits, excluded]);
  const locked = !!store.error || pending;
  // With amounts hidden a wallet goes by its place in the list, as in the other reports.
  const labelOf = (row: ScopeBudgetRow) => hidden && row.budget.kind === 'wallet' && !row.missing ? `Dompet ${wallets.findIndex(wallet => wallet.id === row.budget.target) + 1}` : row.label;

  async function persist(next: () => ScopeBudget[], done: string) {
    if (locked) return;
    let rows: ScopeBudget[];
    try { rows = next(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(rows);
      setMessage({ text: done, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Batas belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const chosenWallet = walletId || wallets[0]?.id || '';
    void persist(() => {
      const target = kind === 'tag' ? cleanBudgetTag(tag) : chosenWallet;
      if (!target) throw new Error(kind === 'tag' ? 'Isi satu tag, misalnya liburan atau #liburan.' : 'Pilih dompetnya.');
      const limit = parseMoney(amount, currency);
      if (limit === null || limit <= 0) throw new Error('Isi batas per bulan dengan nominal lebih dari nol.');
      return putScopeBudget(store.rows, { id: cleanId(), kind, target, currency, limit });
    }, 'Batas tersimpan di browser ini dan ikut file “Cadangkan semuanya”.').then(() => { setTag(''); setAmount(''); });
  }

  return <section className="panel scope-budgets-card" aria-labelledby="scope-budgets-title" data-testid="scope-budgets">
    <h2 className="stat-label" id="scope-budgets-title">Anggaran per tag atau dompet</h2>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {result.error && <p className="notice warning" role="status">{result.error}</p>}
    {result.rows.length ? <ul className="scope-budget-list" data-testid="scope-budget-rows">
      {result.rows.map(row => <RowView key={row.budget.id} row={row} label={labelOf(row)} currency={currency} hidden={hidden} pending={locked}
        onRemove={() => void persist(() => removeScopeBudget(store.rows, row.budget.id), `Batas ${labelOf(row)} dihapus. Transaksinya tidak berubah.`)} />)}
    </ul> : !store.error && <HowCounted note="Pasang batas per bulan buat satu tag atau satu dompet." label="Contohnya"><p className="stat-foot">Pasang batas belanja per bulan untuk satu tag di keterangan (misalnya #liburan) atau satu dompet {currency}, di samping batas per kategori.</p></HowCounted>}
    {!store.error && <form className="fi-investment-form goal-form scope-budget-form" onSubmit={submit} noValidate data-testid="scope-budget-form">
      <label className="field"><span className="field-label">Batas untuk</span>
        <select className="field-input" aria-label="Batas untuk" value={kind} disabled={locked} onChange={event => { setKind(event.target.value === 'wallet' ? 'wallet' : 'tag'); setMessage(null); }}>
          <option value="tag">Tag</option>
          <option value="wallet" disabled={!wallets.length}>Dompet</option>
        </select></label>
      {kind === 'tag' ? <label className="field"><span className="field-label">Tag</span>
        <input className="field-input" aria-label="Tag" list={listId} autoComplete="off" placeholder="Contoh: liburan" value={tag} disabled={locked}
          onChange={event => { setTag(event.target.value); setMessage(null); }} />
        <datalist id={listId}>{tags.map(item => <option key={item} value={item} />)}</datalist></label>
      : <label className="field"><span className="field-label">Dompet</span>
        <select className="field-input" aria-label="Dompet" value={walletId || wallets[0]?.id || ''} disabled={locked} onChange={event => { setWalletId(event.target.value); setMessage(null); }}>
          {wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{hidden ? `Dompet ${wallets.indexOf(wallet) + 1}` : wallet.name}</option>)}
        </select></label>}
      <label className="field"><span className="field-label">Batas per bulan · {currency}</span>
        <input className="field-input" aria-label="Batas per bulan" inputMode="decimal" autoComplete="off" placeholder="Contoh: 500.000" value={amount} disabled={locked}
          onChange={event => { setAmount(event.target.value); setMessage(null); }} /></label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Belanja dihitung dari tanggal 1 bulan ini sampai hari ini. Batas untuk tag atau dompet yang sudah ada akan diganti.</p></HowCounted>
      <div className="fi-investment-actions"><button type="submit" className="button primary small" disabled={locked}>Simpan batas</button></div>
    </form>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="scope-budget-message">{message.text}</p>}
  </section>;
}
