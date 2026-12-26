import { useMemo, useState, type FormEvent } from 'react';
import { currentCurrencyBalances, formatDate, makeId, parseMoney, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import {
  addToGoal, applySavingsGoalInput, goalPlan, markedTotals, planSchedule, removeSavingsGoal, repeatGoalNextYear, savingsGoalInput,
  type GoalState, type SavingsGoal, type SavingsGoalInput,
} from '../lib/savingsGoals';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useSavingsGoals } from '../hooks/useSavingsGoals';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import PlanHero, { PlanBar } from './PlanHero';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; currencies: readonly Currency[]; today: string; postings?: PostingContext }

/**
 * MW-182a "Target tabungan": goals with a date, typed by hand and kept apart from the ledger. The money is only
 * marked inside the existing balances; nothing here moves money or records a transaction.
 */
export default function SavingsGoalsCard({ demo, ...props }: Props) {
  return <section className="panel goals-card" aria-labelledby="goals-title" data-testid="savings-goals">
    <h2 className="stat-label" id="goals-title">Target tabungan</h2>
    {demo
      ? <p className="stat-foot">Target tabungan dengan tanggal bisa dibuat setelah kamu memakai data sendiri.</p>
      : <GoalList {...props} />}
  </section>;
}

const STATE_TEXT: Record<GoalState, { text: string; badge: string }> = {
  done: { text: 'Tercapai', badge: 'neutral' },
  ahead: { text: 'Lebih cepat', badge: 'neutral' },
  onTrack: { text: 'Sesuai jadwal', badge: 'neutral' },
  behind: { text: 'Telat', badge: 'unreviewed' },
  overdue: { text: 'Lewat tanggal', badge: 'unreviewed' },
};

type Form = { id: string; input: SavingsGoalInput; isNew: boolean };

