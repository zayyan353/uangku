import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { currencyScale } from '../lib/currencyCatalog';
import { currentCurrencyBalances, formatDate, formatMoney, type Currency } from '../lib/finance';
import type { ReportExclusions } from '../lib/reportExclusions';
import { safeToSpend } from '../lib/safeToSpend';
import type { SourceDocument } from '../lib/sourceModel';
import { figureSize, spentToday, todayFigure, type TodayFigure } from '../lib/todayFigure';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { useDebts } from '../hooks/useDebts';
import { useSavingsGoals } from '../hooks/useSavingsGoals';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

/** MW-370: the record “Catat” just stored, in the currency of the figure. */
interface TodayReceipt { id: string; amount: number; undo: () => void }
interface Props { receipt?: TodayReceipt | null; demo: boolean; data: SourceDocument; currency: Currency; today: string; routines: readonly MonthlyRoutine[]; postings?: PostingContext; excluded?: ReportExclusions }

const LABELS: Record<TodayFigure['state'], string> = {
  left: 'Aman dipakai hari ini', over: 'Lewat jatah hari ini', short: 'Belum ada yang aman dipakai', unknown: 'Aman dipakai hari ini',
};

/** How long “Tercatat” stays, as a message with an action does. */
const RECEIPT_MS = 10_000;
const COUNT_MS = 600;

/** MW-370: counts from `from` down to `to` when `id` is new; without motion, or without an id, it is simply `to`. */
function useCounted(id: string | undefined, from: number, to: number, unit: number): number {
  const [step, setStep] = useState<{ id: string; value: number } | null>(null);
  useLayoutEffect(() => {
    if (id === undefined || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0, start: number | null = null;
    const run = (now: number) => {
      start ??= now;
      const part = Math.min(1, (now - start) / COUNT_MS), eased = 1 - (1 - part) ** 3;
      setStep(part < 1 ? { id, value: Math.round((from + (to - from) * eased) / unit) * unit } : null);
      if (part < 1) frame = requestAnimationFrame(run);
    };
    setStep({ id, value: from });
    frame = requestAnimationFrame(run);
    return () => { cancelAnimationFrame(frame); setStep(null); };
    // Only a new record starts the count; `from` and `to` belong to that record.
  }, [id]);
  return step && step.id === id ? step.value : to;
}

/** MW-365: the one figure of “Hari ini”. Read-only; the lines behind it open on request. */
export default function TodayHero({ receipt, demo, data, currency, today, routines, postings, excluded }: Props) {
  const { hidden } = usePrivacyAmounts();
  const debts = useDebts(), goals = useSavingsGoals();
  const [open, setOpen] = useState(false);
  const result = useMemo(() => {
    try {
      const balance = currentCurrencyBalances(data.state, today, postings).get(currency) ?? null;
      // The sample ledger has no debts or goals of its own, and what this browser keeps is not part of the sample.
      const safe = safeToSpend({ balance, currency, today, routines: demo ? [] : routines, debts: demo ? [] : debts.debts, goals: demo ? [] : goals.goals });
      return { safe, figure: todayFigure(safe, spentToday(data, currency, today, demo ? [] : routines, excluded), currency) };
    } catch (error) { return { error: error instanceof Error ? error.message : 'Angka hari ini belum dapat dihitung.' }; }
  }, [data, today, postings, currency, demo, routines, debts.debts, goals.goals, excluded]);
  const [seen, setSeen] = useState<string | null>(null);
  const receiptId = receipt?.id;
  useEffect(() => {
    if (receiptId === undefined) return;
    const timer = setTimeout(() => setSeen(receiptId), RECEIPT_MS);
    return () => clearTimeout(timer);
  }, [receiptId]);
  const counts = !!receipt && !!result.figure && (result.figure.state === 'left' || result.figure.state === 'over') && !hidden;
  const unit = currencyScale(currency), left = result.figure?.left ?? 0;
  const counted = useCounted(counts ? receipt.id : undefined, left + (receipt ? Math.floor(receipt.amount / unit) * unit : 0), left, unit);
  if (!result.figure) return <p className="notice warning" role="alert">{result.error}</p>;
  const { figure, safe } = result, { state } = figure;
  const amount = Math.abs(counts ? counted : figure.left);
  return <section className="today-hero" aria-labelledby="today-hero-label" data-testid="today-hero" data-state={state}>
    <h2 className="today-hero-label" id="today-hero-label">{LABELS[state]}</h2>
    <p key={receipt?.id} className={`today-figure${state === 'left' ? ' marked' : ''}`} data-size={figureSize(hidden ? maskedMoney(currency) : formatMoney(Math.abs(figure.left), currency))} data-testid="today-figure" data-amount={hidden || state === 'unknown' ? undefined : figure.left}>
      {state === 'unknown' ? <><span aria-hidden="true">—</span><span className="sr-only">Belum dapat dihitung</span></> : <span className="today-figure-text"><PrivateAmount value={amount} currency={currency} /></span>}
    </p>
    {receipt && seen !== receipt.id && <p className="today-receipt" role="status" data-testid="today-receipt"><span>Tercatat <PrivateAmount value={receipt.amount} currency={currency} /></span>
      <button type="button" className="text-link" onClick={receipt.undo}>Urungkan</button></p>}
    <p className="today-hero-note" data-testid="today-note">
      {state === 'unknown' ? 'Saldo hari ini belum bisa dipastikan.'
        : state === 'short' ? <>Kurang untuk yang disisihkan bulan ini: <PrivateAmount value={-figure.morning} currency={currency} /></>
          : state === 'over' ? 'Besok jatahnya menyesuaikan.'
            : figure.spent > 0 ? <>Sudah keluar hari ini: <PrivateAmount value={figure.spent} currency={currency} /></> : 'Belum ada pengeluaran hari ini.'}
    </p>
    {(state === 'left' || state === 'over') && <button type="button" className="text-link" aria-expanded={open} aria-controls="today-hero-lines" onClick={() => setOpen(value => !value)}>{open ? 'Tutup hitungan' : 'Lihat hitungan'}</button>}
    {open && (state === 'left' || state === 'over') && <dl className="today-lines" id="today-hero-lines" data-testid="today-lines">
      <div><dt>Uang bebas tadi pagi</dt><dd><PrivateAmount value={figure.morning} currency={currency} /></dd></div>
      <div><dt>Dibagi sampai {formatDate(safe.monthEnd)}</dt><dd>{safe.days} hari</dd></div>
      <div><dt>Jatah hari ini</dt><dd><PrivateAmount value={figure.share} currency={currency} /></dd></div>
      <div><dt>Sudah keluar hari ini</dt><dd><PrivateAmount value={figure.spent} currency={currency} /></dd></div>
    </dl>}
  </section>;
}
