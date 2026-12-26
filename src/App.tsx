import Modal, { ModalConflictContext, ModalOpenedContext } from './components/Modal';
import StartOwnModal from './components/StartOwnModal';
import { addCategoryPack, type CategoryPackId } from './lib/categoryPacks';
import ManualMergeModal from './components/ManualMergeModal';
import TransferPairFinder from './components/TransferPairFinder';
import { findTransferPairs, pairKey, transferFromPair, type TransferPairSuggestion } from './lib/transferPairFinder';
import TransactionModal, { type TxMode, type EntrySaveOptions } from './components/TransactionModal';
import { Activity, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight, CheckCheck, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp,
  AlertTriangle, Download, History, Info, Leaf, Plus,
  Tags, Wallet as WalletIcon, X,
} from 'lucide-react';
import {
  formatDate, formatMoney, makeId,
  walletBalanceAt,
  type Currency, type Entry, type State, type Wallet,
} from './lib/finance';
import { createEmptyState, prepareBackup, serializeBackup, type StoredData } from './lib/storage';
import { fullBackupExtraLabels, listWords, parseRestoreFile, restoreExtrasSentence, restoreFailure, RestoreRefusal } from './lib/fullBackup';
import { compareRestore, restoreComparisonCopy, restoreNeedsBackupFirst } from './lib/restoreComparison';
import { mergeManualEntries } from './lib/manualMerge';
import { backupFileCheckCopy, checkBackupFile, type BackupFileCheck } from './lib/backupFileCheck';
import { measureStorageUsage } from './lib/storageUsage';
import { describeFailure, failureClause } from './lib/failureText';
import { readNewLook, writeNewLook } from './lib/newLook';
import { NewLookContext } from './hooks/useNewLook';
import { longDay } from './lib/todayFigure';
import { addressForPage, pageFromHash, planFromHash } from './lib/pageRoute';
import { PLAN_ROWS, planHome, planRow, type PlanId } from './lib/planRows';
import type { PlanSource } from './hooks/usePlanFigures';
import { isQuickEntryHash, quickEntryFromHash, type QuickEntry } from './lib/quickEntry';
import SpendingPaceChart from './components/SpendingPaceChart';
import { spendingPace, spendingPaceBetween, type SpendingPace } from './lib/spendingPace';
import { staleStatements, walletFreshness } from './lib/walletFreshness';
import { dialogHistory } from './lib/dialogHistory';
import { monthOutsideView } from './lib/savedPeriod';
import { carryDemo } from './lib/demoTransition';
import type { CandidateOptions } from './lib/persistence';
import { budgetAlert, categoryBudgetRows, type BudgetMap, type TotalBudgets } from './lib/budgets';
import { useLanguage } from './hooks/useLanguage';
import { useBuildUpdate } from './hooks/useBuildUpdate';
import { useBudgetRollover } from './hooks/useBudgetRollover';
import { useMonthLocks } from './hooks/useMonthLocks';
import ReceiptPhotosField from './components/ReceiptPhotosField';
import FrequentPlacesCard from './components/FrequentPlacesCard';
import { useEntryPlaces } from './hooks/useEntryPlaces';
import { withEntryPlace } from './lib/entryPlaces';
import { useReceiptPhotos } from './hooks/useReceiptPhotos';
import { assertLockedMonthsUnchanged } from './lib/monthLocks';
import { rollBudgetLimits, setBudgetRollover } from './lib/budgetRollover';
import BudgetOverview from './components/BudgetOverview';
import BudgetRolloverToggle from './components/BudgetRolloverToggle';
import { applySuggestedBudgets, suggestBudgets, type BudgetSuggestions } from './lib/budgetSuggest';
import BudgetSuggest from './components/BudgetSuggest';
import { useLedgerStorage } from './hooks/useLedgerStorage';
import { useTransactionTemplates } from './hooks/useTransactionTemplates';
import { monthlyRoutines, type TransactionTemplate } from './lib/transactionTemplates';
import type { Settlement } from './lib/friendSplits';
import MonthlyRoutines from './components/MonthlyRoutines';
import { canRepeatEntry } from './lib/repeatEntry';
import { useBalanceChecks } from './hooks/useBalanceChecks';
import { balanceCheckedOn } from './lib/balanceChecks';
import RecoveryImportView from './components/RecoveryImportView';
import { preferredWallet, readPreferences, writePreferences } from './lib/preferences';
import { createHistoryIndex, monthLabel, previousMonth, sameDayLastMonth, sameDayLastYear, sameMonthLastYear, type HistoryPeriod } from './lib/historyView';
import { useRecentEntries, validHistoryWalletId } from './hooks/useHistoryView';
import { createHistoryStore, useHistoryValue } from './hooks/historyStore';
import TransactionsPage from './components/TransactionsPage';
import { SubcategoryTotals } from './components/SubcategoryTotals';
import { createPostingDateIndex, entryPostings } from './lib/transferPostings';
import { applySourcedEntryEdit, applySourcedBulkCategory, deleteSourcedEntry, saveTransferEntry } from './lib/sourceCommands';
import { executeTransferCommand } from './lib/transferCommands';
import StatementReview from './components/StatementReview';
import YearRecap from './components/YearRecap';
import AiSummaryExport from './components/AiSummaryExport';
import AgeOfMoneyCard from './components/AgeOfMoneyCard';
import FinancialIndependenceCard from './components/FinancialIndependenceCard';
import EmergencyFundCard from './components/EmergencyFundCard';
import type { CardTransfer } from './lib/cardTransfer';
import DebtsCard from './components/DebtsCard';
import SafeToSpendCard from './components/SafeToSpendCard';
import TodayAlerts from './components/TodayAlerts';
import TodayBills from './components/TodayBills';
import TodayCalendar from './components/TodayCalendar';
import TodayEntries from './components/TodayEntries';
import MoneyPage from './components/MoneyPage';
import QuickSheet from './components/QuickSheet';
import { PlanDetail, PlanList } from './components/PlanPage';
import PlanOthers, { PlanBack } from './components/PlanOthers';
import TodayHero from './components/TodayHero';
import PaySplitCard from './components/PaySplitCard';
import UpcomingStrip from './components/UpcomingStrip';
import SavingsGoalsCard from './components/SavingsGoalsCard';
import SaveRulesCard from './components/SaveRulesCard';
import Challenge52Card from './components/Challenge52Card';
import SavingTargetsCard from './components/SavingTargetsCard';
import SimpleOverviewNote from './components/SimpleOverviewNote';
import { useViewMode } from './hooks/useViewMode';
import { overviewMode, type OverviewMode } from './lib/viewMode';
import ReceiptSplitDialog from './components/ReceiptSplitDialog';
import { useReceiptSplits } from './hooks/useReceiptSplits';
import { useReportExclusions } from './hooks/useReportExclusions';
import { canExcludeFromReport, isExcludedFromReport, withReportExclusion } from './lib/reportExclusions';
import { activeReceiptSplit, staleReceiptSplit, withReceiptSplit } from './lib/receiptSplits';
import CategoryIconsCard from './components/CategoryIconsCard';
import { useCategoryIcons } from './hooks/useCategoryIcons';
import { categoryIconMap } from './lib/categoryIcons';
import DailyCostCard from './components/DailyCostCard';
import RoundUpCard from './components/RoundUpCard';
import WorkHoursCard from './components/WorkHoursCard';
import { masonryGrid, pairGrid } from './hooks/useMasonry';
import UnusualSpendingCard from './components/UnusualSpendingCard';
import CreditCardsCard from './components/CreditCardsCard';
import InterestCard from './components/InterestCard';
import SemesterCostsCard from './components/SemesterCostsCard';
import DueCalendarCard from './components/DueCalendarCard';
import NetWorthCard from './components/NetWorthCard';
import PortfolioCard from './components/PortfolioCard';
import CostPerUseCard from './components/CostPerUseCard';
import EventsCard from './components/EventsCard';
import PayPeriodCard from './components/PayPeriodCard';
import MerchantWatchCard from './components/MerchantWatchCard';
import FriendSplitsCard from './components/FriendSplitsCard';
import PersonalInflationCard from './components/PersonalInflationCard';
import KakeiboCard from './components/KakeiboCard';
import WeeklyBudgetCard from './components/WeeklyBudgetCard';
import NoSpendCard from './components/NoSpendCard';
import OwnDataFeaturesCard from './components/OwnDataFeaturesCard';
import MonthlyTrendPanel from './components/MonthlyTrendPanel';
import SavingsRateCard from './components/SavingsRateCard';
import RecurringPanel from './components/RecurringPanel';
import BalanceForecastCard from './components/BalanceForecastCard';
import IncomeForecastCard from './components/IncomeForecastCard';
import IncomeSourcesCard from './components/IncomeSourcesCard';
import CustomReportsCard from './components/CustomReportsCard';
import ScopeBudgetsCard from './components/ScopeBudgetsCard';
import MonthLocksCard from './components/MonthLocksCard';
import WalletMinimumCard from './components/WalletMinimumCard';
import WalletMinimumWarning from './components/WalletMinimumWarning';
import SpendingCalendar from './components/SpendingCalendar';
import TopMerchantsCard from './components/TopMerchantsCard';
import WeeklyRecapCard from './components/WeeklyRecapCard';
import WeekStory from './components/WeekStory';
import MonthlyRecapCard from './components/MonthlyRecapCard';
import { isYearRecapVisible } from './lib/yearRecap';
import { buildCashflowReport, type CashflowReport } from './lib/cashflowReport';
import { usePayPeriod } from './hooks/usePayPeriod';
import { payPeriodOf, payPeriodRange } from './lib/payPeriod';
import CurrencyBalances from './components/CurrencyBalances';
import CashflowOverview, { CashflowBalance, FoldHeader, useMobileOverview } from './components/CashflowOverview';
import WalletEditor from './components/WalletEditor';
import CurrencyManager from './components/CurrencyManager';
import { currencyInfo, currencyName } from './lib/currencyCatalog';
import { visibleCurrencyCodes, setVisibleCurrencies } from './lib/currencySettings';
import { archiveWallet, restoreWallet, createWallet, editWallet, deleteUnusedWallet, walletUsage, isWalletArchived, archivedReadOnlyEntryIds, assertArchivedWalletsUnchanged } from './lib/walletLifecycle';
import { PrivacyNotice } from './components/PrivacyNotice';
import { AccountMenu, AppSidebar, MobileFooter, MobileNav, pageLabel, type Page } from './components/AppNavigation';
import GuidePage, { GuideIntro, GuideTopics } from './components/GuidePage';
import { GuideSearchButton } from './components/GuideSearch';
import TransactionTable from './components/TransactionTable';
import AmountDetailModal from './components/AmountDetailModal';
import WalletsPage, { WalletSymbol, kindLabel } from './components/WalletsPage';
import WalletBalanceChart from './components/WalletBalanceChart';
import NeedsWantsCard from './components/NeedsWantsCard';
import { persistenceNotice, requestPersistentStorage, type PersistenceStatus } from './lib/storagePersistence';
import { LAST_BACKUP_KEY, REMINDER_DISMISSED_KEY, backupReminderReason, dismissReminder, lastBackupLabel, ledgerFingerprint, readLastBackup, readReminderDismissed, recordBackup } from './lib/backupReminder';
import { autoBackupNotice } from './lib/autoBackupFile';
import { decryptBackup, encryptBackup, isEncryptedBackup, MAX_ENCRYPTED_BACKUP_BYTES, WRONG_PASSPHRASE } from './lib/backupPassphrase';
import { PassphraseDialog } from './components/PassphraseDialog';
import ProfilesDialog from './components/ProfilesDialog';
import { useAutoBackupFile } from './hooks/useAutoBackupFile';
import { useStepSnapshot } from './hooks/useStepSnapshot';
import { snapshotDetail } from './lib/stepSnapshot';
import ThemePicker from './components/ThemePicker';
import { maskedMoney, PrivateAmount, PrivacyToggle, usePrivacyAmounts } from './components/PrivacyAmounts';
import CategoryManager from './components/CategoryManager';
import { isUnreadableCategorySettings } from './lib/categorySettingsRescue';
import CategoryAutomation from './components/CategoryAutomation';
import { CategorySettingsContext, useCategorySettings } from './hooks/useCategorySettings';
import { NewerVersionError, newerVersionMessage } from './lib/newerVersion';
import type { CategorySettings } from './lib/categorySettings';
import { applyBankDecisions, type BankCategoryAssignment as CategoryAssignment } from './lib/bankDecisions';
import { activeAccountState, isCashLinkedEntry, removeUnusedCashWallets } from './lib/cashScope';
import CashArchive from './components/CashArchive';
import { reviewCounts } from './lib/reviewStatus';
import { categoryColorIndex, categoryFoldSummary } from './lib/dashboardView';
import { deviceDay } from './lib/today';
import { downloadText } from './lib/downloadText';
import { canShareBackupFiles, shareFile, textFile } from './lib/shareFile';
import { currencyFlagEmoji, monthOptions, nextMonth, priorMonth } from './lib/monthOptions';
import { categoryRenameTargets, categoryUsage, type CategoryRename } from './lib/categoryRename';
import { incomeOnlyCategories } from './lib/categoryOrder';
import { renameCategoryExtras } from './lib/categoryRenameExtras';
import { BACKUP_EXTRAS_SAVED, browserLocks } from './lib/fullRestoreStorage';
import { changeProfiles, openProfile, profilesForScreen } from './lib/profileSwitch';
import { openProfileName, PROFILES_KEY } from './lib/profiles';
import { greeting, nicknameInitial, NICKNAME_KEY, readNickname, sanitizeNickname, writeNickname } from './lib/nickname';

const today = () => deviceDay();
const currencyFlag = currencyFlagEmoji;
const currencyLabel = (code: Currency) => currencyName(code);
const COLORS = ['#e4a06a', '#7da69b', '#a2b96c', '#a0a5d4', '#d7b568', '#d58e9f', '#8db8c9', '#b1b8ae'];

function backupFilename(kind: string): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0'), minutes = String(now.getMinutes()).padStart(2, '0');
  return `uangku-${kind}-${deviceDay(now)}-${hours}${minutes}.json`;
}

function downloadBackup(content: string, kind: string): string {
  const filename = backupFilename(kind);
  downloadText(content, filename);
  return filename;
}

export default function App() {
  // MW-326a: English or Turkish screen text, when chosen on this device.
  useLanguage();
  const ledger = useLedgerStorage();
  const original = ledger.newerLedger;
  const locked = original !== null;
  const [opened, setOpened] = useState(!locked);
  useEffect(() => { if (!locked) setOpened(true); }, [locked]);
  return <>
    {original !== null && <main className="main-content"><section className="panel">
      <h1>Uangku</h1>
      <p role="alert">{newerVersionMessage}</p>
      <div className="page-actions">
        <button className="button primary" onClick={() => window.location.reload()}>Muat ulang halaman</button>
        <button className="button secondary" onClick={() => downloadBackup(original, 'data-asli')}>Unduh data asli</button>
        {ledger.dirty && <button className="button secondary" onClick={() => downloadBackup(ledger.recoveryText(), 'cadangan')}>Unduh pekerjaan yang belum tersimpan</button>}
      </div>
    </section></main>}
    {(opened || !locked) && <Activity mode={locked ? 'hidden' : 'visible'}><LedgerApp ledger={ledger} /></Activity>}
  </>;
}

