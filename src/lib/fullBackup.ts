import { CATEGORY_SETTINGS_LIMIT, readCategorySettings, validateCategorySettings, type CategorySettings } from './categorySettings';
import { assertJsonBudget, utf8Bytes } from './jsonBudget';
import { BUDGETS_LIMIT, isEmptyBudgets, validateBudgets, type BudgetMap } from './budgets';
import { TEMPLATES_LIMIT, validateTemplates, type TransactionTemplate } from './transactionTemplates';
import { serializeTotalBudgets, TOTAL_BUDGETS_LIMIT, validateTotalBudgets, type TotalBudgets } from './budgets';
import { REFERENCE_RATES_LIMIT, serializeReferenceRates, validateReferenceRates, type ReferenceRates } from './referenceRates';
import { INVESTMENT_VALUES_LIMIT, serializeInvestmentValues, validateInvestmentValues, type InvestmentValues } from './investmentValues';
import { DEBTS_LIMIT, serializeDebts, validateDebts, type Debt } from './debts';
import { SAVINGS_GOALS_LIMIT, serializeSavingsGoals, validateSavingsGoals, type SavingsGoal } from './savingsGoals';
import { CREDIT_CARDS_LIMIT, serializeCreditCards, validateCreditCards, type CreditCardSetting } from './creditCards';
import { ASSETS_LIMIT, serializeAssets, validateAssets, type ManualAsset } from './assets';
import { PORTFOLIO_LIMIT, serializePortfolio, validatePortfolio, type PortfolioHolding } from './portfolio';
import { CATEGORY_ICONS_LIMIT, serializeCategoryIcons, validateCategoryIcons, type CategoryIcon } from './categoryIcons';
import { EVENTS_LIMIT, serializeEvents, validateEvents, type MoneyEvent } from './events';
import { PAY_PERIOD_LIMIT, serializePayPeriod, validatePayPeriod, type PayPeriodSetting } from './payPeriod';
import { BUDGET_ROLLOVER_LIMIT, serializeBudgetRollover, validateBudgetRollover, type BudgetRollover } from './budgetRollover';
import { MERCHANT_WATCH_LIMIT, serializeMerchantWatches, validateMerchantWatches, type MerchantWatch } from './merchantWatch';
import { FRIEND_SPLITS_LIMIT, serializeFriendSplits, validateFriendSplits, type SplitBill } from './friendSplits';
import { WORK_HOURS_LIMIT, serializeWorkHours, validateWorkHours, type WorkHours } from './workHours';
import { EMERGENCY_FUND_LIMIT, serializeEmergencyFund, validateEmergencyFund, type EmergencyFund } from './emergencyFund';
import { OFFICIAL_INFLATION_LIMIT, serializeOfficialInflation, validateOfficialInflation, type OfficialInflation } from './personalInflation';
import { KAKEIBO_LIMIT, serializeKakeibo, validateKakeibo, type KakeiboSetting } from './kakeibo';
import { SAVE_RULES_LIMIT, serializeSaveRules, validateSaveRules, type SaveRule } from './saveRules';
import { CHALLENGE52_LIMIT, serializeChallenge52, validateChallenge52, type Challenge52 } from './challenge52';
import { SAVING_TARGETS_LIMIT, serializeSavingTargets, validateSavingTargets, type SavingTarget } from './savingTargets';
import { WEEKLY_BUDGET_LIMIT, serializeWeeklyBudgets, validateWeeklyBudgets, type WeeklyBudgets } from './weeklyBudget';
import { VIEW_MODE_LIMIT, serializeViewMode, validateViewMode, type ViewMode } from './viewMode';
import { COST_PER_USE_LIMIT, serializeUseItems, validateUseItems, type UseItem } from './costPerUse';
import { RECEIPT_SPLITS_LIMIT, serializeReceiptSplits, validateReceiptSplits, type ReceiptSplits } from './receiptSplits';
import { NO_SPEND_LIMIT, serializeNoSpend, validateNoSpend, type NoSpendCategories } from './noSpend';
import { NEEDS_WANTS_LIMIT, serializeNeedsWants, validateNeedsWants, type NeedsWantsMark } from './needsWants';
import { BALANCE_CHECKS_LIMIT, serializeBalanceChecks, validateBalanceChecks, type BalanceChecks } from './balanceChecks';
import { WALLET_MINIMUM_LIMIT, serializeWalletMinimums, validateWalletMinimums, type WalletMinimum } from './walletMinimum';
import { SUBSCRIPTION_MARKS_LIMIT, serializeSubscriptionMarks, validateSubscriptionMarks, type SubscriptionMark } from './subscriptionMarks';
import { VALUE_HISTORY_LIMIT, serializeValueHistory, validateValueHistory, type ValueHistoryEntry } from './valueHistory';
import { REPORT_EXCLUSIONS_LIMIT, serializeReportExclusions, validateReportExclusions } from './reportExclusions';
import { WALLET_GROUPS_LIMIT, serializeWalletGroups, validateWalletGroups, type WalletGroup } from './walletGroups';
import { CARD_INSTALLMENTS_LIMIT, serializeCardInstallments, validateCardInstallments, type CardInstallment } from './cardInstallments';
import { CARD_EXTRAS_LIMIT, serializeCardExtras, validateCardExtras, type CardExtra } from './cardExtras';
import { WALLET_INTEREST_LIMIT, serializeWalletInterest, validateWalletInterest, type WalletInterest } from './walletInterest';
import { SEMESTER_COSTS_LIMIT, serializeSemesterCosts, validateSemesterCosts, type SemesterCost } from './semesterCosts';
import { CUSTOM_REPORTS_LIMIT, serializeCustomReports, validateCustomReports, type SavedReport } from './customReports';
import { SCOPE_BUDGETS_LIMIT, serializeScopeBudgets, validateScopeBudgets, type ScopeBudget } from './scopeBudgets';
import { WEEK_START_LIMIT, serializeWeekStart, validateWeekStart, type WeekStart } from './weekStart';
import { PHOTOS_LIMIT, serializeReceiptPhotos, validateReceiptPhotos, type ReceiptPhoto } from './receiptPhotos';
import { ENTRY_PLACES_LIMIT, serializeEntryPlaces, validateEntryPlaces, type EntryPlace } from './entryPlaces';
import { MONTH_LOCKS_LIMIT, serializeMonthLocks, validateMonthLocks, type MonthLock } from './monthLocks';
import { NewerVersionError, rejectNewerVersion } from './newerVersion';
import { sourceKeys } from './sourceModel';
import { MAX_RESTORE_BYTES, serializeBackup, readLedgerEnvelope, type StoredData } from './storage';

