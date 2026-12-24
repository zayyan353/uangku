import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, makeId, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { putCustomReport, removeCustomReport, REPORT_LAST_MONTHS, runReport, type ReportDefinition, type ReportGroup, type ReportMeasure,
  type ReportResult, type ReportShape, type SavedReport } from '../lib/customReports';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import type { SourceDocument } from '../lib/sourceModel';
import { useCustomReports } from '../hooks/useCustomReports';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; currency: Currency; today: string; splits?: ReceiptSplits; excluded?: ReportExclusions }
/** The form: a range is either the last N months or two dates the person types. */
interface Draft { measure: ReportMeasure; group: ReportGroup; currency: Currency; last: number | 'dates'; from: string; to: string; shape: ReportShape }

const MEASURES: Array<[ReportMeasure, string]> = [['expense', 'Pengeluaran'], ['income', 'Pemasukan'], ['net', 'Pemasukan dikurangi pengeluaran']];
const GROUPS: Array<[ReportGroup, string]> = [['category', 'Kategori'], ['wallet', 'Dompet'], ['tag', 'Tag'], ['month', 'Bulan']];
const LAST_LABEL: Record<number, string> = { 1: 'Bulan ini', 3: '3 bulan terakhir', 6: '6 bulan terakhir', 12: '12 bulan terakhir', 24: '24 bulan terakhir' };
const MEASURE_TOTAL: Record<ReportMeasure, string> = { expense: 'Total pengeluaran', income: 'Total pemasukan', net: 'Pemasukan dikurangi pengeluaran' };
const cleanId = () => makeId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

function definitionOf(draft: Draft): ReportDefinition {
  return { measure: draft.measure, group: draft.group, currency: draft.currency, shape: draft.shape,
    range: draft.last === 'dates' ? { from: draft.from, to: draft.to } : { last: draft.last } };
}
function draftOf(report: ReportDefinition, today: string): Draft {
  const dates = 'from' in report.range ? report.range : null;
  return { measure: report.measure, group: report.group, currency: report.currency, shape: report.shape,
    last: dates ? 'dates' : (report.range as { last: number }).last, from: dates?.from ?? `${today.slice(0, 7)}-01`, to: dates?.to ?? today };
}
const sameDefinition = (a: ReportDefinition, b: ReportDefinition) => JSON.stringify(a) === JSON.stringify(b);

/**
 * MW-339b (idea 107) “Laporan buatan sendiri”: pick what is counted, how it is grouped, the dates and the chart, and
 * keep the report to open again. Saved reports are kept in this browser and go into “Cadangkan semuanya”; the
 * ledger is only read.
 */
