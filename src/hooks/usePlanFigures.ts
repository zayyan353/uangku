import { useMemo } from 'react';
import { cardCycle } from '../lib/cardInstallments';
import { currentBudget } from '../lib/currentBudget';
import { currentCurrencyBalances, type Currency } from '../lib/finance';
import { merchantSpending } from '../lib/merchantWatch';
import { needsWantsSplit, shareOfIncome } from '../lib/needsWants';
import { noSpendMonth } from '../lib/noSpend';
import { daysUntil, payPeriodOf } from '../lib/payPeriod';
import type { PlanId } from '../lib/planRows';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import { safeToSpend } from '../lib/safeToSpend';
import { readMonths } from '../lib/savingTargetMonths';
import { savingTargetProgress } from '../lib/savingTargets';
import { scopeBudgetRows } from '../lib/scopeBudgets';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { dueLabel } from '../lib/upcoming';
import { firstWeekday } from '../lib/weekStart';
import { weekStatus } from '../lib/weeklyBudget';
import { useCardInstallments } from './useCardInstallments';
import { useCreditCards } from './useCreditCards';
import { useDebts } from './useDebts';
import { useMerchantWatches } from './useMerchantWatches';
import { useNeedsWants } from './useNeedsWants';
import { useNoSpend } from './useNoSpend';
import { usePayPeriod } from './usePayPeriod';
import { useSavingsGoals } from './useSavingsGoals';
import { useSavingTargets } from './useSavingTargets';
import { useScopeBudgets } from './useScopeBudgets';
import { useWeeklyBudget } from './useWeeklyBudget';
import { useWeekStart } from './useWeekStart';

/** What the rows of “Rencana” are read from. */
export interface PlanSource {
  data: SourceDocument; currency: Currency; today: string; postings?: PostingContext; routines: readonly MonthlyRoutine[];
  limits?: Readonly<Record<string, number>>; totalLimit?: number; payDay: number; rollover: boolean;
  splits?: ReceiptSplits; excluded?: ReportExclusions;
}
/** The one figure of a row: a word, an amount, or both; `used` from 0 to 1 and beyond gives it a bar. */
export interface PlanFigure { text?: string; amount?: number; used?: number }

/** A row whose figure cannot be worked out stays a plain row; its page says what is wrong. */
function useFigure(read: () => PlanFigure | null, inputs: readonly unknown[]): PlanFigure | null {
  return useMemo(() => { try { return read(); } catch { return null; } }, inputs);
}

/** What is left of a limit, or how far past it. */
function ofLimit(spent: number, limit: number): PlanFigure {
  return { text: spent > limit ? 'Lewat' : 'Sisa', amount: Math.abs(limit - spent), used: limit > 0 ? spent / limit : undefined };
}

/** Several limits in one row: the only one as it is, otherwise how many are passed, or how many there are. */
function ofLimits(rows: readonly { spent: number; limit: number }[], count: (rows: number) => string): PlanFigure | null {
  if (!rows.length) return null;
  if (rows.length === 1) return ofLimit(rows[0].spent, rows[0].limit);
  const over = rows.filter(row => row.spent > row.limit).length;
  return { text: over ? `${over} lewat batas` : count(rows.length) };
}