function LedgerApp({ ledger }: { ledger: ReturnType<typeof useLedgerStorage> }) {
  const { hidden } = usePrivacyAmounts();
  const displayMoney = (amount: number | bigint, code: Currency) => hidden ? maskedMoney(code) : formatMoney(amount, code);
  const categoryPreferences = useCategorySettings();
  const storedCategoryIcons = useCategoryIcons().icons;
  const categoryEmojis = useMemo(() => categoryIconMap(storedCategoryIcons), [storedCategoryIcons]);
  const [categoryManager, setCategoryManager] = useState<{ settings: CategorySettings; budgets: BudgetMap; budgetsError: string; totals: TotalBudgets; totalsError: string; unreadableRaw?: string } | null>(null);
  const categorySettingsBase = useRef<string | null>(null);
  const categoryBudgetsBase = useRef<string | null>(null);
  const categoryTotalsBase = useRef<string | null>(null);
  const [categoryAutomation, setCategoryAutomation] = useState<{ data: StoredData; token: string | null } | null>(null);
  const [preferences, setPreferences] = useState(readPreferences);
  const data = ledger.data;
  const transactionTemplates = useTransactionTemplates();
  const balanceChecks = useBalanceChecks();
  // MW-343b: months whose balance matched the bank; their money facts cannot change until they are unlocked.
  const monthLocks = useMonthLocks();
  const receiptPhotos = useReceiptPhotos();
  const entryPlaces = useEntryPlaces();
  const visibleCurrencies = useMemo(() => visibleCurrencyCodes(data), [data.metadata, data.state.wallets]);
  const [currencyManager, setCurrencyManager] = useState<{ data: StoredData; token: string | null } | null>(null);
  const storageError = ledger.error;
  const blocked = ledger.blocked;
  const editorBaseToken = useRef<string | null>(ledger.revisionToken);
  const mutationInFlight = useRef(false);
  const [clockDay, setClockDay] = useState(today);
  useEffect(() => {
    const check = () => setClockDay(today());
    const timer = window.setInterval(check, 30_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, []);
  // MW-364: the new look opens on “Hari ini”; its “Rencana” is the page the old look calls Ringkasan.
  const [newLook, setNewLook] = useState(readNewLook);
  const [page, setPage] = useState<Page>(() => pageFromHash(window.location.hash, newLook));
  /** MW-372: the row of “Rencana” that is open; null is the list, and any other page. */
  const [plan, setPlan] = useState<PlanId | null>(() => newLook ? planFromHash(window.location.hash) : null);
  const shownPlan = newLook && page === 'overview' && plan ? planRow(plan) : undefined;
  /** Where “Rencana” and “Dompet” were left when one of their rows was opened. */
  const listScrollY = useRef<Partial<Record<Page | PlanId, number>>>({});
  const [currency, setCurrency] = useState<Currency>(() => visibleCurrencies.includes(preferences.currency) ? preferences.currency : visibleCurrencies[0]);
  const shownCurrencyTabs = [...new Set([...visibleCurrencies, currency])].map(currencyInfo);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [cashflowWallet, setCashflowWallet] = useState('all');
  const [cashflowPeriod, setCashflowPeriod] = useState<'month' | 'all'>('month');
  const [lastHistoryScope, setLastHistoryScope] = useState<{ currency: Currency; month: string } | null>(null);
  const historyScrollY = useRef(0);
  const historyCurrency = page === 'transactions' ? currency : lastHistoryScope?.currency ?? currency;
  const historyMonth = page === 'transactions' ? month : lastHistoryScope?.month ?? month;
  useLayoutEffect(() => {
    window.scrollTo(0, page === 'transactions' ? historyScrollY.current : listScrollY.current[plan && page === 'overview' ? plan : page] ?? 0);
  }, [page, plan]);
  const [amountDetail, setAmountDetail] = useState<Entry | null>(null);
  /** MW-235a: the expense whose receipt is being split. */
  const [splitEntry, setSplitEntry] = useState<Entry | null>(null);
  const receiptSplits = useReceiptSplits();
  // MW-235a: the main report and the budgets count each line of a split receipt in its own category.
  const reportSplits = receiptSplits.setting ?? undefined;
  // MW-324a: transactions the owner left out of the report still count in every balance, not in categories, budgets or trends.
  const reportExclusions = useReportExclusions();
  const reportExcluded = reportExclusions.exclusions ?? undefined;
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [guideJump, setGuideJump] = useState<{ id: string } | undefined>();
  const [persistence, setPersistence] = useState<PersistenceStatus>('not-requested');
  const persistenceRequested = useRef(false);
  useEffect(() => {
    // Ask once per session, only for the user's own data (never for the demo).
    if (data.demo || persistenceRequested.current) return;
    persistenceRequested.current = true;
    setPersistence('checking');
    void requestPersistentStorage().then(setPersistence);
  }, [data.demo]);
  const [cashArchiveOpen, setCashArchiveOpen] = useState(false);
  const [pairFinderOpen, setPairFinderOpen] = useState(false);
  // MW-180: pairs set aside with "Bukan transfer" stay hidden for this visit only; nothing is stored.
  const [skippedPairs, setSkippedPairs] = useState<ReadonlySet<string>>(() => new Set());
  const cashCleanupAttempt = useRef<StoredData | null>(null);
  const [walletModal, setWalletModal] = useState<Wallet | 'new' | null>(null);
  const [walletPrompt, setWalletPrompt] = useState('');
  const [demoReview, setDemoReview] = useState<{ data: StoredData; token: string | null } | null>(null);
  /** MW-134: a chosen backup file and the stored data the merge is guarded to add to. */
  const [manualMerge, setManualMerge] = useState<{ file: StoredData; fileName: string; base: StoredData; token: string | null } | null>(null);
  const [walletView, setWalletView] = useState<'active' | 'archive'>('active');
  const walletEditorBase = useRef<{ data: StoredData; token: string | null; editingId?: string } | null>(null);
  const [txModal, setTxModal] = useState<{ type: TxMode; walletId?: string; existing?: Entry; template?: TransactionTemplate; repeat?: Entry; quick?: QuickEntry } | null>(null);
  // MW-370: “Catat” in the new look, and the record it stored last, which “Hari ini” answers for.
  const [quickSheet, setQuickSheet] = useState<{ walletId?: string } | null>(null);
  const [quickReceipt, setQuickReceipt] = useState<{ entry: Entry; currency: Currency } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; text: string; detail?: ReactNode; label: string; danger?: boolean; requireReason?: boolean; allowBankAnnotations?: boolean; extra?: { label: string; primary?: boolean; run: () => void }; action: (reason?: string, useBankAnnotations?: boolean) => void | Promise<void> } | null>(null);
  const [confirmReason, setConfirmReason] = useState('');
  const [confirmBankAnnotations, setConfirmBankAnnotations] = useState(false);
  useEffect(() => { setConfirmReason(''); setConfirmBankAnnotations(false); }, [confirm]);
  const [toast, setToast] = useState<{ text: string; error: boolean; inTransactionForm?: boolean; detail?: string; action?: { label: string; run: () => void }; undo?: () => void } | null>(null);
  const dismissPreviousSuccess = useCallback(() => setToast(current => current?.error ? current : null), []);
  const dismissToast = useCallback(() => {
    // Removing the focused receipt button must leave the keyboard in the open form.
    const dialog = document.activeElement?.closest('.transaction-receipt')?.closest('[role="dialog"]');
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    setToast(null);
  }, []);
  const restoreRef = useRef<HTMLInputElement>(null);
  const checkBackupRef = useRef<HTMLInputElement>(null);
  const [backupCheck, setBackupCheck] = useState<{ name: string; check: BackupFileCheck } | null>(null);
  // MW-108: the passphrase is asked for to lock a new full backup, or to open a chosen file before it is restored or checked.
  const [passphrasePrompt, setPassphrasePrompt] = useState<{ mode: 'create' } | { mode: 'open'; name: string; text: string; then: 'restore' | 'check' } | null>(null);
  const [passphraseBusy, setPassphraseBusy] = useState(false);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);
  const state = data.state;
  const activeState = useMemo(() => activeAccountState(state), [state]);
  const readOnlyEntryIds = useMemo(() => archivedReadOnlyEntryIds(data), [data]);
  const transferPairs = useMemo(() => data.demo ? [] : findTransferPairs(data, readOnlyEntryIds, { skipped: skippedPairs }), [data, readOnlyEntryIds, skippedPairs]);
  const availableWallets = useMemo(() => activeState.wallets.filter(wallet => !isWalletArchived(data, wallet.id)), [activeState.wallets, data.metadata]);
  const activeBankWallets = useMemo(() => availableWallets.filter(wallet => wallet.kind !== 'cash'), [availableWallets]);
  const archivedBankWallets = useMemo(() => state.wallets.filter(wallet => wallet.kind !== 'cash' && isWalletArchived(data, wallet.id)), [state.wallets, data.metadata]);
  const bankCurrencies = new Set([...activeBankWallets, ...archivedBankWallets].map(wallet => wallet.currency));
  const cashWallets = useMemo(() => state.wallets.filter(wallet => wallet.kind === 'cash'), [state.wallets]);
  const postingContext = useMemo(() => createPostingDateIndex(data.metadata), [data.metadata]);
  const undatedWallets = useMemo(() => new Set(state.entries.flatMap(entry => entryPostings(entry, postingContext).filter(posting => posting.date === null).map(posting => posting.walletId))), [state, postingContext]);
  /** `action` puts one button in the toast, for a success the user may want to follow. */
  const notify = (text: string, action?: { label: string; run: () => void }, undo?: () => void) => setToast({ text, error: false, ...(action ? { action } : {}), ...(undo ? { undo } : {}) });
  /** A failure stays on screen until it is closed; it is not styled or timed like a success. */
  const notifyError = (text: string, detail?: string) => { const shown = detail === undefined ? describeFailure(text) : { message: text, detail }; setToast({ text: shown.message, error: true, ...(shown.detail ? { detail: shown.detail } : {}) }); };
  // A toast that offers an action stays longer, so there is time to reach its button.
  // MW-294: while the pointer rests on the message or focus is inside it, it stays; the time starts again when both leave.
  const [toastHeld, setToastHeld] = useState(false);
  useEffect(() => { if (toast && !toast.error && !toastHeld) { const id = setTimeout(dismissToast, toast.action || toast.undo ? 10000 : 5500); return () => clearTimeout(id); } }, [toast, toastHeld, dismissToast]);
  useEffect(() => { if (!toast) setToastHeld(false); }, [toast]);
  useEffect(() => { writePreferences({ ...preferences, currency }); }, [preferences, currency]);
  useEffect(() => { setAmountDetail(null); }, [state]);
  async function persistCandidate(next: StoredData, options?: CandidateOptions & { replaceLedger?: boolean }): Promise<boolean> {
    if (mutationInFlight.current) return false;
    mutationInFlight.current = true;
    try {
      const { replaceLedger, ...writeOptions } = options ?? {};
      if (!replaceLedger) {
        assertArchivedWalletsUnchanged(writeOptions.expectedData ?? data, next);
        assertLockedMonthsUnchanged(writeOptions.expectedData ?? data, next, monthLocks.rows);
      }
      return await ledger.setCandidate(next, undefined, writeOptions);
    }
    finally { mutationInFlight.current = false; }
  }
  useEffect(() => {
    if (data.demo || blocked || ledger.dirty || ledger.pending || !ledger.supported || cashCleanupAttempt.current === data) return;
    const next = removeUnusedCashWallets(data);
    if (next === data) return;
    cashCleanupAttempt.current = data;
    void persistCandidate(next, { expectedData: data, expectedToken: ledger.revisionToken, automaticCashCleanup: true });
  }, [data, blocked, ledger.dirty, ledger.pending, ledger.supported, ledger.revisionToken]);
  async function retryDraft() {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    try { if (await ledger.retry()) { setTxModal(null); setQuickSheet(null); setWalletModal(null); setCategoryAutomation(null); notify('Pekerjaan berhasil tersimpan.'); } }
    finally { mutationInFlight.current = false; }
  }
  const update = async (next: State, expectedToken = ledger.revisionToken): Promise<boolean> => {
    try {
      const checked = prepareBackup({ ...data, state: next }).data;
      const ok = await persistCandidate(checked, { expectedData: data, expectedToken });
      if (!ok) notifyError('Perubahan belum tersimpan. Periksa pemberitahuan penyimpanan untuk melindungi pekerjaan lokal.');
      return ok;
    } catch (reason) { notifyError(reason instanceof Error ? reason.message : 'Perubahan belum bisa disimpan.'); return false; }
  };
  /** `saved` receives the text of `next` exactly as this save stored it, so a caller needs no serializeBackup(next) of its own. */
  async function saveDocument(next: StoredData, expectedToken = ledger.revisionToken, saved?: { token?: string }, reapply?: CandidateOptions['reapply']): Promise<boolean> {
    try {
      const ok = await persistCandidate(next, { expectedData: data, expectedToken, ...(saved ? { onSaved: (token: string) => { saved.token = token; } } : {}), ...(reapply ? { reapply } : {}) });
      if (!ok) notifyError('Perubahan belum tersimpan. Periksa pemberitahuan penyimpanan untuk melindungi pekerjaan lokal.');
      return ok;
    } catch (error) { notifyError(error instanceof Error ? error.message : 'Perubahan belum dapat disimpan.'); return false; }
  }
  async function runConfirmation() {
    if (!confirm || mutationInFlight.current || confirm.requireReason && !confirmReason.trim()) return;
    const request = confirm; setConfirm(null);
    // MW-331a: a restore keeps a copy of what is stored first, so the status reads as saving from the press on.
    setStepBusy(true);
    try { await request.action(confirmReason.trim(), confirmBankAnnotations); }
    catch (error) { notifyError(error instanceof Error ? error.message : 'Perubahan ditolak; catatan lama dipertahankan.'); }
    finally { setStepBusy(false); }
  }
  function openWallet(value: Wallet | 'new', prompt = '') {
    if (mutationInFlight.current || value !== 'new' && (value.kind === 'cash' || isWalletArchived(data, value.id))) return;
    walletEditorBase.current = { data, token: ledger.revisionToken, ...(value !== 'new' ? { editingId: value.id } : {}) };
    setWalletPrompt(prompt);
    setWalletModal(value);
  }
  function actualBalance(walletId: string): number | string {
    if (undatedWallets.has(walletId)) return 'Belum pasti: tanggal posting belum diketahui';
    try { return walletBalanceAt(state, walletId, clockDay, postingContext); }
    catch (error) { return error instanceof Error ? error.message : 'Saldo aktual belum tersedia'; }
  }
  function backupCurrent(recovery = false) {
    try {
      const text = ledger.recoveryText();
      if (blocked && !ledger.dirty) {
        const filename = downloadBackup(text, 'data-asli');
        notify(`Salinan mentah data asli diunduh sebagai ${filename}. Simpan file ini untuk pemulihan.`);
      } else if (recovery) {
        downloadText(text, 'uangku-pekerjaan-belum-tersimpan.json');
        notify('Pekerjaan yang belum tersimpan sudah diunduh.');
      } else {
        const filename = downloadBackup(text, 'cadangan');
        notify(`Cadangan diunduh sebagai ${filename}. Uji pemulihannya di salinan terpisah.`);
      }
    }
    catch (reason) { notifyError(reason instanceof Error ? reason.message : 'Cadangan belum dapat dibuat.'); }
  }
  const [lastBackup, setLastBackup] = useState(() => readLastBackup());
  const [reminderDismissedOn, setReminderDismissedOn] = useState(() => readReminderDismissed());
  useEffect(() => {
    // Another tab may record a newer backup.
    const sync = (event: StorageEvent) => {
      if (event.key === LAST_BACKUP_KEY || event.key === null) setLastBackup(readLastBackup());
      if (event.key === REMINDER_DISMISSED_KEY || event.key === null) setReminderDismissedOn(readReminderDismissed());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const lastBackupText = lastBackupLabel(lastBackup);
  const currentFingerprint = useMemo(() => ledger.revisionToken === null ? null : ledgerFingerprint(ledger.revisionToken), [ledger.revisionToken]);
  const reminderReason = data.demo || blocked || state.entries.length === 0 ? null : backupReminderReason({ lastBackup, currentFingerprint, now: Date.now(), today: clockDay, dismissedOn: reminderDismissedOn });
  // Measured again after each save and each time the privacy window opens; the other keys only change with those or are tiny.
  const storageUsage = useMemo(() => measureStorageUsage(), [ledger.revisionToken, categoryPreferences.raw, lastBackup, reminderDismissedOn, privacyOpen]);
  // One box at a time (MW-22): the storage warning goes first and the backup reminder waits; "Nanti saja" closes both for the day.
  // It waits behind a failed save, whose own box carries the download that works then, and it is satisfied by a backup of
  // exactly what is stored now; the next save brings it back.
  const storageWarning = !data.demo && !blocked && !ledger.dirty && !storageError && storageUsage?.level === 'warning' && reminderDismissedOn !== clockDay && lastBackup?.fingerprint !== currentFingerprint;
  // Import advice waits until the ledger is readable and saved and the other reminders are clear.
  const canShowOverviewReminder = (page === 'overview' || page === 'today') && !data.demo && !blocked && !ledger.dirty
    && !storageError && !storageWarning && !reminderReason && reminderDismissedOn !== clockDay;
  const staleWallets = useMemo(() => {
    if (!canShowOverviewReminder) return [];
    const names = new Map(availableWallets.map(wallet => [wallet.id, wallet.name]));
    return staleStatements(data, clockDay).flatMap(({ walletId, statementThrough }) => {
      const name = names.get(walletId);
      return name === undefined ? [] : [{ name, through: statementThrough }];
    });
  }, [canShowOverviewReminder, data, clockDay, availableWallets]);
  function closeReminder() {
    dismissReminder(clockDay);
    setReminderDismissedOn(clockDay);
  }
  /** MW-345b: every full backup carries the receipt photos, read fresh from IndexedDB. */
  async function fullBackupText() { return ledger.exportFullBackup(categoryPreferences.raw, await receiptPhotos.forBackup()); }
  async function backupAll() {
    // A successful full export proves the stored ledger equals this token. If the
    // token is stale, the fingerprint just differs later and errs toward reminding.
    const exportedToken = ledger.revisionToken;
    try {
      const text = await fullBackupText();
      const filename = downloadBackup(text, 'lengkap');
      if (exportedToken !== null && recordBackup(exportedToken)) setLastBackup(readLastBackup());
      notify(`Cadangan lengkap diunduh sebagai ${filename}. Dompet, transaksi, dan pengaturan kategori ada dalam satu file.`);
    } catch (reason) {
      notifyError(reason instanceof Error ? reason.message : 'Cadangan lengkap belum dapat dibuat.');
    }
  }
  /** MW-108: the same full backup as "Cadangkan semuanya", locked with a passphrase. The plain download stays the default. */
  async function backupLocked(passphrase: string) {
    const exportedToken = ledger.revisionToken;
    setPassphraseBusy(true); setPassphraseError(null);
    try {
      const text = await encryptBackup(await fullBackupText(), passphrase);
      const filename = downloadBackup(text, 'lengkap-berfrasa-sandi');
      if (exportedToken !== null && recordBackup(exportedToken)) setLastBackup(readLastBackup());
      setPassphrasePrompt(null);
      notify(`Cadangan berfrasa sandi diunduh sebagai ${filename}. Tanpa frasa sandinya, file ini tidak bisa dibuka.`);
    } catch (reason) {
      setPassphraseError(reason instanceof Error ? reason.message : 'Cadangan berfrasa sandi belum dapat dibuat.');
    } finally { setPassphraseBusy(false); }
  }
  async function openLocked(passphrase: string) {
    if (passphrasePrompt?.mode !== 'open') return;
    const { name, text, then } = passphrasePrompt;
    setPassphraseBusy(true); setPassphraseError(null);
    let opened: string;
    try { opened = await decryptBackup(text, passphrase); }
    catch (reason) {
      // A wrong passphrase leaves the dialog open for another try; any other refusal closes it and is shown like a restore refusal.
      setPassphraseBusy(false);
      const failure = restoreFailure(reason);
      if (reason instanceof Error && reason.message === WRONG_PASSPHRASE) { setPassphraseError(failure.message); return; }
      setPassphrasePrompt(null);
      if (then === 'check') setBackupCheck({ name, check: { readable: false, ...failure } });
      else notifyError(failure.message, failure.detail);
      return;
    }
    setPassphraseBusy(false); setPassphrasePrompt(null);
    if (then === 'check') await checkBackupText(name, opened);
    else offerRestore(opened, name);
  }
  // MW-100d: after a successful save the picked file is rewritten with the same full backup. It runs after the save and
  // apart from it, so a file problem is only reported. Sample data, an empty or unreadable profile and unsaved work never
  // reach the file, and "Cadangan terakhir" is left to the backups the user makes by hand.
  // MW-329b: each profile keeps its own copy, so taking a step back never brings another profile's records in.
  const [snapshotProfile] = useState(() => { const found = profilesForScreen(); return found.problem ? null : found.registry.open; });
  const stepSnapshot = useStepSnapshot(snapshotProfile);
  const [stepBusy, setStepBusy] = useState(false);
  const autoBackup = useAutoBackupFile({
    eligible: !data.demo && !blocked && ledger.supported && !ledger.dirty && !ledger.pending && ledger.revisionToken !== null && state.entries.length > 0,
    ledgerRaw: ledger.revisionToken, settingsRaw: categoryPreferences.raw, budgetsRaw: categoryPreferences.budgetsRaw, templatesRaw: transactionTemplates.raw,
    totalsRaw: categoryPreferences.totalsRaw,
    produce: fullBackupText,
    onProblem: problem => { if (problem.kind === 'failed') notifyError(problem.message, problem.detail); },
  });
  const autoBackupNote = autoBackup && autoBackupNotice(autoBackup.state);
  async function allowAutoBackup() {
    if (!autoBackup) return;
    if (await autoBackup.allow()) notify('Izin diberikan. Cadangan otomatis ke file berjalan lagi.');
    else notifyError('Izin menulis ke file cadangan belum diberikan, jadi filenya belum diperbarui. Catatan di browser tetap tersimpan.', '');
  }
  async function chooseAutoBackup() {
    if (!autoBackup) return;
    try {
      if (await autoBackup.choose()) notify('Cadangan otomatis aktif. File itu ditulis ulang setiap kali catatan berhasil disimpan.');
    } catch (reason) { notifyError(reason instanceof Error ? reason.message : 'File cadangan otomatis belum dapat dipilih.', reason instanceof Error && reason.cause instanceof Error ? reason.cause.message : ''); }
  }
  async function stopAutoBackup() {
    if (!autoBackup) return;
    try { await autoBackup.stop(); notify('Cadangan otomatis dihentikan. File yang sudah ada tidak dihapus.'); }
    catch { notifyError('Cadangan otomatis belum dapat dihentikan di browser ini. Coba lagi.', ''); }
  }
  const autoBackupWaiting = autoBackup?.state.status === 'needs-permission';
  useEffect(() => {
    // The browser may ask again after a restart, and only a click can answer it.
    if (autoBackupWaiting) notify('Cadangan otomatis ke file menunggu izin browser.', { label: 'Izinkan', run: () => void allowAutoBackup() });
  }, [autoBackupWaiting]);
  // MW-105c: offered only where the browser says it can share a JSON file; "Cadangkan semuanya" stays the download.
  const canShareBackup = useMemo(() => canShareBackupFiles(), []);
  async function sendBackupToShareSheet(file: File, exportedToken: string | null, freshTap = false) {
    const outcome = await shareFile(file);
    if (outcome === 'shared') {
      // Same limit as a download: the browser reports the sheet as completed, not that the file was kept.
      if (exportedToken !== null && recordBackup(exportedToken)) setLastBackup(readLastBackup());
      notify(`Cadangan lengkap dibagikan sebagai ${file.name}. Pastikan filenya tersimpan di tempat pribadi.`);
    } else if (outcome === 'cancelled') {
      notify('Berbagi dibatalkan, jadi cadangan belum tersimpan. “Cadangkan semuanya” tetap bisa dipakai untuk mengunduh.');
    } else if (outcome === 'needs-gesture' && !freshTap) {
      // Preparing the file used up the tap; the toast button shares the same file straight from a new tap.
      notify('Cadangan siap dibagikan.', { label: 'Bagikan sekarang', run: () => void sendBackupToShareSheet(file, exportedToken, true) });
    } else {
      notifyError('Cadangan belum dapat dibagikan dari browser ini. Pakai “Cadangkan semuanya” untuk mengunduhnya.');
    }
  }
  async function shareBackupAll() {
    const exportedToken = ledger.revisionToken;
    try {
      const file = textFile(await fullBackupText(), backupFilename('lengkap'));
      if (!file) { notifyError('Cadangan belum dapat dibagikan dari browser ini. Pakai “Cadangkan semuanya” untuk mengunduhnya.'); return; }
      await sendBackupToShareSheet(file, exportedToken);
    } catch (reason) {
      notifyError(reason instanceof Error ? reason.message : 'Cadangan lengkap belum dapat dibuat.');
    }
  }
  const currencyWallets = useMemo(() => activeState.wallets.filter(w => w.currency === currency), [activeState.wallets, currency]);
  const dashboardWallet = currencyWallets.find(wallet => wallet.id === cashflowWallet);
  const cashflowScope = dashboardWallet?.id ?? 'all';
  useEffect(() => { if (cashflowScope !== cashflowWallet) setCashflowWallet('all'); }, [cashflowScope, cashflowWallet]);
  const cashflowResult = useMemo<{ report?: CashflowReport; error?: string }>(() => {
    if (page !== 'overview') return {};
    try { return { report: buildCashflowReport(data, { currency, month, today: clockDay, period: cashflowPeriod, walletId: cashflowScope === 'all' ? undefined : cashflowScope, splits: reportSplits, excluded: reportExcluded }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Laporan arus rekening belum dapat dihitung dengan tepat.' }; }
  }, [data, currency, month, clockDay, cashflowPeriod, cashflowScope, page, reportSplits, reportExcluded]);
  // Last month's totals for the same scope, shown under the two cards as a point of comparison.
  // MW-190a: while this month is still running, last month is cut at the same day.
  const previousFlow = useMemo(() => {
    const before = previousMonth(month), current = cashflowResult.report;
    if (page !== 'overview' || cashflowPeriod !== 'month' || !before || !current || current.notStarted) return undefined;
    const through = sameDayLastMonth(month, clockDay);
    try {
      const report = buildCashflowReport(data, { currency, month: before, today: through ?? clockDay, period: 'month', walletId: cashflowScope === 'all' ? undefined : cashflowScope, splits: reportSplits, excluded: reportExcluded });
      if (!report.inflow && !report.outflow) return undefined;
      return {
        label: through ? `1–${formatDate(through)}` : monthLabel(before), partial: through !== null,
        inflow: report.inflow, outflow: report.outflow,
        income: report.incomeTotal, expense: report.categoryExpenseTotal,
      };
    } catch { return undefined; }
  }, [data, currency, month, clockDay, cashflowPeriod, cashflowScope, page, cashflowResult.report, reportSplits, reportExcluded]);
  // MW-223a: the same month a year earlier, for the same scope; cut at the same day while this month runs.
  const lastYearFlow = useMemo(() => {
    const before = sameMonthLastYear(month), current = cashflowResult.report;
    if (page !== 'overview' || cashflowPeriod !== 'month' || !before || !current || current.notStarted) return undefined;
    const through = sameDayLastYear(month, clockDay);
    try {
      const report = buildCashflowReport(data, { currency, month: before, today: through ?? clockDay, period: 'month', walletId: cashflowScope === 'all' ? undefined : cashflowScope, splits: reportSplits, excluded: reportExcluded });
      if (!report.incomeTotal && !report.categoryExpenseTotal) return undefined;
      return { label: through ? `1–${formatDate(through)}` : monthLabel(before), partial: through !== null, income: report.incomeTotal, expense: report.categoryExpenseTotal };
    } catch { return undefined; }
  }, [data, currency, month, clockDay, cashflowPeriod, cashflowScope, page, cashflowResult.report, reportSplits, reportExcluded]);
  // Read only on the wallets page: it walks every record once.
  const walletFreshnessRows = useMemo(() => {
    if (page !== 'wallets' || ledger.dirty || blocked) return null;
    return walletFreshness(data, clockDay);
  }, [page, ledger.dirty, blocked, data, clockDay]);
  const mobileOverview = useMobileOverview();
  const currencyBalances = <CurrencyBalances state={state} day={clockDay} postings={postingContext} demo={data.demo} />;
  const balanceCard = page === 'overview' && <CashflowBalance report={cashflowResult.report} currency={currency} month={month} period={cashflowPeriod}
    scope={dashboardWallet?.name ?? `Semua dompet ${currency}`} mobile={mobileOverview} demo={data.demo} />;
  const walletPageTotal = useMemo<number | string>(() => {
    if (page !== 'wallets') return '';
    try {
      const selected = currencyWallets.filter(wallet => isWalletArchived(data, wallet.id) === (walletView === 'archive'));
      if (selected.some(wallet => undatedWallets.has(wallet.id))) throw new Error('Tanggal posting belum diketahui');
      const total = selected.reduce((sum, wallet) => sum + BigInt(walletBalanceAt(state, wallet.id, clockDay, postingContext)), 0n);
      if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('overflow');
      return Number(total);
    } catch { return 'Belum dapat dipastikan; periksa tanggal atau saldo awal'; }
  }, [page, currencyWallets, data.metadata, walletView, state, postingContext, clockDay, undatedWallets]);
  const availableCurrencyWallets = currencyWallets.filter(wallet => !isWalletArchived(data, wallet.id));
  const archivedCurrencyWallets = currencyWallets.filter(wallet => isWalletArchived(data, wallet.id));
  const displayedWallets = walletView === 'active' ? availableCurrencyWallets : archivedCurrencyWallets;
  const overviewWallets = availableCurrencyWallets.slice(0, 4);
  const pendingReview = useMemo(() => reviewCounts(activeState.entries.filter(entry => !readOnlyEntryIds.has(entry.id))), [activeState.entries, data.metadata, readOnlyEntryIds]);
  const pendingCount = pendingReview.total;
  // MW-144b: the Transaksi list state lives in this store and TransactionsPage reads all of it; App reads only the
  // period, the review queue and the wallet, so a keystroke in the search box does not re-render App.
  const [historyStore] = useState(createHistoryStore);
  const historyPeriod = useHistoryValue(historyStore, current => current.historyPeriod);
  const reviewQueueOpen = useHistoryValue(historyStore, current => current.reviewQueueOpen);
  const historyWallet = useHistoryValue(historyStore, current => current.historyWallet);
  const isReviewQueue = page === 'transactions' && reviewQueueOpen;
  const historyIndex = useMemo(() => createHistoryIndex(activeState, postingContext), [activeState, postingContext]);
  const activityWalletId = page === 'overview' ? dashboardWallet?.id : page === 'transactions' ? validHistoryWalletId(data, activeState, historyWallet, reviewQueueOpen, historyCurrency) : undefined;
  const recentEntries = useRecentEntries(historyIndex, page === 'overview', currency, month, dashboardWallet?.id, cashflowPeriod);
  const newestEntries = useRecentEntries(historyIndex, page === 'today', currency, clockDay.slice(0, 7), undefined, 'all');
  function resetHistory() { openHistory('all', 'month'); setMonth(clockDay.slice(0, 7)); }
  const reportMonth = monthLabel(month);
  async function applyBulkCategory(selectedEntries: Entry[], category: string, confirmUnreviewed: boolean, clearSelection: () => void) {
    try {
      if (selectedEntries.some(entry => isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id))) throw Error('Histori cash lama atau dompet arsip bersifat baca saja. Pulihkan dompet bank/e-wallet untuk mengubahnya.');
      const next = applySourcedBulkCategory(data, selectedEntries.map(e => e.id), category, confirmUnreviewed);
      const before = data, stored: { token?: string } = {};
      if (!await saveDocument(next, undefined, stored)) return;
      const undo = plainEntries(selectedEntries.map(e => e.id)) ? () => void undoEdit(before, stored.token ?? serializeBackup(next), 'Perubahan kategori') : undefined;
      notify(`${selectedEntries.length} transaksi dirapikan.${confirmUnreviewed ? ' Jenis yang dipilih sudah dikonfirmasi.' : ' Jenis yang belum dicek tetap ditandai.'}`, undefined, undo);
      clearSelection();
    } catch (err) { notifyError(err instanceof Error ? err.message : 'Transaksi belum bisa dirapikan.'); }
  }
  /** One row of the review queue, categorised from its own picker; the type stays unconfirmed. */
  async function applyQuickCategory(entry: Entry, category: string) {
    if (mutationInFlight.current) return;
    try {
      if (isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id)) throw Error('Histori cash lama atau dompet arsip bersifat baca saja. Pulihkan dompet bank/e-wallet untuk mengubahnya.');
      const before = data, next = applySourcedBulkCategory(data, [entry.id], category, false), stored: { token?: string } = {};
      if (!await saveDocument(next, undefined, stored)) return;
      notify(`Kategori ${category} disimpan.`, undefined, plainEntries([entry.id]) ? () => void undoEdit(before, stored.token ?? serializeBackup(next), 'Perubahan kategori') : undefined);
    } catch (err) { notifyError(err instanceof Error ? err.message : 'Kategori belum bisa disimpan.'); }
  }
  function openCategoryManager() {
    if (mutationInFlight.current || categoryPreferences.recovering) return;
    categorySettingsBase.current = categoryPreferences.raw;
    categoryBudgetsBase.current = categoryPreferences.budgetsRaw;
    categoryTotalsBase.current = categoryPreferences.totalsRaw;
    setCategoryManager({ settings: categoryPreferences.settings, budgets: categoryPreferences.budgets, budgetsError: categoryPreferences.budgetsError,
      totals: categoryPreferences.totals, totalsError: categoryPreferences.totalsError,
      ...(isUnreadableCategorySettings(categoryPreferences.raw) ? { unreadableRaw: categoryPreferences.raw } : {}) });
  }
  async function saveCategorySettings(next: CategorySettings, budgets?: BudgetMap, renames: CategoryRename[] = [], totals?: TotalBudgets): Promise<boolean> {
    try {
      await categoryPreferences.save(next, categorySettingsBase.current, budgets ? { budgets, expectedRaw: categoryBudgetsBase.current } : undefined,
        totals ? { totals, expectedRaw: categoryTotalsBase.current } : undefined);
    } catch (error) { notifyError(error instanceof Error ? error.message : 'Pengaturan kategori belum tersimpan.'); return false; }
    setCategoryManager(null);
    const saved = budgets || totals ? 'Kategori, aturan, dan anggaran berhasil disimpan di browser ini.' : 'Kategori dan aturan berhasil disimpan di browser ini.';
    if (!renames.length) { notify(saved); return true; }
    // The settings are stored first. If the records cannot follow, they simply keep the old name, which is
    // the same outcome as choosing not to rename them; nothing financial depends on the order.
    try {
      for (const item of renames) await transactionTemplates.renameCategory(item.from, item.to);
      // MW-251: icons, groups, marks, targets and rules kept per category follow the new name too.
      const extras = await renameCategoryExtras(localStorage, browserLocks(), renames);
      for (const key of extras.changed) window.dispatchEvent(new StorageEvent('storage', { key }));
      if (extras.changed.length) window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
      const extrasNote = extras.failed.length ? ` Pengaturan ${extras.failed.join(', ')} belum ikut pindah ke nama baru; atur ulang di kartunya.` : '';
      let document = data, changed = 0, skipped = 0;
      for (const item of renames.filter(rename => rename.updateEntries)) {
        const targets = categoryRenameTargets(document, item.from);
        skipped += targets.readOnly;
        if (!targets.ids.length) continue;
        document = applySourcedBulkCategory(document, targets.ids, item.to, false); changed += targets.ids.length;
      }
      if (changed > 0 && !await persistCandidate(document, { expectedData: data, expectedToken: ledger.revisionToken })) throw new Error('penyimpanan catatan belum berhasil');
      notify(`${saved} ${changed > 0 ? `${changed} catatan lama ikut berganti nama kategori.` : 'Catatan lama tidak diubah.'}${skipped > 0 ? ` ${skipped} catatan baca saja (cash lama atau dompet arsip) tetap memakai nama lama.` : ''}${extrasNote}`);
    } catch (error) {
      // The cause sits inside this sentence, so validator wording is turned into a clause here and kept as the detail.
      const cause = failureClause(error instanceof Error ? error.message : 'penyebab tidak diketahui');
      notifyError(`Nama kategori sudah tersimpan, tetapi catatan lama atau template belum ikut berganti: ${cause.clause}. Catatan itu tetap memakai nama lama dan bisa diganti lewat kategori massal di Transaksi.`, cause.detail);
    }
    return true;
  }
  async function applyAutomaticCategories(assignments: CategoryAssignment[]): Promise<boolean> {
    if (!categoryAutomation || mutationInFlight.current) return false;
    try {
      const base = categoryAutomation;
      const next = applyBankDecisions(base.data, assignments);
      const ok = await persistCandidate(next, { expectedData: base.data, expectedToken: base.token });
      if (ok) { setCategoryAutomation(null); notify(`${assignments.length} kategori tersimpan.${assignments.some(item => item.confirmBankType) ? ' Mutasi bank yang dikenali sudah dikonfirmasi; saldo rekening tetap.' : ' Nominal dan jenis transaksi tetap.'}`); }
      return ok;
    } catch (error) { notifyError(error instanceof Error ? error.message : 'Kategori belum tersimpan.'); return false; }
  }
  const openCategoryAutomation = () => { if (!mutationInFlight.current) setCategoryAutomation({ data, token: ledger.revisionToken }); };
  const automationOff = ledger.pending || ledger.dirty || !ledger.supported || blocked || categoryPreferences.recovering;
  const categoryTools = <div className="category-toolbar"><button className="button secondary small" disabled={categoryPreferences.recovering} onClick={openCategoryManager}><Tags size={16} /> Kelola kategori</button><button className="button secondary small" aria-describedby="category-automation-help" disabled={automationOff} onClick={openCategoryAutomation}><CheckCheck size={16} /> Isi kategori otomatis</button><span className="field-help" id="category-automation-help">Kategori kosong & konfirmasi mutasi bank · semua periode</span>{categoryPreferences.error && <p className="notice warning">{categoryPreferences.error}</p>}</div>;
  // MW-189b: with a payday set, budgets count the pay period named after the shown month, or for the current
  // month the pay period today is in, as on the "Periode gajian" card. Without one, the calendar month.
  const payStartDay = usePayPeriod().setting?.startDay ?? 1;
  const budgetPay = useMemo(() => {
    if (data.demo || payStartDay <= 1) return null;
    const shown = cashflowPeriod === 'month' ? month : clockDay.slice(0, 7);
    try {
      const named = payPeriodRange(shown, payStartDay);
      return shown === clockDay.slice(0, 7) && named.start > clockDay ? payPeriodOf(clockDay, payStartDay) : named;
    } catch { return null; }
  }, [data.demo, payStartDay, cashflowPeriod, month, clockDay]);
  const payReport = useMemo<{ report?: CashflowReport; error?: string }>(() => {
    if (page !== 'overview' || !budgetPay) return {};
    try { return { report: buildCashflowReport(data, { currency, month: budgetPay.month, today: clockDay, period: 'month', startDay: payStartDay, splits: reportSplits, excluded: reportExcluded }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Laporan periode gajian belum dapat dihitung dengan tepat.' }; }
  }, [page, budgetPay, data, currency, clockDay, payStartDay, reportSplits, reportExcluded]);
  // The category panel follows the pay period only where budgets are shown: the month view of all accounts.
  const categoryResult = cashflowPeriod === 'month' && cashflowScope === 'all' && budgetPay ? payReport : cashflowResult;
  const categoryTotals = categoryResult.report?.categoryTotals ?? [];
  const categoryPace = (days: ReadonlyArray<readonly [string, number]>, limit: number) => categoryResult === payReport && budgetPay
    ? spendingPaceBetween(days, budgetPay.start, budgetPay.end, clockDay, limit) : spendingPace(days, month, clockDay, limit);
  // MW-233c: each category's sub-categories, for the rows under it on Ringkasan.
  const subcategoryRows = useMemo(() => {
    const rows = new Map<string, Array<[string, number]>>();
    for (const [category, name, amount] of categoryResult.report?.subcategoryTotals ?? []) {
      const list = rows.get(category) ?? []; list.push([name, amount]); rows.set(category, list);
    }
    return rows;
  }, [categoryResult.report]);
  const categoryExpenseTotal = categoryResult.report?.categoryExpenseTotal ?? 0;
  // Budgets are monthly limits across all wallets, so progress is shown only for that view.
  const monthlyBudgets = categoryPreferences.budgets[currency];
  const budgetsShown = cashflowPeriod === 'month' && cashflowScope === 'all';
  // MW-130d: one optional limit for all confirmed spending of the month, kept under its own key.
  const totalLimit = Object.hasOwn(categoryPreferences.totals, currency) ? categoryPreferences.totals[currency] : undefined;
  const budgetsHidden = !budgetsShown && ((!!monthlyBudgets && Object.keys(monthlyBudgets).length > 0) || totalLimit !== undefined);
  const budgetMonth = budgetPay?.month ?? (cashflowPeriod === 'month' ? month : clockDay.slice(0, 7));
  const budgetStartDay = budgetPay ? payStartDay : undefined;
  const budgetPeriodLabel = budgetPay ? `${formatDate(budgetPay.start)}–${formatDate(budgetPay.end)}` : monthLabel(budgetMonth);
  // MW-192a: with rollover on, last month's leftover adds to each category limit and its overspend takes off.
  const budgetRollover = useBudgetRollover();
  const rolloverOn = !data.demo && budgetRollover.rollover.includes(currency);
  // MW-193b: both walk whole months of the ledger, and only Ringkasan shows them, so other pages skip them.
  const rolledBudgets = useMemo(() => {
    if (page !== 'overview' || !rolloverOn || !monthlyBudgets) return null;
    try {
      const before = previousMonth(budgetMonth);
      const report = before ? buildCashflowReport(data, { currency, month: before, today: clockDay, period: 'month', startDay: budgetStartDay, splits: reportSplits, excluded: reportExcluded }) : null;
      return report && !report.notStarted ? rollBudgetLimits(monthlyBudgets, report.categoryTotals) : null;
    } catch { return null; }
  }, [page, rolloverOn, monthlyBudgets, budgetMonth, budgetStartDay, data, currency, clockDay, reportSplits, reportExcluded]);
  const activeBudgets = rolledBudgets?.limits ?? monthlyBudgets;
  // MW-220b: with a payday set, the 50/30/20 card reads the pay period, as on the "Periode gajian" card.
  const needsWantsPeriod = budgetsShown && budgetPay && payReport.report && !payReport.report.notStarted
    ? { start: budgetPay.start, end: budgetPay.end, income: payReport.report.incomeTotal, totals: payReport.report.categoryTotals } : null;
  // MW-193a: suggested limits from the three months before the shown one, and from last month alone.
  // MW-193b: the same suggestion fills the Anggaran tab of Kelola kategori, for whichever currency it shows.
  function lastPeriodLabel(before: string): string {
    if (!budgetStartDay) return `Pengeluaran ${monthLabel(before)}`;
    const range = payPeriodRange(before, budgetStartDay);
    return `Pengeluaran periode gajian ${formatDate(range.start)}–${formatDate(range.end)}`;
  }
  function budgetSuggestionsFor(currency: Currency): BudgetSuggestions | null {
    if (data.demo) return null;
    try {
      const months: Array<ReadonlyArray<readonly [string, number]>> = [];
      let cursor: string | null = budgetMonth;
      for (let step = 0; step < 3 && cursor; step += 1) {
        cursor = previousMonth(cursor);
        const report = cursor ? buildCashflowReport(data, { currency, month: cursor, today: clockDay, period: 'month', startDay: budgetStartDay, splits: reportSplits, excluded: reportExcluded }) : null;
        if (!report || report.notStarted) break;
        months.push(report.categoryTotals);
      }
      // Nothing to offer without earlier spending, so the panel stays out of the way.
      const average = suggestBudgets(months, currency);
      if (!Object.keys(average).length) return null;
      return {
        average: { label: months.length === 3 ? 'Rata-rata 3 bulan terakhir' : `Rata-rata ${months.length} bulan terakhir`, limits: average },
        lastMonth: { label: lastPeriodLabel(previousMonth(budgetMonth)!), limits: suggestBudgets(months.slice(0, 1), currency) },
      };
    } catch { return null; }
  }
  // budgetSuggestionsFor reads data, budgetMonth, budgetStartDay, clockDay, reportSplits and reportExcluded; only Ringkasan computes it (MW-193c).
  const budgetSuggestions = useMemo(() => page === 'overview' && budgetsShown ? budgetSuggestionsFor(currency) : null,
    [page, budgetsShown, currency, data, budgetMonth, budgetStartDay, clockDay, reportSplits, reportExcluded]);
  async function applyBudgetSuggestion(limits: Record<string, number>) {
    await categoryPreferences.save(categoryPreferences.settings, categoryPreferences.raw,
      { budgets: applySuggestedBudgets(categoryPreferences.budgets, currency, limits), expectedRaw: categoryPreferences.budgetsRaw });
  }
  const buildUpdate = useBuildUpdate();
  // Import can hold a file preview. Leave reloading to a deliberate action on another page.
  const showBuildUpdate = buildUpdate && page !== 'import' && !blocked && !ledger.dirty && !ledger.pending
    && !storageError && !storageWarning && !reminderReason && staleWallets.length === 0;
  // MW-369: “Hari ini” has a row of its own for this, about today's budget whatever month Rencana shows.
  const canShowBudgetWarning = page !== 'today' && canShowOverviewReminder && staleWallets.length === 0 && !showBuildUpdate;
  const budgetWarning = useMemo(() => {
    if (!canShowBudgetWarning || (!monthlyBudgets && totalLimit === undefined)) return null;
    try {
      const report = budgetPay ? payReport.report : budgetsShown ? cashflowResult.report : buildCashflowReport(data, { currency, month: budgetMonth, today: clockDay, period: 'month', splits: reportSplits, excluded: reportExcluded });
      if (!report || report.notStarted) return null;
      return budgetAlert(report.categoryTotals, activeBudgets, report.categoryExpenseTotal, totalLimit, budgetMonth, clockDay);
    } catch {
      // A monthly total outside the safe range cannot support a budget comparison.
      return null;
    }
  }, [canShowBudgetWarning, monthlyBudgets, activeBudgets, totalLimit, budgetPay, payReport.report, budgetsShown, cashflowResult.report, data, currency, budgetMonth, clockDay, reportSplits, reportExcluded]);
  const [allCategoriesShown, setAllCategoriesShown] = useState(false);
  // The category panel folds like the two cashflow panels; open by default, and the choice lasts while the app stays open.
  const [categoryPanelOpen, setCategoryPanelOpen] = useState(true);
  // Greeting name: typed text is kept as is while editing; the cleaned form is what gets stored and shown.
  const [nickname, setNickname] = useState(readNickname);
  const nicknameUnsaved = useRef(false);
  useEffect(() => {
    const changed = (event: StorageEvent) => { if (event.key === NICKNAME_KEY || event.key === null) setNickname(readNickname()); };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  function changeNickname(value: string) {
    setNickname(value);
    if (!writeNickname(value) && !nicknameUnsaved.current) { nicknameUnsaved.current = true; notify('Nama panggilan berlaku untuk sesi ini. Browser belum bisa menyimpannya.'); }
  }
  const avatarInitial = nicknameInitial(sanitizeNickname(nickname));
  // MW-329b (idea 50): several profiles in one browser. Each opens with a reload, so every part of the app reads one.
  const [profiles, setProfiles] = useState(() => profilesForScreen());
  const [profilesOpen, setProfilesOpen] = useState(false);
  const openProfileRef = useRef(profiles.registry.open);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== PROFILES_KEY && event.key !== null) return;
      const next = profilesForScreen();
      // Another tab opened another profile: this tab still holds the old one's records, so it starts over.
      if (!next.problem && next.registry.switching === undefined && next.registry.open !== openProfileRef.current) { window.location.reload(); return; }
      setProfiles(next);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  // MW-234a: Ringkasan shows every card (“Lengkap”, the default) or only the core ones (“Sederhana”).
  const viewMode = useViewMode();
  const shownOverviewMode = newLook ? 'lengkap' : overviewMode(viewMode.setting);
  function changeOverviewMode(next: OverviewMode) {
    if (next === shownOverviewMode) return;
    viewMode.save({ overview: next }).catch((error: unknown) => notifyError(error instanceof Error ? error.message : 'Mode tampilan belum tersimpan.'));
  }
  const shownTotalLimit = budgetsShown ? totalLimit : undefined;
  const categoryRows = categoryBudgetRows(categoryTotals, budgetsShown ? activeBudgets : undefined, allCategoriesShown ? Infinity : undefined);
  function startOwn() {
    if (mutationInFlight.current || ledger.dirty || !data.demo) return;
    const base = { data, token: ledger.revisionToken };
    if (!blocked) { setDemoReview(base); return; }
    if (base.token === null) {
      notifyError('Izinkan penyimpanan untuk situs ini lalu muat ulang agar data asli bisa dibaca.');
      return;
    }
    setConfirm({ title: 'Ganti data tersimpan yang tidak dapat dibaca?', text: 'Data asli di penyimpanan browser tidak dapat dibaca oleh versi ini. Yang terlihat hanyalah contoh sementara. Unduh data asli melalui tombol pemulihan terlebih dahulu. Jika dikonfirmasi, data tersimpan tersebut akan diganti dengan dompet kosong.', label: 'Ganti data tersimpan dengan dompet kosong', danger: true, action: () => finishStartOwn(base, undefined, true) });
  }
  async function finishStartOwn(base: { data: StoredData; token: string | null }, included?: ReadonlySet<string>, replaceBlocked = false, starterWalletIds?: readonly string[], pack: CategoryPackId | null = null) {
    if (mutationInFlight.current) return;
    if (data !== base.data || base.token !== ledger.revisionToken || blocked !== replaceBlocked) {
      setDemoReview(null);
      notifyError('Catatan berubah sejak pilihan dibuka. Periksa kembali catatan terbaru.');
      return;
    }
    try {
      const empty = createEmptyState();
      // "Mulai dari kosong" keeps only the starting wallets the user left ticked; with no choice given, all of them.
      const starters = starterWalletIds ? empty.wallets.filter(wallet => starterWalletIds.includes(wallet.id)) : empty.wallets;
      if (!included && !starters.length) throw new Error('Pilih setidaknya satu dompet awal.');
      const next: StoredData = included ? carryDemo(base.data, included) : { app: 'uangku', version: 1, demo: false, state: { ...empty, wallets: starters } };
      const ok = await persistCandidate(next, { replaceBlocked, replaceLedger: true, expectedData: base.data, expectedToken: base.token });
      if (!ok) return;
      const started = included ? `${next.state.entries.length} transaksi dibawa ke catatan pribadi.` : 'Dompet kosong berhasil tersimpan.';
      if (!pack) { notify(started); return; }
      // MW-338b: the pack chosen at the start goes into the category settings once the ledger is saved.
      try {
        if (categoryPreferences.error) throw new Error(categoryPreferences.error);
        const { settings: withPack, added, label } = addCategoryPack(categoryPreferences.settings, pack);
        if (added) await categoryPreferences.save(withPack, categoryPreferences.raw);
        notify(`${started} ${added ? `${added} kategori dari paket ${label} ditambahkan.` : `Semua kategori paket ${label} sudah ada.`}`);
      } catch (error) {
        notifyError(`${started} Paket kategori belum ditambahkan: ${error instanceof Error ? error.message : 'pengaturan kategori belum dapat disimpan.'} Tambahkan lewat Kelola kategori.`);
      }
    } catch (error) { notifyError(error instanceof Error ? error.message : 'Catatan belum dapat disimpan.'); }
    finally { setDemoReview(null); }
  }
  function openTx(type: TxMode, walletId = activityWalletId, template?: TransactionTemplate, repeat?: Entry, quick?: QuickEntry) {
    if (mutationInFlight.current) return;
    if (walletId && isWalletArchived(data, walletId)) { notify('Dompet diarsipkan. Pulihkan sebelum mencatat transaksi baru.'); return; }
    if (!availableWallets.length) { openWallet('new', 'Tambahkan satu dompet terlebih dahulu.'); return; }
    if (type === 'transfer' && availableWallets.length < 2) { openWallet('new', 'Transfer membutuhkan dua dompet.'); return; }
    if (type === 'adjustment' && walletId) {
      try { if (undatedWallets.has(walletId)) throw new Error('Tanggal posting belum diketahui.'); walletBalanceAt(state, walletId, today(), postingContext); }
    catch (error) { notifyError(error instanceof Error ? error.message : 'Saldo aktual belum dapat dipastikan.'); return; }
    }
    editorBaseToken.current = ledger.revisionToken;
    setTxModal({ type, walletId: walletId ?? preferredWallet(availableWallets, currency, preferences), ...(template ? { template } : {}), ...(repeat ? { repeat } : {}), ...(quick ? { quick } : {}) });
  }
  /**
   * MW-185a: a '#/catat?…' address (iPhone Shortcuts, the installed app's long-press shortcut) opens a new
   * expense or income form filled from it. The address is put back to the page first, so a reload or Back
   * does not open the form again; nothing is recorded until the user presses Simpan.
   */
  /** MW-370: + in the new look. Refuses what the full form refuses, and leaves the first wallet to it. */
  function openQuickSheet() {
    if (mutationInFlight.current) return;
    if (!availableWallets.length) { openTx('expense'); return; }
    editorBaseToken.current = ledger.revisionToken;
    setQuickReceipt(null);
    setQuickSheet({ walletId: activityWalletId && !isWalletArchived(data, activityWalletId) ? activityWalletId : preferredWallet(availableWallets, currency, preferences) });
  }
  /** The record is stored: the sheet closes, and the figure on “Hari ini” shows what is left. */
  function answerQuickRecord(entry: Entry, shown: Currency) {
    setQuickSheet(null);
    setQuickReceipt({ entry, currency: shown });
    if (page === 'today') window.scrollTo({ top: 0 }); else showPage('today');
  }
  /** Stores the work the browser refused before, which already holds this record. */
  async function retryQuickRecord(entry: Entry) {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    let done = false;
    try { done = await ledger.retry(); } finally { mutationInFlight.current = false; }
    if (!done) { notifyError('Perubahan belum tersimpan. Periksa pemberitahuan penyimpanan untuk melindungi pekerjaan lokal.'); return; }
    const used = state.wallets.find(wallet => wallet.id === entry.walletId)?.currency ?? currency;
    dismissToast();
    setCurrency(used);
    answerQuickRecord(entry, used);
  }
  /** Takes back the record “Catat” just stored, from the ledger as it is now, so later records stay. */
  async function undoQuickRecord(entry: Entry) {
    if (mutationInFlight.current) return;
    const kept = data.state.entries.find(item => item.id === entry.id);
    setQuickReceipt(null);
    if (!kept) return;
    if (await saveDocument(deleteSourcedEntry(data, entry.id, { reason: 'Pengguna mengurungkan catatan.', at: new Date().toISOString() }))) notify('Catatan dibatalkan.');
  }
  function openQuickEntry(): boolean {
    if (!isQuickEntryHash(window.location.hash)) return false;
    const hash = window.location.hash;
    try { window.history.replaceState(window.history.state, '', addressForPage(window.location.href, page, newLook, plan)); } catch { /* the form still opens */ }
    if (txModal || walletModal || mutationInFlight.current) { notify('Tutup formulir yang sedang terbuka, lalu buka alamat Catat cepat lagi.'); return true; }
    const wallets = availableWallets.filter(wallet => wallet.kind !== 'cash');
    const quick = quickEntryFromHash(hash, wallets, categoryPreferences.settings.names, activityWalletId ?? preferredWallet(availableWallets, currency, preferences));
    if (!quick) { openTx('expense'); return true; }
    openTx(quick.template.type, quick.template.walletId, undefined, undefined, quick);
    return true;
  }
  /** MW-196b: a settled share opens a filled form; the user picks the wallet and category and saves it themselves. */
  function recordSettlement(settlement: Settlement) {
    const walletId = preferredWallet(availableWallets, settlement.currency, preferences);
    const template: TransactionTemplate = { id: 'friend-settlement', name: 'Pelunasan patungan', type: settlement.type, walletId: walletId ?? '',
      currency: settlement.currency, category: 'Belum dikategorikan', amount: settlement.amount, note: settlement.note };
    openTx(settlement.type, walletId, undefined, undefined,
      { template, warnings: [], notice: 'Formulir diisi dari pelunasan patungan dengan tanggal hari ini. Pilih dompet dan kategori yang sesuai.' });
  }
  /**
   * MW-200b: a card's record button opens a filled transfer form with today's date. The user checks the wallets and
   * the amount and saves it themselves; nothing is recorded from the card.
   */
  function recordTransfer(fill: CardTransfer) {
    const sources = availableWallets.filter(wallet => wallet.id !== fill.toWalletId && wallet.currency === fill.currency);
    const walletId = preferredWallet(sources.length ? sources : availableWallets, fill.currency, preferences);
    const template: TransactionTemplate = { id: 'card-transfer', name: fill.name, type: 'transfer', walletId: walletId ?? '',
      ...(fill.toWalletId ? { toWalletId: fill.toWalletId } : {}), currency: fill.currency, category: '',
      ...(fill.amount ? { amount: fill.amount } : {}), note: fill.note };
    openTx('transfer', walletId, undefined, undefined, { template, warnings: [], notice: fill.notice });
  }
  // MW-133b: routines are the user's own reminders, so sample data shows none and marks none.
  const routines = useMemo(() => data.demo ? [] : monthlyRoutines(transactionTemplates.templates, clockDay), [data.demo, transactionTemplates.templates, clockDay]);
  function routineRecorded(id: string, day: string) {
    if (data.demo) return;
    transactionTemplates.markRecorded(id, day).catch(() => notifyError('Transaksi sudah tersimpan, tetapi tanda “sudah dicatat” pada rutin belum tersimpan. Rutin itu masih tampil belum dicatat bulan ini.', ''));
  }
  // "Mata uang lain…" in the new-wallet form: the form gives way to Kelola mata uang and returns when that closes.
  const resumeWalletForm = useRef(false);
  useEffect(() => {
    if (currencyManager || !resumeWalletForm.current) return;
    resumeWalletForm.current = false;
    openWallet('new');
  });
  function openCurrencyManager() {
    if (mutationInFlight.current) return;
    setCurrencyManager({ data, token: ledger.revisionToken });
  }
  async function saveCurrencyList(codes: Currency[]): Promise<boolean> {
    if (!currencyManager) return false;
    const base = currencyManager;
    const next = setVisibleCurrencies(base.data, codes);
    if (!await persistCandidate(next, { expectedData: base.data, expectedToken: base.token })) return false;
    if (!codes.includes(currency)) setCurrency(codes[0]);
    setCurrencyManager(null); notify('Daftar mata uang tersimpan. Dompet dan histori tetap utuh.'); return true;
  }
  async function saveWallet(wallet: Wallet): Promise<boolean> {
    const base = walletEditorBase.current;
    if (!base) throw new Error('Buka kembali formulir dompet.');
    if (base.editingId && !state.wallets.some(item => item.id === base.editingId)) throw new Error('Dompet sudah dihapus di tab lain. Isian belum disimpan; buka daftar terbaru.');
    if (base.editingId && isWalletArchived(data, base.editingId)) throw new Error('Dompet sudah diarsipkan. Pulihkan sebelum mengubahnya.');
    const next = base.editingId ? editWallet(base.data, wallet) : createWallet(base.data, wallet);
    if (!await persistCandidate(next, { expectedData: base.data, expectedToken: base.token })) return false;
    setWalletModal(null); setCurrency(wallet.currency); setWalletView('active'); notify('Dompet tersimpan.'); return true;
  }
  function requestWalletAction(wallet: Wallet, kind: 'archive' | 'restore' | 'delete', base = { data, token: ledger.revisionToken }) {
    if (mutationInFlight.current || ledger.pending || ledger.dirty || blocked || !ledger.supported) { notifyError('Selesaikan status penyimpanan sebelum mengubah dompet.'); return; }
    const usage = walletUsage(base.data, wallet.id);
    const details = kind === 'archive'
      ? `Dompet ${wallet.name} akan disimpan di Arsip. ${usage.entryCount} transaksi dan bukti sumber tetap utuh; saldo tetap masuk laporan. Pulihkan untuk mencatat atau mengubah histori lagi.`
      : kind === 'restore' ? `Dompet ${wallet.name} akan kembali tersedia untuk transaksi dan impor. Histori dan saldo tetap sama.`
      : `Hapus dompet kosong ${wallet.name}? Penghapusan hanya diizinkan jika saldo awal nol dan tidak ada transaksi, data bank, atau referensi histori.`;
    setWalletModal(null);
    setConfirm({ title: kind === 'archive' ? 'Arsipkan dompet?' : kind === 'restore' ? 'Pulihkan dompet?' : 'Hapus dompet kosong?', text: details, label: kind === 'archive' ? 'Arsipkan dompet' : kind === 'restore' ? 'Pulihkan dompet' : 'Hapus dompet', danger: kind === 'delete', action: async () => {
      const next = kind === 'archive' ? archiveWallet(base.data, wallet.id, new Date().toISOString()) : kind === 'restore' ? restoreWallet(base.data, wallet.id) : deleteUnusedWallet(base.data, wallet.id);
      if (await persistCandidate(next, { expectedData: base.data, expectedToken: base.token })) { setWalletView(kind === 'archive' && !newLook ? 'archive' : 'active'); notify(kind === 'archive' ? 'Dompet diarsipkan. Histori dan saldo tetap tersimpan.' : kind === 'restore' ? 'Dompet dipulihkan.' : 'Dompet kosong dihapus.'); }
    } });
  }
  async function saveEntry(entry: Entry, removeIds: string[], keepOpen = false, options?: EntrySaveOptions): Promise<boolean> {
    if (isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id) || isWalletArchived(data, entry.walletId) || !!entry.toWalletId && isWalletArchived(data, entry.toWalletId) || state.entries.some(item => removeIds.includes(item.id) && (isCashLinkedEntry(state, item) || readOnlyEntryIds.has(item.id)))) { notifyError('Histori cash lama atau dompet arsip bersifat baca saja. Pulihkan dompet bank/e-wallet untuk mengubahnya.'); return false; }
    const at = new Date().toISOString();
    const command = (base: StoredData) => entry.type === 'transfer'
      ? saveTransferEntry(base, entry, removeIds, { sourceDate: options?.sourceDate ?? entry.date, destinationDate: options?.destinationDate ?? entry.date, ...options, reason: options?.reason || 'Pengguna mencatat atau mencocokkan transfer.', at })
      : applySourcedEntryEdit(base, entry, removeIds, { reason: options?.reason ?? '', at });
    let next: StoredData;
    try { next = command(data); }
    catch (error) { notifyError(error instanceof Error ? error.message : 'Transaksi belum bisa disimpan.'); return false; }
    // MW-120c: a plain new expense, income or transfer does not depend on what else is stored, so after another tab's
    // save it is added again to the latest ledger instead of stopping at a conflict. An edit, a match that replaces
    // rows, a bank-sourced row or a balance adjustment (computed from the balance it saw) still stops there.
    // MW-181: a balance check's difference was computed from the balance it saw, so it is never re-added elsewhere.
    const isNewEntry = !options?.balanceCheck && !txModal?.existing && removeIds.length === 0 && !entry.sourceKey && ['expense', 'income', 'transfer'].includes(entry.type);
    const reapply = isNewEntry ? (latest: StoredData) => {
      if (latest.state.entries.some(item => item.id === entry.id)) throw new Error('Transaksi ini sudah tersimpan.');
      if (isWalletArchived(latest, entry.walletId) || !!entry.toWalletId && isWalletArchived(latest, entry.toWalletId)) throw new Error('Dompet transaksi ini diarsipkan di tab lain.');
      const result = command(latest);
      assertArchivedWalletsUnchanged(latest, result);
      assertLockedMonthsUnchanged(latest, result, monthLocks.rows);
      return result;
    } : undefined;
    const stored: { token?: string } = {};
    if (!await saveDocument(next, editorBaseToken.current, stored, reapply)) return false;
    editorBaseToken.current = stored.token ?? serializeBackup(next);
    // MW-181: after a saved balance check the records equal the typed balance, so the wallet card can say when.
    if (options?.balanceCheck && !data.demo) void balanceChecks.record(entry.walletId, entry.date);
    let shownCurrency = currency;
    if (!txModal?.existing && !entry.sourceKey) {
      const usedWallet = state.wallets.find(w => w.id === entry.walletId);
      if (usedWallet) {
        setPreferences(p => ({ ...p, lastWallets: { ...p.lastWallets, [usedWallet.currency]: usedWallet.id } }));
        setCurrency(usedWallet.currency);
        shownCurrency = usedWallet.currency;
      }
    }
    if (options?.quick) { answerQuickRecord(entry, shownCurrency); return true; }
    // A transaction dated outside the month on screen is saved but not in the list: the toast says where it went.
    const shownMonth = (page === 'transactions' ? historyPeriod === 'month' && !isReviewQueue : page === 'overview' && cashflowPeriod === 'month') ? month : null;
    const saved = shownMonth ? next.state.entries.find(item => item.id === entry.id) : undefined;
    const went = shownMonth && saved ? monthOutsideView(entryPostings(saved, next.metadata)
      .filter(posting => next.state.wallets.find(wallet => wallet.id === posting.walletId)?.currency === shownCurrency), shownMonth, activityWalletId) : null;
    const where = went ? ` di ${monthLabel(went)}` : '';
    if (keepOpen) {
      setToast({ text: `Tersimpan${where}. Lanjut catat berikutnya.`, error: false, inTransactionForm: true });
    } else {
      // The row that opened the form may have left the list; the effect below keeps focus from falling to the page.
      focusListStatus.current = !!txModal?.existing;
      setTxModal(null);
      const checkedWallet = options?.balanceCheck ? state.wallets.find(w => w.id === entry.walletId)?.name : undefined;
      // MW-209a: an edit of a row without bank data can be taken back from the same message. The form lists the row it
      // replaces; a second id means a pending row was paired into a transfer, which is not offered back.
      const before = data, savedToken = editorBaseToken.current;
      // MW-293: a pair joined from "Transfer antar dompet" goes back to its two rows the same way.
      const undoWhat = txModal?.existing ? (removeIds.length <= 1 ? 'Perubahan transaksi' : null) : options?.joinedPair ? 'Penggabungan transfer' : null;
      const undo = undoWhat && !options?.balanceCheck && !entry.sourceKey && plainEntries([...removeIds, entry.id])
        ? () => void undoEdit(before, savedToken, undoWhat) : undefined;
      notify(checkedWallet ? `Saldo ${checkedWallet} sudah sesuai. Selisihnya dicatat sebagai ${entry.type === 'expense' ? 'pengeluaran' : entry.type === 'income' ? 'pemasukan' : 'penyesuaian'}.`
        : entry.type === 'transfer' ? `Transfer tersimpan${where}. Kedua saldo sudah diperbarui.` : went ? `Tersimpan${where}.` : 'Transaksi tersimpan.',
        went ? { label: 'Lihat', run: () => showSavedMonth(went, shownCurrency, entry.id) } : undefined, undo);
    }
    return true;
  }
  /** MW-180: joins one confirmed pair from "Transfer antar dompet" with the same command as a pair chosen in the form. */
  async function joinTransferPair(pair: TransferPairSuggestion) {
    if (mutationInFlight.current) return;
    let entry: Entry;
    try { entry = transferFromPair(data, pair); }
    catch (error) { notifyError(error instanceof Error ? error.message : 'Pasangan transfer belum bisa digabung.'); return; }
    const debit = data.state.entries.find(row => row.id === pair.debitId)!, credit = data.state.entries.find(row => row.id === pair.creditId)!;
    editorBaseToken.current = ledger.revisionToken;
    await saveEntry(entry, [pair.debitId, pair.creditId], false, { reason: 'Pengguna mengonfirmasi pasangan dari daftar Transfer antar dompet.', sourceDate: debit.date, destinationDate: credit.date, declareDates: true, joinedPair: true });
  }
  /** Opens Transaksi on the month a saved transaction went to, with the filters that could hide it cleared, on the page that holds it. */
  function showSavedMonth(target: string, shown: Currency, entryId: string) {
    if (mutationInFlight.current) return;
    setCurrency(shown);
    openHistory('all', 'month');
    setMonth(target);
    historyStore.setEntryToShow({ id: entryId });
  }
  const focusListStatus = useRef(false);
  useEffect(() => {
    if (txModal || !focusListStatus.current) return;
    focusListStatus.current = false;
    // An edit can take the row out of the list (its date moved to another month). The button that opened the form
    // is gone then, and focus would be left on the page body: it goes to the list's status line instead.
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-testid="history-scope"]')?.focus();
  }, [txModal]);
  function editEntry(entry: Entry) {
    if (mutationInFlight.current) return;
    if (isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id)) { setAmountDetail(entry); return; }
    if (entry.type === 'adjustment') {
      try { if (undatedWallets.has(entry.walletId)) throw new Error('Tanggal posting belum diketahui.'); walletBalanceAt(state, entry.walletId, today(), postingContext); }
      catch (error) { notifyError(error instanceof Error ? error.message : 'Saldo aktual belum dapat dipastikan.'); return; }
    }
    editorBaseToken.current = ledger.revisionToken; setTxModal({ type: entry.type === 'unreviewed' ? (entry.amount > 0 ? 'income' : 'expense') : entry.type, existing: entry });
  }
  function deleteEntry(entry: Entry, expectedToken = ledger.revisionToken) {
    if (mutationInFlight.current) return;
    if (isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id)) { notifyError('Histori cash lama atau dompet arsip bersifat baca saja. Pulihkan dompet bank/e-wallet untuk mengubahnya.'); return; }
    const sourced = !!data.metadata?.links.some(link => link.entryId === entry.id);
    setConfirm({ title: 'Hapus transaksi ini?', text: sourced ? 'Interpretasi transaksi akan dihapus dari saldo. Data bank tetap disimpan, dan impor ulang memerlukan keputusan eksplisit agar tidak menggandakan transaksi.' : 'Saldo dompet akan dihitung ulang. Unduh cadangan bila catatan ini masih diperlukan.', label: 'Hapus transaksi', danger: true, requireReason: sourced, action: async (reason = '') => {
      const next = entry.type === 'transfer' ? executeTransferCommand(data, { kind: 'delete', entryId: entry.id, reason: reason || 'Pengguna menghapus transfer.', at: new Date().toISOString() }) : deleteSourcedEntry(data, entry.id, { reason: reason || 'Pengguna menghapus transaksi.', at: new Date().toISOString() });
      const stored: { token?: string } = {};
      if (!await saveDocument(next, expectedToken, stored)) return;
      // Only an entry without bank data is offered back: its deletion left nothing behind, so the document from before is the whole undo.
      if (sourced) notify('Transaksi dihapus; data mutasi bank yang tersedia tetap dipertahankan.');
      else { const before = data, deleted = stored.token ?? serializeBackup(next); notify('Transaksi dihapus.', { label: 'Urungkan', run: () => void undoDelete(before, deleted) }); }
    } });
  }
  /** MW-126b: writes back the document from before a deletion, only while the stored record is still the one that deletion left. */
  function undoDelete(before: StoredData, deleted: string) {
    return undoSave(before, deleted, { busy: 'Transaksi belum dikembalikan karena penyimpanan lain masih berjalan. Catat ulang transaksinya bila masih diperlukan.',
      saved: 'Transaksi dikembalikan.', changed: 'Catatan sudah berubah sejak transaksi itu dihapus, jadi penghapusannya tidak diurungkan. Catat ulang transaksinya bila masih diperlukan.',
      failed: 'Transaksi belum dikembalikan.' });
  }
  /** MW-209a: the same for an edit or a category change; the transaction goes back to how it was before that save. */
  function undoEdit(before: StoredData, saved: string, what: string) {
    return undoSave(before, saved, { busy: `${what} belum dibatalkan karena penyimpanan lain masih berjalan.`, saved: `${what} dibatalkan.`,
      changed: `Catatan sudah berubah lagi sejak itu, jadi ${what.toLocaleLowerCase('id-ID')} tidak dibatalkan. Ubah transaksinya langsung bila perlu.`,
      failed: `${what} belum dibatalkan.` });
  }
  async function undoSave(before: StoredData, replacedBy: string, words: { busy: string; saved: string; changed: string; failed: string }) {
    // The button is gone once pressed, so a press that cannot be carried out still gets an answer.
    if (mutationInFlight.current) { notifyError(words.busy, ''); return; }
    mutationInFlight.current = true;
    try {
      const result = await ledger.restorePrevious(before, replacedBy);
      if (result.status === 'saved') notify(words.saved);
      else if (result.status === 'changed') notifyError(words.changed, '');
      else if (result.status === 'failed') notifyError(`${words.failed} ${describeFailure(result.message).message}`, '');
    } finally { mutationInFlight.current = false; }
  }
  /** MW-209a: a save can be taken back only when no row in it carries bank data, whose records keep their own history. */
  const plainEntries = (ids: readonly string[]) => ids.every(id => !data.metadata?.links.some(link => link.entryId === id) && !data.state.entries.find(row => row.id === id)?.sourceKey);
  function unpairTransfer(entry: Entry) {
    if (mutationInFlight.current || isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id)) return;
    const token = editorBaseToken.current;
    setTxModal(null);
    setConfirm({ title: 'Pisahkan transfer menjadi dua mutasi?', text: 'Tanggal dan anotasi tiap sisi dipertahankan jika buktinya tersedia. Transfer lama tanpa bukti yang cukup akan ditolak; informasi yang hilang tidak akan ditebak.', label: 'Pisahkan transfer', requireReason: true, allowBankAnnotations: true, action: async (reason = '', useBankAnnotations = false) => {
      const next = executeTransferCommand(data, { kind: 'unpair', entryId: entry.id, destinationEntryId: makeId(), reason, at: new Date().toISOString(), ...(useBankAnnotations ? { useBankAnnotations: true } : {}) });
      if (await saveDocument(next, token)) notify('Transfer dipisahkan menjadi dua mutasi yang perlu ditinjau.');
    } });
  }
  async function importState(next: State, sourceDocument?: StoredData, walletId?: string): Promise<boolean> {
    setStepBusy(true);
    try {
      // The import view shows a thrown message under its preview and keeps the preview, so the import can be saved again.
      const waits = await keepBeforeStep('import');
      if (waits) throw new Error(waits);
      const saved = sourceDocument ? await saveDocument(sourceDocument) : await update(next);
      if (saved) { const wallet = next.wallets.find(item => item.id === walletId); if (wallet) setCurrency(wallet.currency); }
      return saved;
    } finally { setStepBusy(false); }
  }
  /**
   * MW-331a/b (idea 115): keeps what is stored now before a restore replaces it or an import adds to it. Resolves
   * null when the step may go on: the copy is kept, there is nothing of the owner's to keep, the step's own save will
   * refuse because another tab changed what is stored, or the copy failed but
   * a backup of exactly what is stored now was already downloaded. Otherwise resolves the reason the step waits.
   */
  async function keepBeforeStep(reason: 'restore' | 'import'): Promise<string | null> {
    if (blocked || data.demo || (data.state.wallets.length === 0 && data.state.entries.length === 0)) return null;
    let text: string;
    // The full backup is refused only when another tab changed the records or categories, or they cannot be read.
    // The step's own save then refuses too and says why, so the copy is not what holds it back.
    try { text = await ledger.exportFullBackup(categoryPreferences.raw); } catch { return null; }
    try { await stepSnapshot.keep(reason, text); return null; }
    catch {
      if (lastBackup && lastBackup.fingerprint === currentFingerprint) return null;
      return reason === 'restore'
        ? 'Salinan isi browser ini belum bisa disimpan, jadi cadangan belum dipulihkan. Pilih “Cadangkan semuanya” dulu, lalu pulihkan lagi.'
        : 'Salinan isi browser ini belum bisa disimpan, jadi impor belum disimpan. Pilih “Cadangkan semuanya” dulu, lalu simpan impornya lagi.';
    }
  }
  async function restoreMayGo(): Promise<boolean> {
    const waits = await keepBeforeStep('restore');
    if (waits) notifyError(waits);
    return !waits;
  }
  async function restore(file?: File) {
    if (!file) return;
    // A refusal of the previous file must not stay over the dialog, or pass for the answer to this one.
    setToast(null);
    try {
      if (ledger.pending || ledger.dirty || mutationInFlight.current) {
        throw new RestoreRefusal('Selesaikan penyimpanan atau unduh pekerjaan yang belum tersimpan sebelum memulihkan cadangan.');
      }
      if (file.size > MAX_ENCRYPTED_BACKUP_BYTES) throw new RestoreRefusal('Ukuran mentah file pemulihan maksimal 32 MiB.');
      const text = await file.text();
      // MW-108: a locked backup asks for its passphrase first; the rest of the restore is the same as for a plain file.
      if (isEncryptedBackup(text)) { setPassphraseError(null); setPassphrasePrompt({ mode: 'open', name: file.name, text, then: 'restore' }); return; }
      offerRestore(text, file.name);
    } catch (err) { const failure = restoreFailure(err); notifyError(failure.message, failure.detail); }
    finally { if (restoreRef.current) restoreRef.current.value = ''; }
  }
  function offerRestore(text: string, fileName: string) {
    try {
      if (ledger.pending || ledger.dirty || mutationInFlight.current) {
        throw new RestoreRefusal('Selesaikan penyimpanan atau unduh pekerjaan yang belum tersimpan sebelum memulihkan cadangan.');
      }
      const backup = parseRestoreFile(text);
      if (backup.kind === 'full' && categoryPreferences.newerVersion) throw new NewerVersionError();
      const { ledger: restored } = backup;
      const counts = `${restored.state.wallets.length} dompet, ${restored.state.entries.length} transaksi`;
      const options = { replaceBlocked: true, replaceLedger: true, expectedData: data, expectedToken: ledger.revisionToken };
      // Compared once per chosen file, against the same data the restore is guarded to replace. A blocked browser shows a placeholder, not its own records.
      const comparison = compareRestore(blocked ? null : data, restored), comparisonCopy = restoreComparisonCopy(comparison), backupForward = restoreNeedsBackupFirst(comparison);
      // What would be lost comes first: on a short phone screen the end of this box is below the fold.
      const comparisonBox = <p className={`notice${backupForward ? ' warning' : ''}`} role={backupForward ? 'note' : undefined} data-testid="restore-comparison"><span>{backupForward ? <><strong>{comparisonCopy.difference}</strong> {comparisonCopy.counts}</> : <>{comparisonCopy.counts}{comparisonCopy.difference && <> {comparisonCopy.difference}</>}</>}</span></p>;
      // MW-134: the third way out adds the file's typed records instead of replacing anything. Only for the user's own readable records.
      const mergeBase = { file: restored, fileName, base: data, token: ledger.revisionToken };
      const detail = blocked || data.demo ? comparisonBox : <>{comparisonBox}<div className="manual-merge-offer"><p className="confirm-copy">Mencatat di dua perangkat? Kamu bisa hanya menambahkan catatan manual dari file ini tanpa mengganti isi browser.</p><button type="button" className="button secondary" disabled={ledger.pending} onClick={() => { if (mutationInFlight.current) return; setConfirm(null); setManualMerge(mergeBase); }}>Gabungkan catatan manual…</button></div></>;
      // The dialog stays open: the download only reads, so the restore can still be confirmed or cancelled afterwards.
      const backupFirst = { label: 'Cadangkan dulu', primary: backupForward, run: () => { if (blocked || data.demo) backupCurrent(); else void backupAll(); } };
      if (backup.kind === 'full') {
        const settings = backup.categorySettings;
        const { totalBudgets, referenceRates, investmentValues, debts, savingsGoals, creditCards, assets, categoryIcons, events, payPeriod, budgetRollover, merchantWatches, friendSplits, workHours, emergencyFund, officialInflation, portfolio, kakeibo, saveRules, challenge52, savingTargets, weeklyBudgets, viewMode, costPerUse, receiptSplits: restoredReceiptSplits, noSpend, needsWants, walletMinimums, balanceChecks, subscriptionMarks, valueHistory, reportExclusions, walletGroups, cardInstallments, cardExtras, walletInterest, semesterCosts, customReports, scopeBudgets, monthLocks, weekStart, places, photos } = backup, extras = fullBackupExtraLabels(backup);
        setConfirm({
          title: 'Pulihkan cadangan lengkap?',
          text: `${counts}, ${settings.names.length} kategori, dan ${settings.rules.length} aturan dari file akan menggantikan catatan dan pengaturan kategori di browser ini.${extras.length ? ` ${restoreExtrasSentence(extras)}` : ''} Cadangkan isi saat ini dulu jika masih diperlukan.`,
          detail: extras.length > 3 ? <>{detail}<details className="restore-extras" data-testid="restore-extras"><summary>Lihat semua {extras.length} isian lain</summary><p className="field-help">{listWords(extras).replace(/^./, first => first.toUpperCase())}.</p></details></> : detail,
          label: 'Pulihkan semuanya', danger: true, extra: backupFirst,
          action: async () => {
            if (!(await restoreMayGo())) return;
            const saved = await persistCandidate(restored, {
              ...options, restoreCategories: { settings, expectedRaw: categoryPreferences.raw, ...(backup.budgets ? { budgets: backup.budgets } : {}), ...(backup.templates ? { templates: backup.templates } : {}),
                ...(totalBudgets ? { totalBudgets } : {}), ...(referenceRates ? { referenceRates } : {}), ...(investmentValues ? { investmentValues } : {}), ...(debts ? { debts } : {}), ...(savingsGoals ? { savingsGoals } : {}), ...(creditCards ? { creditCards } : {}), ...(assets ? { assets } : {}), ...(categoryIcons ? { categoryIcons } : {}), ...(events ? { events } : {}), ...(payPeriod ? { payPeriod } : {}), ...(budgetRollover ? { budgetRollover } : {}), ...(merchantWatches ? { merchantWatches } : {}), ...(friendSplits ? { friendSplits } : {}), ...(workHours ? { workHours } : {}), ...(emergencyFund ? { emergencyFund } : {}), ...(officialInflation ? { officialInflation } : {}), ...(portfolio ? { portfolio } : {}), ...(kakeibo ? { kakeibo } : {}), ...(saveRules ? { saveRules } : {}), ...(challenge52 ? { challenge52 } : {}), ...(savingTargets ? { savingTargets } : {}), ...(weeklyBudgets ? { weeklyBudgets } : {}), ...(viewMode ? { viewMode } : {}), ...(costPerUse ? { costPerUse } : {}), ...(restoredReceiptSplits ? { receiptSplits: restoredReceiptSplits } : {}), ...(noSpend ? { noSpend } : {}), ...(needsWants ? { needsWants } : {}), ...(walletMinimums ? { walletMinimums } : {}), ...(balanceChecks ? { balanceChecks } : {}), ...(subscriptionMarks ? { subscriptionMarks } : {}), ...(valueHistory ? { valueHistory } : {}), ...(reportExclusions ? { reportExclusions } : {}), ...(walletGroups ? { walletGroups } : {}), ...(cardInstallments ? { cardInstallments } : {}), ...(cardExtras ? { cardExtras } : {}), ...(walletInterest ? { walletInterest } : {}), ...(semesterCosts ? { semesterCosts } : {}), ...(customReports ? { customReports } : {}), ...(scopeBudgets ? { scopeBudgets } : {}), ...(monthLocks ? { monthLocks } : {}), ...(weekStart ? { weekStart } : {}), ...(places ? { places } : {}) },
            });
            if (saved) {
              setLastBackup(readLastBackup());
              // MW-345b: photos live in IndexedDB, so they follow once the stored values are in. A file without photos leaves them as they are.
              if (photos) {
                try { await receiptPhotos.replaceAll(photos); }
                catch {
                  notifyError('Cadangan lengkap dipulihkan, tetapi foto bukti dari file belum tersimpan di browser ini. Foto lama tetap ada. Pulihkan file yang sama sekali lagi untuk mencoba.');
                  return;
                }
              }
              notify('Cadangan lengkap dipulihkan. Transaksi dan pengaturan kategori sudah tersimpan. Isi sebelumnya bisa dibalikin dari menu akun.');
            }
            else notifyError('Cadangan lengkap belum dipulihkan. Periksa status penyimpanan sebelum mencoba lagi.');
          },
        });
      } else {
        setConfirm({
          title: 'Pulihkan cadangan?',
          text: `${counts} akan menggantikan catatan di browser ini. Pengaturan kategori dan aturan pribadi tetap dipakai. Cadangkan catatan saat ini dulu jika masih diperlukan.`,
          detail, label: 'Pulihkan data', danger: true, extra: backupFirst,
          action: async () => {
            if (!(await restoreMayGo())) return;
            if (await persistCandidate(restored, options)) notify('Cadangan berhasil dipulihkan dan tersimpan. Isi sebelumnya bisa dibalikin dari menu akun.');
          },
        });
      }
    } catch (err) { const failure = restoreFailure(err); notifyError(failure.message, failure.detail); }
  }
  /** MW-134: one controller write that adds the chosen records, guarded by the stored data the file was compared with. */
  async function mergeManual(ids: readonly string[]) {
    if (!manualMerge || mutationInFlight.current) return;
    const { base, token, file } = manualMerge;
    let next: StoredData;
    try { next = mergeManualEntries(base, file, ids, new Date().toISOString()); }
    catch (error) { notifyError(error instanceof Error ? error.message : 'Catatan belum bisa digabung.'); return; }
    try {
      if (await persistCandidate(next, { expectedData: base, expectedToken: token })) {
        setManualMerge(null);
        notify(`${ids.length} catatan manual ditambahkan dari file. Catatan lain di browser ini tidak berubah.`);
      } else notifyError('Catatan belum digabung. Periksa status penyimpanan, lalu pilih file itu lagi.');
    } catch (error) { notifyError(error instanceof Error ? error.message : 'Catatan belum digabung; catatan lama dipertahankan.'); }
  }
  /** MW-105d: validates a saved backup file and compares it with what is stored. Reads only: nothing is written or recorded. */
  async function checkBackup(file?: File) {
    if (!file) return;
    setToast(null);
    try {
      // The comparison is against stored records, so it waits for a save in progress or unsaved work.
      if (ledger.pending || ledger.dirty || mutationInFlight.current) { notifyError('Selesaikan penyimpanan dulu, lalu uji file cadangan lagi.'); return; }
      if (file.size > MAX_ENCRYPTED_BACKUP_BYTES) { setBackupCheck({ name: file.name, check: { readable: false, message: 'Ukuran mentah file pemulihan maksimal 32 MiB.', detail: '' } }); return; }
      const text = await file.text();
      // MW-108: a locked file is checked after its passphrase opens it.
      if (isEncryptedBackup(text)) { setPassphraseError(null); setPassphrasePrompt({ mode: 'open', name: file.name, text, then: 'check' }); return; }
      await checkBackupText(file.name, text);
    } catch { notifyError('File itu belum dapat dibaca dari perangkat ini. Coba pilih lagi.'); }
    finally { if (checkBackupRef.current) checkBackupRef.current.value = ''; }
  }
  async function checkBackupText(name: string, text: string) {
    if (ledger.pending || ledger.dirty || mutationInFlight.current) { notifyError('Selesaikan penyimpanan dulu, lalu uji file cadangan lagi.'); return; }
    // The full backup of what is stored now, read through the controller; without it only presence is compared.
    let fullBackup: string | null = null;
    if (!blocked && !data.demo) { try { fullBackup = await fullBackupText(); } catch { fullBackup = null; } }
    setBackupCheck({ name, check: checkBackupFile(text, { browser: blocked ? null : data, fullBackup, settingsNewer: categoryPreferences.newerVersion }) });
  }
  const backupCheckCopy = backupCheck && backupFileCheckCopy(backupCheck.check);
  const titles: Record<Page, [string, string]> = newLook ? { today: [longDay(clockDay), ''], overview: ['Rencana', ''], wallets: ['Dompet', ''], transactions: ['Transaksi', ''], import: ['Impor mutasi', ''], guide: ['Panduan', ''] } : { today: ['', ''], overview: [greeting(sanitizeNickname(nickname)), 'Uangmu di mana-mana. Catatannya cukup di sini.'], wallets: ['Semua dompetmu.', 'Rekening dan e-wallet. Cash tidak dibukukan.'], transactions: ['Catatan kecil, lebih tenang.', 'Lihat uang yang masuk, keluar, dan berpindah.'], import: ['Biar file yang bantu.', 'Kurangi ketik satu-satu. Mulai dari mutasi rekening.'], guide: ['Cara pakai Uangku.', 'Semua fitur, langkah demi langkah. Cari nama tombol yang kamu lihat.'] };
  function navigate(next: Page, nextPlan: PlanId | null = null) {
    // MW-377: the archive is a side page of the new “Dompet”, so the menu always leads to the active wallets.
    if (newLook && next === 'wallets' && !mutationInFlight.current) setWalletView('active');
    if (mutationInFlight.current || next === page && (next !== 'overview' || nextPlan === plan)) return;
    showPage(next, nextPlan);
  }
  function openPlan(id: PlanId) {
    if (mutationInFlight.current) return;
    // A page that is opened starts at its top; the lists on the way to it keep their place.
    listScrollY.current = { ...listScrollY.current, [plan && page === 'overview' ? plan : page]: window.scrollY, [id]: 0 };
    // Budgets are limits over all accounts and one month, so their pages do not follow what was picked on “Uang masuk dan keluar”.
    if (id !== 'arus') { setCashflowWallet('all'); setCashflowPeriod('month'); }
    showPage('overview', id);
  }
  /** Changes the page; the address follows in the effect below. */
  function showPage(next: Page, nextPlan: PlanId | null = null) {
    if (next !== 'overview' && next !== navPage) listScrollY.current = {};
    setPlan(nextPlan);
    if (next !== 'today') setQuickReceipt(null);
    if (page === 'transactions') {
      setLastHistoryScope({ currency, month });
      historyScrollY.current = window.scrollY;
    }
    if (next === 'transactions' && lastHistoryScope) {
      if (visibleCurrencies.includes(lastHistoryScope.currency) || activeState.wallets.some(wallet => wallet.currency === lastHistoryScope.currency)) {
        setCurrency(lastHistoryScope.currency);
      }
      setMonth(lastHistoryScope.month);
    }
    setPage(next);
  }
  /** MW-364: only the screen changes. The first page of one look is not a page of the other, so it moves along. */
  function changeNewLook(on: boolean) {
    if (mutationInFlight.current || on === newLook) return;
    if (!writeNewLook(on)) notify('Pilihan tampilan belum bisa disimpan di browser ini, jadi hanya berlaku sampai halaman ditutup.');
    setNewLook(on);
    showPage(on ? 'today' : page === 'today' ? 'overview' : page);
  }
  /** Puts the page's address in the history. Every write goes through the dialog history, which also holds the entry Back closes a dialog on. */
  function writeAddress() {
    dialogHistory().showPage(addressForPage(window.location.href, page, newLook, plan));
  }
  // The page is part of the address: a reload stays on it, and Back and Forward move between pages
  // instead of leaving the app. Only a real change of page adds a history entry.
  useEffect(() => {
    if (pageFromHash(window.location.hash, newLook) !== page || newLook && page === 'overview' && planFromHash(window.location.hash) !== plan) writeAddress();
  }, [page, plan, newLook]);
  const followAddress = useRef(() => {});
  followAddress.current = () => {
    // Back with a dialog open closes the dialog and leaves the address where it was (src/lib/dialogHistory.ts).
    dialogHistory().moved();
    if (openQuickEntry()) return;
    const next = pageFromHash(window.location.hash, newLook);
    const nextPlan = newLook ? planFromHash(window.location.hash) : null;
    if (next === page && (next !== 'overview' || nextPlan === plan)) return;
    // A save is running and the page must not change under it: put the address back to where the app is.
    if (mutationInFlight.current) writeAddress();
    else showPage(next, nextPlan);
  };
  useEffect(() => {
    // Scroll restoration belongs to the active entry. A typed hash or Back can activate an entry in auto mode.
    const useAppScroll = () => {
      if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    };
    useAppScroll();
    const follow = () => {
      useAppScroll();
      followAddress.current();
    };
    window.addEventListener('popstate', follow);
    window.addEventListener('hashchange', follow);
    // Inputs may consume Escape before it bubbles here (for example when cancelling a rename).
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && dialogHistory().closeTop()) event.preventDefault();
    };
    document.addEventListener('keydown', escape);
    dialogHistory().start();
    return () => {
      window.removeEventListener('popstate', follow);
      window.removeEventListener('hashchange', follow);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  // MW-185a: the app was opened on a quick-entry address. After the history keeper has started.
  useEffect(() => { openQuickEntry(); }, []);
  function openHistory(walletId: string, period: HistoryPeriod, scope: 'history' | 'review' = 'history') {
    if (mutationInFlight.current) return;
    historyScrollY.current = 0;
    setPage('transactions'); historyStore.resetHistoryFilters(walletId, period, scope);
  }
  // A ledger without a single entry gets a way in instead of panels of Rp 0.
  const startGuide = !data.demo && activeState.entries.length === 0 ? <section className="panel start-guide" data-testid="start-guide" aria-labelledby="start-guide-title"><div className="panel-header"><div><h2 id="start-guide-title">Mulai dari sini</h2><p>Hitungan saldo dan rincian arus muncul setelah ada catatan pertama.</p></div></div><ol className="start-steps">
    <li><span className="start-step-text"><strong>Isi saldo awal dompet</strong><span>Tulis saldo yang ada sekarang supaya angka berikutnya berangkat dari titik yang benar.</span></span><button className="button secondary small" onClick={() => navigate('wallets')}>Buka Dompet</button></li>
    <li><span className="start-step-text"><strong>Catat transaksi pertama</strong><span>Satu catatan kecil sudah cukup untuk memulai.</span></span><button className="button secondary small" onClick={() => openTx('expense')}><Plus size={16} /> Catat sekarang</button></li>
    <li><span className="start-step-text"><strong>Atau impor mutasi rekening</strong><span>Biar file dari bank yang mengisi catatannya.</span></span><button className="button secondary small" onClick={() => navigate('import')}>Buka Impor mutasi</button></li>
  </ol><p className="field-help guide-hint">Mau tahu fitur lain? <button type="button" className="text-link" onClick={() => navigate('guide')}>Baca panduan</button></p></section> : undefined;
  /** From a category row on Ringkasan: the same wallet and period, searched by the category's name. */
  function openCategoryHistory(name: string) {
    if (mutationInFlight.current) return;
    openHistory(cashflowScope, cashflowPeriod);
    // A real category gets the category filter; "Biaya transfer" is not one, so it falls back to search.
    if (categoryPreferences.settings.names.includes(name)) historyStore.setHistoryCategory(name); else historyStore.setQuery(name);
  }
  /** Review nudge and latest entries; on phones they follow the cashflow cards instead of closing the page. */
  const pendingBanner = pendingCount > 0 && <button className="pending-banner" onClick={() => openHistory('all', 'all', 'review')}><span className="pending-icon"><CircleHelp size={18} /></span><span className="pending-banner-copy"><strong>{pendingCount} catatan bisa dirapikan nanti</strong><span>{[pendingReview.type > 0 && `${pendingReview.type} jenis perlu dicek`, pendingReview.category > 0 && `${pendingReview.category} kategori belum diisi`].filter(Boolean).map(reason => `${reason}. `).join('').replace(/\. (?=\d)/g, ' · ')}Saldo sudah tercatat.</span></span><span className="pending-cta">Cek catatan</span></button>;
  const overviewRecent = <>{pendingBanner}
    {!startGuide && <section className="panel transactions-panel"><div className="panel-header"><div><h2>Transaksi terbaru</h2><p>{dashboardWallet?.name ?? `Semua dompet ${currency}`} · {cashflowPeriod === 'all' ? 'Semua periode' : reportMonth}</p></div><button className="text-link" onClick={() => openHistory(cashflowScope, cashflowPeriod)}>Semua transaksi</button></div><TransactionTable entries={recentEntries.slice(0, 5)} state={state} data={data} onEdit={editEntry} onDetail={setAmountDetail} /></section>}</>;
  // On a phone the Ringkasan reads top-down in the order things depend on each other:
  // currency, balance, scope and period, money in and out. Banners and the month field follow that order.
  // The untouched sample is not "unsaved work"; a demo the user has added to and stored keeps its real status.
  const sampleOnly = data.demo && ledger.revisionToken === null;
  // MW-100b: a refused persist() is said beside the save label; a save problem keeps that space for itself.
  const persistenceNote = sampleOnly || ledger.dirty || storageError || blocked ? null : persistenceNotice(persistence);
  // Counted only while Kelola kategori is open: how many editable records each name has.
  const categoryUsageNow = useMemo(() => categoryManager ? categoryUsage(data) : {}, [categoryManager, data]);
  const categoryIncomeOnly = useMemo(() => categoryManager ? incomeOnlyCategories(data.state.entries) : [], [categoryManager, data]);
  /** MW-377: the wallets of every currency at once; the archive keeps its own page, one currency at a time. */
  const moneyPage = newLook && page === 'wallets' && walletView === 'active';
  const navPage: Page = shownPlan ? planHome(shownPlan) : page;
  const phoneOverview = mobileOverview && page === 'overview' && !newLook;
  const currencyTabs = <div className="currency-tabs tab-group" role="group" aria-label="Mata uang">{shownCurrencyTabs.map(c => <button key={c.code} className={`currency-tab ${currency === c.code ? 'active' : ''}`} onClick={() => setCurrency(c.code)} aria-label={`${c.code === 'TRY' ? 'TL' : c.code} ${currencyName(c.code)}`} aria-pressed={currency === c.code}>{currencyFlag(c.code) && <span className="currency-flag" aria-hidden="true">{currencyFlag(c.code)}</span>}<span className="currency-code">{c.code === 'TRY' ? 'TL' : c.code}</span><span className="currency-label">{currencyName(c.code)}{!visibleCurrencies.includes(c.code) ? ' · riwayat' : ''}</span></button>)}</div>;
  // MW-394: the new look has the currencies beside the title, and only where the page follows them.
  const headTabs = newLook && (page === 'overview' || page === 'transactions' && !isReviewQueue);
  const currencyManageButton = <button className="button secondary small currency-manage-button" onClick={openCurrencyManager}>Kelola mata uang</button>;
  // One control for the period: step a month, pick any month, or switch to the whole ledger.
  const periodAll = page === 'overview' ? cashflowPeriod === 'all' : page === 'transactions' ? historyPeriod === 'all' : false;
  const monthChoices = useMemo(() => monthOptions(clockDay, month, state.entries.map(entry => entry.date)), [clockDay, month, state.entries]);
  function choosePeriod(value: string) {
    const next = value === 'all' ? 'all' as const : 'month' as const;
    if (page === 'overview') setCashflowPeriod(next);
    if (page === 'transactions') { historyStore.periodBeforeSearch.current = null; historyStore.setHistoryPeriod(next); }
    if (value !== 'all') setMonth(value);
  }
  const monthControl = page !== 'wallets' && page !== 'today' && page !== 'import' && page !== 'guide' ? <div className="month-stepper" role="group" aria-label="Periode laporan"><button type="button" className="icon-button" aria-label="Bulan sebelumnya" disabled={periodAll} onClick={() => setMonth(priorMonth(month))}><ChevronLeft size={16} /></button><label className="date-pill"><History size={16} aria-hidden="true" /><select aria-label={page === 'transactions' ? 'Periode transaksi' : 'Bulan laporan'} value={periodAll ? 'all' : month} onChange={e => choosePeriod(e.target.value)}><option value="all">Seluruh catatan</option>{monthChoices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><button type="button" className="icon-button" aria-label="Bulan berikutnya" disabled={periodAll} onClick={() => setMonth(nextMonth(month))}><ChevronRight size={16} /></button></div> : null;
  const versionNotice = showBuildUpdate && <div className={data.demo ? undefined : 'backup-reminder'} role="status" data-testid="build-update">
    <strong>Versi baru tersedia.</strong>{' '}
    <button className={data.demo ? 'text-link' : 'button ghost small'} onClick={() => {
      if (!document.querySelector('[aria-modal="true"]') && !mutationInFlight.current) window.location.reload();
    }}>Muat ulang</button>
  </div>;
  const banners = <>
      {storageWarning ? <div
        className="backup-reminder"
        role="status"
        data-testid="storage-warning"
      >
        <span className="demo-banner-icon">
          <AlertTriangle size={18} />
        </span>
        <div className="demo-banner-copy">
          <strong>Ruang penyimpanan browser terpakai {storageUsage.percent}%.</strong>
          <span>Bila penuh, simpan atau impor berikutnya ditolak; catatan yang sudah tersimpan tetap utuh. Unduh cadangan lengkap sekarang.</span>
        </div>
        <button
          className="button ghost small"
          onClick={() => void backupAll()}
        >Cadangkan sekarang</button>
        <button
          className="button ghost small"
          onClick={closeReminder}
        >Nanti saja</button>
      </div> : reminderReason &&
      <div
        className="backup-reminder"
        role="status"
        data-testid="backup-reminder"
        data-reason={reminderReason}
      >
        <span className="demo-banner-icon">
          <Download size={18} />
        </span>
        <div className="demo-banner-copy">
          <strong>{reminderReason === 'never' ? 'Belum ada cadangan lengkap.' : 'Sudah lebih dari 7 hari sejak cadangan terakhir.'}</strong>
          <span>{reminderReason === 'never' ? newLook ? 'Catatan hanya tersimpan di browser ini.' : 'Catatan hanya tersimpan di browser ini. Unduh satu file cadangan supaya tidak hilang bila data situs terhapus.' : 'Catatan sudah berubah sejak itu. Unduh cadangan lengkap yang baru.'}</span>
        </div>
        <button
          className="button ghost small"
          onClick={() => void backupAll()}
        >Cadangkan sekarang</button>
        <button
          className="button ghost small"
          onClick={closeReminder}
        >Nanti saja</button>
      </div>}
      {staleWallets.length > 0 && (
        <div className="backup-reminder statement-reminder" role="status" data-testid="statement-reminder" data-wallets={staleWallets.length}>
          <span className="demo-banner-icon"><History size={18} /></span>
          <div className="demo-banner-copy">
            <strong>{staleWallets.length === 1
              ? `Mutasi ${staleWallets[0].name} baru tersimpan sampai ${formatDate(staleWallets[0].through)}.`
              : `Mutasi ${staleWallets.length} dompet belum menjangkau bulan lalu.`}</strong>{' '}
            <span>{staleWallets.length === 1
              ? 'Impor mutasi yang lebih baru supaya catatan dompet itu tidak tertinggal.'
              : `${staleWallets.map(wallet => `${wallet.name} sampai ${formatDate(wallet.through)}`).join(' · ')}. Impor mutasi yang lebih baru supaya catatannya tidak tertinggal.`}</span>
          </div>
          <button className="button ghost small" onClick={() => navigate('import')}>Impor mutasi</button>
          <button className="button ghost small" onClick={closeReminder}>Nanti saja</button>
        </div>
      )}
      {!data.demo && versionNotice}
      {budgetWarning && <div className="backup-reminder" role="status" data-testid="budget-warning">
        <span className="demo-banner-icon"><AlertTriangle size={18} /></span>
        <div className="demo-banner-copy">
          <strong>{budgetWarning.name === undefined ? 'Batas seluruh pengeluaran' : `Anggaran ${budgetWarning.name}`} {budgetWarning.status === 'over' ? 'melewati batas' : budgetWarning.spent === budgetWarning.limit ? 'habis' : 'hampir habis'}.</strong>
          <span>{budgetPay ? `Periode gajian ${budgetPeriodLabel}` : budgetPeriodLabel} · semua rekening {currency}. Pengeluaran terkonfirmasi {displayMoney(budgetWarning.spent, currency)} dari {displayMoney(budgetWarning.limit, currency)}.{budgetWarning.others > 0 && (budgetWarning.name === undefined ? ` Ada ${budgetWarning.others} anggaran kategori yang juga mencapai 80% atau lebih.` : ` Ada ${budgetWarning.others} ${budgetWarning.withTotal ? 'batas' : 'kategori'} lain yang juga mencapai 80% atau lebih.`)}</span>
        </div>
        <button className="button ghost small" onClick={closeReminder}>Nanti saja</button>
      </div>}
      {data.demo && <div className="demo-banner">
        <span className="demo-banner-icon"><Info size={18} /></span>
        <div className="demo-banner-copy">
          <strong>Kenalan dulu pakai data contoh.</strong>
          <span className={blocked ? 'demo-banner-alert' : page === 'import' ? 'demo-banner-import' : 'demo-banner-detail'}>{blocked ? 'Penyimpanan perlu dipulihkan. Yang tampil adalah contoh sementara.' : page === 'import' ? 'Mulai dengan data sendiri sebelum mengimpor mutasi asli.' : 'Transaksi yang kamu tambahkan di sini bisa dibawa saat mulai memakai data sendiri.'}</span>
          {versionNotice}
          <div><span>Punya file cadangan?</span>{' '}<button type="button" className="text-link" onClick={() => restoreRef.current?.click()}>Pulihkan cadangan</button></div>
          {page !== 'guide' && <GuideIntro onOpenGuide={() => navigate('guide')} />}
        </div>
        <button className="button ghost small" disabled={ledger.pending || ledger.dirty} onClick={startOwn}>Mulai pakai data sendiri</button>
      </div>}
  </>;
  // MW-293: while "Transfer antar dompet" is open, its messages sit inside the dialog, so Urungkan is reachable by keyboard.
  const inPairFinder = pairFinderOpen && !txModal;
  const notification = toast && <div className={`toast${toast.error ? ' error' : ''}${!toast.error && toast.inTransactionForm || inPairFinder ? ' transaction-receipt' : ''}`} role={toast.error ? 'alert' : 'status'}
    onPointerEnter={() => setToastHeld(true)} onPointerLeave={event => { if (!event.currentTarget.contains(document.activeElement)) setToastHeld(false); }}
    onFocus={() => setToastHeld(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setToastHeld(false); }}>
    {toast.error ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
    <span>{toast.text}{toast.detail && <details key={`${toast.text}\n${toast.detail}`} className="toast-detail">
      <summary>Detail teknis</summary><span>{toast.detail}</span>
    </details>}</span>
    {toast.action && <button type="button" className="toast-action" onClick={() => { const run = toast.action!.run; setToast(null); run(); }}>{toast.action.label}</button>}
    {toast.undo && <button type="button" className="toast-action" onClick={() => { const run = toast.undo!; setToast(null); run(); }}>Urungkan</button>}
    <button type="button" aria-label="Tutup pemberitahuan" onClick={dismissToast}><X size={16} /></button>
  </div>;
  const conflictInForm = ledger.status === 'conflict' && !!(txModal || walletModal || categoryAutomation || currencyManager);
  function confirmReload() {
    setConfirm({
      title: 'Muat catatan terbaru?',
      text: ledger.dirty
        ? 'Unduh pekerjaan lokal terlebih dahulu jika masih diperlukan. Setelah dikonfirmasi, tampilan diganti dengan data browser terbaru.'
        : 'Uangku akan mencoba membaca kembali catatan di penyimpanan browser.',
      label: 'Muat catatan terbaru', danger: ledger.dirty,
      action: () => {
        if (!ledger.reloadLatest()) return;
        setTxModal(null); setWalletModal(null); setCategoryAutomation(null); setCurrencyManager(null);
      },
    });
  }
  const saveProblem = (ledger.dirty || storageError || blocked) && <div className={`notice save-problem ${ledger.dirty || storageError ? 'error' : ''}`} role="status" data-testid="save-status">
    <strong>{ledger.label}</strong>{storageError && <span>{storageError}</span>}
    {(ledger.dirty || blocked) && <div className="save-problem-actions">
      <button type="button" className="button secondary small" onClick={() => backupCurrent(true)}>Unduh pekerjaan yang belum tersimpan</button>
      {ledger.status === 'conflict'
        ? <span>Untuk menerapkan perubahanmu, buka kembali formulir dari catatan terbaru.</span>
        : <button type="button" className="button secondary small" disabled={ledger.pending || !ledger.supported || !ledger.dirty} onClick={() => void retryDraft()}>Coba simpan lagi</button>}
      <button type="button" className="button secondary small" disabled={ledger.pending} onClick={confirmReload}>Muat catatan terbaru</button>
    </div>}
  </div>;
  // MW-104: shown on every page until acknowledged; the set-aside text stays in the browser.
  const journalSetAside = ledger.setAsideJournals > 0 && <div className="backup-reminder" role="status" data-testid="restore-journal-set-aside">
    <span className="demo-banner-icon"><AlertTriangle size={18} /></span>
    <div className="demo-banner-copy">
      <strong>Catatan pemulihan yang tidak terbaca telah disisihkan.</strong>
      <span>Data tersimpan tidak diubah. Pengaturan kategori mungkin berasal dari pemulihan yang terputus: periksa lewat Kelola kategori, atau pulihkan lagi dari cadangan lengkap.</span>
    </div>
    <button type="button" className="button ghost small" onClick={ledger.acknowledgeSetAsideJournals}>Mengerti</button>
  </div>;
  const planSource = useMemo((): PlanSource => ({ data, currency, today: clockDay, postings: postingContext, routines, payDay: payStartDay, rollover: rolloverOn, splits: reportSplits, excluded: reportExcluded,
    ...(data.demo ? {} : { limits: monthlyBudgets, totalLimit }) }),
  [data, currency, clockDay, postingContext, routines, payStartDay, rolloverOn, reportSplits, reportExcluded, monthlyBudgets, totalLimit]);
  const monthlyRoutineCard = () => <MonthlyRoutines demo={data.demo} routines={routines} today={clockDay} onRecord={template => openTx(template.type, undefined, template)}
          onMarkRecorded={async (template, label) => {
            await transactionTemplates.markRecorded(template.id, clockDay);
            const previous = template.lastRecordedOn;
            notify(`${label} ditandai sudah dicatat bulan ini. Tidak ada transaksi baru.`, { label: 'Urungkan', run: () => void transactionTemplates.restoreRecorded(template.id, previous).catch(error => notifyError(error instanceof Error ? error.message : 'Tanda rutin belum dibatalkan.')) });
          }} />;
  const recurringPatterns = () => <RecurringPanel data={data} currency={currency} today={clockDay} demo={data.demo} />;
  /** The rows that make sense now, for “Rencana” or for “Dompet”. */
  const planRowsOf = (home: 'overview' | 'wallets') => PLAN_ROWS.filter(row => row.group !== 'lain' && planHome(row) === home && !(data.demo && row.own)
    && (row.id !== 'rekap-tahunan' || isYearRecapVisible(clockDay)) && (row.id !== 'semua-mata-uang' || bankCurrencies.size > 1) && (row.id !== 'grafik-saldo' || activeBankWallets.length > 0));
  // MW-395: the same parts under the categories of both looks.
  const moreCategories = <button type="button" className="text-link category-more" data-testid="category-more" aria-expanded={allCategoriesShown} onClick={() => setAllCategoriesShown(shown => !shown)}>{allCategoriesShown ? 'Tampilkan lebih sedikit' : `+${categoryRows.hidden} kategori lainnya`}</button>;
  const budgetNotes = <>{budgetsShown && !data.demo && !!monthlyBudgets && Object.keys(monthlyBudgets).length > 0 && <BudgetRolloverToggle currency={currency} on={rolloverOn} error={budgetRollover.error} onChange={on => budgetRollover.save(setBudgetRollover(budgetRollover.rollover, currency, on))} />}
    {budgetSuggestions && !categoryPreferences.budgetsError && !categoryPreferences.error && !categoryPreferences.recovering && !isUnreadableCategorySettings(categoryPreferences.raw) && <BudgetSuggest currency={currency} current={monthlyBudgets} average={budgetSuggestions.average} lastMonth={budgetSuggestions.lastMonth} onApply={applyBudgetSuggestion} />}
    {budgetsHidden && <p className="field-help category-budget-hint">Anggaran bulanan tampil saat periode bulanan dan semua rekening dipilih.</p>}</>;
  // MW-372: every card once, for the old Ringkasan and for its own page under “Rencana” in the new look.
  const planCards: Record<PlanId, () => ReactNode> = {
    lain: () => <PlanOthers rows={planRowsOf('overview')} source={planSource} onOpen={openPlan} />,
    'lain-dompet': () => <PlanOthers rows={planRowsOf('wallets')} source={planSource} onOpen={openPlan} />,
    anggaran: () => newLook ? <BudgetOverview currency={currency} rows={categoryRows.rows} spent={categoryExpenseTotal} totalLimit={shownTotalLimit} carry={rolledBudgets?.carry} emojis={categoryEmojis} subcategories={subcategoryRows}
      pace={(limit, category) => {
        const report = categoryResult.report;
        if (!report) return null;
        try { return categoryPace(category === undefined ? report.expenseByDay : report.categoryExpenseByDay.filter(([name]) => name === category).map(([, day, amount]): [string, number] => [day, amount]), limit); } catch { return null; }
      }}
      period={categoryResult === payReport ? `Periode gajian ${budgetPeriodLabel}` : undefined} more={(categoryRows.hidden > 0 || allCategoriesShown) && moreCategories} onOpen={openCategoryHistory} onManage={categoryPreferences.recovering ? undefined : openCategoryManager}>
      {!categoryResult.report && <p className="notice warning" role="alert">Total pengeluaran belum dapat dihitung.</p>}
      {budgetNotes}
    </BudgetOverview> : <section className="panel category-panel"><div className="category-panel-head"><FoldHeader mark="category" title="Kategori pengeluaran terkonfirmasi" description={`${cashflowPeriod === 'all' ? 'Seluruh catatan hingga hari ini' : categoryResult === payReport ? `Periode gajian ${budgetPeriodLabel}` : reportMonth} · cakupan rekening yang dipilih.`} summary={categoryFoldSummary(categoryResult.report, currency, displayMoney)} open={categoryPanelOpen} controls="category-panel-body" onToggle={() => setCategoryPanelOpen(open => !open)} /><button type="button" className="category-heading-icon" aria-label="Kelola kategori" title="Kelola kategori dan anggaran" disabled={categoryPreferences.recovering} onClick={openCategoryManager}><Tags size={18} /></button></div><div className="fold-body" id="category-panel-body" hidden={!categoryPanelOpen}>{!categoryResult.report
            ? <p className="field-help">Total pengeluaran belum dapat dihitung.</p>
            : categoryRows.rows.length || shownTotalLimit !== undefined ? <div className="category-list"><p className="category-total" data-testid="category-total" data-amount={hidden ? undefined : categoryExpenseTotal}><span>Total pengeluaran · {categoryTotals.length} kategori</span><strong><PrivateAmount value={categoryExpenseTotal} currency={currency} /></strong></p>{shownTotalLimit !== undefined && (() => {
            // MW-130d: all confirmed spending of the month against the one overall limit.
            const over = categoryExpenseTotal > shownTotalLimit, width = Math.min(100, categoryExpenseTotal / shownTotalLimit * 100);
            const used = `${displayMoney(categoryExpenseTotal, currency)} / ${displayMoney(shownTotalLimit, currency)}`;
            const status = over ? `Lewat ${displayMoney(categoryExpenseTotal - shownTotalLimit, currency)} dari batas` : `Sisa ${displayMoney(shownTotalLimit - categoryExpenseTotal, currency)}`;
            // MW-186a: the month's spending day by day against an even pace to the same limit.
            let pace: SpendingPace | null = null;
            try { pace = categoryPace(categoryResult.report!.expenseByDay, shownTotalLimit); } catch { pace = null; }
            return <div className={`total-budget${over ? ' over-budget' : ''}`} data-testid="total-budget"><div className="category-labels"><span className="category-name">Batas seluruh pengeluaran</span><strong className="category-value">{used}</strong></div>{!hidden && <div className="category-track" role="progressbar" aria-label="Batas seluruh pengeluaran" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)} aria-valuetext={`${used}. ${status}`}><span className="category-fill" style={{ width: `${width}%` }} /></div>}<span className="category-budget-note">{status}</span>{pace && <SpendingPaceChart pace={pace} currency={currency} />}</div>;
          })()}{categoryRows.rows.map(row => {
            const color = COLORS[categoryColorIndex(row.name, categoryPreferences.settings.names, COLORS.length)], limit = row.limit;
            const width = limit !== undefined ? Math.min(100, row.spent / limit * 100) : categoryExpenseTotal ? row.spent / categoryExpenseTotal * 100 : 0;
            const used = limit !== undefined ? `${displayMoney(row.spent, currency)} / ${displayMoney(limit, currency)}` : displayMoney(row.spent, currency);
            const carry = limit !== undefined && rolledBudgets && Object.hasOwn(rolledBudgets.carry, row.name) ? rolledBudgets.carry[row.name] : 0;
            const carried = carry > 0 ? ` · termasuk sisa bulan lalu ${displayMoney(carry, currency)}` : carry < 0 ? ` · sudah dipotong lewat bulan lalu ${displayMoney(-carry, currency)}` : '';
            const status = limit === undefined ? '' : (row.over ? `Lewat ${displayMoney(-(row.remaining ?? 0), currency)} dari anggaran` : `Sisa ${displayMoney(row.remaining ?? 0, currency)}${row.near ? (row.remaining === 0 ? ', habis' : ', hampir habis') : ''}`) + carried;
            return <div className={`category-row${limit !== undefined ? ' budgeted' : ''}${row.over ? ' over-budget' : row.near ? ' near-budget' : ''}`} key={row.name}><div className="category-labels"><button type="button" className="category-name category-open" title={`Lihat transaksi ${row.name}`} onClick={() => openCategoryHistory(row.name)}><span className="category-dot" style={{ background: color }} />{categoryEmojis.has(row.name) && <span className="category-emoji" aria-hidden="true">{categoryEmojis.get(row.name)}</span>}{row.name}<ChevronRight size={16} aria-hidden="true" /></button><strong className="category-value">{used}</strong></div>{!hidden && <div className="category-track" {...(limit !== undefined ? { role: 'progressbar', 'aria-label': `Anggaran ${row.name}`, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(width), 'aria-valuetext': `${used}. ${status}` } : {})}><span className="category-fill" style={{ width: `${width}%`, ...(row.over ? {} : { background: color }) }} /></div>}{status && <span className="category-budget-note">{status}</span>}{limit !== undefined && limit > 0 && (() => {
              // MW-186b: the same pace line against this category's own budget.
              let pace: SpendingPace | null = null;
              const days = categoryResult.report!.categoryExpenseByDay.filter(([name]) => name === row.name).map(([, day, amount]): [string, number] => [day, amount]);
              try { pace = categoryPace(days, limit); } catch { pace = null; }
              return pace && <SpendingPaceChart pace={pace} currency={currency} category={row.name} />;
            })()}<SubcategoryTotals category={row.name} rows={subcategoryRows.get(row.name) ?? []} spent={row.spent} currency={currency} /></div>;
          })}{(categoryRows.hidden > 0 || allCategoriesShown) && moreCategories}</div> : <div className="empty-state compact"><Leaf size={28} /><p>Belum ada pengeluaran terkonfirmasi dalam cakupan ini.</p></div>}{budgetNotes}{cashflowResult.report && <p className="category-legend">Hanya kategori pengeluaran terkonfirmasi. Semua debit rekening tetap dihitung pada arus di atas.</p>}</div></section>,
    aman: () => <SafeToSpendCard demo={data.demo} data={data} currency={currency} today={clockDay} routines={routines} postings={postingContext} />,
    rutin: () => <>{monthlyRoutineCard()}{recurringPatterns()}</>,
    'anggaran-mingguan': () => <WeeklyBudgetCard demo={false} data={data} currency={currency} today={clockDay} />,
    'anggaran-tag': () => <ScopeBudgetsCard data={data} currency={currency} today={clockDay} splits={reportSplits} excluded={reportExcluded} />,
    kebutuhan: () => (needsWantsPeriod ? <NeedsWantsCard demo={data.demo} currency={currency} income={needsWantsPeriod.income} totals={needsWantsPeriod.totals} period={needsWantsPeriod} />
          : cashflowResult.report && !cashflowResult.report.notStarted && <NeedsWantsCard demo={data.demo} currency={currency} income={cashflowResult.report.incomeTotal} totals={categoryTotals} />),
    'target-hemat': () => <SavingTargetsCard demo={false} data={data} currency={currency} today={clockDay} />,
    'pantau-tempat': () => <MerchantWatchCard demo={false} data={data} currency={currency} currencies={visibleCurrencies} today={clockDay} />,
    'tanpa-jajan': () => <NoSpendCard demo={false} data={data} currency={currency} today={clockDay} categoryNames={categoryPreferences.settings.names} />,
    'kartu-kredit': () => <CreditCardsCard demo={false} data={data} today={clockDay} postings={postingContext} />,
    'jatuh-tempo': () => <DueCalendarCard demo={false} data={data} today={clockDay} />,
    gajian: () => <PayPeriodCard demo={false} data={data} currency={currency} today={clockDay} budgets={monthlyBudgets} totalLimit={totalLimit} />,
    'pembagi-gaji': () => <PaySplitCard demo={data.demo} data={data} currency={currency} today={clockDay} routines={routines} />,
    tabungan: () => <SavingsGoalsCard demo={false} data={data} currency={currency} currencies={visibleCurrencies} today={clockDay} postings={postingContext} />,
    'dana-darurat': () => <EmergencyFundCard demo={false} data={data} currency={currency} today={clockDay} postings={postingContext} onRecord={recordTransfer} />,
    utang: () => <DebtsCard demo={false} currency={currency} currencies={visibleCurrencies} today={clockDay} />,
    patungan: () => <FriendSplitsCard demo={false} currency={currency} currencies={visibleCurrencies} today={clockDay} onRecord={recordSettlement} />,
    semester: () => <SemesterCostsCard data={data} today={clockDay} />,
    acara: () => <EventsCard demo={false} data={data} today={clockDay} />,
    kebebasan: () => <FinancialIndependenceCard data={data} currency={currency} today={clockDay} postings={postingContext} />,
    'aturan-nabung': () => <SaveRulesCard demo={false} data={data} today={clockDay} postings={postingContext} />,
    'tantangan-52': () => <Challenge52Card demo={false} currency={currency} currencies={visibleCurrencies} today={clockDay} />,
    pembulatan: () => <RoundUpCard data={data} currency={currency} today={clockDay} onRecord={data.demo ? undefined : recordTransfer} />,
    arus: () => <CashflowOverview {...cashflowResult} previous={previousFlow} lastYear={lastYearFlow} startGuide={startGuide} balanceCard={balanceCard} currency={currency} month={month} period={cashflowPeriod} walletId={cashflowScope} wallets={currencyWallets} archivedWalletIds={new Set(archivedCurrencyWallets.map(wallet => wallet.id))} onWalletChange={setCashflowWallet} exportActions={<AiSummaryExport data={data} currency={currency} month={month} today={clockDay} budgets={rolledBudgets && budgetMonth === month ? rolledBudgets.limits : monthlyBudgets} />} />,
    'rekap-bulanan': () => <MonthlyRecapCard data={data} currency={currency} today={clockDay} />,
    'rekap-mingguan': () => <WeeklyRecapCard data={data} currency={currency} today={clockDay} postings={postingContext} />,
    'rekap-tahunan': () => <YearRecap data={data} currency={currency} today={clockDay} />,
    tren: () => <MonthlyTrendPanel data={data} currency={currency} today={clockDay} />,
    kalender: () => <SpendingCalendar data={data} currency={currency} today={clockDay} onOpenMonth={targetMonth => {
            if (mutationInFlight.current) return;
            openHistory('all', 'month');
            setMonth(targetMonth);
          }} />,
    'rasio-tabungan': () => <SavingsRateCard data={data} currency={currency} today={clockDay} />,
    'tempat-teratas': () => <TopMerchantsCard data={data} currency={currency} today={clockDay} />,
    'tempat-sering': () => <FrequentPlacesCard data={data} rows={entryPlaces.rows} error={entryPlaces.error} />,
    pemasukan: () => <IncomeSourcesCard data={data} currency={currency} today={clockDay} />,
    'perkiraan-saldo': () => <BalanceForecastCard data={data} currency={currency} today={clockDay} postings={postingContext} routines={routines} />,
    'perkiraan-pemasukan': () => <IncomeForecastCard data={data} currency={currency} today={clockDay} />,
    'umur-uang': () => <AgeOfMoneyCard data={data} currency={currency} today={clockDay} />,
    'biaya-harian': () => <DailyCostCard data={data} currency={currency} today={clockDay} />,
    'gak-biasa': () => <UnusualSpendingCard data={data} currency={currency} today={clockDay} />,
    inflasi: () => <PersonalInflationCard demo={false} data={data} currency={currency} today={clockDay} postings={postingContext} />,
    refleksi: () => <KakeiboCard demo={false} data={data} currency={currency} month={month} postings={postingContext} />,
    'harga-per-pakai': () => <CostPerUseCard demo={false} currency={currency} currencies={visibleCurrencies} today={clockDay} state={data.state} />,
    'jam-kerja': () => <WorkHoursCard demo={false} data={data} currency={currency} currencies={visibleCurrencies} today={clockDay} />,
    'laporan-sendiri': () => <CustomReportsCard data={data} currency={currency} today={clockDay} splits={reportSplits} excluded={reportExcluded} />,
    kekayaan: () => <NetWorthCard demo={false} data={data} currency={currency} currencies={visibleCurrencies} today={clockDay} postings={postingContext} />,
    portofolio: () => <PortfolioCard demo={false} currency={currency} currencies={visibleCurrencies} today={clockDay} />,
    bunga: () => <InterestCard data={data} today={clockDay} postings={postingContext} />,
    'saldo-minimum': () => <WalletMinimumCard demo={false} data={data} postings={postingContext} />,
    'kunci-bulan': () => <MonthLocksCard data={data} today={clockDay} />,
    'semua-mata-uang': () => currencyBalances,
    'grafik-saldo': () => availableCurrencyWallets.length > 0 ? <WalletBalanceChart state={state} wallets={availableCurrencyWallets} today={clockDay} context={postingContext} /> : <p className="today-empty">Belum ada dompet aktif.</p>,
    'ikon-kategori': () => <CategoryIconsCard names={categoryPreferences.settings.names} />,
  };
  return <NewLookContext.Provider value={newLook}><CategorySettingsContext.Provider value={categoryPreferences.settings}><ModalOpenedContext.Provider value={dismissPreviousSuccess}><div className="app-shell" data-look={newLook ? 'new' : undefined}>
    <AppSidebar initial={avatarInitial} page={navPage} newLook={newLook} pendingCount={pendingCount} lastBackupText={lastBackupText} onNavigate={navigate} onBackupAll={() => void backupAll()} onBackupCurrent={() => backupCurrent()} onRestore={() => restoreRef.current?.click()} />
    <main className="main-content">
      <header className="topbar">
        <a className="topbar-brand" href="#" aria-label={newLook ? 'Uangku, buka Hari ini' : 'Uangku, buka Ringkasan'} onClick={event => { event.preventDefault(); navigate(newLook ? 'today' : 'overview'); }}>
          <span className="brand-mark" aria-hidden="true">u<span /></span>
          <span className="topbar-brand-name" aria-hidden="true">uangku</span>
        </a>
        <div className="breadcrumb">
          <span className="breadcrumb-root">Ruang pribadi</span>
          <ChevronRight
            className="breadcrumb-separator"
            size={16}
            aria-hidden="true"
          />
          <strong>{pageLabel(page, newLook)}</strong>
        </div>
        <div className="topbar-tools">
          {page !== 'guide' && <GuideSearchButton newLook={newLook} onOpenGuide={() => { setGuideJump(undefined); navigate('guide'); }}
            onOpenSection={id => { setGuideJump({ id }); navigate('guide'); }} />}
          <ThemePicker onNotice={notify} />
          <PrivacyToggle onNotice={notify} />{ledger.dirty || storageError || blocked ? <span
            className="save-pill problem"
            title={ledger.label}
            aria-hidden="true"
          >
            <span className="status-dot" />
            <span className="save-pill-text">{ledger.label}</span>
          </span> : <span
            className={`save-pill${sampleOnly ? ' demo' : ''}`}
            title={sampleOnly ? 'Data contoh: belum ada catatanmu sendiri yang disimpan' : ledger.label}
            role="status"
            data-testid="save-status"
          >
            <span className="status-dot" />
            <span className="save-pill-text">{sampleOnly ? 'Data contoh' : stepBusy ? 'Sedang menyimpan…' : ledger.label}</span>
          </span>}{persistenceNote && <button
            type="button"
            className="local-indicator persistence-indicator"
            title={`${persistenceNote.full}. ${persistenceNote.hint}`}
            data-testid="persistence-indicator"
            onClick={() => setPrivacyOpen(true)}
          >{persistenceNote.short}</button>}{autoBackupNote && <button
            type="button"
            className="local-indicator persistence-indicator"
            title={autoBackupNote.hint}
            data-testid="auto-backup-indicator"
            onClick={() => setPrivacyOpen(true)}
          >{autoBackupNote.short}</button>}
          <button
            type="button"
            className="local-indicator"
            title="Privasi dan cadangan"
            onClick={() => setPrivacyOpen(true)}
          >
            <span className="status-dot" /> Lokal & pribadi</button>
          <AccountMenu
            nickname={nickname}
            initial={avatarInitial}
            onNicknameChange={changeNickname}
            newLook={newLook}
            onNewLookChange={changeNewLook}
            onImport={newLook ? () => navigate('import') : undefined}
            overviewMode={shownOverviewMode}
            onOverviewModeChange={newLook ? undefined : changeOverviewMode}
            lastBackupText={lastBackupText}
            onBackupAll={() => void backupAll()}
            onShareBackup={canShareBackup ? () => void shareBackupAll() : undefined}
            onBackupLocked={data.demo || blocked ? undefined : () => { setPassphraseError(null); setPassphrasePrompt({ mode: 'create' }); }}
            onBackupCurrent={() => backupCurrent()}
            onRestore={() => restoreRef.current?.click()}
            undoStep={stepSnapshot.snapshot && !data.demo ? { reason: stepSnapshot.snapshot.reason, detail: snapshotDetail(stepSnapshot.snapshot), run: () => { const text = stepSnapshot.snapshot?.text; if (text) offerRestore(text, 'salinan sebelum langkah terakhir'); } } : undefined}
            onCheckBackup={() => checkBackupRef.current?.click()}
            onPrivacy={() => setPrivacyOpen(true)}
            onProfiles={() => { setProfiles(profilesForScreen()); setProfilesOpen(true); }}
            profileName={profiles.registry.profiles.length > 1 ? openProfileName(profiles.registry) : undefined}
            onGuide={() => navigate('guide')}
            persistenceNote={persistenceNote}
            autoBackupNote={autoBackupNote}
          />
        </div>
      </header>
      <div className={`page-content${page === 'overview' || page === 'today' ? ' overview-stack' : ''}`}>{(page === 'overview' || page === 'today') && categoryPreferences.newerVersion &&
        <p
          className="notice warning"
          role="alert"
        >{categoryPreferences.error}</p>}
        <div className={page === 'today' ? 'page-header today-header' : newLook && (page === 'overview' || page === 'transactions') || moneyPage ? `page-header plan-header${shownPlan || isReviewQueue ? ' is-inner' : ''}` : 'page-header'}>
          <div>{page === 'overview' && !newLook &&
            <div className="eyebrow">Sedikit dicatat, banyak terbantu</div>}
            {shownPlan && <PlanBack row={shownPlan} home={titles[navPage][0]} onBack={others => others ? navigate('overview', others) : navigate(navPage)} />}
            {newLook && page === 'wallets' && walletView === 'archive' && <button type="button" className="text-link plan-back" data-testid="plan-back" onClick={() => setWalletView('active')}><ChevronLeft size={18} aria-hidden="true" /> Dompet</button>}
            {newLook && isReviewQueue && <button type="button" className="text-link plan-back" data-testid="plan-back" onClick={resetHistory}><ChevronLeft size={18} aria-hidden="true" /> Transaksi</button>}
            <h1 className="page-title">{newLook && isReviewQueue ? 'Perlu dirapikan' : shownPlan?.label ?? titles[page][0]}</h1>
            {titles[page][1] && <p className="page-subtitle">{titles[page][1]}</p>}
          </div>
          {(page === 'today' || headTabs && !shownPlan?.everyCurrency) && shownCurrencyTabs.length > 1 && currencyTabs}
          <div className="page-actions">{page === 'guide' || newLook && (page === 'wallets' || page === 'import' || isReviewQueue) ? null : page === 'wallets' ? <button
              className="button primary"
              onClick={() => openWallet('new')}
            >
              <Plus size={18} /> Tambah dompet</button> : page === 'import' ? <>
              <button
                className="button ghost small import-setting"
                onClick={openCurrencyManager}
              >Kelola mata uang</button>
              <button
                className="button ghost small import-setting"
                disabled={categoryPreferences.recovering}
                onClick={openCategoryManager}
              >
                <Tags size={16} /> Kelola kategori</button>
              <button
                className="button primary"
                onClick={() => openTx('expense')}
              >
                <Plus size={18} /> Catat transaksi</button></> : <>
              <button
                className="button secondary"
                onClick={() => openTx('transfer')}
              >
                <ArrowLeftRight size={16} /> Pindah uang</button>
              <button
                className="button primary"
                onClick={() => openTx('expense')}
              >
                <Plus size={18} /> Catat transaksi</button></>}</div>
        </div>
      {activeState.wallets.some(wallet => undatedWallets.has(wallet.id)) && <div className="notice warning">Ada tanggal posting yang belum diketahui. Saldo aktual dan laporan periode terkait belum dapat dianggap lengkap; nilai tersebut tetap ada pada saldo seluruh catatan.</div>}
      {!conflictInForm && saveProblem}
      {journalSetAside}
      {!phoneOverview && page !== 'today' && !(newLook && page === 'overview') && banners}
      {page !== 'import' && page !== 'guide' && page !== 'today' && !moneyPage && !isReviewQueue && (headTabs ? (page !== 'overview' || shownPlan?.month) && <div className="currency-toolbar">{monthControl}</div>
        : <div className="currency-toolbar">{currencyTabs}{!phoneOverview && !newLook && currencyManageButton}{!phoneOverview && monthControl}</div>)}
      {phoneOverview && balanceCard}
      {page === 'today' && <div className="today-page"><div>
        <TodayHero receipt={quickReceipt && quickReceipt.currency === currency ? { id: quickReceipt.entry.id, amount: quickReceipt.entry.amount, undo: () => void undoQuickRecord(quickReceipt.entry) } : null} demo={data.demo} data={data} currency={currency} today={clockDay} routines={routines} postings={postingContext} excluded={reportExcluded} />
        {startGuide}
        {!data.demo && <TodayAlerts data={data} currency={currency} today={clockDay} postings={postingContext} limits={monthlyBudgets} totalLimit={totalLimit} payDay={payStartDay} rollover={rolloverOn} splits={reportSplits} excluded={reportExcluded} onWallets={() => navigate('wallets')} onBudgets={() => navigate('overview', 'anggaran')} onEntry={setAmountDetail} />}
        <TodayCalendar data={data} currency={currency} today={clockDay} totalLimit={data.demo ? undefined : totalLimit} categoryLimits={data.demo ? undefined : monthlyBudgets} splits={reportSplits} excluded={reportExcluded} />
        <WeekStory data={data} currency={currency} today={clockDay} postings={postingContext} totalLimit={data.demo ? undefined : totalLimit} categoryLimits={data.demo ? undefined : monthlyBudgets} splits={reportSplits} excluded={reportExcluded} />
        </div><div>
        {banners}
        {!data.demo && <TodayBills data={data} currency={currency} today={clockDay} templates={transactionTemplates.templates} routines={routines} postings={postingContext} onRecord={template => openTx(template.type, undefined, template)} />}
        {pendingBanner}
        <TodayEntries entries={newestEntries} data={data} today={clockDay} onDetail={setAmountDetail} onAll={() => openHistory('all', 'month')} />
      </div></div>}
      {page === 'overview' && newLook && (shownPlan
        ? <PlanDetail row={shownPlan}>{planCards[shownPlan.id]() || <p className="today-empty">Belum ada isinya untuk bulan ini.</p>}</PlanDetail>
        : <PlanList rows={planRowsOf('overview')} source={planSource} rest="lain" onOpen={openPlan}>{data.demo && <OwnDataFeaturesCard />}</PlanList>)}
      {page === 'overview' && !newLook && <>
        <CashflowOverview {...cashflowResult} previous={previousFlow} lastYear={lastYearFlow} startGuide={startGuide} monthControl={phoneOverview ? <>{currencyManageButton}{monthControl}</> : undefined} afterCards={<>{phoneOverview && banners}{currencyBalances}</>} balanceCard={!mobileOverview && balanceCard} currency={currency} month={month} period={cashflowPeriod} walletId={cashflowScope} wallets={currencyWallets} archivedWalletIds={new Set(archivedCurrencyWallets.map(wallet => wallet.id))} onWalletChange={setCashflowWallet} exportActions={<AiSummaryExport data={data} currency={currency} month={month} today={clockDay} budgets={rolledBudgets && budgetMonth === month ? rolledBudgets.limits : monthlyBudgets} />} />
        <UpcomingStrip demo={data.demo} data={data} currency={currency} today={clockDay} templates={transactionTemplates.templates} postings={postingContext} onRecord={template => openTx(template.type, undefined, template)} />
        <div className="overview-cards" data-testid="overview-cards-top" ref={masonryGrid}>
          {planCards.aman()}
          {shownOverviewMode !== 'sederhana' && planCards['pembagi-gaji']()}
        </div>
        {shownOverviewMode !== 'sederhana' && budgetsShown && planCards.kebutuhan()}
        {shownOverviewMode !== 'sederhana' && isYearRecapVisible(clockDay) && <YearRecap data={data} currency={currency} today={clockDay} />}
        {mobileOverview && overviewRecent}
        {monthlyRoutineCard()}
        <div className="dashboard-columns" ref={pairGrid}>
          <section className="panel wallet-panel">
            <div className="panel-header">
              <div>
                <h2>Dompetmu</h2>
                <p>Uangnya ada di sini.</p>
              </div>
              <button
                className="text-link"
                onClick={() => navigate('wallets')}
              >Lihat semua
              </button>
            </div>
            <div className="wallet-list">{overviewWallets.map(w => {
              const balance = actualBalance(w.id);
              const balanceLabel = typeof balance === 'number' ? displayMoney(balance, w.currency) : balance;
              return <div
                className="wallet-row-wrap"
                key={w.id}
              >
                <button
                  className="wallet-row"
                  aria-label={`Riwayat ${w.name}, saldo ${balanceLabel}`}
                  onClick={() => openHistory(w.id, 'all')}
                >
                  <WalletSymbol wallet={w} />
                  <span className="wallet-info">
                    <strong className="wallet-name">{w.name}</strong>
                    <span className="wallet-detail">{kindLabel(w.kind)}</span>
                  </span>
                  <strong className="wallet-amount">{balanceLabel}</strong>
                  <ChevronRight size={16} />
                </button>
              </div>;
            })}{!availableCurrencyWallets.length &&
              <div className="empty-state compact">
                <WalletIcon size={28} />
                <p>Belum ada dompet aktif {currency}.</p>
                <button
                  className="text-link"
                  onClick={() => openWallet('new')}
                >Tambah dompet</button>
              </div>}</div>{availableCurrencyWallets.length > overviewWallets.length &&
            <button
              className="text-link wallet-panel-more"
              data-testid="overview-more-wallets"
              onClick={() => navigate('wallets')}
            >+{availableCurrencyWallets.length - overviewWallets.length} dompet lainnya
            </button>}{availableCurrencyWallets.length > 0 &&
            <button
              className="wallet-panel-add"
              onClick={() => openWallet('new')}
            >
              <Plus size={16} /> Tambah dompet</button>}</section>
          {planCards.anggaran()}</div>
        {!mobileOverview && overviewRecent}
        {shownOverviewMode === 'sederhana' ? <>{!data.demo && <WalletMinimumWarning data={data} postings={postingContext} onShowAll={() => changeOverviewMode('lengkap')} />}<SimpleOverviewNote onShowAll={() => changeOverviewMode('lengkap')} /></> : <>
        <div className="overview-cards" data-testid="overview-cards" ref={masonryGrid}>
          {planCards['ikon-kategori']()}
          {planCards.tren()}
          {planCards['rasio-tabungan']()}
          {recurringPatterns()}
          {planCards['gak-biasa']()}
          {!data.demo && planCards.kekayaan()}
          {!data.demo && planCards.portofolio()}
          {!data.demo && planCards['harga-per-pakai']()}
          {!data.demo && planCards['saldo-minimum']()}
          {!data.demo && planCards['kunci-bulan']()}
          {!data.demo && planCards.gajian()}
          {!data.demo && planCards.refleksi()}
          {!data.demo && planCards['target-hemat']()}
          {!data.demo && planCards['anggaran-mingguan']()}
          {!data.demo && planCards['anggaran-tag']()}
          {!data.demo && planCards['tanpa-jajan']()}
          {!data.demo && planCards.utang()}
          {!data.demo && planCards.patungan()}
          {!data.demo && planCards.tabungan()}
          {!data.demo && planCards['aturan-nabung']()}
          {!data.demo && planCards['tantangan-52']()}
          {planCards.pembulatan()}
          {!data.demo && planCards['jam-kerja']()}
          {planCards['biaya-harian']()}
          {!data.demo && planCards['kartu-kredit']()}
          {!data.demo && planCards['jatuh-tempo']()}
          {!data.demo && planCards.acara()}
          {!data.demo && planCards['pantau-tempat']()}
          {planCards['perkiraan-saldo']()}
          {planCards['perkiraan-pemasukan']()}
          {planCards.pemasukan()}
          {!data.demo && planCards['laporan-sendiri']()}
          {planCards.kalender()}
          {planCards['tempat-teratas']()}
          {!data.demo && planCards['tempat-sering']()}
          {planCards['rekap-mingguan']()}
          {planCards['rekap-bulanan']()}
          {planCards['umur-uang']()}
          {!data.demo && planCards['dana-darurat']()}
          {!data.demo && planCards.bunga()}
          {!data.demo && planCards.semester()}
          {planCards.kebebasan()}
          {!data.demo && planCards.inflasi()}
          {data.demo && <OwnDataFeaturesCard />}
        </div>
        </>}
      </>}
      {page === 'wallets' && !newLook && currencyBalances}
      {page === 'wallets' && walletView === 'active' && transferPairs.length > 0 && <div className="notice transfer-pairs-notice" data-testid="transfer-pairs-notice"><span>Ada {transferPairs.length} pasangan catatan yang mungkin cuma pindah antar dompetmu sendiri. Kalau digabung jadi transfer, tidak dihitung pemasukan atau pengeluaran.</span><button type="button" className="button secondary small" onClick={() => setPairFinderOpen(true)}>Periksa</button></div>}
      {moneyPage && <MoneyPage order={visibleCurrencies} state={state} today={clockDay} postings={postingContext} wallets={activeBankWallets} balance={actualBalance} freshness={walletFreshnessRows}
        checkedOn={walletId => data.demo ? null : balanceCheckedOn(balanceChecks.checks, walletId, clockDay)} canGroup={!data.demo}
        archived={archivedBankWallets.length} hasCashArchive={cashWallets.length > 0}
        onHistory={wallet => { setCurrency(wallet.currency); openHistory(wallet.id, 'all'); }} onRecord={wallet => openTx('expense', wallet.id)} onCheck={wallet => openTx('adjustment', wallet.id)}
        onEdit={wallet => openWallet(wallet)} onAdd={() => openWallet('new')} onArchive={() => { if (!archivedCurrencyWallets.length) setCurrency(archivedBankWallets[0].currency); setWalletView('archive'); }} onCashArchive={() => setCashArchiveOpen(true)} onCurrencies={openCurrencyManager}>
        <PlanList rows={planRowsOf('wallets')} source={planSource} rest="lain-dompet" onOpen={openPlan} />
      </MoneyPage>}
      {page === 'wallets' && !moneyPage && <WalletsPage canGroup={!data.demo} hasCashArchive={cashWallets.length > 0} onOpenCashArchive={() => setCashArchiveOpen(true)} walletView={walletView} onWalletViewChange={setWalletView} activeCount={availableCurrencyWallets.length} archivedCount={archivedCurrencyWallets.length} currency={currency} currencyName={currencyLabel(currency)} clockDay={clockDay} total={walletPageTotal} wallets={displayedWallets} actualBalance={actualBalance} freshness={walletFreshnessRows} checkedOn={walletId => data.demo ? null : balanceCheckedOn(balanceChecks.checks, walletId, clockDay)} onOpenWallet={openWallet} onRecord={walletId => openTx('expense', walletId)} onCheckBalance={walletId => openTx('adjustment', walletId)} onShowHistory={w => { setCurrency(w.currency); openHistory(w.id, 'all'); }} onRestore={w => requestWalletAction(w, 'restore')} />}
      {page === 'wallets' && !moneyPage && walletView === 'active' && availableCurrencyWallets.length > 0 && <WalletBalanceChart state={state} wallets={availableCurrencyWallets} today={clockDay} context={postingContext} />}
      {page === 'transactions' && <TransactionsPage
        store={historyStore}
        data={data}
        activeState={activeState}
        historyIndex={historyIndex}
        today={clockDay}
        postingContext={postingContext}
        currency={currency}
        month={month}
        historyCurrency={historyCurrency}
        historyMonth={historyMonth}
        readOnlyEntryIds={readOnlyEntryIds}
        tools={categoryTools}
        pendingReview={pendingReview}
        categoryNames={categoryPreferences.settings.names}
        notify={notify}
        onReset={resetHistory}
        onEdit={editEntry}
        onDetail={setAmountDetail}
        onBulkCategory={(entries, category, confirmUnreviewed, clear) => void applyBulkCategory(entries, category, confirmUnreviewed, clear)}
        onQuickCategory={(entry, category) => void applyQuickCategory(entry, category)}
        onCurrencyChange={setCurrency}
        onRecord={() => openTx('expense')}
        onImport={() => navigate('import')}
        newLook={newLook}
        actions={{ onCategories: categoryPreferences.recovering ? undefined : openCategoryManager, onCategoryIcons: () => openPlan('ikon-kategori'), onAutomation: automationOff ? undefined : openCategoryAutomation }}
      />}
      {page === 'import' && <>{categoryPreferences.error && <p className="notice warning">{categoryPreferences.error}</p>}<RecoveryImportView data={data} key={data.demo ? 'demo' : 'own'} state={state} demo={data.demo} onStart={startOwn} onImport={importState} onBackup={lastBackup?.fingerprint === currentFingerprint ? undefined : backupAll} notify={notify} disabled={ledger.pending || ledger.dirty || !ledger.supported || blocked} preferredCurrency={currency} onAddWallet={(requested) => { if (requested) setCurrency(requested); openWallet('new'); }} onOpenReview={() => openHistory('all', 'all', 'review')} onOpenCategoryAutomation={categoryPreferences.recovering ? undefined : openCategoryAutomation} onOpenHistory={walletId => { const target = state.wallets.find(item => item.id === walletId); if (target) setCurrency(target.currency); openHistory(target ? walletId : 'all', 'all'); }} /><StatementReview data={data} onCommit={saveDocument} disabled={ledger.pending || ledger.dirty || !ledger.supported || blocked} /></>}
      {page === 'guide' && (newLook ? <GuideTopics onOpen={navigate} onPlan={openPlan} jumpTo={guideJump} /> : <GuidePage onOpen={navigate} jumpTo={guideJump} />)}
      <MobileFooter onBackupAll={data.demo || blocked ? undefined : () => void backupAll()} />
      </div>
    </main>
    <MobileNav page={navPage} newLook={newLook} pendingCount={pendingCount} onNavigate={navigate} onRecord={newLook ? openQuickSheet : () => openTx('expense')} />
    <input ref={restoreRef} type="file" accept=".json,application/json" aria-label="File cadangan Uangku" hidden onChange={e => void restore(e.target.files?.[0])} />
    <input ref={checkBackupRef} type="file" accept=".json,application/json" aria-label="File cadangan yang diuji" hidden onChange={e => void checkBackup(e.target.files?.[0])} />
    <ModalConflictContext.Provider value={conflictInForm ? saveProblem : null}>
    {walletModal &&
    <WalletEditor
      newLook={newLook}
      prompt={walletPrompt}
      key={walletModal === 'new' ? 'new' : walletModal.id}
      existing={walletModal === 'new' ? undefined : walletModal}
      defaultCurrency={visibleCurrencies.includes(currency) ? currency : visibleCurrencies[0]}
      currencies={visibleCurrencies}
      usage={walletModal === 'new' || !state.wallets.some(wallet => wallet.id === walletModal.id) ? undefined : walletUsage(data, walletModal.id)}
      disabled={ledger.pending || ledger.dirty || blocked || !ledger.supported || walletModal !== 'new' && (!state.wallets.some(wallet => wallet.id === walletModal.id) || isWalletArchived(data, walletModal.id))}
      disabledReason={ledger.dirty || blocked || !ledger.supported ? 'Penyimpanan belum siap. Selesaikan pemulihan atau konflik pada status penyimpanan dahulu; isian tetap dipertahankan.' : walletModal !== 'new' && (!state.wallets.some(wallet => wallet.id === walletModal.id) || isWalletArchived(data, walletModal.id)) ? 'Dompet berubah, dihapus, atau diarsipkan di tab lain. Tutup untuk membuka daftar terbaru.' : ''}
      onSave={saveWallet}
      onClose={() => { if (!mutationInFlight.current) setWalletModal(null); }}
      onArchive={walletModal === 'new' ? undefined : () => requestWalletAction(walletModal, 'archive', walletEditorBase.current!)}
      onManageCurrencies={walletModal === 'new' ? () => { if (mutationInFlight.current) return; resumeWalletForm.current = true; setWalletModal(null); openCurrencyManager(); } : undefined}
      onDelete={walletModal === 'new' ? undefined : () => requestWalletAction(walletModal, 'delete', walletEditorBase.current!)}
    />}
    {quickSheet && availableWallets.length > 0 && <QuickSheet state={state} wallets={availableWallets} initialWallet={quickSheet.walletId} disabled={ledger.pending} unsaved={ledger.dirty} onRetry={retryQuickRecord}
      templates={transactionTemplates.templates} onTemplate={template => { setQuickSheet(null); openTx(template.type, undefined, template); }}
      onTransfer={availableWallets.length > 1 ? () => { setQuickSheet(null); openTx('transfer'); } : undefined} onImport={() => { setQuickSheet(null); navigate('import'); }}
      onSave={entry => saveEntry(entry, [], false, { quick: true, reason: '', sourceDate: null, destinationDate: null })}
      onMore={(walletId, quick) => { setQuickSheet(null); openTx('expense', walletId, undefined, undefined, quick); }}
      onClose={() => { if (!mutationInFlight.current) setQuickSheet(null); }} />}
    {txModal &&
    <TransactionModal
      newLook={newLook}
      receipt={toast?.inTransactionForm ? notification : null}
      data={data}
      state={state}
      onSaveTemplate={transactionTemplates.add}
      onRemoveTemplate={transactionTemplates.remove}
      onRenameTemplate={transactionTemplates.rename}
      onSetTemplateDueDay={transactionTemplates.setDueDay}
      onSetRoutineEndMonth={transactionTemplates.setEndMonth}
      onTemplateRecorded={routineRecorded}
      initialTemplate={txModal.template}
      initialRepeat={txModal.repeat}
      initialQuick={txModal.quick}
      templates={transactionTemplates.templates}
      templatesError={transactionTemplates.error}
      budgets={data.demo ? undefined : categoryPreferences.budgets}
      undatedWallets={undatedWallets}
      initialMode={txModal.type}
      initialWallet={txModal.walletId}
      existing={txModal.existing}
      disabled={ledger.pending}
      photos={txModal.existing && !data.demo ? <ReceiptPhotosField entryId={txModal.existing.id} rows={receiptPhotos.rows} ready={receiptPhotos.ready} error={receiptPhotos.error} hidden={hidden}
        onAttach={file => receiptPhotos.attach(txModal.existing!.id, file, today())} onRemove={receiptPhotos.remove} /> : undefined}
      place={data.demo ? undefined : { rows: entryPlaces.rows, error: entryPlaces.error, save: async (entryId, point) => {
        try { await entryPlaces.save(withEntryPlace(entryPlaces.rows, entryId, point)); }
        catch (problem) { notifyError(`Transaksi tersimpan, tetapi lokasinya belum tersimpan. ${problem instanceof Error ? problem.message : ''}`.trim()); }
      } }}
      onUnpair={txModal.existing?.type === 'transfer' ? () => unpairTransfer(txModal.existing!) : undefined}
      onSave={saveEntry}
      onClose={() => { if (!mutationInFlight.current) setTxModal(null); }}
      balanceNeedsRecovery={ledger.dirty || blocked}
      onBalanceMatched={(walletName, walletId, day) => {
        if (mutationInFlight.current) return;
        setTxModal(null);
        notify(`Saldo ${walletName} cocok dengan catatan. Tidak ada yang perlu dicatat.`);
        // MW-116b: the date is a hint under its own key. Sample data is not the user's own balance, so it gets none.
        if (!data.demo) void balanceChecks.record(walletId, day);
      }}
      onDelete={txModal.existing ? () => { if (mutationInFlight.current) return; const entry = txModal.existing!; const token = editorBaseToken.current; setTxModal(null); deleteEntry(entry, token); } : undefined}
    />}
    {amountDetail && <AmountDetailModal newLook={newLook} entry={amountDetail} state={state} data={data} onClose={() => setAmountDetail(null)} onEdit={isCashLinkedEntry(state, amountDetail) || readOnlyEntryIds.has(amountDetail.id) ? undefined : () => { const entry = amountDetail; setAmountDetail(null); editEntry(entry); }}
      onRepeat={canRepeatEntry(amountDetail, availableWallets) ? () => { const entry = amountDetail; setAmountDetail(null); openTx(entry.type as TxMode, entry.walletId, undefined, entry); } : undefined}
      split={activeReceiptSplit(receiptSplits.setting, amountDetail)} staleSplit={staleReceiptSplit(receiptSplits.setting, amountDetail)}
      onSplit={amountDetail.type !== 'expense' || data.demo || isCashLinkedEntry(state, amountDetail) || readOnlyEntryIds.has(amountDetail.id) ? undefined : () => { const entry = amountDetail; setAmountDetail(null); setSplitEntry(entry); }}
      excluded={isExcludedFromReport(reportExcluded, amountDetail)}
      onExclude={!canExcludeFromReport(amountDetail) || data.demo || isCashLinkedEntry(state, amountDetail) || readOnlyEntryIds.has(amountDetail.id) ? undefined : async on => {
        await reportExclusions.save(withReportExclusion(reportExcluded, amountDetail.id, on));
        notify(on ? 'Transaksi dikecualikan dari laporan. Saldo tetap menghitungnya.' : 'Transaksi dihitung lagi di laporan.');
      }} />}
    {splitEntry && <ReceiptSplitDialog newLook={newLook} entry={splitEntry} currency={state.wallets.find(wallet => wallet.id === splitEntry.walletId)?.currency ?? currency}
      categoryNames={categoryPreferences.settings.names.filter(name => name !== 'Belum dikategorikan')} lines={receiptSplits.setting?.get(splitEntry.id) ?? null}
      onClose={() => setSplitEntry(null)}
      onSave={async lines => {
        await receiptSplits.save(withReceiptSplit(receiptSplits.setting, splitEntry.id, lines));
        setSplitEntry(null);
        notify(lines ? `Struk dipecah ke ${lines.length} kategori. Catatan transaksinya tidak berubah.` : 'Pecahan struk dihapus. Transaksi dihitung di kategorinya lagi.');
      }} />}
    {currencyManager && <CurrencyManager data={currencyManager.data} disabled={ledger.pending || ledger.dirty || blocked || !ledger.supported} onSave={saveCurrencyList} onView={code => { resumeWalletForm.current = false; setCurrency(code); setCurrencyManager(null); navigate('overview'); }} onClose={() => { if (!mutationInFlight.current) setCurrencyManager(null); }} />}
    {categoryManager && <CategoryManager newerVersion={categoryPreferences.newerVersion} unreadableRaw={categoryManager.unreadableRaw} usage={categoryUsageNow} incomeOnly={categoryIncomeOnly} settings={categoryManager.settings} budgets={categoryManager.budgets} budgetsError={categoryManager.budgetsError} totals={categoryManager.totals} totalsError={categoryManager.totalsError} currencies={visibleCurrencies} currency={currency} suggestBudgets={budgetSuggestionsFor} notice={categoryPreferences.error || (categoryPreferences.packAdded || categoryPreferences.packUpdated ? `${categoryPreferences.packAdded} kata kunci tambahan aktif dan ${categoryPreferences.packUpdated} pemetaan bawaan disesuaikan. Kategori dan aturan pribadi dipertahankan.` : undefined)} onSave={saveCategorySettings} onClose={() => setCategoryManager(null)} />}
    {categoryAutomation && <CategoryAutomation data={categoryAutomation.data} settingsRaw={categoryPreferences.raw} settingsError={categoryPreferences.error} onSaveSettings={categoryPreferences.save} disabled={ledger.dirty || blocked || !ledger.supported} onApply={applyAutomaticCategories} onClose={() => { if (!mutationInFlight.current) setCategoryAutomation(null); }} />}
    </ModalConflictContext.Provider>
    {cashArchiveOpen && <CashArchive data={data} onClose={() => setCashArchiveOpen(false)} />}
    {privacyOpen && <PrivacyNotice persistence={persistence} usage={storageUsage} autoBackup={autoBackup && { state: autoBackup.state, eligible: autoBackup.eligible, onChoose: () => void chooseAutoBackup(), onAllow: () => void allowAutoBackup(), onRetry: () => void autoBackup.retry(), onStop: () => void stopAutoBackup() }} onClose={() => setPrivacyOpen(false)} />}
    {demoReview && <StartOwnModal data={demoReview.data} persisted={demoReview.token !== null} busy={ledger.pending} onClose={() => { if (!mutationInFlight.current) setDemoReview(null); }} onCarry={(ids, pack) => void finishStartOwn(demoReview, ids, false, undefined, pack)} onEmpty={(walletIds, pack) => void finishStartOwn(demoReview, undefined, false, walletIds, pack)} />}
    {pairFinderOpen && <TransferPairFinder data={data} receipt={inPairFinder ? notification : null} pairs={transferPairs} busy={ledger.pending || ledger.dirty || blocked || !ledger.supported} onJoin={pair => void joinTransferPair(pair)} onSkip={pair => setSkippedPairs(previous => new Set(previous).add(pairKey(pair.debitId, pair.creditId)))} onClose={() => { if (!mutationInFlight.current) setPairFinderOpen(false); }} />}
    {manualMerge && <ManualMergeModal browser={manualMerge.base} file={manualMerge.file} fileName={manualMerge.fileName} busy={ledger.pending} onClose={() => { if (!mutationInFlight.current) setManualMerge(null); }} onMerge={ids => void mergeManual(ids)} />}
    {confirm &&
    <Modal
      title={confirm.title}
      onClose={() => { if (!mutationInFlight.current) setConfirm(null); }}
    >
      <div className="modal-body">
        <p className="confirm-copy">{confirm.text}</p>{confirm.detail}{confirm.requireReason &&
        <label className="field">
          <span className="field-label">Alasan tindakan</span>
          <input
            aria-label="Alasan tindakan"
            className="field-input"
            maxLength={2000}
            value={confirmReason}
            onChange={event => setConfirmReason(event.target.value)}
          />
        </label>}{confirm.allowBankAnnotations &&
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={confirmBankAnnotations}
            onChange={event => setConfirmBankAnnotations(event.target.checked)}
          />Bila anotasi lama tidak lengkap tetapi kedua data bank tersedia, gunakan anotasi bank sebagai catatan baru. Informasi lama yang hilang tidak dianggap pulih.</label>}</div>
      <div className="modal-footer">
        <button
          className="button secondary"
          onClick={() => { if (!mutationInFlight.current) setConfirm(null); }}
        >Batal</button>{confirm.extra && !confirm.extra.primary &&
        <button
          className="button secondary"
          disabled={ledger.pending}
          onClick={confirm.extra.run}
        >{confirm.extra.label}</button>}
        <button
          className={`button ${confirm.danger ? 'danger' : 'primary'}`}
          disabled={ledger.pending || !!confirm.requireReason && !confirmReason.trim()}
          onClick={() => void runConfirmation()}
        >{confirm.label}</button>{confirm.extra?.primary &&
        <button
          className="button primary"
          data-autofocus
          disabled={ledger.pending}
          onClick={confirm.extra.run}
        >{confirm.extra.label}</button>}</div>
    </Modal>}
    {profilesOpen && <ProfilesDialog
      registry={profiles.registry}
      blocked={profiles.problem ?? (blocked ? 'Catatan belum bisa diubah sekarang, jadi profil belum bisa diganti.' : ledger.dirty || ledger.pending ? 'Ada perubahan yang belum tersimpan. Tunggu sampai tersimpan, lalu buka profil lain.' : undefined)}
      onOpen={async id => {
        if (mutationInFlight.current) throw new Error('Tunggu sampai perubahan terakhir tersimpan, lalu coba lagi.');
        await openProfile(localStorage, browserLocks(), id);
        window.location.reload();
      }}
      onAdd={async name => setProfiles({ registry: await changeProfiles(localStorage, browserLocks(), { add: name }) })}
      onRename={async (id, name) => setProfiles({ registry: await changeProfiles(localStorage, browserLocks(), { rename: id, name }) })}
      onClose={() => setProfilesOpen(false)} />}
    {passphrasePrompt &&
    <PassphraseDialog
      key={passphrasePrompt.mode === 'open' ? `open:${passphrasePrompt.name}` : 'create'}
      mode={passphrasePrompt.mode}
      fileName={passphrasePrompt.mode === 'open' ? passphrasePrompt.name : undefined}
      busy={passphraseBusy}
      error={passphraseError}
      onSubmit={passphrase => void (passphrasePrompt.mode === 'create' ? backupLocked(passphrase) : openLocked(passphrase))}
      onClose={() => { if (!passphraseBusy) setPassphrasePrompt(null); }}
    />}
    {backupCheck && backupCheckCopy &&
    <Modal title="Hasil uji file cadangan" onClose={() => setBackupCheck(null)}>
      <div className="modal-body backup-check" data-testid="backup-check" data-result={!backupCheck.check.readable ? 'unreadable' : backupCheck.check.match}>
        <p className="confirm-copy"><strong>{backupCheckCopy.heading}</strong> <span data-testid="backup-check-file">{backupCheck.name}</span></p>
        <div className={`notice${backupCheckCopy.warning ? ' warning' : ''}`}><span>{backupCheckCopy.lines.map(line => <span className="backup-check-line" key={line}>{line}</span>)}{!backupCheck.check.readable && backupCheck.check.detail && <details className="failure-detail"><summary>Detail teknis</summary><span>{backupCheck.check.detail}</span></details>}</span></div>
        <p className="confirm-copy">File hanya dibaca: catatan di browser ini dan “Cadangan terakhir” tidak diubah. Hasil ini berlaku untuk file yang baru dipilih saja.</p>
      </div>
      <div className="modal-footer"><button className="button primary" data-autofocus onClick={() => setBackupCheck(null)}>Tutup</button></div>
    </Modal>}
    {!toast?.inTransactionForm && !inPairFinder && notification}
  </div></ModalOpenedContext.Provider></CategorySettingsContext.Provider></NewLookContext.Provider>;
}
