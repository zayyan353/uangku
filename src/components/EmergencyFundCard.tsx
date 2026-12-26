import { useMemo, useState, type FormEvent } from 'react';
import { emergencyProgress, EMERGENCY_MAX_MONTHS, setEmergencyFund, type EmergencyProgress } from '../lib/emergencyFund';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { FI_MIN_MONTHS, financialIndependenceTarget } from '../lib/financialIndependence';
import type { Currency, Wallet } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useEmergencyFund } from '../hooks/useEmergencyFund';
import type { CardTransfer } from '../lib/cardTransfer';
import { isWalletArchived } from '../lib/walletLifecycle';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import PlanHero, { PlanBar } from './PlanHero';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props {
  demo: boolean; data: SourceDocument; currency: Currency; today: string; postings?: PostingContext;
  /** MW-200b: opens a filled transfer form into the emergency account; the user saves it. */
  onRecord?: (fill: CardTransfer) => void;
}

/**
 * MW-200a “Dana darurat”: a target of a few months of the owner's own spending and how far the chosen accounts
 * are towards it. Only sums; no money is moved and nothing is recorded in the ledger.
 */
export default function EmergencyFundCard({ demo, ...props }: Props) {
  return <section className="panel emergency-card" aria-labelledby="emergency-title" data-testid="emergency-fund">
    <h2 className="stat-label" id="emergency-title">Dana darurat</h2>
    {demo
      ? <p className="stat-foot">Dana darurat bisa diatur setelah kamu memakai data sendiri.</p>
      : <FundBody {...props} />}
  </section>;
}

/** MW-200b: a transfer into the emergency account with no amount; the user types how much and saves it. */
export function emergencyDeposit(target: Wallet, hidden: boolean): CardTransfer {
  return { currency: target.currency, toWalletId: target.id, name: 'Setoran dana darurat', note: 'Setoran dana darurat',
    notice: `Formulir transfer diisi dari Dana darurat dengan tanggal hari ini, ke ${hidden ? 'rekening dana darurat' : target.name}. Isi jumlahnya, cek dompet asalnya, lalu simpan.` };
}

const monthChoices = Array.from({ length: EMERGENCY_MAX_MONTHS }, (_, index) => index + 1);

