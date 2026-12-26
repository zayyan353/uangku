import { useRef, useState, type FormEvent } from 'react';
import { FailureText } from './FailureText';
import { Archive, Check, ChevronDown, Trash2 } from 'lucide-react';
import Modal from './Modal';
import MoneyEcho from './MoneyEcho';
import { makeId, parseMoney, validateWallet, type Currency, type Wallet } from '../lib/finance';
import { currencyInfo, currencyName, LEGACY_CURRENCY_CODES } from '../lib/currencyCatalog';
import { formatMoneyInput } from '../lib/moneyFormatting';
import { moneyInputProblem } from '../lib/moneyInputProblem';
import type { WalletUsage } from '../lib/walletLifecycle';
import { useDiscardGuard } from '../hooks/useDiscardGuard';

const KINDS = [{ id: 'bank', label: 'Rekening bank' }, { id: 'ewallet', label: 'E-wallet' }] as const;

export default function WalletEditor({ existing, prompt, defaultCurrency, usage, onSave, onClose, onDelete, onArchive, disabled = false, disabledReason = '', currencies = LEGACY_CURRENCY_CODES, onManageCurrencies, newLook = false }: {
  existing?: Wallet; prompt?: string; defaultCurrency: Currency; usage?: WalletUsage; currencies?: readonly Currency[];
  onSave: (wallet: Wallet) => Promise<boolean>; onClose: () => void;
  onDelete?: () => void; onArchive?: () => void; disabled?: boolean; disabledReason?: string;
  /** New wallets only: leave the form for Kelola mata uang; the form reopens afterwards. */
  onManageCurrencies?: () => void;
  newLook?: boolean;
}) {
  const [id] = useState(() => existing?.id ?? makeId());
  const [name, setName] = useState(existing?.name ?? '');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? defaultCurrency);
  const [kind, setKind] = useState<Wallet['kind']>(existing?.kind ?? 'bank');
  const [balance, setBalance] = useState(existing ? formatMoneyInput(existing.openingBalance, existing.currency) : '0');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const changed = !!existing && (name !== existing.name || currency !== existing.currency || kind !== existing.kind || balance !== formatMoneyInput(existing.openingBalance, existing.currency));
  // A new wallet counts as started once it has a name or a balance other than the initial 0.
  const guard = useDiscardGuard(existing ? changed : !!name.trim() || balance.trim() !== '0', onClose, busy);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || disabled) return;
    if (!existing && !currencies.includes(currency)) return setError('Mata uang pilihan sedang disembunyikan. Pilih mata uang aktif atau tampilkan kembali lewat Kelola mata uang.');
    if (!name.trim()) return setError('Isi nama dompet terlebih dahulu.');
    const openingBalance = parseMoney(balance, currency);
    if (openingBalance === null) return setError(`Saldo awal: ${(moneyInputProblem(balance, currency) ?? 'nominal belum terbaca.').replace(/^./, letter => letter.toLowerCase())}`);
    const wallet: Wallet = { id, name: name.trim(), currency, kind, openingBalance };
    const problem = validateWallet(wallet);
    if (problem) return setError(problem);
    saving.current = true; setBusy(true); setError('');
    try {
      if (!await onSave(wallet)) setError('Dompet belum tersimpan. Isian tetap ada; periksa status penyimpanan lalu coba lagi.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Dompet belum dapat disimpan.'); }
    finally { saving.current = false; setBusy(false); }
  }
  // MW-403: one set of fields for both looks; the new one puts what is locked or seldom used under “Lainnya”.
  const lockedBalance = !!existing && !!usage?.openingLocked;
  const currencyField = <label className="field"><span className="field-label">Mata uang</span><select className="select-input" value={currency} disabled={!!existing} onChange={event => setCurrency(event.target.value as Currency)}>{[...new Set([...currencies, currency])].map(code => <option key={code} value={code}>{code} · {currencyName(code)}{!currencies.includes(code) ? existing ? ' (riwayat)' : ' (disembunyikan)' : ''}</option>)}</select>{existing && <span className="field-help">Mata uang tetap agar histori nominal tidak berubah.</span>}{!existing && onManageCurrencies && <button type="button" className="text-link field-link" onClick={() => { if (!saving.current && !busy) onManageCurrencies(); }}>Mata uang lain…</button>}</label>;
  const kindField = <label className="field"><span className="field-label">Jenis dompet</span><select className="select-input" value={kind} onChange={event => setKind(event.target.value as Wallet['kind'])}><option value="bank">Rekening bank</option><option value="ewallet">E-wallet</option></select></label>;
  const balanceField = <label className="field full"><span className="field-label">Saldo awal ({currency})</span><input required disabled={usage?.openingLocked} className="field-input amount-input" inputMode="decimal" value={balance} onChange={event => setBalance(event.target.value)} /><MoneyEcho text={balance} currency={currency} /><span className="field-help">{usage?.openingLocked ? 'Saldo awal terkunci karena sudah ada histori atau bukti sumber. Gunakan Cek saldo untuk mencocokkan saldo saat ini.' : `Saldo sebelum transaksi pertama. ${currencyInfo(currency).digits} digit desimal; gunakan koma untuk desimal. Setelah ada histori, saldo awal dikunci.`}</span></label>;
  const lifecycle = existing && <div className="wallet-lifecycle-actions full"><p className="field-help">{usage?.canDelete ? 'Dompet kosong tanpa saldo atau referensi histori dapat dihapus.' : 'Dompet ini memiliki saldo atau histori. Arsipkan untuk menghentikan input baru; histori dan saldo tetap masuk laporan.'}</p>{changed && <p className="field-help">Simpan atau batalkan perubahan formulir sebelum mengarsipkan atau menghapus.</p>}{onArchive && <button disabled={changed} type="button" className="button secondary small" onClick={onArchive}><Archive size={16} /> Arsipkan dompet</button>}{usage?.canDelete && onDelete && <button disabled={changed} type="button" className="button danger small" onClick={onDelete}><Trash2 size={16} /> Hapus dompet</button>}</div>;
  return <Modal title={existing ? 'Atur dompet' : 'Tambah dompet'} subtitle={newLook ? undefined : 'Satu dompet untuk satu tempat uang dan mata uang.'} onClose={guard.request}>
    <form className={newLook ? 'tx-form' : undefined} onSubmit={submit} noValidate><fieldset className="fieldset-contents" disabled={disabled || busy}><div className="modal-body form-grid">
      {prompt && <p className="notice full" role="status">{prompt}</p>}
      {disabledReason && <div className="notice warning full" role="status">{disabledReason}</div>}
      <label className="field full"><span className="field-label">Nama dompet</span><input required maxLength={60} className="field-input" value={name} onChange={event => setName(event.target.value)} placeholder="Contoh: Ziraat utama, Papara" /></label>
      {newLook ? <>
        <div className="field"><span className="field-label" id="wallet-kind-label">Jenis dompet</span><div className="tab-group tx-types" role="group" aria-labelledby="wallet-kind-label">{KINDS.map(item =>
          <button key={item.id} type="button" className={kind === item.id ? 'active' : ''} aria-pressed={kind === item.id} onClick={() => setKind(item.id)}>{item.label}</button>)}</div></div>
        {!existing && currencyField}{!lockedBalance && balanceField}
        {existing && <details className="tx-more"><summary>Lainnya<ChevronDown size={18} aria-hidden="true" /></summary><div>{currencyField}{lockedBalance && balanceField}{lifecycle}</div></details>}
      </> : <>{currencyField}{kindField}{balanceField}{lifecycle}</>}
      {error && <div className="notice error full" role="alert"><FailureText text={error} /></div>}
    </div></fieldset>{guard.prompt}<div className="modal-footer"><button disabled={busy} type="button" className="button secondary" onClick={guard.request}>Batal</button><button disabled={disabled || busy} className="button primary" type="submit"><Check size={16} /> {busy ? 'Menyimpan…' : 'Simpan dompet'}</button></div></form>
  </Modal>;
}
