import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, makeId, type Currency } from '../lib/finance';
import {
  addTrade, applyHoldingInput, holdingInput, holdingSummary, removeHolding, removeTrade, unitsText,
  type HoldingInput, type HoldingSummary, type PortfolioHolding, type TradeInput,
} from '../lib/portfolio';
import { usePortfolio } from '../hooks/usePortfolio';
import { useValueHistory } from '../hooks/useValueHistory';
import { portfolioHistory } from '../lib/valueHistory';
import ValueHistoryList from './ValueHistoryList';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; currency: Currency; currencies: readonly Currency[]; today: string }

/**
 * MW-203a “Portofolio”: buys and sells of crypto, mutual funds or shares typed by the owner, with the average buy
 * price, the money still in, and the result at the price the owner types. Its value counts in “Kekayaan bersih”.
 * Nothing here records a ledger transaction, moves money or fetches a price.
 */
export default function PortfolioCard({ demo, ...props }: Props) {
  return <section className="panel portfolio-card" aria-labelledby="portfolio-title" data-testid="portfolio">
    <h2 className="stat-label" id="portfolio-title">Portofolio</h2>
    {demo
      ? <p className="stat-foot">Portofolio bisa dicatat setelah kamu memakai data sendiri.</p>
      : <PortfolioBody {...props} />}
  </section>;
}

type Panel =
  | { kind: 'holding'; id: string; isNew: boolean; input: HoldingInput }
  | { kind: 'trade'; id: string; input: TradeInput }
  | null;

const newId = () => makeId().replace(/[^A-Za-z0-9_-]/g, '');

/** Change against cost as Indonesian text with one decimal: 0.125 → “12,5%”. */
function percentOf(change: bigint, cost: bigint): string {
  if (cost <= 0n) return '';
  const tenths = Number((change * 1000n) / cost) / 10;
  return `${new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(tenths)}%`;
}

function Signed({ value, currency }: { value: bigint; currency: Currency }) {
  return <>{value > 0n ? '+' : ''}<PrivateAmount value={value} currency={currency} /></>;
}