function GoalList({ data, currency, currencies, today, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useSavingsGoals();
  const [form, setForm] = useState<Form | null>(null);
  const [adding, setAdding] = useState<{ id: string; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const totals = useMemo(() => markedTotals(store.goals), [store.goals]);
  // MW-397b: on a page of its own the total leads.
  const own = useOwnPage();
  const balances = useMemo(() => { try { return currentCurrencyBalances(data.state, today, postings); } catch { return null; } }, [data.state, today, postings]);
  const choices = useMemo(() => {
    const list = [...currencies];
    for (const goal of store.goals) if (!list.includes(goal.currency)) list.push(goal.currency);
    return list;
  }, [currencies, store.goals]);
  const label = (goal: SavingsGoal, index: number) => hidden ? `Target ${index + 1}` : goal.name;

  async function persist(next: SavingsGoal[], done: string) {
    if (pending) return false;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      return true;
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Target tabungan belum tersimpan.', ok: false });
      return false;
    } finally { setPending(false); }
  }
  function apply(change: () => SavingsGoal[], done: string, after?: () => void) {
    let next: SavingsGoal[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done).then(ok => { if (ok) after?.(); });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applySavingsGoalInput(store.goals, form.id, form.input, today), form.isNew ? 'Target tersimpan di browser ini.' : 'Perubahan target tersimpan.', () => setForm(null));
  }
  function deposit(event: FormEvent, goal: SavingsGoal, name: string) {
    event.preventDefault();
    if (!adding) return;
    const amount = adding.text.trim() ? parseMoney(adding.text, goal.currency) : null;
    apply(() => addToGoal(store.goals, goal.id, amount), `Setoran untuk ${name} ditandai. Uangnya tetap di dompetmu dan tidak ada transaksi yang dibuat.`, () => setAdding(null));
  }
  function repeat(goal: SavingsGoal, name: string) {
    let next: SavingsGoal[];
    try { next = repeatGoalNextYear(store.goals, goal.id, today); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Target belum dapat diulang.', ok: false }); return; }
    const due = next.find(item => item.id === goal.id)?.dueOn ?? goal.dueOn;
    setAdding(null); setForm(null);
    void persist(next, `${name} diulang untuk ${formatDate(due)}: jumlahnya sama, setorannya mulai dari 0 lagi. Uangnya tetap di dompetmu.`);
  }
  function edit(goal?: SavingsGoal) {
    setForm(goal ? { id: goal.id, input: savingsGoalInput(goal, goal.currency), isNew: false } : { id: makeId().replace(/[^A-Za-z0-9_-]/g, ''), input: savingsGoalInput(undefined, currency), isNew: true });
    setAdding(null);
    setMessage(null);
  }
  const set = (patch: Partial<SavingsGoalInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };

  return <div className="goals-body" data-testid="savings-goals-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!store.goals.length && !form && !store.error && <PartStart><p className="stat-foot">Buat target, misalnya tiket pulang atau biaya tahunan, untuk melihat berapa yang perlu disisihkan tiap bulan dan apakah masih sesuai jadwal.</p></PartStart>}
    {totals.filter(row => row.marked > 0).map(row => {
      const balance = balances?.get(row.currency) ?? undefined;
      const over = balance !== undefined && row.marked > balance;
      if (own) {
        const mine = store.goals.filter(goal => goal.currency === row.currency), wanted = mine.reduce((sum, goal) => sum + goal.target, 0);
        return <div key={row.currency} data-testid="goals-marked" data-currency={row.currency} data-over={over}>
          <PlanHero label="Terkumpul" testId="goals-total" amount={row.marked} value={<PrivateAmount value={row.marked} currency={row.currency} />}
            note={<>dari target <PrivateAmount value={wanted} currency={row.currency} /></>}><PlanBar spent={row.marked} limit={wanted} label="Semua target tabungan" /></PlanHero>
          {over && <p className="notice warning" role="status" data-testid="goals-over">Yang ditandai untuk target lebih besar dari saldo {row.currency} sekarang.</p>}
        </div>;
      }
      return <dl className="forecast-steps" key={row.currency} data-testid="goals-marked" data-currency={row.currency} data-over={over}>
        <div><dt>Ditandai untuk target · {row.currency}</dt><dd data-amount={hidden ? undefined : row.marked}><PrivateAmount value={row.marked} currency={row.currency} /></dd></div>
        {balance !== undefined && <div><dt>Saldo rekening dan e-wallet</dt><dd data-amount={hidden ? undefined : balance}><PrivateAmount value={balance} currency={row.currency} /></dd></div>}
        {over && <p className="notice warning" role="status" data-testid="goals-over">Yang ditandai untuk target lebih besar dari saldo {row.currency} sekarang.</p>}
      </dl>;
    })}
    {store.goals.length > 0 && <ul className="routine-list goal-list">{store.goals.map((goal, index) => {
      const plan = goalPlan(goal, today);
      const name = label(goal, index);
      const state = STATE_TEXT[plan.state];
      return <li key={goal.id} data-testid="goal-row" data-state={plan.state}>
        <span className="routine-name"><strong>{name}</strong>
          <span data-testid="goal-progress" data-amount={hidden ? undefined : goal.saved}><PrivateAmount value={goal.saved} currency={goal.currency} /> dari <PrivateAmount value={goal.target} currency={goal.currency} /> · target {formatDate(goal.dueOn)}</span>
          <meter className="storage-meter goal-meter" aria-label={`Kemajuan ${name}`} min={0} max={goal.target} value={goal.saved} />
          {plan.state === 'done' ? <span>Sudah terkumpul semuanya.</span>
            : <span data-testid="goal-per-month" data-amount={hidden ? undefined : plan.perMonth}>{plan.state === 'overdue'
              ? <>Kurang <PrivateAmount value={plan.remaining} currency={goal.currency} />, tanggalnya sudah lewat.</>
              : <>Sisihkan <PrivateAmount value={plan.perMonth} currency={goal.currency} />/bulan{plan.monthsLeft > 1 ? ` selama ${plan.monthsLeft} bulan` : ' bulan ini'}.</>}</span>}
        </span>
        <span className={`badge ${state.badge}`} data-testid="goal-state">{state.text}</span>
        <span className="debt-actions">
          {plan.state !== 'done' && <button type="button" className="button secondary small" disabled={pending || !!store.error} aria-label={`Tambah setoran ${name}`}
            onClick={() => { setAdding({ id: goal.id, text: '' }); setForm(null); setMessage(null); }}>Tambah setoran</button>}
          {today > goal.dueOn && <button type="button" className="button secondary small" disabled={pending || !!store.error} aria-label={`Ulangi ${name} tahun depan`}
            onClick={() => repeat(goal, name)}>Ulangi tahun depan</button>}
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah target ${name}`} onClick={() => edit(goal)}>Ubah</button>
        </span>
        {adding?.id === goal.id && <form className="fi-investment-form goal-deposit" onSubmit={event => deposit(event, goal, name)} noValidate data-testid="goal-deposit">
          <label className="field"><span className="field-label">Setoran ({goal.currency})</span>
            <input className="field-input" aria-label={`Setoran (${goal.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 500.000" value={adding.text} disabled={pending}
              onChange={event => { setAdding({ id: goal.id, text: event.target.value }); setMessage(null); }} />
            <MoneyEcho text={adding.text} currency={goal.currency} /></label>
          <div className="fi-investment-actions">
            <button type="submit" className="button primary small" disabled={pending}>Tandai setoran</button>
            <button type="button" className="button ghost small" disabled={pending} onClick={() => setAdding(null)}>Batal</button>
          </div>
        </form>}
        {!hidden && plan.state !== 'done' && <GoalChart goal={goal} name={name} today={today} />}
      </li>;
    })}</ul>}
    {form ? <GoalForm form={form} choices={choices} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.isNew ? undefined : () => apply(() => removeSavingsGoal(store.goals, form.id), 'Target dihapus dari daftar.', () => setForm(null))} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => edit()}>Tambah target</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="goals-message">{message.text}</p>}
  </div>;
}

