import { useState, type FormEvent } from 'react';
import { formatDate, type Currency } from '../lib/finance';
import { formatMoneyInput } from '../lib/moneyFormatting';
import type { SourceDocument } from '../lib/sourceModel';
import { setWeeklyBudget, weekStatus, weeklyBudgetInput, type WeekStatus } from '../lib/weeklyBudget';
import { useWeeklyBudget } from '../hooks/useWeeklyBudget';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { useWeekStart } from '../hooks/useWeekStart';
import { firstWeekday, weekdayNames, type FirstWeekday } from '../lib/weekStart';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import PlanHero, { PlanBar } from './PlanHero';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string }

/** MW-213a "Anggaran mingguan": one spending limit per week, Monday to Sunday unless MW-344b picks another first day, apart from the monthly budgets. */
export default function WeeklyBudgetCard({ demo, ...props }: Props) {
  return <section className="panel weekly-budget-card" aria-labelledby="weekly-budget-title" data-testid="weekly-budget">
    <h2 className="stat-label" id="weekly-budget-title">Anggaran mingguan</h2>
    {demo
      ? <p className="stat-foot">Anggaran mingguan bisa diatur setelah kamu memakai data sendiri.</p>
      : <WeeklyBody {...props} />}
  </section>;
}

/** MW-307: the line under the figures, worded for an exact hit and for Sunday too. */
function dayText(status: WeekStatus, currency: Currency) {
  if (status.left < 0) return 'Minggu ini sudah lewat batas. Minggu depan mulai dari nol lagi.';
  if (status.left === 0) return 'Batas minggu ini sudah terpakai semua. Minggu depan mulai dari nol lagi.';
  if (status.daysLeft === 1) return <>Hari ini hari terakhir minggu ini, jadi sisanya untuk hari ini: <PrivateAmount value={status.left} currency={currency} />.</>;
  return <>Sekitar <PrivateAmount value={status.perDay} currency={currency} /> per hari untuk {status.daysLeft} hari lagi, termasuk hari ini.</>;
}

function WeeklyBody({ data, currency, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useWeeklyBudget();
  const excluded = useReportExclusions().exclusions ?? undefined;
  const [form, setForm] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const limit = store.budgets[currency];
  const week = useWeekStart();
  const first = firstWeekday(week.setting);
  const names = weekdayNames(first);
  const [weekPending, setWeekPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    let next;
    try { next = setWeeklyBudget(store.budgets, currency, weeklyBudgetInput(form ?? '', currency)); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: next[currency] ? 'Anggaran mingguan tersimpan.' : `Anggaran mingguan ${currency} dihapus.`, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Anggaran mingguan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  async function changeFirst(next: FirstWeekday) {
    if (weekPending || next === first) return;
    setWeekPending(true);
    try {
      await week.save({ first: next });
      const shownNames = weekdayNames(next);
      setMessage({ text: `Minggu sekarang dihitung ${shownNames[0]} sampai ${shownNames[6]}, juga di “Rekap mingguan”.`, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Hari awal minggu belum tersimpan.', ok: false });
    } finally { setWeekPending(false); }
  }

  let status: WeekStatus | null = null, problem = '';
  if (limit) {
    try { status = weekStatus(data, currency, today, limit, excluded, first); }
    catch (error) { problem = error instanceof Error ? error.message : 'Minggu ini belum dapat dihitung.'; }
  }
  const shown = (value: number) => hidden ? undefined : value;
  const used = status ? Math.min(100, Math.round(status.spent / status.limit * 100)) : 0;

  // MW-397b: on a page of its own the figure leads.
  const own = useOwnPage();
  return <div className="weekly-budget-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!limit && form === null && <PartStart><p className="stat-foot">Kalau batas sebulan terasa terlalu jauh, pasang batas belanja per minggu. Minggunya {names[0]} sampai {names[6]}, dari rekening dan e-wallet {currency}.</p></PartStart>}
    {status && <>
      {own ? <PlanHero label={`${status.left < 0 ? 'Lewat' : 'Sisa'} sampai ${formatDate(status.end)}`} testId="weekly-budget-left" amount={Math.abs(status.left)} value={<PrivateAmount value={Math.abs(status.left)} currency={currency} />}
        note={<>Terpakai <PrivateAmount value={status.spent} currency={currency} /> dari batas <PrivateAmount value={status.limit} currency={currency} /></>}>
        <PlanBar spent={status.spent} limit={status.limit} label="Pemakaian anggaran minggu ini" />
      </PlanHero> : <>
      <p className="pay-period-range" data-testid="weekly-budget-range">{formatDate(status.start)} sampai {formatDate(status.end)}</p>
      <div className="weekly-budget-bar" role="progressbar" aria-label="Pemakaian anggaran minggu ini" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}
        data-over={status.left < 0}><span className="weekly-budget-fill" style={{ width: `${used}%` }} /></div>
      <dl className="forecast-steps">
        <div><dt>Terpakai minggu ini</dt><dd data-testid="weekly-budget-spent" data-amount={shown(status.spent)}><PrivateAmount value={status.spent} currency={currency} /></dd></div>
        <div><dt>Batas per minggu</dt><dd data-testid="weekly-budget-limit" data-amount={shown(status.limit)}><PrivateAmount value={status.limit} currency={currency} /></dd></div>
        <div><dt>{status.left < 0 ? 'Lewat dari batas' : 'Sisa minggu ini'}</dt><dd data-testid="weekly-budget-left" data-over={status.left < 0} data-amount={shown(Math.abs(status.left))}><PrivateAmount value={Math.abs(status.left)} currency={currency} /></dd></div>
      </dl>
      </>}
      <p className="stat-foot" data-testid="weekly-budget-day">{dayText(status, currency)}</p>
    </>}
    {problem && <p className="notice warning" role="status">{problem}</p>}
    {form !== null ? <form className="fi-investment-form goal-form" onSubmit={event => void submit(event)} noValidate data-testid="weekly-budget-form">
      <label className="field"><span className="field-label">Batas per minggu · {currency}</span>
        <input className="field-input" aria-label="Batas per minggu" inputMode="decimal" autoComplete="off" placeholder="Contoh: 500.000" value={form} disabled={pending}
          onChange={event => { setForm(event.target.value); setMessage(null); }} /></label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Kosongkan lalu simpan untuk menghapus batasnya. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan batas mingguan</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form> : !store.error && <button type="button" className="button secondary small" disabled={pending}
      onClick={() => { setForm(limit ? formatMoneyInput(limit, currency) : ''); setMessage(null); }}>{limit ? 'Ubah batas mingguan' : 'Atur batas mingguan'}</button>}
    {week.error ? <p className="notice warning" role="alert">{week.error}</p> : <label className="field weekly-start-field"><span className="field-label">Minggu mulai hari</span>
      <select className="field-input" aria-label="Minggu mulai hari" value={first} disabled={weekPending || pending} data-testid="week-start"
        onChange={event => void changeFirst(event.target.value as FirstWeekday)}>
        <option value="senin">Senin</option>
        <option value="sabtu">Sabtu</option>
        <option value="minggu">Minggu</option>
      </select>
      <span className="field-help">Dipakai juga oleh “Rekap mingguan”. Ikut file “Cadangkan semuanya”.</span></label>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="weekly-budget-message">{message.text}</p>}
  </div>;
}
