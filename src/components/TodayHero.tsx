import { useMemo, useState } from 'react';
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

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string; routines: readonly MonthlyRoutine[]; postings?: PostingContext; excluded?: ReportExclusions }

const LABELS: Record<TodayFigure['state'], string> = {
  left: 'Aman dipakai hari ini', over: 'Lewat jatah hari ini', short: 'Belum ada yang aman dipakai', unknown: 'Aman dipakai hari ini',
};

/** MW-365: the one figure of “Hari ini”. Read-only; the lines behind it open on request. */
export default function TodayHero({ demo, data, currency, today, routines, postings, excluded }: Props) {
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
  if (!result.figure) return <p className="notice warning" role="alert">{result.error}</p>;
  const { figure, safe } = result, { state } = figure;
  const amount = Math.abs(figure.left);
  return <section className="today-hero" aria-labelledby="today-hero-label" data-testid="today-hero" data-state={state}>
    <h2 className="today-hero-label" id="today-hero-label">{LABELS[state]}</h2>
    <p className={`today-figure${state === 'left' ? ' marked' : ''}`} data-size={figureSize(hidden ? maskedMoney(currency) : formatMoney(amount, currency))} data-testid="today-figure" data-amount={hidden || state === 'unknown' ? undefined : figure.left}>
      {state === 'unknown' ? <><span aria-hidden="true">—</span><span className="sr-only">Belum dapat dihitung</span></> : <span className="today-figure-text"><PrivateAmount value={amount} currency={currency} /></span>}
    </p>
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