const FULL_BACKUP_APP = 'uangku-full-backup';
const FULL_BACKUP_FIELDS = ['app', 'version', 'ledger', 'categorySettings'] as const;
// Optional and written only when non-empty, so files without budgets or
// templates stay byte-identical to earlier backups.
// MW-174: the overall spending limit, the reference rates and the investment values follow the same rule.
// MW-178c: so does the debt list, and MW-182a the savings goals.
const FULL_BACKUP_OPTIONAL = ['budgets', 'templates', 'totalBudgets', 'referenceRates', 'investmentValues', 'debts', 'savingsGoals', 'creditCards', 'assets', 'categoryIcons', 'events', 'payPeriod', 'budgetRollover', 'merchantWatches', 'friendSplits', 'workHours', 'emergencyFund', 'officialInflation', 'portfolio', 'kakeibo', 'saveRules', 'challenge52', 'savingTargets', 'weeklyBudgets', 'viewMode', 'costPerUse', 'receiptSplits', 'noSpend', 'needsWants', 'walletMinimums', 'balanceChecks', 'subscriptionMarks', 'valueHistory', 'reportExclusions', 'walletGroups', 'cardInstallments', 'cardExtras', 'walletInterest', 'semesterCosts', 'customReports', 'scopeBudgets', 'monthLocks', 'weekStart', 'places', 'photos'] as const;

