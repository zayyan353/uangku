import { useState, type FormEvent } from 'react';
import { buildCashflowReport, type CashflowReport } from '../lib/cashflowReport';
import { categoryBudgetRows } from '../lib/budgets';
import { formatDate, type Currency } from '../lib/finance';
import { daysUntil, payPeriodInput, payPeriodOf, type PayPeriodRange } from '../lib/payPeriod';
import type { SourceDocument } from '../lib/sourceModel';
import { usePayPeriod } from '../hooks/usePayPeriod';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import PlanHero from './PlanHero';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props {
  demo: boolean;
  data: SourceDocument;
  currency: Currency;
  today: string;
  /** Monthly category limits of `currency`, read here for the pay period. */
  budgets?: Readonly<Record<string, number>>;
  /** Monthly limit of all spending in `currency`. */
  totalLimit?: number;
}

/**
 * MW-189a "Periode gajian": the budget month counted from payday to the day before the next payday. Shows the
 * current pay period, the confirmed spending in it and the monthly limits measured over it. Read-only towards
 * the ledger.
 */
export default function PayPeriodCard({ demo, ...props }: Props) {
  return <section className="panel pay-period-card" aria-labelledby="pay-period-title" data-testid="pay-period">
    <h2 className="stat-label" id="pay-period-title">Periode gajian</h2>
    {demo
      ? <p className="stat-foot">Periode gajian bisa diatur setelah kamu memakai data sendiri.</p>
      : <PayPeriodBody {...props} />}
  </section>;
}

function PayPeriodBody({ data, currency, today, budgets, totalLimit }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = usePayPeriod();
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const [form, setForm] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const setting = store.setting;

  async function submit(event: FormEvent, text = form ?? '') {
    event.preventDefault();
    if (pending) return;
    let next;
    try { next = payPeriodInput(text); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: next ? `Periode gajian mulai tiap tanggal ${next.startDay}.` : 'Periode gajian kembali ke tanggal 1.', ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Periode gajian belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  let range: PayPeriodRange | null = null, report: CashflowReport | null = null, problem = '';
  if (setting) {
    try {
      range = payPeriodOf(today, setting.startDay);
      report = buildCashflowReport(data, { currency, month: range.month, today, period: 'month', startDay: setting.startDay, splits });
    } catch (error) { problem = error instanceof Error ? error.message : 'Periode ini belum dapat dihitung.'; }
  }
  const shown = (value: number) => hidden ? undefined : value;
  const rows = report ? categoryBudgetRows(report.categoryTotals, budgets, 0).rows.filter(row => row.limit !== undefined) : [];
  const spent = report?.categoryExpenseTotal ?? 0;

  // MW-397b: on a page of its own the figure leads.
  const own = useOwnPage();
  return <div className="pay-period-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!setting && form === null && <PartStart><p className="stat-foot">Kalau gajian tidak tanggal 1, isi tanggal gajianmu. Pengeluaran dan anggaran bulanan lalu dihitung dari hari gajian sampai sehari sebelum gajian berikutnya.</p></PartStart>}
    {setting && range && <>
      {own ? <PlanHero label="Gajian lagi" testId="pay-period-days" amount={daysUntil(today, range.next)} value={`${daysUntil(today, range.next)} hari`}
        note={`Periode ini ${formatDate(range.start)} sampai ${formatDate(range.end)}`} /> : <>
      <p className="pay-period-range" data-testid="pay-period-range">{formatDate(range.start)} sampai {formatDate(range.end)}</p>
      <p className="stat-foot" data-testid="pay-period-next">Gajian berikutnya {formatDate(range.next)}, {daysUntil(today, range.next)} hari lagi · tiap tanggal {setting.startDay}</p>
      </>}
    </>}
    {problem && <p className="notice warning" role="status">{problem}</p>}
    {report && <dl className="forecast-steps">
      <div><dt>{own ? 'Pengeluaran periode ini' : `Pengeluaran terkonfirmasi periode ini · ${currency}`}</dt><dd data-testid="pay-period-spent" data-amount={shown(spent)}><PrivateAmount value={spent} currency={currency} /></dd></div>
      {totalLimit !== undefined && <div><dt>{spent > totalLimit ? 'Lewat dari batas seluruh pengeluaran' : 'Sisa batas seluruh pengeluaran'}</dt>
        <dd data-testid="pay-period-total-left" data-amount={shown(Math.abs(totalLimit - spent))}><PrivateAmount value={Math.abs(totalLimit - spent)} currency={currency} /></dd></div>}
      {rows.map(row => <div key={row.name} data-testid="pay-period-budget" data-over={row.over}>
        <dt>{row.name}: {row.over ? 'lewat' : 'sisa'}</dt>
        <dd data-amount={shown(Math.abs(row.remaining ?? 0))}><PrivateAmount value={Math.abs(row.remaining ?? 0)} currency={currency} /></dd>
      </div>)}
    </dl>}
    {form !== null ? <form className="fi-investment-form goal-form" onSubmit={event => void submit(event)} noValidate data-testid="pay-period-form">
      <label className="field"><span className="field-label">Tanggal gajian</span>
        <input className="field-input" aria-label="Tanggal gajian" inputMode="numeric" autoComplete="off" maxLength={2} placeholder="Contoh: 25" value={form} disabled={pending}
          onChange={event => { setForm(event.target.value); setMessage(null); }} /></label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Isi angka tanggalnya saja (1 sampai 31); bulan yang lebih pendek memakai tanggal terakhirnya. Isi 1 untuk kembali ke bulan biasa. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan tanggal gajian</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form> : !store.error && <button type="button" className="button secondary small" disabled={pending}
      onClick={() => { setForm(setting ? String(setting.startDay) : ''); setMessage(null); }}>{setting ? 'Ubah tanggal gajian' : 'Atur tanggal gajian'}</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="pay-period-message">{message.text}</p>}
  </div>;
}
