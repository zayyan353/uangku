import { useMemo } from 'react';
import type { PlanId } from '../lib/planRows';
import { useCategoryIcons } from './useCategoryIcons';
import { useChallenge52 } from './useChallenge52';
import { useCostPerUse } from './useCostPerUse';
import { useCreditCards } from './useCreditCards';
import { useCustomReports } from './useCustomReports';
import { useDebts } from './useDebts';
import { useEmergencyFund } from './useEmergencyFund';
import { useEntryPlaces } from './useEntryPlaces';
import { useEvents } from './useEvents';
import { useFriendSplits } from './useFriendSplits';
import { useInvestmentValues } from './useInvestmentValues';
import { useKakeibo } from './useKakeibo';
import { useMerchantWatches } from './useMerchantWatches';
import { useMonthLocks } from './useMonthLocks';
import { useNeedsWants } from './useNeedsWants';
import { useNoSpend } from './useNoSpend';
import { usePayPeriod } from './usePayPeriod';
import { usePortfolio } from './usePortfolio';
import { useSaveRules } from './useSaveRules';
import { useSavingsGoals } from './useSavingsGoals';
import { useSavingTargets } from './useSavingTargets';
import { useScopeBudgets } from './useScopeBudgets';
import { useSemesterCosts } from './useSemesterCosts';
import { useWalletInterest } from './useWalletInterest';
import { useWalletMinimums } from './useWalletMinimums';
import { useWeeklyBudget } from './useWeeklyBudget';
import { useWorkHours } from './useWorkHours';

/**
 * MW-376: the parts of “Rencana” the owner has put something in, in any currency. A store that cannot be read counts as
 * used, so its row, whose page says what is wrong, does not disappear. Nothing about use itself is stored.
 */
export function useUsedPlans(): ReadonlySet<PlanId> {
  const stores: Partial<Record<PlanId, { raw: string | null }>> = {
    'anggaran-mingguan': useWeeklyBudget(), 'anggaran-tag': useScopeBudgets(), kebutuhan: useNeedsWants(), 'target-hemat': useSavingTargets(),
    'pantau-tempat': useMerchantWatches(), 'tanpa-jajan': useNoSpend(), 'kartu-kredit': useCreditCards(), gajian: usePayPeriod(),
    tabungan: useSavingsGoals(), 'dana-darurat': useEmergencyFund(), utang: useDebts(), patungan: useFriendSplits(), semester: useSemesterCosts(),
    acara: useEvents(), kebebasan: useInvestmentValues(), 'aturan-nabung': useSaveRules(), 'tantangan-52': useChallenge52(),
    'tempat-sering': useEntryPlaces(), refleksi: useKakeibo(), 'harga-per-pakai': useCostPerUse(), 'jam-kerja': useWorkHours(),
    'laporan-sendiri': useCustomReports(), portofolio: usePortfolio(), bunga: useWalletInterest(), 'saldo-minimum': useWalletMinimums(),
    'kunci-bulan': useMonthLocks(), 'ikon-kategori': useCategoryIcons(),
  };
  // Every store removes its key with the last thing in it, so a key that exists means something is there.
  const used = Object.entries(stores).filter(([, store]) => store.raw !== null).map(([id]) => id).join();
  return useMemo(() => new Set(used.split(',') as PlanId[]), [used]);
}
