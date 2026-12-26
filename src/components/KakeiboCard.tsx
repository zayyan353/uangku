import { useMemo, useState, type FormEvent } from 'react';
import { parseMoney, type Currency } from '../lib/finance';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { formatMoneyInput } from '../lib/moneyFormatting';
import { monthLabel } from '../lib/historyView';
import {
  KAKEIBO_GROUP_LABELS, KAKEIBO_GROUPS, kakeiboMonth, kakeiboReport, previousMonthOf, withMonth, type KakeiboGroup,
} from '../lib/kakeibo';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useKakeibo } from '../hooks/useKakeibo';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; month: string; postings?: PostingContext }

const UNGROUPED = 'Belum dikelompokkan';

/**
 * MW-205a “Refleksi bulanan”: four questions for the month on screen, after the Kakeibo household ledger. Money
 * in and money out come from the ledger; the saving target, the category groups and the written answer are
 * saved under their own key. Last month's answer is shown at the top as a reminder.
 */
export default function KakeiboCard({ demo, ...props }: Props) {
  return <section className="panel kakeibo" aria-labelledby="kakeibo-title" data-testid="kakeibo">
    <h2 className="stat-label" id="kakeibo-title">Refleksi bulanan · {props.currency}</h2>
    {demo
      ? <p className="stat-foot">Refleksi bulanan bisa diisi setelah kamu memakai data sendiri.</p>
      : <KakeiboBody {...props} />}
  </section>;
}

interface Draft { goal: string; improve: string; groups: Record<string, KakeiboGroup | null> }

