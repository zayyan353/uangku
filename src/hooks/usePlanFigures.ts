import { useMemo } from 'react';
import { cardCycle } from '../lib/cardInstallments';
import { CHALLENGE_WEEKS, challengeStatus } from '../lib/challenge52';
import { currentBudget } from '../lib/currentBudget';
import { debtStatus } from '../lib/debts';
import { emergencyProgress } from '../lib/emergencyFund';
import { financialIndependenceTarget } from '../lib/financialIndependence';
import { currentCurrencyBalances, type Currency } from '../lib/finance';
import { friendBalances } from '../lib/friendSplits';
import { merchantSpending } from '../lib/merchantWatch';
import { needsWantsSplit, shareOfIncome } from '../lib/needsWants';
import { noSpendMonth } from '../lib/noSpend';
import { daysUntil, payPeriodOf } from '../lib/payPeriod';
import type { PlanId } from '../lib/planRows';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import { safeToSpend } from '../lib/safeToSpend';
import { ruleProgress } from '../lib/saveRules';
import { readMonths } from '../lib/savingTargetMonths';
import { savingTargetProgress } from '../lib/savingTargets';
import { scopeBudgetRows } from '../lib/scopeBudgets';
import { semesterTotals } from '../lib/semesterCosts';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { dueLabel } from '../lib/upcoming';
import { firstWeekday } from '../lib/weekStart';
import { weekStatus } from '../lib/weeklyBudget';
import { useCardInstallments } from './useCardInstallments';
import { useChallenge52 } from './useChallenge52';
import { useCreditCards } from './useCreditCards';
import { useDebts } from './useDebts';
import { useEmergencyFund } from './useEmergencyFund';
import { useEvents } from './useEvents';
import { useFriendSplits } from './useFriendSplits';
import { useInvestmentValues } from './useInvestmentValues';
import { useMerchantWatches } from './useMerchantWatches';
import { useNeedsWants } from './useNeedsWants';
import { useNoSpend } from './useNoSpend';
import { usePayPeriod } from './usePayPeriod';
import { useSaveRules } from './useSaveRules';
import { useSavingsGoals } from './useSavingsGoals';
import { useSavingTargets } from './useSavingTargets';
import { useScopeBudgets } from './useScopeBudgets';
import { useSemesterCosts } from './useSemesterCosts';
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

/** How far along something is, as a whole percent and a bar. */
function reached(saved: number, target: number): PlanFigure {
  return saved >= target ? { text: 'Tercapai', used: 1 } : { text: `${Math.floor(saved / target * 100)}%`, used: saved / target };
}
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** MW-373, MW-374: how each row reads its figure, by the same rules as its card. A row without one has none here. */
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
  tabungan: function useGoals({ currency }) {
    const { goals } = useSavingsGoals();
    return useFigure(() => {
      const mine = goals.filter(goal => goal.currency === currency);
      return mine.length ? reached(sum(mine.map(goal => goal.saved)), sum(mine.map(goal => goal.target))) : null;
    }, [currency, goals]);
  },
  'dana-darurat': function useEmergency({ data, currency, today, postings, excluded }) {
    const setting = useEmergencyFund().value[currency];
    return useFigure(() => {
      const spending = setting && financialIndependenceTarget(data, currency, today, excluded).monthlyMedian;
      if (!setting || !spending) return null;
      const fund = emergencyProgress(data, currency, setting, spending, postings);
      return { text: `${fund.covered.toLocaleString('id-ID')} dari ${setting.months} bulan`, used: fund.percent / 100 };
    }, [data, currency, today, postings, excluded, setting]);
  },
  utang: function useOwed({ currency, today }) {
    const { debts } = useDebts();
    return useFigure(() => {
      const mine = debts.filter(debt => debt.currency === currency), open = mine.filter(debt => debt.paid < debt.total);
      if (!open.length) return mine.length ? { text: 'Lunas' } : null;
      const remaining = sum(open.map(debt => debtStatus(debt, today).remaining));
      return { text: 'Sisa', amount: remaining, used: 1 - remaining / sum(open.map(debt => debt.installment * debt.total)) };
    }, [currency, today, debts]);
  },
  patungan: function useFriends({ currency }) {
    const { bills } = useFriendSplits();
    return useFigure(() => {
      if (!bills.some(bill => bill.currency === currency)) return null;
      const net = sum(friendBalances(bills).filter(friend => friend.currency === currency).map(friend => friend.net));
      return net === 0 ? { text: 'Impas' } : { text: net > 0 ? 'Akan diterima' : 'Harus dibayar', amount: Math.abs(net) };
    }, [currency, bills]);
  },
  semester: function useSemester({ data, currency, today }) {
    const { rows } = useSemesterCosts();
    return useFigure(() => {
      const total = semesterTotals(data.state, rows, today).find(item => item.currency === currency);
      return total ? { text: dueLabel(total.firstDue, today), amount: total.amount } : null;
    }, [data, currency, today, rows]);
  },
  acara: function useTrips({ today }) {
    const { events } = useEvents();
    return useFigure(() => {
      const next = events.filter(event => event.to >= today).sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0)[0];
      return next ? { text: next.from <= today ? 'Sedang berlangsung' : dueLabel(next.from, today) } : events.length ? { text: `${events.length} acara` } : null;
    }, [today, events]);
  },
  kebebasan: function useIndependence({ data, currency, today, excluded }) {
    const { values } = useInvestmentValues();
    return useFigure(() => {
      const { target } = financialIndependenceTarget(data, currency, today, excluded), own = data.demo ? undefined : values[currency];
      return target === null ? null : own ? reached(own.value, target) : { text: 'Target', amount: target };
    }, [data, currency, today, excluded, values]);
  },
  'aturan-nabung': function useRules({ data, currency, today, postings, splits }) {
    const { rules } = useSaveRules(), { goals } = useSavingsGoals();
    return useFigure(() => {
      const mine = rules.filter(rule => goals.find(goal => goal.id === rule.goalId)?.currency === currency);
      if (!mine.length) return null;
      const ready = sum(mine.map(rule => ruleProgress(data, rule, currency, today, postings, splits).amount));
      return ready > 0 ? { text: 'Siap ditabung', amount: ready } : { text: `${mine.length} aturan` };
    }, [data, currency, today, postings, splits, rules, goals]);
  },
  'tantangan-52': function useWeeks({ currency, today }) {
    const { setting } = useChallenge52();
    return useFigure(() => {
      if (!setting || setting.currency !== currency) return null;
      const done = challengeStatus(setting, today).weeks.filter(week => week.state === 'done').length;
      return { text: `${done} dari ${CHALLENGE_WEEKS} minggu`, used: done / CHALLENGE_WEEKS };
    }, [currency, today, setting]);
  },
};
