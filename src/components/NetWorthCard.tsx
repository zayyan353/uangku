import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { applyAssetInput, assetInput, removeAsset, type AssetInput, type ManualAsset } from '../lib/assets';
import { formatDate, makeId, type Currency } from '../lib/finance';
import { netWorth, type NetWorthRow } from '../lib/netWorth';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useAssets } from '../hooks/useAssets';
import { useDebts } from '../hooks/useDebts';
import { useInvestmentValues } from '../hooks/useInvestmentValues';
import { usePortfolio } from '../hooks/usePortfolio';
import { useValueHistory } from '../hooks/useValueHistory';
import { netWorthHistory, valueSnapshot, withSnapshot } from '../lib/valueHistory';
import ValueHistoryList from './ValueHistoryList';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';
import { dateLocale } from '../lib/language';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; currencies: readonly Currency[]; today: string; postings?: PostingContext }

/**
 * MW-184a “Kekayaan bersih”: every wallet balance, the investment value and the other assets, less the debts still
 * to pay, per currency. Only the other assets are typed here; nothing records, pays or moves anything.
 */
export default function NetWorthCard({ demo, ...props }: Props) {
  return <section className="panel net-worth-card" aria-labelledby="net-worth-title" data-testid="net-worth">
    <h2 className="stat-label" id="net-worth-title">Kekayaan bersih</h2>
    {demo
      ? <p className="stat-foot">Kekayaan bersih bisa dihitung setelah kamu memakai data sendiri.</p>
      : <NetWorthBody {...props} />}
  </section>;
}

type Form = { id: string; isNew: boolean; input: AssetInput };