/**
 * MW-174: values kept under their own keys beside the ledger. Each is undefined when the file has no such section
 * (older backups, or nothing stored); a restore then keeps what the browser has, as for budgets and templates.
 */
export interface FullBackupExtras {
  totalBudgets?: TotalBudgets;
  referenceRates?: ReferenceRates;
  investmentValues?: InvestmentValues;
  debts?: Debt[];
  savingsGoals?: SavingsGoal[];
  creditCards?: CreditCardSetting[];
  assets?: ManualAsset[];
  categoryIcons?: CategoryIcon[];
  events?: MoneyEvent[];
  payPeriod?: PayPeriodSetting;
  budgetRollover?: BudgetRollover;
  merchantWatches?: MerchantWatch[];
  friendSplits?: SplitBill[];
  workHours?: WorkHours;
  emergencyFund?: EmergencyFund;
  officialInflation?: OfficialInflation;
  portfolio?: PortfolioHolding[];
  kakeibo?: KakeiboSetting;
  saveRules?: SaveRule[];
  challenge52?: Challenge52;
  savingTargets?: SavingTarget[];
  weeklyBudgets?: WeeklyBudgets;
  viewMode?: ViewMode;
  costPerUse?: UseItem[];
  /** MW-235a: receipt splits keyed by transaction id. */
  receiptSplits?: ReceiptSplits;
  noSpend?: NoSpendCategories;
  needsWants?: NeedsWantsMark[];
  walletMinimums?: WalletMinimum[];
  balanceChecks?: BalanceChecks;
  subscriptionMarks?: SubscriptionMark[];
  valueHistory?: ValueHistoryEntry[];
  /** MW-324a: ids of the transactions left out of the report, sorted. */
  reportExclusions?: string[];
  /** MW-327a: wallet groups, sorted by wallet id. */
  walletGroups?: WalletGroup[];
  /** MW-332a: credit card purchases split into installments. */
  cardInstallments?: CardInstallment[];
  /** MW-333a: credit card limits, points and cashback. */
  cardExtras?: CardExtra[];
  /** MW-334a: bunga dompet. */
  walletInterest?: WalletInterest[];
  /** MW-335a: biaya awal semester. */
  semesterCosts?: SemesterCost[];
  /** MW-339a: laporan buatan sendiri. */
  customReports?: SavedReport[];
  /** MW-341a: anggaran per tag atau dompet. */
  scopeBudgets?: ScopeBudget[];
  /** MW-343a: kunci bulan. */
  monthLocks?: MonthLock[];
  /** MW-344a: hari awal minggu. */
  weekStart?: WeekStart;
  /** MW-348a: where transactions were recorded, when the owner saved the location. */
  places?: EntryPlace[];
  /** MW-345a: photos attached to transactions, kept in IndexedDB beside the storage keys. */
  photos?: ReceiptPhoto[];
}

export type RestoreFile =
  | { kind: 'ledger'; ledger: StoredData }
  /** budgets/templates are undefined when the file has no such section (older backups). */
  | ({ kind: 'full'; ledger: StoredData; categorySettings: CategorySettings; budgets?: BudgetMap; templates?: TransactionTemplate[] } & FullBackupExtras);

/** "a", "a dan b", "a, b, dan c". */
export function listWords(words: readonly string[]): string {
  return words.length < 3 ? words.join(' dan ') : `${words.slice(0, -1).join(', ')}, dan ${words[words.length - 1]}`;
}

/**
 * MW-313: the sentence in the restore dialog about the extra sections. Up to three are named; more are counted with
 * the first three as examples, so the dialog stays short on a phone. The full list goes under it, folded.
 */
export function restoreExtrasSentence(extras: readonly string[]): string {
  if (!extras.length) return '';
  if (extras.length <= 3) return `${listWords(extras).replace(/^./, first => first.toUpperCase())} dari file juga menggantikan isian di browser ini.`;
  return `${extras.length} jenis isian lain dari file, misalnya ${listWords(extras.slice(0, 3))}, juga menggantikan isian di browser ini.`;
}

