import { useId, useMemo, useState, type ReactNode } from 'react';
import { formatMoney, type Currency } from '../lib/finance';
import { addMonths } from '../lib/debts';
import { durationWords, fiScenario } from '../lib/fiScenario';
import { monthLabel } from '../lib/historyView';
import { useInvestmentValues } from '../hooks/useInvestmentValues';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { choiceStorage, FI_SCENARIO_LIMITS, readFiScenario, writeFiScenario, type FiScenarioChoice } from '../lib/viewChoices';

interface Props { demo: boolean; currency: Currency; today: string; monthlySpending: number }

type Choice = FiScenarioChoice;

/**
 * MW-221a "Coba skenario": sliders under the financial-independence number. The sliders start from the recorded
 * investment value and return; once moved they are remembered on this device (MW-254) until “Kembalikan”.
 * Money sliders move in percent of the monthly spending, so the page holds no amount while amounts are hidden.
 */
export default function FiScenario({ demo, currency, today, monthlySpending }: Props) {
  const { hidden } = usePrivacyAmounts();
  const investments = useInvestmentValues();
  const item = !demo && !investments.error && Object.hasOwn(investments.values, currency) ? investments.values[currency] : undefined;
  const start = item?.value ?? 0;
  const initial: Choice = { depositPct: 20, returnBp: Math.min(item?.returnBp ?? 300, 1_000), spendingPct: 100, withdrawBp: 400 };
  const [choice, setChoiceState] = useState<Choice | null>(() => readFiScenario(choiceStorage()));
  const setChoice = (next: Choice | null) => { setChoiceState(next); writeFiScenario(choiceStorage(), next); };
  const current = choice ?? initial;
  const deposit = Math.round(monthlySpending * current.depositPct / 100);
  const spending = Math.round(monthlySpending * current.spendingPct / 100);
  const result = useMemo(() => {
    try { return fiScenario({ start, monthlyDeposit: deposit, returnBp: current.returnBp, monthlySpending: spending, withdrawBp: current.withdrawBp }); }
    catch { return null; }
  }, [start, deposit, current.returnBp, spending, current.withdrawBp]);
  const set = (key: keyof Choice) => (value: number) => setChoice({ ...current, [key]: value });
  const money = (amount: number, pct: number) => hidden ? `${pct}% dari pengeluaran bulanan` : `${formatMoney(amount, currency)}, ${pct}% dari pengeluaran bulanan`;
  const percent = (bp: number) => `${(bp / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;
  const month = result?.months ? monthLabel(addMonths(today.slice(0, 7), result.months)) : '';
  return <div className="fi-scenario" data-testid="fi-scenario">
    <h3 className="forecast-heading">Coba skenario</h3>
    <HowCounted note="Geser untuk melihat kapan angkanya tercapai." label="Mulai dari mana"><p className="stat-foot">Geser untuk melihat kapan angka kebebasan finansial tercapai. {item ? 'Mulai dari nilai investasi yang kamu catat.' : 'Mulai dari nol karena belum ada nilai investasi yang dicatat.'} Geseranmu diingat di perangkat ini sampai kamu pilih “Kembalikan”.</p></HowCounted>
    <Slider label="Setoran per bulan" {...FI_SCENARIO_LIMITS.depositPct} value={current.depositPct} onChange={set('depositPct')}
      text={<><PrivateAmount value={deposit} currency={currency} /> · {current.depositPct}% dari pengeluaran</>} valueText={money(deposit, current.depositPct)} testId="fi-scenario-deposit" amount={hidden ? undefined : deposit} />
    <Slider label="Imbal hasil per tahun setelah inflasi" {...FI_SCENARIO_LIMITS.returnBp} value={current.returnBp} onChange={set('returnBp')}
      text={percent(current.returnBp)} valueText={percent(current.returnBp)} testId="fi-scenario-return" />
    <Slider label="Pengeluaran bulanan nanti" {...FI_SCENARIO_LIMITS.spendingPct} value={current.spendingPct} onChange={set('spendingPct')}
      text={<><PrivateAmount value={spending} currency={currency} /> · {current.spendingPct}% dari sekarang</>} valueText={money(spending, current.spendingPct)} testId="fi-scenario-spending" amount={hidden ? undefined : spending} />
    <Slider label="Ditarik per tahun" {...FI_SCENARIO_LIMITS.withdrawBp} value={current.withdrawBp} onChange={set('withdrawBp')}
      text={percent(current.withdrawBp)} valueText={percent(current.withdrawBp)} testId="fi-scenario-withdraw" />
    {result && <div className="fi-scenario-result" role="status">
      <p className="stat-foot">Angka kebebasan finansial di skenario ini: <strong data-testid="fi-scenario-target" data-amount={hidden ? undefined : result.target}><PrivateAmount value={result.target} currency={currency} /></strong></p>
      <p className="fi-crossover" data-testid="fi-scenario-months" data-months={result.months ?? undefined}>{result.months === 0
        ? 'Sudah tercapai dengan nilai investasimu sekarang.'
        : result.months === null
          ? 'Belum tercapai dalam 50 tahun. Coba naikkan setoran atau turunkan pengeluaran.'
          : `Tercapai dalam sekitar ${durationWords(result.months)} (sekitar ${month}).`}</p>
    </div>}
    {choice && <button type="button" className="button ghost small" onClick={() => setChoice(null)}>Kembalikan</button>}
    <HowCounted><p className="field-help">Setoran ditambahkan tiap akhir bulan dan nilainya tumbuh tiap bulan. Perkiraan kasar, bukan saran keuangan atau janji hasil investasi.</p></HowCounted>
  </div>;
}

function Slider({ label, min, max, step, value, onChange, text, valueText, testId, amount }: {
  label: string; min: number; max: number; step: number; value: number; onChange: (value: number) => void;
  text: ReactNode; valueText: string; testId: string; amount?: number;
}) {
  const id = useId();
  return <div className="fi-scenario-slider">
    <div className="fi-scenario-head"><label htmlFor={id}>{label}</label><span data-testid={testId} data-amount={amount}>{text}</span></div>
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={valueText}
      onChange={event => onChange(Number(event.target.value))} />
  </div>;
}
