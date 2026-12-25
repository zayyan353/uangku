import { useMemo } from 'react';
import { ageOfMoneyDetail } from '../lib/ageOfMoney';
import { balanceForecast } from '../lib/balanceForecast';
import { cardCycle } from '../lib/cardInstallments';
import { CHALLENGE_WEEKS, challengeStatus } from '../lib/challenge52';
import { currentBudget } from '../lib/currentBudget';
import { dailyCost } from '../lib/dailyCost';
import { debtStatus } from '../lib/debts';
import { emergencyProgress } from '../lib/emergencyFund';
import { currentCurrencyBalances, type Currency } from '../lib/finance';
import { financialIndependenceTarget } from '../lib/financialIndependence';
import { friendBalances } from '../lib/friendSplits';
import { incomeForecast } from '../lib/incomeForecast';
import { merchantSpending } from '../lib/merchantWatch';
import { monthlyRecaps } from '../lib/monthlyRecap';
import { buildMonthlyTrend } from '../lib/monthlyTrend';
import { needsWantsSplit, shareOfIncome } from '../lib/needsWants';
import { netWorth } from '../lib/netWorth';
import { noSpendMonth } from '../lib/noSpend';
import { daysUntil, payPeriodOf } from '../lib/payPeriod';
import { percentText, personalInflation } from '../lib/personalInflation';
import type { PlanId } from '../lib/planRows';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import { estimateReferenceTotal } from '../lib/referenceRates';
import { safeToSpend } from '../lib/safeToSpend';
import { ruleProgress } from '../lib/saveRules';
import { savingsRates } from '../lib/savingsRate';
import { readMonths } from '../lib/savingTargetMonths';
import { savingTargetProgress } from '../lib/savingTargets';
import { scopeBudgetRows } from '../lib/scopeBudgets';
import { semesterTotals } from '../lib/semesterCosts';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { unusualExpenses } from '../lib/unusualSpending';
import { dueLabel } from '../lib/upcoming';
import { choiceStorage, readSavingsRateRange } from '../lib/viewChoices';
import { walletMinimumRows } from '../lib/walletMinimum';
import { weekStatus } from '../lib/weeklyBudget';
import { weeklyRecap } from '../lib/weeklyRecap';
import { firstWeekday } from '../lib/weekStart';
import { useAssets } from './useAssets';
import { useCardInstallments } from './useCardInstallments';
import { useCategoryIcons } from './useCategoryIcons';
import { useChallenge52 } from './useChallenge52';
import { useCostPerUse } from './useCostPerUse';
import { useCreditCards } from './useCreditCards';
import { useCustomReports } from './useCustomReports';
import { useDebts } from './useDebts';
import { useEmergencyFund } from './useEmergencyFund';
import { useEvents } from './useEvents';
import { useFriendSplits } from './useFriendSplits';
import { useInvestmentValues } from './useInvestmentValues';
import { useMerchantWatches } from './useMerchantWatches';
import { useMonthLocks } from './useMonthLocks';
import { useNeedsWants } from './useNeedsWants';
import { useNoSpend } from './useNoSpend';
import { usePayPeriod } from './usePayPeriod';
import { usePortfolio } from './usePortfolio';
import { useReferenceRates } from './useReferenceRates';
import { useSaveRules } from './useSaveRules';
import { useSavingsGoals } from './useSavingsGoals';
import { useSavingTargets } from './useSavingTargets';
import { useScopeBudgets } from './useScopeBudgets';
import { useSemesterCosts } from './useSemesterCosts';
import { useWalletInterest } from './useWalletInterest';
import { useWalletMinimums } from './useWalletMinimums';
import { useWeeklyBudget } from './useWeeklyBudget';
import { useWeekStart } from './useWeekStart';
import { useWorkHours } from './useWorkHours';

/** What the rows of “Rencana” are read from. */
export interface PlanSource {
  data: SourceDocument; currency: Currency; today: string; postings?: PostingContext; routines: readonly MonthlyRoutine[];
  limits?: Readonly<Record<string, number>>; totalLimit?: number; payDay: number; rollover: boolean;
  splits?: ReceiptSplits; excluded?: ReportExclusions;
}
/** The one figure of a row: a word, an amount, or both; `used` from 0 to 1 and beyond gives it a bar. */
export interface PlanFigure {
  text?: string; amount?: number; used?: number;
  /** Of the amount, when it is not the currency picked on screen. */
  currency?: Currency;
}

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

