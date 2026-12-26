import { useId, useMemo, useState } from 'react';
import { formatDate, type Currency } from '../lib/finance';
import { monthIncomes, paySplit, pickSalary, type PaySplit } from '../lib/paySplit';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import { useDebts } from '../hooks/useDebts';
import { useSavingsGoals } from '../hooks/useSavingsGoals';
import { usePayPeriod } from '../hooks/usePayPeriod';
import { payPeriodOf } from '../lib/payPeriod';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string; routines: readonly MonthlyRoutine[] }

/** MW-191a "Pembagi gaji": a plan for this month's salary. Read-only; nothing is recorded, marked or moved. */
export default function PaySplitCard(props: Props) {
  if (props.demo) return null;
  return <PaySplitBody {...props} />;
}

function PaySplitBody({ data, currency, today, routines }: Props) {
  const { hidden } = usePrivacyAmounts();
  const debts = useDebts();
  const goals = useSavingsGoals();
  const selectId = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  // MW-191b: with a payday set, the incomes to split are those since payday, as on the "Periode gajian" card.
  const startDay = usePayPeriod().setting?.startDay ?? 1;
  const since = useMemo(() => { try { return startDay > 1 ? payPeriodOf(today, startDay).start : null; } catch { return null; } }, [today, startDay]);
  const incomes = useMemo(() => { try { return monthIncomes(data.state, currency, today, since ? startDay : 1); } catch { return []; } }, [data.state, currency, today, startDay, since]);
  const income = incomes.find(item => item.id === chosen) ?? pickSalary(incomes);
  const result = useMemo<{ value?: PaySplit; error?: string }>(() => {
    if (!income) return {};
    try { return { value: paySplit({ income: income.amount, currency, today, routines, debts: debts.debts, goals: goals.goals }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Pembagian gaji belum dapat dihitung.' }; }
  }, [income, currency, today, routines, debts.debts, goals.goals]);
  const shown = (amount: number | null) => hidden || amount === null ? undefined : amount;
  const name = (index: number) => {
    const item = incomes[index];
    return hidden ? `Pemasukan ${index + 1}` : `${formatDate(item.date)} · ${[item.category, item.note].filter(Boolean).join(' · ')}`;
  };
  return <section className="panel pay-split-card" aria-labelledby="pay-split-title" data-testid="pay-split">
    <h2 className="stat-label" id="pay-split-title">Pembagi gaji</h2>
    {!income && <p className="stat-foot">Belum ada pemasukan {currency} {since ? `sejak gajian ${formatDate(since)}` : 'bulan ini'}. Setelah gaji tercatat, usulan pembagiannya muncul di sini.</p>}
    {income && since && <p className="field-help" data-testid="pay-split-since">Pemasukan dihitung sejak gajian {formatDate(since)}, sesuai “Periode gajian”.</p>}
    {income && <>
      {incomes.length > 1 && <div className="field pay-split-pick"><label htmlFor={selectId}>Pemasukan yang dibagi</label>
        <select id={selectId} className="select-input" value={income.id} onChange={event => setChosen(event.target.value)}>
          {incomes.map((item, index) => <option key={item.id} value={item.id}>{name(index)}</option>)}
        </select></div>}
      {result.error && <p className="notice warning" role="alert">{result.error}</p>}
      {result.value && <SplitView value={result.value} currency={currency} label={name(incomes.indexOf(income))} shown={shown} />}
      {debts.error && <p className="field-help">Daftar utang tersimpan tidak dapat dibaca, jadi cicilannya tidak ikut dibagi.</p>}
      {goals.error && <p className="field-help">Target tabungan tersimpan tidak dapat dibaca, jadi setorannya tidak ikut dibagi.</p>}
      <HowCounted note="Cuma rencana, Uangku tidak memindahkan uang apa pun."><p className="field-help">Cuma rencana: Uangku tidak memindahkan uang apa pun. Tagihan dan rutin diambil dari “Rutin bulan ini” yang belum dicatat, cicilan dari “Utang dan cicilan” yang belum ditandai dibayar sampai akhir bulan, dan setoran dari “Target tabungan” bulan ini.</p></HowCounted>
    </>}
  </section>;
}

function SplitView({ value, currency, label, shown }: { value: PaySplit; currency: Currency; label: string; shown: (amount: number | null) => number | undefined }) {
  const parts = [
    { key: 'bills', name: 'Tagihan dan rutin', amount: value.bills },
    { key: 'installments', name: 'Cicilan', amount: value.installments },
    { key: 'goals', name: 'Target tabungan', amount: value.goals },
    { key: 'free', name: 'Bebas dipakai', amount: value.free !== null && value.free > 0 ? value.free : 0 },
  ];
  const total = parts.reduce((sum, part) => sum + part.amount, 0);
  const short = value.free !== null && value.free < 0 ? -value.free : 0;
  return <>
    {total > 0 && <div className="pay-split-bar" aria-hidden="true">{parts.filter(part => part.amount > 0).map(part =>
      <span key={part.key} className={`pay-split-${part.key}`} style={{ flexGrow: part.amount }} />)}</div>}
    <dl className="forecast-steps">
      <div><dt>Gaji masuk · {label}</dt><dd data-testid="pay-split-income" data-amount={shown(value.income)}><PrivateAmount value={value.income} currency={currency} /></dd></div>
      <div><dt><span aria-hidden="true" className="pay-split-dot pay-split-bills" />Tagihan dan rutin yang belum dicatat</dt><dd data-testid="pay-split-bills" data-amount={shown(value.bills)}><PrivateAmount value={value.bills} currency={currency} /></dd></div>
      <div><dt><span aria-hidden="true" className="pay-split-dot pay-split-installments" />Cicilan sampai akhir bulan</dt><dd data-testid="pay-split-installments" data-amount={shown(value.installments)}><PrivateAmount value={value.installments} currency={currency} /></dd></div>
      <div><dt><span aria-hidden="true" className="pay-split-dot pay-split-goals" />Setoran target bulan ini</dt><dd data-testid="pay-split-goals" data-amount={shown(value.goals)}><PrivateAmount value={value.goals} currency={currency} /></dd></div>
      <div className="event-total"><dt><span aria-hidden="true" className="pay-split-dot pay-split-free" />Sisa bebas dipakai</dt><dd data-testid="pay-split-free" data-amount={shown(value.free)}>{value.free === null ? 'Belum dapat dihitung' : <PrivateAmount value={Math.max(value.free, 0)} currency={currency} />}</dd></div>
    </dl>
    {short > 0 && <p className="notice warning" role="status" data-testid="pay-split-short">Gaji ini kurang <PrivateAmount value={short} currency={currency} /> untuk tagihan, cicilan, dan target bulan ini.</p>}
  </>;
}