function FundBody({ data, currency, today, postings, onRecord }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useEmergencyFund();
  const setting = store.value[currency];
  const wallets = data.state.wallets.filter(wallet => wallet.currency === currency);
  const [form, setForm] = useState<{ months: number; wallets: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const excluded = useReportExclusions().exclusions ?? undefined;
  const spending = useMemo(() => {
    try { return financialIndependenceTarget(data, currency, today, excluded).monthlyMedian; } catch { return null; }
  }, [data, currency, today, excluded]);
  const progress = useMemo((): EmergencyProgress | null => {
    if (!setting || spending === null) return null;
    try { return emergencyProgress(data, currency, setting, spending, postings); } catch { return null; }
  }, [data, currency, setting, spending, postings]);

  async function persist(next: typeof store.value, done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Dana darurat belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    if (!form.wallets.length) { setMessage({ text: 'Pilih minimal satu rekening tempat dana darurat disimpan.', ok: false }); return; }
    let next;
    try { next = setEmergencyFund(store.value, currency, form); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, 'Target dana darurat tersimpan di browser ini.');
  }
  const open = () => {
    const known = new Set(wallets.map(wallet => wallet.id));
    setForm({ months: setting?.months ?? 6, wallets: (setting?.wallets ?? []).filter(id => known.has(id)) });
    setMessage(null);
  };
  const toggle = (id: string, on: boolean) => {
    if (!form) return;
    setForm({ ...form, wallets: on ? [...form.wallets, id] : form.wallets.filter(item => item !== id) });
    setMessage(null);
  };

  // MW-397b: on a page of its own the figure leads.
  const own = useOwnPage();
  return <div className="emergency-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!setting && !form && <PartStart><p className="stat-foot">Dana darurat biasanya 3 sampai 6 bulan pengeluaran, disimpan terpisah dari uang harian. Pilih berapa bulan dan rekening mana yang menyimpannya.</p></PartStart>}
    {setting && !form && spending === null && <p className="stat-foot" data-testid="emergency-wait">Target dihitung dari median pengeluaran bulanan. Butuh catatan minimal {FI_MIN_MONTHS} bulan penuh di rekening {currency}.</p>}
    {setting && !form && progress && <>
      {own ? <PlanHero label="Terkumpul" testId="emergency-saved" amount={progress.saved} value={<PrivateAmount value={progress.saved} currency={currency} />}
        note={<>{hidden ? '' : `${progress.percent}% `}dari target <PrivateAmount value={progress.target} currency={currency} />{`, cukup buat sekitar ${progress.covered.toLocaleString('id-ID', { maximumFractionDigits: 1 })} bulan`}</>}>
        <PlanBar spent={Math.min(progress.saved, progress.target)} limit={progress.target} label="Kemajuan dana darurat" />
      </PlanHero> : <>
      <p className="emergency-summary" data-testid="emergency-summary" data-percent={progress.percent}>
        <strong>{progress.percent}%</strong> dari target {setting.months} bulan pengeluaran. Cukup untuk sekitar {progress.covered.toLocaleString('id-ID', { maximumFractionDigits: 1 })} bulan.
      </p>
      <progress className="emergency-bar" max={100} value={progress.percent} aria-label="Kemajuan dana darurat" />
      <dl className="emergency-facts">
        <div><dt>Terkumpul</dt><dd data-testid="emergency-saved" data-amount={hidden ? undefined : progress.saved}><PrivateAmount value={progress.saved} currency={currency} /></dd></div>
        <div><dt>Target</dt><dd data-testid="emergency-target" data-amount={hidden ? undefined : progress.target}><PrivateAmount value={progress.target} currency={currency} /></dd></div>
        {progress.missing > 0
          ? <div><dt>Kurang</dt><dd data-testid="emergency-missing"><PrivateAmount value={progress.missing} currency={currency} /></dd></div>
          : <div><dt>Status</dt><dd data-testid="emergency-missing">Target tercapai</dd></div>}
      </dl>
      </>}
      {onRecord && progress.missing > 0 && (() => {
        const target = wallets.find(wallet => setting.wallets.includes(wallet.id) && !isWalletArchived(data, wallet.id));
        return target && <button type="button" className="button secondary small emergency-record" data-testid="emergency-record" disabled={pending}
          onClick={() => onRecord(emergencyDeposit(target, hidden))}>
          Catat setoran
        </button>;
      })()}
      {progress.skipped > 0 && <p className="field-help">{progress.skipped} rekening yang dipilih sudah tidak ada atau beda mata uang, jadi tidak dihitung.</p>}
    </>}
    {form && <form className="emergency-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="emergency-months">Target berapa bulan pengeluaran</label>
        <select id="emergency-months" className="field-input" value={form.months} disabled={pending} onChange={event => setForm({ ...form, months: Number(event.target.value) })}>
          {monthChoices.map(months => <option key={months} value={months}>{months} bulan</option>)}
        </select>
      </div>
      <fieldset className="emergency-wallets">
        <legend>Rekening dana darurat ({currency})</legend>
        {wallets.length === 0 && <p className="field-help">Belum ada rekening {currency}.</p>}
        {wallets.map(wallet => <label key={wallet.id} className="checkbox-row">
          <input type="checkbox" checked={form.wallets.includes(wallet.id)} disabled={pending} onChange={event => toggle(wallet.id, event.target.checked)} />
          {hidden ? `Rekening ${wallets.indexOf(wallet) + 1}` : wallet.name}
        </label>)}
      </fieldset>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Uangku hanya menghitung; tidak ada uang yang dipindah. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan target</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
        {setting && <button type="button" className="button ghost small" disabled={pending} onClick={() => void persist(setEmergencyFund(store.value, currency, null), 'Target dana darurat dihapus.')}>Hapus target</button>}
      </div>
    </form>}
    {!form && !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={open}>{setting ? 'Ubah target' : 'Atur dana darurat'}</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="emergency-message">{message.text}</p>}
  </div>;
}