function GoalForm({ form, choices, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; choices: readonly Currency[]; pending: boolean; onChange: (patch: Partial<SavingsGoalInput>) => void; onSubmit: (event: FormEvent) => void;
  onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="goal-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah target' : 'Ubah target'}</h3>
    <label className="field"><span className="field-label">Nama</span>
      <input className="field-input" aria-label="Nama target" autoComplete="off" maxLength={60} placeholder="Contoh: Tiket pulang" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang target" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Jumlah target ({input.currency})</span>
      <input className="field-input" aria-label={`Jumlah target (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 12.000.000" value={input.target} disabled={pending}
        onChange={event => onChange({ target: event.target.value })} />
      <MoneyEcho text={input.target} currency={input.currency} /></label>
    <label className="field"><span className="field-label">Sudah disisihkan ({input.currency})</span>
      <input className="field-input" aria-label={`Sudah disisihkan (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="0" value={input.saved} disabled={pending}
        onChange={event => onChange({ saved: event.target.value })} />
      <MoneyEcho text={input.saved} currency={input.currency} /></label>
    <label className="field"><span className="field-label">Dibutuhkan tanggal</span>
      <input className="field-input" type="date" aria-label="Tanggal target" value={input.dueOn} disabled={pending}
        onChange={event => onChange({ dueOn: event.target.value })} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Uangnya tidak dipindah: Uangku hanya menandai bagian dari saldo rekening dan e-wallet untuk target ini, dan tidak membuat transaksi. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan target</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus target</button>}
    </div>
  </form>;
}

const CHART_W = 320, CHART_H = 100;

/** The even plan as a dashed line from nothing to the target, and a dot for what is marked now. */
function GoalChart({ goal, name, today }: { goal: SavingsGoal; name: string; today: string }) {
  const points = planSchedule(goal);
  const last = points.length - 1;
  const x = (index: number) => index / last * CHART_W;
  const y = (amount: number) => CHART_H - amount / goal.target * CHART_H;
  const line = points.map((point, index) => `${x(index).toFixed(1)},${y(point.amount).toFixed(1)}`).join(' ');
  // The dot sits at the end of this month, clamped to the plan.
  const thisMonth = points.findIndex(point => point.month === today.slice(0, 7));
  const at = thisMonth < 0 ? (today.slice(0, 7) < points[0].month ? 0 : last) : Math.min(thisMonth + 1, last);
  return <figure className="fi-chart goal-chart" data-testid="goal-chart" data-months={last}>
    <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" role="img" aria-label={`Grafik ${name}: garis putus-putus jadwal dari nol sampai target pada ${formatDate(goal.dueOn)}, titik untuk yang sudah ditandai sekarang.`}>
      <polyline className="fi-chart-spending" fill="none" points={line} vectorEffect="non-scaling-stroke" />
      {/* A zero-length line with a round cap: stays a round dot although the drawing is stretched. */}
      <line className="goal-chart-dot" x1={x(at)} y1={y(goal.saved)} x2={x(at)} y2={y(goal.saved)} vectorEffect="non-scaling-stroke" />
    </svg>
    <figcaption className="fi-chart-axis"><span>{monthLabel(goal.startMonth)}</span><span>Target · {monthLabel(goal.dueOn.slice(0, 7))}</span></figcaption>
  </figure>;
}