/** MW-174: names of the extra sections a full backup holds, in file order, for the restore and check dialogs. */
export function fullBackupExtraLabels(file: FullBackupExtras): string[] {
  return [
    ...(file.totalBudgets ? ['batas seluruh pengeluaran'] : []),
    ...(file.referenceRates ? ['kurs acuan'] : []),
    ...(file.investmentValues ? ['nilai investasi'] : []),
    ...(file.debts ? ['daftar utang'] : []),
    ...(file.savingsGoals ? ['target tabungan'] : []),
    ...(file.creditCards ? ['kartu kredit'] : []),
    ...(file.assets ? ['aset lain'] : []),
    ...(file.categoryIcons ? ['ikon kategori'] : []),
    ...(file.events ? ['acara'] : []),
    ...(file.payPeriod ? ['tanggal gajian'] : []),
    ...(file.budgetRollover ? ['anggaran berlanjut'] : []),
    ...(file.merchantWatches ? ['pantauan tempat belanja'] : []),
    ...(file.friendSplits ? ['patungan'] : []),
    ...(file.workHours ? ['jam kerja'] : []),
    ...(file.emergencyFund ? ['dana darurat'] : []),
    ...(file.officialInflation ? ['inflasi resmi'] : []),
    ...(file.portfolio ? ['portofolio'] : []),
    ...(file.kakeibo ? ['refleksi bulanan'] : []),
    ...(file.saveRules ? ['aturan nabung'] : []),
    ...(file.challenge52 ? ['tantangan 52 minggu'] : []),
    ...(file.savingTargets ? ['target hemat'] : []),
    ...(file.weeklyBudgets ? ['anggaran mingguan'] : []),
    ...(file.viewMode ? ['mode tampilan'] : []),
    ...(file.costPerUse ? ['harga per pakai'] : []),
    ...(file.receiptSplits ? ['pecahan struk'] : []),
    ...(file.noSpend ? ['hari tanpa jajan'] : []),
    ...(file.needsWants ? ['pembagian 50/30/20'] : []),
    ...(file.walletMinimums ? ['saldo minimum dompet'] : []),
    ...(file.balanceChecks ? ['tanggal cek saldo'] : []),
    ...(file.subscriptionMarks ? ['tanda langganan'] : []),
    ...(file.valueHistory ? ['riwayat nilai'] : []),
    ...(file.reportExclusions ? ['transaksi dikecualikan dari laporan'] : []),
    ...(file.walletGroups ? ['kelompok dompet'] : []),
    ...(file.cardInstallments ? ['cicilan kartu'] : []),
    ...(file.cardExtras ? ['limit dan poin kartu'] : []),
    ...(file.walletInterest ? ['bunga dompet'] : []),
    ...(file.semesterCosts ? ['biaya awal semester'] : []),
    ...(file.customReports ? ['laporan buatan sendiri'] : []),
    ...(file.scopeBudgets ? ['anggaran per tag atau dompet'] : []),
    ...(file.monthLocks ? ['kunci bulan'] : []),
    ...(file.weekStart ? ['hari awal minggu'] : []),
    ...(file.places?.length ? ['lokasi transaksi'] : []),
    ...(file.photos?.length ? ['foto bukti'] : []),
  ];
}

/** A section written only when it holds something, so a file without it is byte-identical to the earlier format. */
const section = (name: string, raw: string | null) => raw === null ? '' : `,"${name}":${raw}`;