function KakeiboBody({ data, currency, month, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useKakeibo();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const setting = store.setting;
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const excluded = useReportExclusions().exclusions ?? undefined;
  const model = useMemo(() => {
    try { return { report: kakeiboReport(data, currency, month, setting, postings, splits, excluded) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Refleksi bulanan belum dapat dihitung.' }; }
  }, [data, currency, month, setting, postings, splits, excluded]);
  const answer = kakeiboMonth(setting, month, currency);
  const last = kakeiboMonth(setting, previousMonthOf(month), currency);
  const label = monthLabel(month);
  if (!model.report) return <p className="notice warning" role="alert">{model.error}</p>;
  const report = model.report;

  function open() {
    setMessage(null);
    setDraft({
      goal: answer?.saveGoal ? formatMoneyInput(answer.saveGoal, currency) : '',
      improve: answer?.improve ?? '',
      groups: Object.fromEntries(report.categories.map(item => [item.category, item.group])),
    });
  }

  async function save(event: FormEvent, clear = false) {
    event.preventDefault();
    if (pending || !draft) return;
    let goal: number | null = null;
    if (!clear && draft.goal.trim()) {
      goal = parseMoney(draft.goal, currency);
      if (goal === null || goal <= 0) { setMessage({ text: 'Target menabung harus angka lebih dari nol.', ok: false }); return; }
    }
    let next;
    try { next = withMonth(setting, { month, currency, saveGoal: goal, improve: clear ? '' : draft.improve }, clear ? {} : draft.groups); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: clear ? `Refleksi ${label} dihapus.` : `Refleksi ${label} disimpan.`, ok: true });
      setDraft(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Refleksi bulanan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  const goal = answer?.saveGoal ?? null;
  return <div className="kakeibo-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {last?.improve && <p className="kakeibo-last" data-testid="kakeibo-last">
      {hidden ? 'Jawabanmu bulan lalu disembunyikan.' : <>Bulan lalu kamu menulis: “{last.improve}”</>}
    </p>}
    <ol className="kakeibo-questions">
      <li data-testid="kakeibo-income" data-amount={hidden ? undefined : report.income}>
        <h3 className="forecast-heading">Berapa uang masuk?</h3>
        <strong><PrivateAmount value={report.income} currency={currency} /></strong>
      </li>
      <li data-testid="kakeibo-save" data-goal={hidden || goal === null ? undefined : goal} data-left={hidden ? undefined : report.left}>
        <h3 className="forecast-heading">Berapa yang mau ditabung?</h3>
        {goal === null
          ? <p className="stat-foot">Belum ada target. {report.left < 0
            ? <>Uang keluar {label} lebih besar <PrivateAmount value={-report.left} currency={currency} /> dari uang masuk.</>
            : <>Uang masuk dikurangi keluar {label}: <PrivateAmount value={report.left} currency={currency} />.</>}</p>
          : <><strong><PrivateAmount value={goal} currency={currency} /></strong>
            <p className="stat-foot">{report.left >= goal
              ? <>Tercapai: sisa {label} <PrivateAmount value={report.left} currency={currency} />.</>
              : report.left < 0
                ? <>Uang keluar {label} lebih besar <PrivateAmount value={-report.left} currency={currency} /> dari uang masuk, jadi belum ada yang ditabung.</>
                : <>Sisa {label} <PrivateAmount value={report.left} currency={currency} />, kurang <PrivateAmount value={goal - report.left} currency={currency} /> dari target.</>}</p></>}
      </li>
      <li data-testid="kakeibo-expense" data-amount={hidden ? undefined : report.expense}>
        <h3 className="forecast-heading">Berapa yang keluar?</h3>
        <strong><PrivateAmount value={report.expense} currency={currency} /></strong>
        {report.expense > 0 && <ul className="kakeibo-groups">
          {report.groups.map(item => <li key={item.group ?? 'none'} data-testid="kakeibo-group" data-group={item.group ?? 'none'} data-amount={hidden ? undefined : item.amount}>
            <span>{item.group ? KAKEIBO_GROUP_LABELS[item.group] : UNGROUPED}</span>
            <span><PrivateAmount value={item.amount} currency={currency} /></span>
          </li>)}
        </ul>}
      </li>
      <li data-testid="kakeibo-improve">
        <h3 className="forecast-heading">Apa yang mau diperbaiki?</h3>
        <p className="kakeibo-answer">{answer?.improve ? (hidden ? 'Jawabanmu disembunyikan.' : answer.improve) : 'Belum dijawab.'}</p>
      </li>
    </ol>
    {!draft && <button type="button" className="button secondary small" disabled={Boolean(store.error)} onClick={open}>
      {answer ? `Ubah refleksi ${label}` : `Isi refleksi ${label}`}
    </button>}
    {draft && <form className="fi-investment-form kakeibo-form" data-testid="kakeibo-form" noValidate onSubmit={event => save(event)}>
      <h3 className="forecast-heading">Refleksi {label}</h3>
      <label className="field"><span className="field-label">Target menabung {label} ({currency})</span>
        <input className="field-input" aria-label={`Target menabung ${label} (${currency})`} inputMode="decimal" autoComplete="off" maxLength={24}
          placeholder="Kosongkan bila tidak ada" value={draft.goal} disabled={pending} onChange={event => setDraft({ ...draft, goal: event.target.value })} /></label>
      {report.categories.length > 0 && <fieldset className="kakeibo-grouping">
        <legend className="field-label">Kelompok tiap kategori</legend>
        {report.categories.map(item => <label key={item.category} className="field kakeibo-grouping-row"><span className="field-label">{item.category}</span>
          <select className="field-input" aria-label={`Kelompok ${item.category}`} value={draft.groups[item.category] ?? ''} disabled={pending}
            onChange={event => setDraft({ ...draft, groups: { ...draft.groups, [item.category]: (event.target.value || null) as KakeiboGroup | null } })}>
            <option value="">{UNGROUPED}</option>
            {KAKEIBO_GROUPS.map(group => <option key={group} value={group}>{KAKEIBO_GROUP_LABELS[group]}</option>)}
          </select></label>)}
      </fieldset>}
      <label className="field"><span className="field-label">Apa yang mau kamu perbaiki bulan depan?</span>
        <textarea className="field-input" aria-label="Apa yang mau kamu perbaiki bulan depan?" rows={3} maxLength={500} value={draft.improve} disabled={pending}
          onChange={event => setDraft({ ...draft, improve: event.target.value })} /></label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Kelompok berlaku untuk semua bulan. Tersimpan di browser ini, terpisah dari catatan transaksi, dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan refleksi</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setDraft(null); setMessage(null); }}>Batal</button>
        {answer && <button type="button" className="button ghost small" disabled={pending} onClick={event => save(event, true)}>Hapus refleksi {label}</button>}
      </div>
    </form>}
    {message && <p className={message.ok ? 'stat-foot' : 'notice warning'} role={message.ok ? 'status' : 'alert'} data-testid="kakeibo-message">{message.text}</p>}
  </div>;
}