/** MW-373: how each row of “Bulan ini” reads its figure, by the same rules as its card. A row without one has none here. */
export const PLAN_FIGURES: Partial<Record<PlanId, (source: PlanSource) => PlanFigure | null>> = {
  anggaran: function useBudget({ data, currency, today, limits, totalLimit, payDay, rollover, splits, excluded }) {
    return useFigure(() => {
      const now = currentBudget(data, { currency, today, limits, totalLimit, payDay, rollover, splits, excluded });
      return !now ? null : now.limit === null ? { text: 'Keluar', amount: now.spent } : ofLimit(now.spent, now.limit);
    }, [data, currency, today, limits, totalLimit, payDay, rollover, splits, excluded]);
  },
  aman: function useSafe({ data, currency, today, postings, routines }) {
    const { debts } = useDebts(), { goals } = useSavingsGoals();
    return useFigure(() => {
      const balance = currentCurrencyBalances(data.state, today, postings).get(currency) ?? null;
      const { free } = safeToSpend({ balance, currency, today, routines, debts: data.demo ? [] : debts, goals: data.demo ? [] : goals });
      return free === null ? null : free < 0 ? { text: 'Kurang', amount: -free } : { amount: free };
    }, [data, currency, today, postings, routines, debts, goals]);
  },
  rutin: function useRoutines({ routines }) {
    return useFigure(() => {
      const open = routines.filter(row => !row.recorded).length;
      return routines.length ? { text: open ? `${open} belum dicatat` : 'Semua sudah dicatat' } : null;
    }, [routines]);
  },
  'anggaran-mingguan': function useWeek({ data, currency, today, excluded }) {
    const limit = useWeeklyBudget().budgets[currency], first = firstWeekday(useWeekStart().setting);
    return useFigure(() => {
      if (limit === undefined) return null;
      const week = weekStatus(data, currency, today, limit, excluded, first);
      return ofLimit(week.spent, week.limit);
    }, [data, currency, today, limit, excluded, first]);
  },
  'anggaran-tag': function useScopes({ data, currency, today, splits, excluded }) {
    const { rows } = useScopeBudgets();
    return useFigure(() => ofLimits(scopeBudgetRows(data, rows, currency, today, { splits, excluded }).filter(row => !row.missing)
      .map(row => ({ spent: row.spent, limit: row.spent + row.remaining })), count => `${count} anggaran`), [data, rows, currency, today, splits, excluded]);
  },
  kebutuhan: function useNeeds({ data, currency, today, payDay, splits, excluded }) {
    const { marks } = useNeedsWants();
    return useFigure(() => {
      const report = marks.length ? currentBudget(data, { currency, today, payDay, splits, excluded })?.report : undefined;
      const share = report && shareOfIncome(needsWantsSplit(report.incomeTotal, report.categoryTotals, marks).wants, report.incomeTotal);
      return share === undefined || share === null ? null : { text: `Keinginan ${share}%` };
    }, [data, currency, today, payDay, splits, excluded, marks]);
  },
  'target-hemat': function useTargets({ data, currency, today, splits }) {
    const { targets } = useSavingTargets();
    return useFigure(() => {
      const mine = targets.filter(target => target.currency === currency), months = mine.length ? readMonths(data, currency, today, splits) : null;
      if (!months) return null;
      return ofLimits(mine.flatMap(target => savingTargetProgress(months.earlier, months.current.get(target.category) ?? 0, target, months.day, months.days) ?? []), count => `${count} target`);
    }, [data, currency, today, splits, targets]);
  },
  'pantau-tempat': function useWatches({ data, currency, today }) {
    const { watches } = useMerchantWatches();
    return useFigure(() => ofLimits(merchantSpending(data, watches.filter(watch => watch.currency === currency), today.slice(0, 7))
      .map(row => ({ spent: row.spent, limit: row.watch.limit })), count => `${count} tempat`), [data, currency, today, watches]);
  },
  'tanpa-jajan': function useClearDays({ data, currency, today, splits, excluded }) {
    const { categories } = useNoSpend();
    return useFigure(() => {
      const month = noSpendMonth(data, currency, today.slice(0, 7), today, categories, splits, excluded);
      return month.elapsed ? { text: `${month.clear} hari` } : null;
    }, [data, currency, today, categories, splits, excluded]);
  },
  'kartu-kredit': function useCards({ data, currency, today, postings }) {
    const { cards } = useCreditCards(), { plans } = useCardInstallments();
    return useFigure(() => {
      const mine = cards.filter(card => data.state.wallets.find(wallet => wallet.id === card.walletId)?.currency === currency);
      const due = mine.map(card => cardCycle(data.state, card, plans, today, postings)).filter(cycle => cycle.due > 0);
      if (!mine.length) return null;
      if (!due.length) return { text: 'Lunas' };
      const first = due.reduce((a, b) => b.dueOn < a.dueOn ? b : a);
      return { text: dueLabel(first.dueOn, today), amount: due.reduce((sum, cycle) => sum + cycle.due, 0) };
    }, [data, currency, today, postings, cards, plans]);
  },
  gajian: function usePayday({ today }) {
    const day = usePayPeriod().setting?.startDay;
    return useFigure(() => day === undefined || day <= 1 ? null : { text: `${daysUntil(today, payPeriodOf(today, day).next)} hari lagi` }, [today, day]);
  },
};
