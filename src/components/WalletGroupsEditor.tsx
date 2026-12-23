import { FolderTree } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { Wallet } from '../lib/finance';
import { WALLET_GROUP_NAME_MAX, walletGroupNames, walletGroupOf, withWalletGroups, type WalletGroup } from '../lib/walletGroups';

interface Store { groups: WalletGroup[]; error: string; save: (next: readonly WalletGroup[]) => Promise<void> }

/**
 * MW-327a: one form for the groups of the wallets on the page, such as Indonesia, Turki and Tabungan. A name is
 * only a label for the Dompet page; balances and reports stay the same.
 */
export default function WalletGroupsEditor({ wallets, store }: { wallets: Wallet[]; store: Store }) {
  const listId = useId();
  const [names, setNames] = useState<Map<string, string> | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const suggestions = walletGroupNames(store.groups);
  const open = () => { setNames(new Map(wallets.map(wallet => [wallet.id, walletGroupOf(store.groups, wallet.id)]))); setMessage(null); };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!names || pending) return;
    let next: WalletGroup[];
    try { next = withWalletGroups(store.groups, names); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Nama kelompok belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setNames(null);
      setMessage({ text: next.length ? 'Kelompok dompet tersimpan di browser ini.' : 'Kelompok dompet dikosongkan. Dompetnya tidak berubah.', ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Kelompok dompet belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  if (store.error) return <p className="notice warning" role="alert" data-testid="wallet-groups-error">{store.error}</p>;
  if (!wallets.length) return null;
  return <div className="wallet-groups-editor" data-testid="wallet-groups">
    {names
      ? <form className="panel wallet-groups-form" onSubmit={submit} noValidate aria-labelledby={`${listId}-title`}>
        <h3 className="forecast-heading" id={`${listId}-title`}>Kelompok dompet</h3>
        <p className="field-help">Ketik nama kelompok, misalnya Indonesia, Turki, atau Tabungan. Kosongkan untuk mengeluarkan dompet dari kelompoknya. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p>
        <datalist id={`${listId}-names`}>{suggestions.map(name => <option key={name} value={name} />)}</datalist>
        <div className="wallet-groups-rows">{wallets.map(wallet =>
          <label key={wallet.id} className="field wallet-groups-row"><span className="field-label">{wallet.name}</span>
            <input className="field-input" aria-label={`Kelompok ${wallet.name}`} list={`${listId}-names`} maxLength={WALLET_GROUP_NAME_MAX} autoComplete="off" placeholder="Tanpa kelompok" disabled={pending}
              value={names.get(wallet.id) ?? ''} onChange={event => { setNames(new Map(names).set(wallet.id, event.target.value)); setMessage(null); }} />
          </label>)}</div>
        <div className="fi-investment-actions">
          <button type="submit" className="button primary small" disabled={pending}>Simpan kelompok</button>
          <button type="button" className="button ghost small" disabled={pending} onClick={() => { setNames(null); setMessage(null); }}>Batal</button>
        </div>
      </form>
      : <button type="button" className="button secondary small wallet-groups-open" onClick={open}><FolderTree size={16} /> {store.groups.length ? 'Ubah kelompok dompet' : 'Kelompokkan dompet'}</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="wallet-groups-message">{message.text}</p>}
  </div>;
}