export function serializeFullBackup(ledger: StoredData, categorySettings: CategorySettings, budgets: BudgetMap = {},
  templates: readonly TransactionTemplate[] = [], extras: FullBackupExtras = {}): string {
  const settings = validateCategorySettings(categorySettings);
  const validBudgets = validateBudgets(budgets);
  const budgetSection = isEmptyBudgets(validBudgets) ? '' : `,"budgets":${JSON.stringify(validBudgets)}`;
  const validTemplates = validateTemplates(templates);
  const templateSection = validTemplates.length ? `,"templates":${JSON.stringify(validTemplates)}` : '';
  // The same canonical text each value is stored with; an empty value has no stored key and no section.
  const extraSections = section('totalBudgets', serializeTotalBudgets(extras.totalBudgets ?? {}))
    + section('referenceRates', serializeReferenceRates(extras.referenceRates ?? null))
    + section('investmentValues', serializeInvestmentValues(extras.investmentValues ?? {}))
    + section('debts', serializeDebts(extras.debts ?? []))
    + section('savingsGoals', serializeSavingsGoals(extras.savingsGoals ?? []))
    + section('creditCards', serializeCreditCards(extras.creditCards ?? []))
    + section('assets', serializeAssets(extras.assets ?? []))
    + section('categoryIcons', serializeCategoryIcons(extras.categoryIcons ?? []))
    + section('events', serializeEvents(extras.events ?? []))
    + section('payPeriod', serializePayPeriod(extras.payPeriod ?? null))
    + section('budgetRollover', serializeBudgetRollover(extras.budgetRollover ?? []))
    + section('merchantWatches', serializeMerchantWatches(extras.merchantWatches ?? []))
    + section('friendSplits', serializeFriendSplits(extras.friendSplits ?? []))
    + section('workHours', serializeWorkHours(extras.workHours ?? null))
    + section('emergencyFund', serializeEmergencyFund(extras.emergencyFund ?? {}))
    + section('officialInflation', serializeOfficialInflation(extras.officialInflation ?? {}))
    + section('portfolio', serializePortfolio(extras.portfolio ?? []))
    + section('kakeibo', serializeKakeibo(extras.kakeibo ?? null))
    + section('saveRules', serializeSaveRules(extras.saveRules ?? []))
    + section('challenge52', serializeChallenge52(extras.challenge52 ?? null))
    + section('savingTargets', serializeSavingTargets(extras.savingTargets ?? []))
    + section('weeklyBudgets', serializeWeeklyBudgets(extras.weeklyBudgets ?? {}))
    + section('viewMode', serializeViewMode(extras.viewMode ?? null))
    + section('costPerUse', serializeUseItems(extras.costPerUse ?? []))
    + section('receiptSplits', serializeReceiptSplits(extras.receiptSplits ?? null))
    + section('noSpend', serializeNoSpend(extras.noSpend ?? []))
    + section('needsWants', serializeNeedsWants(extras.needsWants ?? []))
    + section('walletMinimums', serializeWalletMinimums(extras.walletMinimums ?? []))
    + section('balanceChecks', serializeBalanceChecks(extras.balanceChecks ?? {}))
    + section('subscriptionMarks', serializeSubscriptionMarks(extras.subscriptionMarks ?? []))
    + section('valueHistory', serializeValueHistory(extras.valueHistory ?? []))
    + section('reportExclusions', serializeReportExclusions(extras.reportExclusions ?? []))
    + section('walletGroups', serializeWalletGroups(extras.walletGroups ?? []))
    + section('cardInstallments', serializeCardInstallments(extras.cardInstallments ?? []))
    + section('cardExtras', serializeCardExtras(extras.cardExtras ?? []))
    + section('walletInterest', serializeWalletInterest(extras.walletInterest ?? []))
    + section('semesterCosts', serializeSemesterCosts(extras.semesterCosts ?? []))
    + section('customReports', serializeCustomReports(extras.customReports ?? []))
    + section('scopeBudgets', serializeScopeBudgets(extras.scopeBudgets ?? []))
    + section('monthLocks', serializeMonthLocks(extras.monthLocks ?? []))
    + section('weekStart', serializeWeekStart(extras.weekStart ?? null))
    + section('places', serializeEntryPlaces(extras.places ?? []))
    + section('photos', serializeReceiptPhotos(extras.photos ?? null));
  // Embed the existing financial wire JSON directly, including its codec version.
  return `{"app":"${FULL_BACKUP_APP}","version":1,"ledger":${serializeBackup(ledger)},"categorySettings":${JSON.stringify(settings)}${budgetSection}${templateSection}${extraSections}}`;
}

