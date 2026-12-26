import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, makeId, type Currency } from '../lib/finance';
import { newSaveRule, markRule, removeSaveRule, ruleProgress, type RuleProgress, type SaveRule, type SaveRuleInput } from '../lib/saveRules';
import { addToGoal, type SavingsGoal } from '../lib/savingsGoals';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useSaveRules } from '../hooks/useSaveRules';
import { useSavingsGoals } from '../hooks/useSavingsGoals';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';
import { exampleAmount, fixedAmountText } from '../lib/exampleAmount';

interface Props { demo: boolean; data: SourceDocument; today: string; postings?: PostingContext }

/**
 * MW-206a "Aturan nabung kecil": small rules that count money to set aside for a savings goal, like "every coffee,
 * put 10.000 aside" or "a week under the usual on Makan, set the difference aside". Marking only moves the goal's
 * marked amount; nothing here moves money or records a transaction.
 */
export default function SaveRulesCard({ demo, ...props }: Props) {
  return <section className="panel save-rules" aria-labelledby="save-rules-title" data-testid="save-rules">
    <h2 className="stat-label" id="save-rules-title">Aturan nabung kecil</h2>
    {demo
      ? <p className="stat-foot">Aturan nabung kecil bisa dibuat setelah kamu memakai data sendiri.</p>
      : <RuleList {...props} />}
  </section>;
}

const EMPTY: SaveRuleInput = { kind: 'habit', goalId: '', match: 'category', value: '', amount: '' };

function describe(rule: SaveRule, currency: Currency, hidden: boolean) {
  if (rule.kind === 'under') return <>Kalau belanja <strong>{rule.value}</strong> seminggu lebih kecil dari biasanya, selisihnya ditabung.</>;
  const what = rule.match === 'category' ? <>kategori <strong>{rule.value}</strong></> : <>di <strong>{rule.value}</strong></>;
  return <>Tiap belanja {what}, sisihkan {hidden ? 'sejumlah tetap' : <PrivateAmount value={rule.amount} currency={currency} />}.</>;
}