export default function CustomReportsCard({ data, currency, today, splits, excluded }: Props) {
  const store = useCustomReports();
  const { hidden } = usePrivacyAmounts();
  const currencies = useMemo(() => [...new Set(data.state.wallets.map(wallet => wallet.currency))], [data.state.wallets]);
  const [draft, setDraft] = useState<Draft>(() => ({ measure: 'expense', group: 'category', currency, last: 3, from: `${today.slice(0, 7)}-01`, to: today, shape: 'bars' }));
  const [openId, setOpenId] = useState('');
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const opened = store.rows.find(row => row.id === openId);
  const definition = definitionOf(draft);
  const run = useMemo((): { result: ReportResult | null; error: string } => {
    try { return { result: runReport(data, definitionOf(draft), today, { splits, excluded }), error: '' }; }
    catch (error) { return { result: null, error: error instanceof Error ? error.message : 'Laporan belum dapat dihitung.' }; }
  }, [data, draft, today, splits, excluded]);
  const locked = pending || !!store.error;

  const set = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); setMessage(null); };
  function open(id: string) {
    setOpenId(id);
    setMessage(null);
    const report = store.rows.find(row => row.id === id);
    if (report) { setDraft(draftOf(report, today)); setName(report.name); } else setName('');
  }
  async function persist(next: () => SavedReport[], done: string, after?: () => void) {
    if (locked) return;
    let rows: SavedReport[];
    try { rows = next(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(rows);
      after?.();
      setMessage({ text: done, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Laporan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const id = opened?.id ?? cleanId();
    void persist(() => putCustomReport(store.rows, { id, name, ...definition }),
      opened ? 'Perubahan laporan tersimpan.' : 'Laporan tersimpan di browser ini dan ikut file “Cadangkan semuanya”.', () => setOpenId(id));
  }
  const changed = opened && (!sameDefinition(definitionOf(draftOf(opened, today)), definition) || name.trim() !== opened.name);

  return <section className="panel custom-reports-card" aria-labelledby="custom-reports-title" data-testid="custom-reports">
    <h2 className="stat-label" id="custom-reports-title">Laporan buatan sendiri</h2>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {store.rows.length > 0 && <label className="field custom-report-open"><span className="field-label">Laporan tersimpan</span>
      <select className="field-input" aria-label="Laporan tersimpan" value={openId} disabled={pending} onChange={event => open(event.target.value)}>
        <option value="">Laporan baru</option>
        {store.rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>}
    <form className="custom-report-form" onSubmit={submit} noValidate data-testid="custom-report-form">
      <div className="custom-report-fields">
        <label className="field"><span className="field-label">Yang dihitung</span>
          <select className="field-input" aria-label="Yang dihitung" value={draft.measure} disabled={pending} onChange={event => set({ measure: event.target.value as ReportMeasure })}>
            {MEASURES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        <label className="field"><span className="field-label">Dikelompokkan per</span>
          <select className="field-input" aria-label="Dikelompokkan per" value={draft.group} disabled={pending} onChange={event => set({ group: event.target.value as ReportGroup })}>
            {GROUPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        <label className="field"><span className="field-label">Rentang</span>
          <select className="field-input" aria-label="Rentang laporan" value={String(draft.last)} disabled={pending}
            onChange={event => set({ last: event.target.value === 'dates' ? 'dates' : Number(event.target.value) })}>
            {REPORT_LAST_MONTHS.map(months => <option key={months} value={months}>{LAST_LABEL[months]}</option>)}
            <option value="dates">Pilih tanggal</option>
          </select></label>
        {draft.last === 'dates' && <>
          <label className="field"><span className="field-label">Dari</span>
            <input className="field-input" type="date" aria-label="Laporan dari tanggal" value={draft.from} disabled={pending} onChange={event => set({ from: event.target.value })} /></label>
          <label className="field"><span className="field-label">Sampai</span>
            <input className="field-input" type="date" aria-label="Laporan sampai tanggal" value={draft.to} disabled={pending} onChange={event => set({ to: event.target.value })} /></label>
        </>}
        {currencies.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
          <select className="field-input" aria-label="Mata uang laporan" value={draft.currency} disabled={pending} onChange={event => set({ currency: event.target.value as Currency })}>
            {currencies.map(code => <option key={code} value={code}>{code}</option>)}
          </select></label>}
        <label className="field"><span className="field-label">Bentuk</span>
          <select className="field-input" aria-label="Bentuk laporan" value={draft.shape} disabled={pending} onChange={event => set({ shape: event.target.value as ReportShape })}>
            <option value="bars">Batang</option>
            <option value="table">Tabel</option>
          </select></label>
      </div>
      {run.error ? <p className="notice warning" role="alert" data-testid="custom-report-error">{run.error}</p>
        : run.result && <ReportView result={run.result} definition={definition} hidden={hidden} />}
      {!store.error && <div className="custom-report-save">
        <label className="field"><span className="field-label">Nama laporan</span>
          <input className="field-input" aria-label="Nama laporan" maxLength={60} autoComplete="off" placeholder="Contoh: Makan per bulan" value={name} disabled={pending}
            onChange={event => { setName(event.target.value); setMessage(null); }} /></label>
        <div className="fi-investment-actions">
          <button type="submit" className="button secondary small" disabled={locked || !!run.error || (!!opened && !changed)}>{opened ? 'Simpan perubahan' : 'Simpan laporan'}</button>
          {opened && <button type="button" className="button ghost small" disabled={locked}
            onClick={() => void persist(() => removeCustomReport(store.rows, opened.id), `Laporan “${opened.name}” dihapus. Transaksinya tetap ada.`, () => { setOpenId(''); setName(''); })}>Hapus laporan</button>}
        </div>
      </div>}
    </form>
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="custom-report-message">{message.text}</p>}
  </section>;
}

function ReportView({ result, definition, hidden }: { result: ReportResult; definition: ReportDefinition; hidden: boolean }) {
  const { currency, group, measure, shape } = definition;
  const labelOf = (row: ReportResult['rows'][number], index: number) => group === 'month' ? monthLabel(row.key)
    : hidden && group === 'wallet' ? `Dompet ${index + 1}` : row.label;
  const peak = Math.max(1, ...result.rows.map(row => Math.abs(row.value)));
  const range = `${formatDate(result.from)} sampai ${formatDate(result.to)}`;
  if (!result.transactions) return <p className="stat-foot" data-testid="custom-report-empty">{`Belum ada transaksi ${currency} yang cocok dari ${range}.`}</p>;
  return <div className="custom-report-result" data-testid="custom-report-result">
    <p className="stat-foot" data-testid="custom-report-total" data-amount={hidden ? undefined : result.total}>
      {`${MEASURE_TOTAL[measure]} ${range}: `}<PrivateAmount value={result.total} currency={currency} />{`, dari ${result.transactions} transaksi.`}
      {group === 'tag' && ' Transaksi dengan dua tag masuk ke dua baris, tetapi dihitung sekali di total.'}
    </p>
    {shape === 'bars'
      ? <ul className="custom-report-bars" data-testid="custom-report-rows">{result.rows.map((row, index) =>
        <li key={row.key} data-testid="custom-report-row" data-key={row.key} data-amount={hidden ? undefined : row.value}>
          <span className="custom-report-label">{labelOf(row, index)}</span>
          <span className="custom-report-amount"><PrivateAmount value={row.value} currency={currency} /></span>
          {!hidden && <span className={`spending-pattern-bar${row.value < 0 ? ' negative' : ''}`} aria-hidden="true"><span style={{ width: `${Math.round(Math.abs(row.value) / peak * 100)}%` }} /></span>}
        </li>)}</ul>
      : <div className="table-wrap"><table className="cashflow-table custom-report-table" data-testid="custom-report-rows">
        <thead><tr><th scope="col">{GROUPS.find(([value]) => value === group)![1]}</th>
          {measure === 'net' ? <><th scope="col">Pemasukan</th><th scope="col">Pengeluaran</th><th scope="col">Selisih</th></> : <th scope="col">Jumlah</th>}</tr></thead>
        <tbody>{result.rows.map((row, index) => <tr key={row.key} data-testid="custom-report-row" data-key={row.key} data-amount={hidden ? undefined : row.value}>
          <th scope="row">{labelOf(row, index)}</th>
          {measure === 'net' && <><td><PrivateAmount value={row.income} currency={currency} /></td><td><PrivateAmount value={row.expense} currency={currency} /></td></>}
          <td><PrivateAmount value={row.value} currency={currency} /></td>
        </tr>)}</tbody>
      </table></div>}
  </div>;
}