/** A refusal whose own text already tells the user what is wrong; it is shown as it is. */
export class RestoreRefusal extends Error {}

export const UNREADABLE_RESTORE_FILE = 'File ini bukan cadangan Uangku yang bisa dibaca. Pilih file uangku-lengkap-….json atau uangku-cadangan-….json.';

/**
 * What to show when a chosen restore file was refused. Parser and validator text is internal wording,
 * often English: it is kept as a detail the user can open, never shown as the message.
 */
export function restoreFailure(reason: unknown): { message: string; detail: string } {
  if (reason instanceof RestoreRefusal || reason instanceof NewerVersionError) return { message: reason.message, detail: '' };
  return { message: UNREADABLE_RESTORE_FILE, detail: reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '' };
}

/** Decode both sections before any caller can offer to apply the restore. */
export function parseRestoreFile(text: string): RestoreFile {
  if (text.length > MAX_RESTORE_BYTES || utf8Bytes(text) > MAX_RESTORE_BYTES) {
    throw new RestoreRefusal('Ukuran mentah file pemulihan maksimal 32 MiB.');
  }
  const file = JSON.parse(text);
  // MW-108: the passphrase envelope is opened before this parser; reaching here means it was not.
  if (file?.app === 'uangku-cadangan-terenkripsi') throw new RestoreRefusal('File ini cadangan berfrasa sandi. Pilih lewat “Pulihkan cadangan” atau “Uji file cadangan” supaya frasa sandinya ditanyakan.');
  if (file?.app !== FULL_BACKUP_APP) return { kind: 'ledger', ledger: readLedgerEnvelope(file) };
  rejectNewerVersion(file.version, 1);

  const full = sourceKeys(file, [...FULL_BACKUP_FIELDS, ...FULL_BACKUP_OPTIONAL], FULL_BACKUP_FIELDS, 'cadangan lengkap');
  if (full.version !== 1) throw new Error('Versi cadangan lengkap tidak valid.');
  assertJsonBudget(full.categorySettings, CATEGORY_SETTINGS_LIMIT, 'pengaturan kategori cadangan');
  const categorySettings = readCategorySettings(full.categorySettings);
  let budgets: BudgetMap | undefined;
  if (Object.hasOwn(full, 'budgets')) {
    assertJsonBudget(full.budgets, BUDGETS_LIMIT, 'anggaran cadangan');
    budgets = validateBudgets(full.budgets);
  }
  let templates: TransactionTemplate[] | undefined;
  if (Object.hasOwn(full, 'templates')) {
    assertJsonBudget(full.templates, TEMPLATES_LIMIT, 'template cadangan');
    templates = validateTemplates(full.templates);
  }
  // MW-174: each checked with the validator its own save uses. A damaged section refuses the whole file before anything is written.
  const extras: FullBackupExtras = {};
  const extra = <T>(name: keyof FullBackupExtras, limit: number, label: string, validate: (value: unknown) => T): T | undefined => {
    if (!Object.hasOwn(full, name)) return undefined;
    try {
      assertJsonBudget(full[name], limit, label);
      return validate(full[name]);
    } catch {
      throw new RestoreRefusal(`Bagian ${label} di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.`);
    }
  };
  const totalBudgets = extra('totalBudgets', TOTAL_BUDGETS_LIMIT, 'batas seluruh pengeluaran', validateTotalBudgets);
  if (totalBudgets) extras.totalBudgets = totalBudgets;
  const referenceRates = extra('referenceRates', REFERENCE_RATES_LIMIT, 'kurs acuan', validateReferenceRates);
  if (referenceRates) extras.referenceRates = referenceRates;
  const investmentValues = extra('investmentValues', INVESTMENT_VALUES_LIMIT, 'nilai investasi', validateInvestmentValues);
  if (investmentValues) extras.investmentValues = investmentValues;
  const debts = extra('debts', DEBTS_LIMIT, 'daftar utang', validateDebts);
  if (debts) extras.debts = debts;
  const savingsGoals = extra('savingsGoals', SAVINGS_GOALS_LIMIT, 'target tabungan', validateSavingsGoals);
  if (savingsGoals) extras.savingsGoals = savingsGoals;
  const creditCards = extra('creditCards', CREDIT_CARDS_LIMIT, 'kartu kredit', validateCreditCards);
  if (creditCards) extras.creditCards = creditCards;
  const assets = extra('assets', ASSETS_LIMIT, 'aset lain', validateAssets);
  if (assets) extras.assets = assets;
  const categoryIcons = extra('categoryIcons', CATEGORY_ICONS_LIMIT, 'ikon kategori', validateCategoryIcons);
  if (categoryIcons) extras.categoryIcons = categoryIcons;
  const events = extra('events', EVENTS_LIMIT, 'acara', validateEvents);
  if (events) extras.events = events;
  const payPeriod = extra('payPeriod', PAY_PERIOD_LIMIT, 'tanggal gajian', validatePayPeriod);
  if (payPeriod) extras.payPeriod = payPeriod;
  const budgetRollover = extra('budgetRollover', BUDGET_ROLLOVER_LIMIT, 'anggaran berlanjut', validateBudgetRollover);
  if (budgetRollover) extras.budgetRollover = budgetRollover;
  const merchantWatches = extra('merchantWatches', MERCHANT_WATCH_LIMIT, 'pantauan tempat belanja', validateMerchantWatches);
  if (merchantWatches) extras.merchantWatches = merchantWatches;
  const friendSplits = extra('friendSplits', FRIEND_SPLITS_LIMIT, 'patungan', validateFriendSplits);
  if (friendSplits) extras.friendSplits = friendSplits;
  const workHours = extra('workHours', WORK_HOURS_LIMIT, 'jam kerja', validateWorkHours);
  if (workHours) extras.workHours = workHours;
  const emergencyFund = extra('emergencyFund', EMERGENCY_FUND_LIMIT, 'dana darurat', validateEmergencyFund);
  if (emergencyFund) extras.emergencyFund = emergencyFund;
  const officialInflation = extra('officialInflation', OFFICIAL_INFLATION_LIMIT, 'inflasi resmi', validateOfficialInflation);
  if (officialInflation) extras.officialInflation = officialInflation;
  const portfolio = extra('portfolio', PORTFOLIO_LIMIT, 'portofolio', validatePortfolio);
  if (portfolio) extras.portfolio = portfolio;
  const kakeibo = extra('kakeibo', KAKEIBO_LIMIT, 'refleksi bulanan', validateKakeibo);
  if (kakeibo) extras.kakeibo = kakeibo;
  const saveRules = extra('saveRules', SAVE_RULES_LIMIT, 'aturan nabung', validateSaveRules);
  if (saveRules) extras.saveRules = saveRules;
  const challenge52 = extra('challenge52', CHALLENGE52_LIMIT, 'tantangan 52 minggu', validateChallenge52);
  if (challenge52) extras.challenge52 = challenge52;
  const savingTargets = extra('savingTargets', SAVING_TARGETS_LIMIT, 'target hemat', validateSavingTargets);
  if (savingTargets) extras.savingTargets = savingTargets;
  const weeklyBudgets = extra('weeklyBudgets', WEEKLY_BUDGET_LIMIT, 'anggaran mingguan', validateWeeklyBudgets);
  if (weeklyBudgets) extras.weeklyBudgets = weeklyBudgets;
  const viewMode = extra('viewMode', VIEW_MODE_LIMIT, 'mode tampilan', validateViewMode);
  if (viewMode) extras.viewMode = viewMode;
  const costPerUse = extra('costPerUse', COST_PER_USE_LIMIT, 'harga per pakai', validateUseItems);
  if (costPerUse) extras.costPerUse = costPerUse;
  const receiptSplits = extra('receiptSplits', RECEIPT_SPLITS_LIMIT, 'pecahan struk', validateReceiptSplits);
  if (receiptSplits) extras.receiptSplits = receiptSplits;
  const noSpend = extra('noSpend', NO_SPEND_LIMIT, 'hari tanpa jajan', validateNoSpend);
  if (noSpend) extras.noSpend = noSpend;
  const needsWants = extra('needsWants', NEEDS_WANTS_LIMIT, 'pembagian 50/30/20', validateNeedsWants);
  if (needsWants) extras.needsWants = needsWants;
  const walletMinimums = extra('walletMinimums', WALLET_MINIMUM_LIMIT, 'saldo minimum dompet', validateWalletMinimums);
  if (walletMinimums) extras.walletMinimums = walletMinimums;
  const balanceChecks = extra('balanceChecks', BALANCE_CHECKS_LIMIT, 'tanggal cek saldo', validateBalanceChecks);
  if (balanceChecks) extras.balanceChecks = balanceChecks;
  const subscriptionMarks = extra('subscriptionMarks', SUBSCRIPTION_MARKS_LIMIT, 'tanda langganan', validateSubscriptionMarks);
  if (subscriptionMarks) extras.subscriptionMarks = subscriptionMarks;
  const valueHistory = extra('valueHistory', VALUE_HISTORY_LIMIT, 'riwayat nilai', validateValueHistory);
  if (valueHistory) extras.valueHistory = valueHistory;
  const reportExclusions = extra('reportExclusions', REPORT_EXCLUSIONS_LIMIT, 'transaksi dikecualikan dari laporan', validateReportExclusions);
  if (reportExclusions) extras.reportExclusions = reportExclusions;
  const walletGroups = extra('walletGroups', WALLET_GROUPS_LIMIT, 'kelompok dompet', validateWalletGroups);
  if (walletGroups) extras.walletGroups = walletGroups;
  const cardInstallments = extra('cardInstallments', CARD_INSTALLMENTS_LIMIT, 'cicilan kartu', validateCardInstallments);
  if (cardInstallments) extras.cardInstallments = cardInstallments;
  const cardExtras = extra('cardExtras', CARD_EXTRAS_LIMIT, 'limit dan poin kartu', validateCardExtras);
  if (cardExtras) extras.cardExtras = cardExtras;
  const walletInterest = extra('walletInterest', WALLET_INTEREST_LIMIT, 'bunga dompet', validateWalletInterest);
  if (walletInterest) extras.walletInterest = walletInterest;
  const semesterCosts = extra('semesterCosts', SEMESTER_COSTS_LIMIT, 'biaya awal semester', validateSemesterCosts);
  if (semesterCosts) extras.semesterCosts = semesterCosts;
  const customReports = extra('customReports', CUSTOM_REPORTS_LIMIT, 'laporan buatan sendiri', validateCustomReports);
  if (customReports) extras.customReports = customReports;
  const scopeBudgets = extra('scopeBudgets', SCOPE_BUDGETS_LIMIT, 'anggaran per tag atau dompet', validateScopeBudgets);
  if (scopeBudgets) extras.scopeBudgets = scopeBudgets;
  const monthLocks = extra('monthLocks', MONTH_LOCKS_LIMIT, 'kunci bulan', validateMonthLocks);
  if (monthLocks) extras.monthLocks = monthLocks;
  const weekStart = extra('weekStart', WEEK_START_LIMIT, 'hari awal minggu', validateWeekStart);
  if (weekStart) extras.weekStart = weekStart;
  const places = extra('places', ENTRY_PLACES_LIMIT, 'lokasi transaksi', validateEntryPlaces);
  if (places?.length) extras.places = places;
  const photos = extra('photos', PHOTOS_LIMIT, 'foto bukti', validateReceiptPhotos);
  if (photos?.length) extras.photos = photos;
  return { kind: 'full', ledger: readLedgerEnvelope(full.ledger), categorySettings, ...(budgets ? { budgets } : {}), ...(templates ? { templates } : {}), ...extras };
}