function RuleList({ data, today, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useSaveRules();
  const goalsStore = useSavingsGoals();
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const [form, setForm] = useState<SaveRuleInput | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const categories = useMemo(() => {
    const seen = new Set<string>();
    for (const entry of data.state.entries) if (entry.type === 'expense' && entry.category?.trim()) seen.add(entry.category.trim());
    return [...seen].sort((a, b) => a.localeCompare(b, 'id'));
  }, [data.state.entries]);
  const goals = goalsStore.goals;
  const goalName = (goal: SavingsGoal) => hidden ? `Target ${goals.indexOf(goal) + 1}` : goal.name;
  const rows = useMemo(() => store.rules.map(rule => {
    const goal = goals.find(item => item.id === rule.goalId);
    let progress: RuleProgress | null = null;
    if (goal) { try { progress = ruleProgress(data, rule, goal.currency, today, postings, splits); } catch { progress = null; } }
    return { rule, goal, progress };
  }), [store.rules, goals, data, today, postings, splits]);
  const error = store.error || goalsStore.error;

  async function run(work: () => Promise<void>, done: string, after?: () => void) {
    if (pending) return;
    setPending(true);
    try {
      await work();
      setMessage({ text: done, ok: true });
      after?.();
    } catch (failure) {
      setMessage({ text: failure instanceof Error ? failure.message : 'Aturan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    let next: SaveRule[];
    try { next = newSaveRule(store.rules, form, goals.find(goal => goal.id === form.goalId), today, makeId().replace(/[^A-Za-z0-9_-]/g, '')); }
    catch (failure) { setMessage({ text: failure instanceof Error ? failure.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void run(() => store.save(next), 'Aturan tersimpan. Hitungannya mulai hari ini.', () => setForm(null));
  }
  function mark(rule: SaveRule, goal: SavingsGoal, progress: RuleProgress) {
    let nextRules: SaveRule[], nextGoals: SavingsGoal[];
    try {
      nextGoals = addToGoal(goals, goal.id, progress.amount);
      nextRules = markRule(store.rules, rule.id, progress.through);
    } catch (failure) { setMessage({ text: failure instanceof Error ? failure.message : 'Belum dapat ditandai.', ok: false }); return; }
    void run(() => store.mark(nextRules, nextGoals, goalsStore.raw),
      `Ditandai untuk ${goalName(goal)}. Uangnya tetap di dompetmu dan tidak ada transaksi yang dibuat.`);
  }
  function remove(rule: SaveRule) {
    let next: SaveRule[];
    try { next = removeSaveRule(store.rules, rule.id); }
    catch (failure) { setMessage({ text: failure instanceof Error ? failure.message : 'Aturan belum dapat dihapus.', ok: false }); return; }
    void run(() => store.save(next), 'Aturan dihapus.');
  }
  const set = (patch: Partial<SaveRuleInput>) => { if (form) { setForm({ ...form, ...patch }); setMessage(null); } };
  const formGoal = form ? goals.find(goal => goal.id === form.goalId) : undefined;

  return <div className="save-rules-body">
    {error && <p className="notice warning" role="alert">{error}</p>}
    {!goals.length && !error && <PartStart go={[{ plan: 'tabungan', label: 'Buat target tabungan' }]}><p className="stat-foot" data-testid="save-rules-no-goal">Buat target tabungan dulu di kartu Target tabungan. Aturan nabung menghitung berapa yang bisa kamu sisihkan untuk target itu.</p></PartStart>}
    {goals.length > 0 && !store.rules.length && !form && !error && <p className="stat-foot">Contoh: tiap beli kopi, sisihkan {fixedAmountText(exampleAmount(goals[0].currency), goals[0].currency, hidden)}. Atau kalau belanja makan seminggu lebih hemat dari biasanya, selisihnya ditabung.</p>}
    {rows.length > 0 && <ul className="routine-list save-rule-list">{rows.map(({ rule, goal, progress }) => {
      const currency = goal?.currency ?? 'IDR';
      return <li key={rule.id} data-testid="save-rule" data-kind={rule.kind}>
        <span className="routine-name">
          <span>{describe(rule, currency, hidden)}</span>
          {!goal ? <span data-testid="save-rule-missing">Target tabungannya sudah dihapus. Hapus aturan ini atau buat aturan baru.</span>
            : progress && <span data-testid="save-rule-progress" data-amount={hidden ? undefined : progress.amount} data-count={progress.count}>
              Untuk {goalName(goal)} sejak {formatDate(rule.markedThrough)}: <PrivateAmount value={progress.amount} currency={currency} />
              {rule.kind === 'habit' ? ` (${progress.count} kali belanja)` : ` (${progress.count} dari ${progress.weeks.length} minggu lebih hemat)`}
            </span>}
        </span>
        <span className="debt-actions">
          {goal && progress && progress.amount > 0 && goal.saved < goal.target && <button type="button" className="button secondary small" disabled={pending || !!error}
            onClick={() => mark(rule, goal, progress)}>Tandai ke {goalName(goal)}</button>}
          <button type="button" className="button ghost small" disabled={pending || !!error} onClick={() => remove(rule)}>Hapus aturan</button>
        </span>
      </li>;
    })}</ul>}
    {form ? <form className="fi-investment-form save-rule-form" onSubmit={submit} noValidate data-testid="save-rule-form">
      <h3 className="forecast-heading">Tambah aturan</h3>
      <fieldset className="field save-rule-kind">
        <legend className="field-label">Jenis aturan</legend>
        <label><input type="radio" name="save-rule-kind" checked={form.kind === 'habit'} disabled={pending} onChange={() => set({ kind: 'habit' })} /> Tiap belanja, sisihkan nominal tetap</label>
        <label><input type="radio" name="save-rule-kind" checked={form.kind === 'under'} disabled={pending} onChange={() => set({ kind: 'under', match: 'category' })} /> Kalau seminggu lebih hemat dari biasanya, tabung selisihnya</label>
      </fieldset>
      <label className="field"><span className="field-label">Untuk target</span>
        <select className="field-input" aria-label="Target tabungan aturan" value={form.goalId} disabled={pending} onChange={event => set({ goalId: event.target.value })}>
          <option value="">Pilih target</option>
          {goals.map(goal => <option key={goal.id} value={goal.id}>{goalName(goal)} ({goal.currency})</option>)}
        </select></label>
      {form.kind === 'habit' && <label className="field"><span className="field-label">Dihitung dari</span>
        <select className="field-input" aria-label="Dihitung dari" value={form.match} disabled={pending} onChange={event => set({ match: event.target.value as SaveRuleInput['match'] })}>
          <option value="category">Kategori</option>
          <option value="place">Tempat (dari catatan transaksi)</option>
        </select></label>}
      <label className="field"><span className="field-label">{form.match === 'place' && form.kind === 'habit' ? 'Nama tempat' : 'Kategori'}</span>
        <input className="field-input" aria-label={form.match === 'place' && form.kind === 'habit' ? 'Nama tempat' : 'Kategori aturan'} autoComplete="off" maxLength={60}
          list={form.match === 'category' || form.kind === 'under' ? 'save-rule-categories' : undefined}
          placeholder={form.match === 'place' && form.kind === 'habit' ? 'Contoh: Kopi Kenangan' : 'Contoh: Makan'} value={form.value} disabled={pending}
          onChange={event => set({ value: event.target.value })} />
        <datalist id="save-rule-categories">{categories.map(name => <option key={name} value={name} />)}</datalist></label>
      {form.kind === 'habit' && <label className="field"><span className="field-label">Sisihkan tiap kali{formGoal ? ` (${formGoal.currency})` : ''}</span>
        <input className="field-input" aria-label="Sisihkan tiap kali" inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 10.000" value={form.amount} disabled={pending}
          onChange={event => set({ amount: event.target.value })} />
        {formGoal && <MoneyEcho text={form.amount} currency={formGoal.currency} />}</label>}
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">{form.kind === 'habit'
        ? 'Dihitung dari pengeluaran yang kamu catat mulai hari ini, di semua dompet dengan mata uang target.'
        : 'Biasanya = rata-rata 8 minggu sebelumnya. Minggu dihitung setelah selesai (Senin sampai Minggu).'} Uangnya tidak dipindah: kamu yang menandai ke target, dan tidak ada transaksi yang dibuat.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan aturan</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form>
      : goals.length > 0 && !error && <button type="button" className="button secondary small" disabled={pending}
        onClick={() => { setForm({ ...EMPTY, goalId: goals.length === 1 ? goals[0].id : '' }); setMessage(null); }}>Tambah aturan</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="save-rules-message">{message.text}</p>}
  </div>;
}