function PortfolioBody({ currency, currencies, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = usePortfolio();
  const [panel, setPanel] = useState<Panel>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const summaries = useMemo(() => {
    const result = new Map<string, HoldingSummary>();
    for (const holding of store.holdings) result.set(holding.id, holdingSummary(holding));
    return result;
  }, [store.holdings]);
  const choices = currencies.length ? currencies : [currency];
  // MW-203b: the portfolio's value at each month end, from the history the net worth card records.
  const values = useValueHistory();
  const charts = useMemo(() => [...new Set(store.holdings.map(holding => holding.currency))].sort()
    .map(code => ({ currency: code, points: portfolioHistory(values.entries, code, today) })).filter(chart => chart.points.length > 0),
  [store.holdings, values.entries, today]);
  const locked = pending || !!store.error;

  async function persist(next: PortfolioHolding[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setPanel(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Portofolio belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => PortfolioHolding[], done: string) {
    let next: PortfolioHolding[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!panel) return;
    if (panel.kind === 'holding') {
      apply(() => applyHoldingInput(store.holdings, panel.id, panel.input, today), panel.isNew ? 'Aset portofolio tersimpan di browser ini.' : 'Aset portofolio diperbarui.');
    } else {
      apply(() => addTrade(store.holdings, panel.id, newId(), panel.input), panel.input.side === 'buy' ? 'Pembelian dicatat.' : 'Penjualan dicatat.');
    }
  }
  const openHolding = (holding?: PortfolioHolding) => {
    setPanel(holding ? { kind: 'holding', id: holding.id, isNew: false, input: holdingInput(holding, holding.currency) }
      : { kind: 'holding', id: newId(), isNew: true, input: holdingInput(undefined, currency) });
    setMessage(null);
  };
  const openTrade = (holding: PortfolioHolding) => {
    setPanel({ kind: 'trade', id: holding.id, input: { date: today, side: 'buy', units: '', amount: '' } });
    setMessage(null);
  };
  const patch = (change: Partial<HoldingInput & TradeInput>) => {
    if (!panel) return;
    setPanel({ ...panel, input: { ...panel.input, ...change } } as Panel);
    setMessage(null);
  };
  const cancel = () => { setPanel(null); setMessage(null); };

  return <div className="portfolio-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!store.error && store.holdings.length === 0 && !panel && <PartStart><p className="stat-foot">Catat tiap beli dan jual kripto, reksa dana, atau saham: jumlah unit dan total uangnya. Uangku menghitung harga beli rata-rata dan untung ruginya dari harga sekarang yang kamu ketik sendiri.</p></PartStart>}
    {store.holdings.length > 0 && <ul className="portfolio-list" data-testid="portfolio-list">{store.holdings.map((holding, index) => {
      const summary = summaries.get(holding.id)!;
      const name = hidden ? `Aset ${index + 1}` : holding.name;
      const amount = (value: bigint | null) => hidden || value === null ? undefined : value.toString();
      const editingTrade = panel?.kind === 'trade' && panel.id === holding.id;
      return <li key={holding.id} className="portfolio-holding" data-testid="portfolio-holding">
        <p className="portfolio-head">
          <strong>{name}</strong>
          <span className="stat-foot" data-testid="portfolio-units" data-units={hidden ? undefined : summary.units.toString()}>
            {hidden ? 'Jumlah unit disembunyikan' : summary.units > 0n ? `${unitsText(summary.units)} unit · ${holding.currency}` : `Sudah terjual semua · ${holding.currency}`}
          </span>
        </p>
        <dl className="forecast-steps">
          {summary.average !== null && <div><dt>Harga beli rata-rata per unit</dt><dd data-testid="portfolio-average" data-amount={amount(summary.average)}><PrivateAmount value={summary.average} currency={holding.currency} /></dd></div>}
          {summary.units > 0n && <div><dt>Modal yang masih di dalam</dt><dd data-testid="portfolio-cost" data-amount={amount(summary.cost)}><PrivateAmount value={summary.cost} currency={holding.currency} /></dd></div>}
          {summary.value !== null && <div><dt>Nilai sekarang</dt><dd data-testid="portfolio-value" data-amount={amount(summary.value)}><PrivateAmount value={summary.value} currency={holding.currency} /></dd></div>}
          {summary.unrealized !== null && <div><dt>Untung atau rugi kalau dijual sekarang</dt>
            <dd data-testid="portfolio-unrealized" data-amount={amount(summary.unrealized)} className={summary.unrealized < 0n ? 'portfolio-loss' : undefined}>
              <Signed value={summary.unrealized} currency={holding.currency} />{!hidden && summary.cost > 0n && <span className="portfolio-percent"> ({percentOf(summary.unrealized, summary.cost)})</span>}</dd></div>}
          {summary.sold > 0n && <div><dt>Untung atau rugi yang sudah dijual</dt>
            <dd data-testid="portfolio-realized" data-amount={amount(summary.realized)} className={summary.realized < 0n ? 'portfolio-loss' : undefined}><Signed value={summary.realized} currency={holding.currency} /></dd></div>}
        </dl>
        {summary.units > 0n && <p className="stat-foot" data-testid="portfolio-price">{holding.price === null
          ? 'Harga sekarang belum diisi, jadi kekayaan bersih memakai modalnya.'
          : <>Harga sekarang <PrivateAmount value={holding.price} currency={holding.currency} /> per unit, diketik {formatDate(holding.priceAsOf!)}.</>}</p>}
        <span className="debt-actions">
          <button type="button" className="button secondary small" disabled={locked} aria-label={`Catat beli atau jual ${name}`} onClick={() => openTrade(holding)}>Catat beli atau jual</button>
          <button type="button" className="button ghost small" disabled={locked} aria-label={`Ubah harga atau nama ${name}`} onClick={() => openHolding(holding)}>Ubah harga</button>
          {holding.trades.length > 0 && <button type="button" className="button ghost small" aria-expanded={history === holding.id} aria-label={`Riwayat ${name}`}
            onClick={() => setHistory(history === holding.id ? null : holding.id)}>{history === holding.id ? 'Tutup riwayat' : 'Riwayat'}</button>}
        </span>
        {editingTrade && <TradeForm input={panel.input} currency={holding.currency} name={name} pending={pending} onChange={patch} onSubmit={submit} onCancel={cancel} />}
        {history === holding.id && <ol className="portfolio-history" data-testid="portfolio-history">{holding.trades.map(trade => <li key={trade.id} data-testid="portfolio-trade" data-side={trade.side}>
          <span>{formatDate(trade.date)} · {trade.side === 'buy' ? 'Beli' : 'Jual'} {hidden ? '' : `${unitsText(trade.units)} unit`}</span>
          <span data-amount={hidden ? undefined : trade.amount}><PrivateAmount value={trade.amount} currency={holding.currency} /></span>
          <button type="button" className="button ghost small" disabled={locked} aria-label={`Hapus transaksi ${trade.side === 'buy' ? 'beli' : 'jual'} ${formatDate(trade.date)}`}
            onClick={() => apply(() => removeTrade(store.holdings, holding.id, trade.id), 'Transaksi dihapus dari portofolio.')}>Hapus</button>
        </li>)}</ol>}
      </li>;
    })}</ul>}
    {panel?.kind === 'holding'
      ? <HoldingForm panel={panel} choices={choices} pending={pending} onChange={patch} onSubmit={submit} onCancel={cancel}
        onRemove={panel.isNew ? undefined : () => apply(() => removeHolding(store.holdings, panel.id), 'Aset dihapus dari portofolio.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => openHolding()}>Tambah aset portofolio</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="portfolio-message">{message.text}</p>}
    {charts.map(chart => <div key={chart.currency} data-testid="portfolio-history-block">
      <h3 className="forecast-heading">Nilai per bulan{charts.length > 1 ? ` · ${chart.currency}` : ''}</h3>
      <ValueHistoryList rows={chart.points.map(point => ({ month: point.month, amount: point.value, detail: { label: 'modal', amount: point.cost } }))}
        currency={chart.currency} testId="portfolio-history" title={`Nilai portofolio per bulan · ${chart.currency}`} />
    </div>)}
    {charts.length > 0 && <p className="stat-foot" data-testid="portfolio-history-note">Nilai tiap bulan memakai harga yang kamu ketik saat itu; modal adalah uang yang masih di dalam.</p>}
    {store.holdings.length > 0 && <HowCounted label="Supaya tidak dobel"><p className="field-help">Nilainya ikut di “Kekayaan bersih”. Kalau sudah dicatat di sini, jangan dihitung lagi di “Aset lain” atau nilai investasi.</p></HowCounted>}
  </div>;
}

function HoldingForm({ panel, choices, pending, onChange, onSubmit, onCancel, onRemove }: {
  panel: Extract<Panel, { kind: 'holding' }>; choices: readonly Currency[]; pending: boolean; onChange: (patch: Partial<HoldingInput>) => void;
  onSubmit: (event: FormEvent) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = panel;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="portfolio-holding-form">
    <h3 className="forecast-heading">{panel.isNew ? 'Tambah aset portofolio' : 'Ubah aset portofolio'}</h3>
    <label className="field"><span className="field-label">Nama</span>
      <input className="field-input" aria-label="Nama aset portofolio" autoComplete="off" maxLength={40} placeholder="Contoh: Bitcoin" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang aset portofolio" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Harga sekarang per unit ({input.currency}), boleh kosong</span>
      <input className="field-input" aria-label={`Harga sekarang per unit (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 1.500.000" value={input.price} disabled={pending}
        onChange={event => onChange({ price: event.target.value })} />
      <MoneyEcho text={input.price} currency={input.currency} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Harga diketik sendiri; Uangku tidak mengambil harga dari mana pun. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan aset portofolio</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus dari portofolio</button>}
    </div>
  </form>;
}

function TradeForm({ input, currency, name, pending, onChange, onSubmit, onCancel }: {
  input: TradeInput; currency: Currency; name: string; pending: boolean; onChange: (patch: Partial<TradeInput>) => void;
  onSubmit: (event: FormEvent) => void; onCancel: () => void;
}) {
  const total = input.side === 'buy' ? 'Total dibayar, termasuk biaya' : 'Total diterima, sesudah biaya';
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="portfolio-trade-form">
    <h3 className="forecast-heading">Catat beli atau jual · {name}</h3>
    <fieldset className="portfolio-side"><legend className="field-label">Jenis</legend>
      {(['buy', 'sell'] as const).map(side => <label key={side} className="portfolio-side-choice">
        <input type="radio" name="portfolio-side" value={side} checked={input.side === side} disabled={pending} onChange={() => onChange({ side })} />{side === 'buy' ? 'Beli' : 'Jual'}</label>)}
    </fieldset>
    <label className="field"><span className="field-label">Tanggal</span>
      <input className="field-input" type="date" aria-label="Tanggal transaksi portofolio" value={input.date} disabled={pending} onChange={event => onChange({ date: event.target.value })} /></label>
    <label className="field"><span className="field-label">Jumlah unit</span>
      <input className="field-input" aria-label="Jumlah unit" inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 0,0125" value={input.units} disabled={pending}
        onChange={event => onChange({ units: event.target.value })} /></label>
    <label className="field"><span className="field-label">{total} ({currency})</span>
      <input className="field-input" aria-label={`${total} (${currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 500.000" value={input.amount} disabled={pending}
        onChange={event => onChange({ amount: event.target.value })} />
      <MoneyEcho text={input.amount} currency={currency} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Pakai koma untuk desimal unit. Ini hanya catatan portofolio; saldo dompet tidak berubah.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan transaksi</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
    </div>
  </form>;
}
