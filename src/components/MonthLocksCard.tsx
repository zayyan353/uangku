import { useMemo, useState, type FormEvent } from 'react';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { useMonthLocks } from '../hooks/useMonthLocks';
import { makeId } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { lockableMonths, lockStillMatches, makeMonthLock, monthClosing, putMonthLock, removeMonthLock, type MonthLock } from '../lib/monthLocks';
import type { SourceDocument } from '../lib/sourceModel';
import { isWalletArchived } from '../lib/walletLifecycle';

interface Props { data: SourceDocument; today: string }

const cleanId = () => makeId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

/**
 * MW-343c (idea 114): lock a wallet's month once its closing balance matches the bank statement. The card shows
 * the balance before it is locked, so the person compares it with the bank first. The ledger is only read here;
 * the save guard in App refuses changes to a locked month.
 */
export default function MonthLocksCard({ data, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  const store = useMonthLocks();
  const wallets = data.state.wallets.filter(wallet => !isWalletArchived(data, wallet.id));
  const [walletId, setWalletId] = useState('');
  const [month, setMonth] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const locked = !!store.error || pending;
  const nameOf = (id: string) => {
    const index = data.state.wallets.findIndex(wallet => wallet.id === id);
    return hidden ? `Dompet ${index + 1}` : data.state.wallets[index]?.name ?? 'Dompet ini';
  };
  const chosenWallet = wallets.find(wallet => wallet.id === walletId) ?? wallets[0];
  const months = useMemo(() => lockableMonths(today).filter(item => !store.rows.some(lock => lock.walletId === chosenWallet?.id && lock.month === item)),
    [today, store.rows, chosenWallet?.id]);
  const chosenMonth = months.includes(month) ? month : months[0] ?? '';
  const preview = chosenWallet && chosenMonth ? monthClosing(data, chosenWallet.id, chosenMonth) : null;
  const shown = store.rows.filter(lock => data.state.wallets.some(wallet => wallet.id === lock.walletId));

  async function persist(next: () => MonthLock[], done: string) {
    if (locked) return;
    let rows: MonthLock[];
    try { rows = next(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Bulan ini belum bisa dikunci.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(rows);
      setMessage({ text: done, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Kunci bulan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!chosenWallet || !chosenMonth) return;
    const label = `${monthLabel(chosenMonth)} di ${nameOf(chosenWallet.id)}`;
    void persist(() => putMonthLock(store.rows, makeMonthLock(data, chosenWallet.id, chosenMonth, today, cleanId())),
      `${label} dikunci. Kuncinya ikut “Cadangkan semuanya”.`);
  }

  return <section className="panel month-locks-card" aria-labelledby="month-locks-title" data-testid="month-locks">
    <h2 className="stat-label" id="month-locks-title">Kunci bulan</h2>
    <HowCounted note="Kunci bulan yang saldonya sudah cocok dengan rekening koran." label="Yang ikut terkunci"><p className="stat-foot">Kunci bulan yang saldo akhirnya sudah cocok dengan rekening koran. Setelah dikunci, nominal, tanggal, dan dompet transaksi bulan itu tidak bisa diubah sampai kuncinya dibuka. Kategori dan catatan tetap bisa diubah.</p></HowCounted>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {shown.length > 0 && <ul className="month-lock-list" data-testid="month-lock-rows">
      {shown.map(lock => {
        const label = `${monthLabel(lock.month)} di ${nameOf(lock.walletId)}`;
        const currency = data.state.wallets.find(wallet => wallet.id === lock.walletId)!.currency;
        const matches = lockStillMatches(data, lock);
        return <li key={lock.id} className="month-lock-row" data-testid="month-lock-row" data-month={lock.month} data-matches={matches}>
          <div className="month-lock-head">
            <strong>{label}</strong>
            <button type="button" className="button ghost small" disabled={locked} aria-label={`Buka kunci ${label}`}
              onClick={() => void persist(() => removeMonthLock(store.rows, lock.id), `Kunci ${label} dibuka. Transaksinya tidak berubah.`)}>Buka kunci</button>
          </div>
          <p className="stat-foot">Dikunci di saldo akhir <PrivateAmount value={lock.closing} currency={currency} />. {matches
            ? 'Catatan masih sama dengan saat dikunci.'
            : 'Saldo akhir di catatan sekarang berbeda, mungkin karena cadangan lama dipulihkan. Cocokkan lagi dengan rekening koran.'}</p>
        </li>;
      })}
    </ul>}
    {!store.error && (wallets.length ? <form className="fi-investment-form goal-form month-lock-form" onSubmit={submit} noValidate data-testid="month-lock-form">
      <label className="field"><span className="field-label">Dompet</span>
        <select className="field-input" aria-label="Dompet yang dikunci" value={chosenWallet?.id ?? ''} disabled={locked} onChange={event => { setWalletId(event.target.value); setMessage(null); }}>
          {wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{nameOf(wallet.id)}</option>)}
        </select></label>
      <label className="field"><span className="field-label">Bulan</span>
        <select className="field-input" aria-label="Bulan yang dikunci" value={chosenMonth} disabled={locked || !months.length} onChange={event => { setMonth(event.target.value); setMessage(null); }}>
          {months.map(item => <option key={item} value={item}>{monthLabel(item)}</option>)}
        </select></label>
      {chosenWallet && chosenMonth && <p className="field-help" data-testid="month-lock-preview">{preview === null
        ? 'Saldo akhir bulan itu belum bisa dihitung tepat, jadi bulannya belum bisa dikunci.'
        : <>Saldo akhir {monthLabel(chosenMonth)} di catatan: <PrivateAmount value={preview} currency={chosenWallet.currency} />. Kunci hanya kalau angka ini sama dengan rekening koran.</>}</p>}
      {!months.length && <p className="field-help">Dua belas bulan terakhir dompet ini sudah dikunci semua.</p>}
      <div className="fi-investment-actions"><button type="submit" className="button primary small" disabled={locked || preview === null}>Kunci bulan ini</button></div>
    </form> : <p className="stat-foot">Tambahkan dompet dulu.</p>)}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="month-lock-message">{message.text}</p>}
  </section>;
}