function NetWorthBody({ data, currency, currencies, today, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useAssets();
  const investments = useInvestmentValues();
  const debts = useDebts();
  const portfolio = usePortfolio();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const unreadable = [investments.error && 'nilai investasi', debts.error && 'daftar utang', store.error && 'aset lain', portfolio.error && 'portofolio'].filter(Boolean) as string[];
  const result = useMemo((): { rows: NetWorthRow[]; problem: string } => {
    if (unreadable.length) return { rows: [], problem: '' };
    try { return { rows: netWorth(data.state, today, postings, investments.values, store.assets, debts.debts, portfolio.holdings), problem: '' }; }
    catch (error) { return { rows: [], problem: error instanceof Error ? error.message : 'Kekayaan bersih belum dapat dihitung.' }; }
  }, [data.state, today, postings, investments.values, store.assets, debts.debts, portfolio.holdings, unreadable.length]);
  const choices = currencies.length ? currencies : [currency];
  // MW-184b: today's values outside the ledger are written into the monthly history once they differ from what it holds.
  const history = useValueHistory();
  const [historyProblem, setHistoryProblem] = useState('');
  const recording = useRef(false);
  useEffect(() => {
    if (recording.current || history.error || unreadable.length || result.problem || !result.rows.length) return;
    let next;
    try { next = withSnapshot(history.entries, valueSnapshot(result.rows, portfolio.holdings, today)); }
    catch (error) { setHistoryProblem(error instanceof Error ? error.message : 'Riwayat nilai belum dapat dicatat.'); return; }
    if (!next) return;
    recording.current = true;
    history.save(next).then(() => setHistoryProblem(''), (error: unknown) => setHistoryProblem(error instanceof Error ? error.message : 'Riwayat nilai belum tersimpan.'))
      .finally(() => { recording.current = false; });
  }, [history, unreadable.length, result, portfolio.holdings, today]);

  async function persist(next: ManualAsset[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Aset lain belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => ManualAsset[], done: string) {
    let next: ManualAsset[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applyAssetInput(store.assets, form.id, form.input, today), form.isNew ? 'Aset tersimpan di browser ini.' : 'Nilai aset diperbarui.');
  }
  const open = (asset?: ManualAsset) => {
    setForm(asset ? { id: asset.id, isNew: false, input: assetInput(asset, asset.currency) }
      : { id: makeId().replace(/[^A-Za-z0-9_-]/g, ''), isNew: true, input: assetInput(undefined, currency) });
    setMessage(null);
  };
  const set = (patch: Partial<AssetInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };
  const shown = (value: number | null) => hidden || value === null ? undefined : value;

  // MW-400: on a page of its own the total leads, and its parts are listed only when there is more than the wallets.
  const own = useOwnPage();
  return <div className="net-worth-body">
    {unreadable.map(part => <p key={part} className="notice warning" role="alert">Isian {part} tersimpan tidak dapat dibaca, jadi kekayaan bersih belum dihitung.</p>)}
    {result.problem && <p className="notice warning" role="alert">{result.problem}</p>}
    {result.rows.map(row => <div key={row.currency} className="net-worth-row" data-testid="net-worth-row" data-currency={row.currency}>
      {own ? <PlanHero label={result.rows.length > 1 ? `Kekayaan bersih ${row.currency}` : 'Kekayaan bersih'} testId="net-worth-total" amount={row.total ?? undefined} value={row.total === null ? 'Belum dapat dihitung' : <PrivateAmount value={row.total} currency={row.currency} />} />
        : <p className="net-worth-total">
        <span className="stat-foot">Kekayaan bersih · {row.currency}</span>
        <strong data-testid="net-worth-total" data-amount={shown(row.total)}>{row.total === null ? 'Belum dapat dihitung' : <PrivateAmount value={row.total} currency={row.currency} />}</strong>
      </p>}
      {(!own || row.total !== row.wallets) && <dl className="forecast-steps">
        <div><dt>{own ? 'Dompet dan tunai' : 'Saldo semua dompet, termasuk tunai'}</dt><dd data-testid="net-worth-wallets" data-amount={shown(row.wallets)}>{row.wallets === null ? 'Belum diketahui' : <PrivateAmount value={row.wallets} currency={row.currency} />}</dd></div>
        {row.investments > 0 && <div><dt>+ Nilai investasi</dt><dd data-testid="net-worth-investments" data-amount={shown(row.investments)}><PrivateAmount value={row.investments} currency={row.currency} /></dd></div>}
        {row.assets > 0 && <div><dt>+ Aset lain</dt><dd data-testid="net-worth-assets" data-amount={shown(row.assets)}><PrivateAmount value={row.assets} currency={row.currency} /></dd></div>}
        {row.portfolio > 0 && <div><dt>+ Portofolio{row.portfolioAtCost > 0 ? ' (sebagian memakai modal karena harganya belum diisi)' : ''}</dt><dd data-testid="net-worth-portfolio" data-amount={shown(row.portfolio)}><PrivateAmount value={row.portfolio} currency={row.currency} /></dd></div>}
        {row.debts > 0 && <div><dt>− Sisa utang dan cicilan</dt><dd data-testid="net-worth-debts" data-amount={shown(row.debts)}><PrivateAmount value={row.debts} currency={row.currency} /></dd></div>}
      </dl>}
      {row.wallets === null && <p className="stat-foot">Ada dompet {row.currency} yang saldonya hari ini belum diketahui karena cek saldo berlaku sesudah tanggal ini.</p>}
      <NetWorthMonths data={data} entries={history.entries} currency={row.currency} today={today} postings={postings} />
    </div>)}
    {(history.error || historyProblem) && <p className="notice warning" role="alert" data-testid="net-worth-history-problem">{history.error || historyProblem}</p>}
    <h3 className="forecast-heading">Aset lain</h3>
    {store.assets.length === 0 && !form && <HowCounted note="Punya emas atau aset lain? Catat perkiraan nilainya." label="Yang dicatat di sini"><p className="stat-foot">Catat yang kamu punya di luar dompet, misalnya emas atau kripto, dengan perkiraan nilainya sekarang. Nilai investasi diisi di “Angka kebebasan finansial”, beli dan jual kripto atau reksa dana bisa dicatat di “Portofolio”, utang di “Utang dan cicilan”.</p></HowCounted>}
    {store.assets.length > 0 && <ul className="goal-list" data-testid="asset-list">{store.assets.map((asset, index) => {
      const name = hidden ? `Aset ${index + 1}` : asset.name;
      return <li key={asset.id} data-testid="asset-row">
        <span className="routine-name"><strong>{name}</strong><span>dicatat {formatDate(asset.asOf)}</span></span>
        <span data-testid="asset-value" data-amount={hidden ? undefined : asset.value}><PrivateAmount value={asset.value} currency={asset.currency} /></span>
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah aset ${name}`} onClick={() => open(asset)}>Ubah</button>
        </span>
      </li>;
    })}</ul>}
    {form ? <AssetForm form={form} choices={choices} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.isNew ? undefined : () => apply(() => removeAsset(store.assets, form.id), 'Aset dihapus dari daftar.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah aset lain</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="assets-message">{message.text}</p>}
  </div>;
}

/** MW-184b: net worth at each month end since the history began; wallets from the ledger, the rest from the history. */
function NetWorthMonths({ data, entries, currency, today, postings }: { data: SourceDocument; entries: Parameters<typeof netWorthHistory>[1]; currency: Currency; today: string; postings?: PostingContext }) {
  const points = useMemo(() => {
    try { return netWorthHistory(data.state, entries, currency, today, postings); } catch { return []; }
  }, [data.state, entries, currency, today, postings]);
  if (!points.length) return null;
  const first = new Intl.DateTimeFormat(dateLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${points[0].month}-01T00:00:00Z`));
  return <>
    <h3 className="forecast-heading">Per bulan</h3>
    <ValueHistoryList rows={points.map(point => ({ month: point.month, amount: point.total }))} currency={currency} testId="net-worth-history" title={`Kekayaan bersih per bulan · ${currency}`} />
    <p className="stat-foot" data-testid="net-worth-history-note">{points.length === 1
      ? `Riwayatnya mulai dicatat ${first}. Tiap bulan nambah satu baris.`
      : `Dicatat sejak ${first}. Saldo dompet dihitung dari catatanmu di akhir bulan; investasi, aset, portofolio, dan utang memakai nilai yang tercatat di bulan itu, atau bulan sebelumnya kalau tidak berubah.`}</p>
  </>;
}

function AssetForm({ form, choices, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; choices: readonly Currency[]; pending: boolean; onChange: (patch: Partial<AssetInput>) => void; onSubmit: (event: FormEvent) => void;
  onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="asset-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah aset lain' : 'Ubah aset'}</h3>
    <label className="field"><span className="field-label">Nama</span>
      <input className="field-input" aria-label="Nama aset" autoComplete="off" maxLength={60} placeholder="Contoh: Emas" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang aset" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Nilai sekarang ({input.currency})</span>
      <input className="field-input" aria-label={`Nilai sekarang (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 5.000.000" value={input.value} disabled={pending}
        onChange={event => onChange({ value: event.target.value })} />
      <MoneyEcho text={input.value} currency={input.currency} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Perkiraan nilaimu sendiri; Uangku tidak mengambil harga dari mana pun. Tanggalnya tercatat hari ini. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan aset</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus aset</button>}
    </div>
  </form>;
}