/** MW-373 to MW-375: how each row reads its figure, by the same rules as its card. A row without one has none here. */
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
  arus: function useNet({ data, currency, today, splits, excluded }) {
    return useFigure(() => {
      const report = currentBudget(data, { currency, today, splits, excluded })?.report;
      const net = report ? report.incomeTotal - report.categoryExpenseTotal : null;
      return net === null ? null : { text: net < 0 ? 'Kurang' : 'Sisa', amount: Math.abs(net) };
    }, [data, currency, today, splits, excluded]);
  },
  'rekap-bulanan': function useLastMonth({ data, currency, today, excluded }) {
    return useFigure(() => {
      const last = monthlyRecaps(buildMonthlyTrend(data, { currency, today, months: 3, excluded }))[0];
      return last ? { text: 'Bulan lalu', amount: last.expense } : null;
    }, [data, currency, today, excluded]);
  },
  'rekap-mingguan': function useThisWeek({ data, currency, today, postings, splits, excluded }) {
    const first = firstWeekday(useWeekStart().setting);
    return useFigure(() => ({ text: 'Minggu ini', amount: weeklyRecap(data, currency, today, postings, splits, excluded, first).at(-1)!.total }),
      [data, currency, today, postings, splits, excluded, first]);
  },
  'rasio-tabungan': function useKept({ data, currency, today, excluded }) {
    return useFigure(() => {
      const { average } = savingsRates(buildMonthlyTrend(data, { currency, today, months: readSavingsRateRange(choiceStorage()), excluded }));
      return average === null ? null : { text: `${average}%` };
    }, [data, currency, today, excluded]);
  },
  'perkiraan-saldo': function useMonthEnd({ data, currency, today, postings, routines }) {
    const { debts } = useDebts();
    return useFigure(() => {
      const { forecast } = balanceForecast(data, currency, today, postings, data.demo ? {} : { routines, debts });
      return forecast === null ? null : forecast < 0 ? { text: 'Kurang', amount: -forecast } : { amount: forecast };
    }, [data, currency, today, postings, routines, debts]);
  },
  'perkiraan-pemasukan': function useNextIncome({ data, currency, today }) {
    return useFigure(() => {
      const next = incomeForecast(data, currency, today);
      return next.basis === 'none' ? null : { text: 'Bulan depan', amount: next.estimate };
    }, [data, currency, today]);
  },
  'umur-uang': function useAge({ data, currency, today }) {
    return useFigure(() => {
      const { age } = ageOfMoneyDetail(data, currency, today);
      return age === null ? null : { text: `${age} hari` };
    }, [data, currency, today]);
  },
  'biaya-harian': function usePerDay({ data, currency, today }) {
    return useFigure(() => {
      const cost = dailyCost(data, currency, today);
      return cost.spent ? { amount: cost.perDay } : null;
    }, [data, currency, today]);
  },
  'gak-biasa': function useUnusual({ data, currency, today }) {
    return useFigure(() => {
      const { total } = unusualExpenses(data, currency, today.slice(0, 7), today);
      return total ? { text: `${total} bulan ini` } : null;
    }, [data, currency, today]);
  },
  inflasi: function useInflation({ data, currency, today, postings, excluded }) {
    return useFigure(() => {
      const own = personalInflation(data, currency, today, postings, excluded);
      return own && { text: percentText(own.annual) };
    }, [data, currency, today, postings, excluded]);
  },
  'harga-per-pakai': function useItems({ currency }) {
    const { items } = useCostPerUse(), count = items.filter(item => item.currency === currency).length;
    return count ? { text: `${count} barang` } : null;
  },
  'jam-kerja': function useWage({ currency }) {
    const { value } = useWorkHours();
    return value?.currency === currency ? { text: 'Per jam', amount: value.wage } : null;
  },
  'laporan-sendiri': function useOwnReports() {
    const count = useCustomReports().rows.length;
    return count ? { text: `${count} laporan` } : null;
  },
  'semua-mata-uang': function useAllCurrencies({ data, today, postings }) {
    const { settings } = useReferenceRates();
    return useFigure(() => {
      const estimate = settings && estimateReferenceTotal(currentCurrencyBalances(data.state, today, postings), settings);
      return estimate?.kind === 'ok' ? { text: '≈', amount: estimate.total, currency: settings!.base } : null;
    }, [data, today, postings, settings]);
  },
  kekayaan: function useWorth({ data, currency, today, postings }) {
    const { assets } = useAssets(), { values } = useInvestmentValues(), { debts } = useDebts(), { holdings } = usePortfolio();
    return useFigure(() => {
      const total = netWorth(data.state, today, postings, values, assets, debts, holdings).find(row => row.currency === currency)?.total ?? null;
      return total === null ? null : total < 0 ? { text: 'Minus', amount: -total } : { amount: total };
    }, [data, currency, today, postings, values, assets, debts, holdings]);
  },
  portofolio: function useHoldings({ data, currency, today, postings }) {
    const { holdings } = usePortfolio();
    return useFigure(() => {
      if (!holdings.some(holding => holding.currency === currency)) return null;
      const row = netWorth(data.state, today, postings, {}, [], [], holdings).find(item => item.currency === currency);
      return row ? { amount: row.portfolio } : null;
    }, [data, currency, today, postings, holdings]);
  },
  bunga: function useInterest({ data }) {
    const { rows } = useWalletInterest(), count = rows.filter(row => data.state.wallets.some(wallet => wallet.id === row.walletId)).length;
    return count ? { text: `${count} dompet` } : null;
  },
  'saldo-minimum': function useMinimums({ data, postings }) {
    const { minimums } = useWalletMinimums();
    return useFigure(() => {
      const rows = walletMinimumRows(data, minimums, postings), below = rows.filter(row => row.state === 'below').length;
      return rows.length ? { text: below ? `${below} di bawah minimum` : 'Aman' } : null;
    }, [data, postings, minimums]);
  },
  'kunci-bulan': function useLocks() {
    const count = new Set(useMonthLocks().rows.map(row => row.month)).size;
    return count ? { text: `${count} bulan` } : null;
  },
  'ikon-kategori': function useIcons() {
    const count = useCategoryIcons().icons.length;
    return count ? { text: `${count} ikon` } : null;
  },
};
