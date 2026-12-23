/** Fresh minimum reconstruction. This is not a byte-for-byte restore of cloud Package B. */
import { STORAGE_KEY, prepareBackup, protectNewerLedger, serializeBackup, type StoredData, type StoredRead } from './storage';
import { CATEGORY_SETTINGS_KEY, validateCategorySettings, type CategorySettings } from './categorySettings';
import { effectiveCategorySettings } from './categorySettingsUpgrade';
import { listWords, serializeFullBackup, type FullBackupExtras } from './fullBackup';
import { BUDGETS_KEY, parseStoredBudgets, parseStoredTotalBudgets, serializeBudgets, serializeTotalBudgets, TOTAL_BUDGETS_KEY, type BudgetMap } from './budgets';
import { parseStoredReferenceRates, REFERENCE_RATES_KEY, serializeReferenceRates } from './referenceRates';
import { INVESTMENT_VALUES_KEY, parseStoredInvestmentValues, serializeInvestmentValues } from './investmentValues';
import { DEBTS_KEY, parseStoredDebts, serializeDebts } from './debts';
import { SAVINGS_GOALS_KEY, parseStoredSavingsGoals, serializeSavingsGoals } from './savingsGoals';
import { CREDIT_CARDS_KEY, parseStoredCreditCards, serializeCreditCards } from './creditCards';
import { ASSETS_KEY, parseStoredAssets, serializeAssets } from './assets';
import { CATEGORY_ICONS_KEY, parseStoredCategoryIcons, serializeCategoryIcons } from './categoryIcons';
import { EVENTS_KEY, parseStoredEvents, serializeEvents } from './events';
import { PAY_PERIOD_KEY, parseStoredPayPeriod, serializePayPeriod } from './payPeriod';
import { BUDGET_ROLLOVER_KEY, parseStoredBudgetRollover, serializeBudgetRollover } from './budgetRollover';
import { MERCHANT_WATCH_KEY, parseStoredMerchantWatches, serializeMerchantWatches } from './merchantWatch';
import { FRIEND_SPLITS_KEY, parseStoredFriendSplits, serializeFriendSplits } from './friendSplits';
import { WORK_HOURS_KEY, parseStoredWorkHours, serializeWorkHours } from './workHours';
import { EMERGENCY_FUND_KEY, parseStoredEmergencyFund, serializeEmergencyFund } from './emergencyFund';
import { OFFICIAL_INFLATION_KEY, parseStoredOfficialInflation, serializeOfficialInflation } from './personalInflation';
import { PORTFOLIO_KEY, parseStoredPortfolio, serializePortfolio } from './portfolio';
import { KAKEIBO_KEY, parseStoredKakeibo, serializeKakeibo } from './kakeibo';
import { SAVE_RULES_KEY, parseStoredSaveRules, serializeSaveRules } from './saveRules';
import { CHALLENGE52_KEY, parseStoredChallenge52, serializeChallenge52 } from './challenge52';
import { SAVING_TARGETS_KEY, parseStoredSavingTargets, serializeSavingTargets } from './savingTargets';
import { WEEKLY_BUDGET_KEY, parseStoredWeeklyBudgets, serializeWeeklyBudgets } from './weeklyBudget';
import { VIEW_MODE_KEY, parseStoredViewMode, serializeViewMode } from './viewMode';
import { COST_PER_USE_KEY, parseStoredUseItems, serializeUseItems } from './costPerUse';
import { RECEIPT_SPLITS_KEY, parseStoredReceiptSplits, serializeReceiptSplits } from './receiptSplits';
import { NO_SPEND_KEY, parseStoredNoSpend, serializeNoSpend } from './noSpend';
import { NEEDS_WANTS_KEY, parseStoredNeedsWants, serializeNeedsWants } from './needsWants';
import { BALANCE_CHECKS_KEY, parseStoredBalanceChecks, serializeBalanceChecks } from './balanceChecks';
import { WALLET_MINIMUM_KEY, parseStoredWalletMinimums, serializeWalletMinimums } from './walletMinimum';
import { SUBSCRIPTION_MARKS_KEY, parseStoredSubscriptionMarks, serializeSubscriptionMarks } from './subscriptionMarks';
import { VALUE_HISTORY_KEY, parseStoredValueHistory, serializeValueHistory } from './valueHistory';
import { REPORT_EXCLUSIONS_KEY, parseStoredReportExclusions, serializeReportExclusions } from './reportExclusions';
import { WALLET_GROUPS_KEY, parseStoredWalletGroups, serializeWalletGroups } from './walletGroups';
import { CARD_INSTALLMENTS_KEY, parseStoredCardInstallments, serializeCardInstallments } from './cardInstallments';
import { CARD_EXTRAS_KEY, parseStoredCardExtras, serializeCardExtras } from './cardExtras';
import { WALLET_INTEREST_KEY, parseStoredWalletInterest, serializeWalletInterest } from './walletInterest';
import { SEMESTER_COSTS_KEY, parseStoredSemesterCosts, serializeSemesterCosts } from './semesterCosts';
import { CUSTOM_REPORTS_KEY, parseStoredCustomReports, serializeCustomReports } from './customReports';
import { SCOPE_BUDGETS_KEY, parseStoredScopeBudgets, serializeScopeBudgets } from './scopeBudgets';
import { MONTH_LOCKS_KEY, parseStoredMonthLocks, serializeMonthLocks } from './monthLocks';
import { ENTRY_PLACES_KEY, parseStoredEntryPlaces, placesOfEntries, serializeEntryPlaces } from './entryPlaces';
import { WEEK_START_KEY, parseStoredWeekStart, serializeWeekStart } from './weekStart';
import { photosOfEntries, type ReceiptPhoto } from './receiptPhotos';
import { parseStoredTemplates, serializeTemplates, TEMPLATES_KEY, type TransactionTemplate } from './transactionTemplates';
import { BASE_CLAIM_MS, LEDGER_LOCK, CATEGORY_LOCK, RESTORE_JOURNAL, baseClaimName, recoverProfile, restorePending, withProfileLocks, writeRestoredProfile } from './fullRestoreStorage';
import { recordBackup } from './backupReminder';
import { NewerVersionError } from './newerVersion';
import { withMetadataClaims } from './metadataClaims';

export { LEDGER_LOCK };
const PERSISTENCE_BYTES = 8 * 1024 * 1024;
export type PersistenceStatus = 'unsaved' | 'saving' | 'saved' | 'failed' | 'conflict' | 'unsupported' | 'blocked';
export interface PersistenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export interface PersistenceLocks {
  runExclusive<T>(name: string, task: () => T | Promise<T>): Promise<T>;
  /**
   * Takes `name` if no tab holds it and keeps it until the returned release function is called or the name is stolen.
   * Resolves to null when another holder has it. Without this member a write is a plain compare-and-set.
   */
  claim?(name: string): Promise<(() => void) | null>;
  /** Ends every hold on `name`, whoever has it. */
  revoke?(name: string): Promise<void>;
}
export interface PersistencePorts {
  read(): StoredRead;
  storage(): PersistenceStorage | undefined;
  locks(): PersistenceLocks | undefined;
  profileChanged?(): void;
}
export interface CandidateOptions {
  replaceBlocked?: boolean;
  automaticCashCleanup?: true;
  expectedData?: StoredData;
  expectedToken?: string | null;
  /** budgets/templates and the MW-174 extras: from a full backup; undefined keeps the browser's current ones. */
  restoreCategories?: { settings: CategorySettings; expectedRaw: string | null; budgets?: BudgetMap; templates?: TransactionTemplate[] } & FullBackupExtras;
  /**
   * MW-111b: called once, with the exact text this candidate's own write stored, when setCandidate resolves to true
   * for a ledger-only save. It replaces a serializeBackup of the same document by the caller, which validated and
   * packed the whole ledger a second time. Not called for a failed or conflicting save, for a later retry, or for
   * a full restore (restoreCategories).
   */
  onSaved?: (token: string) => void;
  /**
   * MW-120c: the command that produced this candidate, for a new entry only. When the ledger it was built on has
   * been replaced (a stale form, or a save of another tab that got the ledger lock first), the command is run again
   * on the latest readable ledger and that result is saved, through the same lock, claim and token comparison as
   * any write. It must throw when it no longer fits that ledger; the candidate then stays a draft, as without it.
   * Not used with automaticCashCleanup or restoreCategories.
   */
  reapply?: (latest: StoredData) => StoredData;
}
export interface PersistenceSnapshot {
  data: StoredData;
  blocked: boolean;
  newerLedger: string | null;
  status: PersistenceStatus;
  error: string;
  dirty: boolean;
  pending: boolean;
  supported: boolean;
  remoteChanged: boolean;
  revisionToken: string | null;
}
interface PreparedCandidate { data: StoredData; raw: string }
/** MW-120c: how often one save may run its command again on a newer ledger before it stops at a conflict. */
const REAPPLY_LIMIT = 2;
export type CommitResult =
  | { status: 'saved'; data: StoredData; token: string }
  | { status: 'failed' | 'conflict' | 'unsupported'; message: string };

/** MW-126b: `changed` means the stored record is no longer the one the undone action left. */
export type RestorePreviousResult = { status: 'saved' | 'changed' } | { status: 'failed'; message: string };
const undoBusyMessage = 'Masih ada perubahan yang belum tersimpan. Selesaikan dulu lewat status penyimpanan.';

const unsupportedMessage = 'Browser ini tidak mendukung Web Locks. Perubahan belum tersimpan; unduh pemulihan dan gunakan browser yang mendukungnya.';
const conflictMessage = 'Data berubah di tab lain atau sejak formulir dibuka. Perubahan lokal belum tersimpan. Unduh pemulihan sebelum memuat data terbaru.';
const staleBackupMessage = 'Cadangan lengkap belum dapat dibuat. Periksa status penyimpanan dan muat catatan serta kategori terbaru.';
const unreadableBackupMessage = 'Data asli belum bisa dibaca. Izinkan penyimpanan untuk situs ini, lalu muat catatan terbaru.';
const profileChangedMessage = 'Catatan atau kategori berubah sejak pratinjau dibuka. Buka kembali cadangan untuk memeriksa ulang.';

function freezeData(data: StoredData): StoredData {
  // Metadata contains nested source facts, references and transfer decisions.
  // Freezing only the financial arrays would let a caller change those facts
  // after a candidate had been queued behind another tab's lock.
  const seen = new WeakSet<object>();
  function freeze(value: unknown): void {
    if (value === null || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  freeze(data);
  return data;
}

/**
 * MW-111b: documents this module validated, packed and then froze, with the text they were packed to.
 * freezeData freezes every nested value, so such a document cannot differ from the one that was validated;
 * validating and packing the same object again can only produce the same text. prepareCandidate adds to it, and
 * MW-111c: so does loadedData, for a document read from storage whose stored text is exactly that packed text.
 */
const preparedText = new WeakMap<object, string>();

/** Freezes a document read through the ports. A read marked exact is remembered with its token, as if prepared here. */
function loadedData(read: StoredRead): StoredData {
  const data = freezeData(read.data);
  // A blocked read carries placeholder data next to the stored text: never pair the two.
  if (read.exact && !read.blocked && read.token !== null) preparedText.set(data, read.token);
  return data;
}

function assertPersistenceBytes(raw: string): void {
  if (new TextEncoder().encode(raw).byteLength > PERSISTENCE_BYTES) {
    throw new Error('Ukuran data maksimal 8 MiB. Data lama belum diubah.');
  }
}

/** The stored and exported text of a ledger; a document prepareCandidate already produced is not packed again. */
function ledgerText(data: StoredData): string {
  return preparedText.get(data) ?? serializeBackup(data);
}

/** Validate and detach a command's input before it enters an asynchronous queue. */
export function prepareCandidate(value: unknown): PreparedCandidate {
  const known = value !== null && typeof value === 'object' ? preparedText.get(value) : undefined;
  if (known !== undefined) {
    // The size is still counted: this limit does not depend on the document having been seen before.
    assertPersistenceBytes(known);
    return { data: value as StoredData, raw: known };
  }
  const { data, raw } = prepareBackup(value);
  assertPersistenceBytes(raw);
  const frozen = freezeData(data);
  preparedText.set(frozen, raw);
  return { data: frozen, raw };
}

/** A write the browser refused for lack of room. Chromium and WebKit name it QuotaExceededError (legacy code 22); Firefox also uses NS_ERROR_DOM_QUOTA_REACHED (code 1014). */
export function isQuotaError(reason: unknown): boolean {
  if (reason === null || typeof reason !== 'object') return false;
  const { name, code } = reason as { name?: unknown; code?: unknown };
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}
/**
 * Says what happened and what to do. The advice is the one download that works while a save is pending:
 * a full backup is refused until the unsaved work is resolved. Deleting bank rows is not suggested: bank
 * facts are kept, and it is untested whether that frees room.
 */
export const STORAGE_FULL_MESSAGE = 'Penyimpanan browser penuh, jadi perubahan ini belum tersimpan. Catatan yang sudah tersimpan tetap utuh. Unduh pekerjaan yang belum tersimpan: file itu memuat seluruh transaksi termasuk perubahan ini.';

/** Lock names for one ledger write: the claim on the text it replaces, and the name its own text is claimed under. */
interface ClaimNames { base: string; /** null when the write changes no byte. */ next: string | null }

/** Hashed before the ledger lock is requested, so the lock is not held meanwhile. null: the port has no claims. */
async function claimNames(locks: PersistenceLocks, base: string | null, next: string): Promise<ClaimNames | null> {
  if (!locks.claim) return null;
  return { base: await baseClaimName(base), next: next === base ? null : await baseClaimName(next) };
}

/**
 * Inside the ledger lock, once the ledger text has been replaced. The claim on the replaced text stays until it
 * expires, unless no byte changed. The text now stored is a valid base again, even if an earlier write that moved
 * away from that very text (A to B, then back to A) still holds its claim on it, so that claim is ended.
 * Nothing here may fail the write: it is already stored, and at worst the next save waits out the older claim.
 */
async function ledgerWritten(locks: PersistenceLocks, names: ClaimNames, release: (() => void) | undefined): Promise<void> {
  try {
    if (names.next === null) release?.();
    else {
      // Recovery may have waited on a different lock. Count the full stale-view
      // protection period from the write, however long it took to get here.
      if (release) setTimeout(release, BASE_CLAIM_MS);
      await locks.revoke?.(names.next);
    }
  } catch { /* See above. */ }
}

async function commitPrepared(
  prepared: PreparedCandidate, expectedToken: string | null,
  storage: PersistenceStorage | undefined, locks: PersistenceLocks | undefined, tokenWasValidated = false,
): Promise<CommitResult> {
  if (!locks) return { status: 'unsupported', message: unsupportedMessage };
  if (!storage) return { status: 'failed', message: 'Penyimpanan browser tidak tersedia. Perubahan lokal belum tersimpan.' };
  try {
    if (!tokenWasValidated) protectNewerLedger(expectedToken);
    const names = await claimNames(locks, expectedToken, prepared.raw);
    // Every cooperating tab uses this same lock. Comparison and setItem occur in
    // one exclusive section; a storage listener alone would not prevent races.
    return await locks.runExclusive(LEDGER_LOCK, async () => {
      // The exclusive section is not enough by itself. A tab's view of localStorage can trail another tab's
      // write by milliseconds, and the lock is handed over without waiting for it: the next tab enters, still
      // reads the old text, passes the comparison and overwrites a save that both tabs reported as stored.
      // The lock manager is the one cross-tab state that is ordered with that hand-over, so a write also claims
      // the text it replaces there, as a lock name. While the claim is held no second write can start from the
      // same text, whatever its tab reads. The claim comes first: once it is refused, this tab's view of the
      // ledger, and of a restore journal it may still show, is known to trail and must not be acted on.
      const release = names ? await locks.claim?.(names.base) : undefined;
      if (release === null) return { status: 'conflict' as const, message: conflictMessage };
      let written = false;
      try {
        if (storage.getItem(RESTORE_JOURNAL) !== null &&
            !await locks.runExclusive(CATEGORY_LOCK, () => recoverProfile(storage, undefined, locks))) {
          return { status: 'conflict' as const, message: conflictMessage };
        }
        if (storage.getItem(STORAGE_KEY) !== expectedToken) {
          return { status: 'conflict' as const, message: conflictMessage };
        }
        storage.setItem(STORAGE_KEY, prepared.raw);
        written = true;
      } finally {
        // Nothing was written, so the text is still a valid base, also for this tab's own retry.
        if (!written) release?.();
      }
      if (names) await ledgerWritten(locks, names, release);
      return { status: 'saved' as const, data: prepared.data, token: prepared.raw };
    });
  } catch (reason) {
    if (reason instanceof NewerVersionError) return { status: 'failed', message: reason.message };
    return { status: 'failed', message: isQuotaError(reason) ? STORAGE_FULL_MESSAGE : 'Penyimpanan gagal. Perubahan lokal belum tersimpan; unduh pemulihan atau coba lagi.' };
  }
}

/** Standalone coordinated writer, also used for pure regression tests. */
export async function commitCandidate(
  value: unknown, expectedToken: string | null,
  storage: PersistenceStorage | undefined, locks: PersistenceLocks | undefined,
): Promise<CommitResult> {
  let prepared: PreparedCandidate;
  try { prepared = prepareCandidate(value); }
  catch (reason) { return { status: 'failed', message: reason instanceof Error ? reason.message : 'Data tidak valid.' }; }
  return commitPrepared(prepared, expectedToken, storage, locks);
}

/**
 * Pure state controller. Only explicit commands write; subscriptions/effects
 * observe storage. Dirty candidates stay available after conflicts or failure.
 */
export class LedgerPersistenceController {
  private snapshot: PersistenceSnapshot;
  private baseToken: string | null;
  private blockedRaw: string | null;
  // Only the effect that removes empty cash wallets can abandon its candidate on conflict.
  private draft: (PreparedCandidate & { cleanupBase?: PersistenceSnapshot; reapply?: CandidateOptions['reapply'] }) | null = null;
  private draftToken: string | null = null;
  private draftRetryBlocked = false;
  private readonly knownTokens = new WeakMap<StoredData, string | null>();
  private readonly listeners = new Set<() => void>();

  constructor(initial: StoredRead, private readonly ports: PersistencePorts) {
    const supported = Boolean(ports.locks());
    const data = loadedData(initial);
    this.baseToken = initial.token;
    this.blockedRaw = initial.blocked ? initial.token : null;
    this.knownTokens.set(data, initial.token);
    this.snapshot = {
      data, blocked: initial.blocked, newerLedger: initial.newerVersion ? initial.token : null, supported, dirty: false, pending: false, remoteChanged: false,
      revisionToken: initial.token,
      status: initial.blocked ? 'blocked' : !supported ? 'unsupported' : initial.persisted ? 'saved' : 'unsaved',
      error: initial.error ?? (!supported ? unsupportedMessage : ''),
    };
  }

  getSnapshot = (): PersistenceSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(patch: Partial<PersistenceSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch, revisionToken: this.baseToken };
    for (const listener of this.listeners) listener();
  }

  async setCandidate(value: StoredData, _message = '', options: CandidateOptions = {}): Promise<boolean> {
    // A second event cannot replace a pending or failed draft, even before React
    // has rerendered to disable its controls.
    if (this.snapshot.pending || this.snapshot.dirty || this.snapshot.newerLedger !== null) return false;
    if (this.snapshot.blocked && !options.replaceBlocked) {
      this.update({ status: 'blocked', error: 'Data tersimpan belum dapat dibaca. Gunakan pemulihan atau mulai ulang yang dikonfirmasi; data lama belum diubah.' });
      return false;
    }
    let prepared: PreparedCandidate;
    try { prepared = prepareCandidate(value); }
    catch (reason) {
      this.update({ error: reason instanceof Error ? reason.message : 'Data tidak valid.' });
      return false;
    }
    if (options.restoreCategories) return this.restoreProfile(prepared, options.restoreCategories, options);
    // undefined means no optional guard; null is a real guard for empty storage.
    const hasExpectedToken = options.expectedToken !== undefined;
    const staleToken = hasExpectedToken && options.expectedToken !== this.baseToken;
    const staleData = options.expectedData !== undefined && options.expectedData !== this.snapshot.data;
    if (options.automaticCashCleanup && (staleToken || staleData)) {
      this.checkRemote();
      return false;
    }
    const reapply = options.automaticCashCleanup ? undefined : options.reapply;
    if ((staleToken || staleData) && reapply) {
      // MW-120c: the form was built on an older ledger. Its command runs again on the one this tab shows now;
      // if it no longer fits, the original candidate is kept as a conflicting draft below.
      try { prepared = prepareCandidate(reapply(this.snapshot.data)); }
      catch { return this.keepStaleDraft(prepared, options); }
      this.draft = { ...prepared, reapply };
      this.draftToken = this.baseToken;
      this.draftRetryBlocked = false;
      this.update({ data: prepared.data, dirty: true });
      return this.finishWrite(options);
    }
    if (staleToken || staleData) return this.keepStaleDraft(prepared, options);
    this.draft = options.automaticCashCleanup ? { ...prepared, cleanupBase: this.snapshot } : reapply ? { ...prepared, reapply } : prepared;
    this.draftToken = this.baseToken;
    this.draftRetryBlocked = false;
    if (!options.automaticCashCleanup) this.update({ data: prepared.data, dirty: true });
    return this.finishWrite(options);
  }

  private async finishWrite(options: CandidateOptions): Promise<boolean> {
    // The text stored may be that of the command run again on a newer ledger, so it is taken from the write.
    const saved = await this.writeDraft();
    if (saved === false) return false;
    options.onSaved?.(saved);
    return true;
  }

  /** A candidate built on a ledger this tab no longer shows stays a draft, tied to the token it was built on. */
  private keepStaleDraft(prepared: PreparedCandidate, options: CandidateOptions): false {
    this.draft = prepared;
    this.draftToken = this.baseToken;
    this.draftRetryBlocked = false;
    if (options.expectedToken !== undefined) this.draftToken = options.expectedToken;
    else if (options.expectedData && this.knownTokens.has(options.expectedData)) this.draftToken = this.knownTokens.get(options.expectedData)!;
    else this.draftRetryBlocked = true;
    this.update({ data: prepared.data, dirty: true, status: 'conflict', error: conflictMessage, remoteChanged: true });
    return false;
  }

  private async restoreProfile(candidate: PreparedCandidate, categories: NonNullable<CandidateOptions['restoreCategories']>,
    options: CandidateOptions): Promise<boolean> {
    const locks = this.ports.locks(), storage = this.ports.storage();
    if (!locks || !storage) {
      this.update({ error: !locks ? unsupportedMessage : 'Penyimpanan browser tidak tersedia.' });
      return false;
    }
    const token = options.expectedToken === undefined ? this.baseToken : options.expectedToken;
    if (token !== this.baseToken || (options.expectedData !== undefined && options.expectedData !== this.snapshot.data)) {
      this.update({ error: 'Data berubah sejak pratinjau dibuka. Buka kembali cadangan untuk memeriksa ulang.' });
      return false;
    }
    let nextSettings: string;
    try { nextSettings = JSON.stringify(validateCategorySettings(categories.settings)); }
    catch (error) { this.update({ error: error instanceof Error ? error.message : 'Pengaturan kategori tidak valid.' }); return false; }
    let nextBudgets: string | undefined;
    try { if (categories.budgets) nextBudgets = serializeBudgets(categories.budgets); }
    catch (error) { this.update({ error: error instanceof Error ? error.message : 'Anggaran pada cadangan tidak valid.' }); return false; }
    let nextTemplates: string | undefined;
    try { if (categories.templates) nextTemplates = serializeTemplates(categories.templates); }
    catch (error) { this.update({ error: error instanceof Error ? error.message : 'Template pada cadangan tidak valid.' }); return false; }
    // MW-174: null removes the key, as the value's own save does when nothing is left.
    let nextTotals: string | null | undefined, nextRates: string | null | undefined, nextInvestments: string | null | undefined;
    let nextDebts: string | null | undefined, nextGoals: string | null | undefined, nextCards: string | null | undefined, nextAssets: string | null | undefined, nextEvents: string | null | undefined;
    let nextIcons: string | null | undefined, nextPay: string | null | undefined, nextRollover: string | null | undefined;
    let nextWatches: string | null | undefined;
    let nextSplits: string | null | undefined;
    let nextWork: string | null | undefined;
    let nextFund: string | null | undefined;
    let nextInflation: string | null | undefined, nextPortfolio: string | null | undefined, nextKakeibo: string | null | undefined, nextRules: string | null | undefined, nextChallenge: string | null | undefined, nextTargets: string | null | undefined, nextViewMode: string | null | undefined, nextReceiptSplits: string | null | undefined;
    let nextWeekly: string | null | undefined;
    let nextCostPerUse: string | null | undefined;
    let nextNoSpend: string | null | undefined;
    let nextNeedsWants: string | null | undefined;
    let nextMinimums: string | null | undefined;
    let nextBalanceChecks: string | null | undefined;
    let nextSubscriptionMarks: string | null | undefined;
    let nextValueHistory: string | null | undefined;
    let nextExclusions: string | null | undefined;
    let nextWalletGroups: string | null | undefined;
    let nextCardInstallments: string | null | undefined;
    let nextCardExtras: string | null | undefined;
    let nextWalletInterest: string | null | undefined;
    let nextSemesterCosts: string | null | undefined;
    let nextCustomReports: string | null | undefined;
    let nextScopeBudgets: string | null | undefined;
    let nextMonthLocks: string | null | undefined;
    let nextWeekStart: string | null | undefined;
    let nextPlaces: string | null | undefined;
    try {
      if (categories.totalBudgets) nextTotals = serializeTotalBudgets(categories.totalBudgets);
      if (categories.referenceRates) nextRates = serializeReferenceRates(categories.referenceRates);
      if (categories.investmentValues) nextInvestments = serializeInvestmentValues(categories.investmentValues);
      if (categories.debts) nextDebts = serializeDebts(categories.debts);
      if (categories.savingsGoals) nextGoals = serializeSavingsGoals(categories.savingsGoals);
      if (categories.creditCards) nextCards = serializeCreditCards(categories.creditCards);
      if (categories.assets) nextAssets = serializeAssets(categories.assets);
      if (categories.categoryIcons) nextIcons = serializeCategoryIcons(categories.categoryIcons);
      if (categories.events) nextEvents = serializeEvents(categories.events);
      if (categories.payPeriod) nextPay = serializePayPeriod(categories.payPeriod);
      if (categories.budgetRollover) nextRollover = serializeBudgetRollover(categories.budgetRollover);
      if (categories.merchantWatches) nextWatches = serializeMerchantWatches(categories.merchantWatches);
      if (categories.friendSplits) nextSplits = serializeFriendSplits(categories.friendSplits);
      if (categories.workHours) nextWork = serializeWorkHours(categories.workHours);
      if (categories.emergencyFund) nextFund = serializeEmergencyFund(categories.emergencyFund);
      if (categories.officialInflation) nextInflation = serializeOfficialInflation(categories.officialInflation);
      if (categories.portfolio) nextPortfolio = serializePortfolio(categories.portfolio);
      if (categories.kakeibo) nextKakeibo = serializeKakeibo(categories.kakeibo);
      if (categories.saveRules) nextRules = serializeSaveRules(categories.saveRules);
      if (categories.challenge52) nextChallenge = serializeChallenge52(categories.challenge52);
      if (categories.savingTargets) nextTargets = serializeSavingTargets(categories.savingTargets);
      if (categories.weeklyBudgets) nextWeekly = serializeWeeklyBudgets(categories.weeklyBudgets);
      if (categories.viewMode) nextViewMode = serializeViewMode(categories.viewMode);
      if (categories.costPerUse) nextCostPerUse = serializeUseItems(categories.costPerUse);
      if (categories.receiptSplits) nextReceiptSplits = serializeReceiptSplits(categories.receiptSplits);
      if (categories.noSpend) nextNoSpend = serializeNoSpend(categories.noSpend);
      if (categories.needsWants) nextNeedsWants = serializeNeedsWants(categories.needsWants);
      if (categories.walletMinimums) nextMinimums = serializeWalletMinimums(categories.walletMinimums);
      if (categories.balanceChecks) nextBalanceChecks = serializeBalanceChecks(categories.balanceChecks);
      if (categories.subscriptionMarks) nextSubscriptionMarks = serializeSubscriptionMarks(categories.subscriptionMarks);
      if (categories.valueHistory) nextValueHistory = serializeValueHistory(categories.valueHistory);
      if (categories.reportExclusions) nextExclusions = serializeReportExclusions(categories.reportExclusions);
      if (categories.walletGroups) nextWalletGroups = serializeWalletGroups(categories.walletGroups);
      if (categories.cardInstallments) nextCardInstallments = serializeCardInstallments(categories.cardInstallments);
      if (categories.cardExtras) nextCardExtras = serializeCardExtras(categories.cardExtras);
      if (categories.walletInterest) nextWalletInterest = serializeWalletInterest(categories.walletInterest);
      if (categories.semesterCosts) nextSemesterCosts = serializeSemesterCosts(categories.semesterCosts);
      if (categories.customReports) nextCustomReports = serializeCustomReports(categories.customReports);
      if (categories.scopeBudgets) nextScopeBudgets = serializeScopeBudgets(categories.scopeBudgets);
      if (categories.monthLocks) nextMonthLocks = serializeMonthLocks(categories.monthLocks);
      if (categories.weekStart) nextWeekStart = serializeWeekStart(categories.weekStart);
      if (categories.places) nextPlaces = serializeEntryPlaces(categories.places);
    } catch (error) { this.update({ error: error instanceof Error ? error.message : 'Isian pada cadangan tidak valid.' }); return false; }
    const unsavedSections: string[] = [];
    const expectedSettings = categories.expectedRaw;
    this.update({ pending: true, status: 'saving', error: '' });
    try {
      // Preserve legacy whitespace/encoding when only settings were changed.
      const nextLedger = token !== null && !this.snapshot.blocked && candidate.raw === ledgerText(this.snapshot.data) ? token : candidate.raw;
      // Even a settings-only restore was previewed against a particular ledger. Reject a
      // displaced base before stale reads can pass the comparisons and overwrite settings.
      const names = await claimNames(locks, token, nextLedger);
      await withProfileLocks(locks, async () => {
        const claim = names ? await locks.claim?.(names.base) : undefined;
        if (claim === null) throw new Error(profileChangedMessage);
        let release = claim;
        let replacingLedger = false;
        try {
          if (!await recoverProfile(storage, undefined, locks)) throw new Error(profileChangedMessage);
          if (storage.getItem(STORAGE_KEY) !== token || storage.getItem(CATEGORY_SETTINGS_KEY) !== expectedSettings) {
            throw new Error(profileChangedMessage);
          }
          // A backup without a section preserves it, even when this tab cannot read that key.
          const listed: Array<{ key: string; label: string; next: string | null | undefined }> = [
            { key: BUDGETS_KEY, label: 'anggaran', next: nextBudgets },
            { key: TEMPLATES_KEY, label: 'template', next: nextTemplates },
            { key: TOTAL_BUDGETS_KEY, label: 'batas seluruh pengeluaran', next: nextTotals },
            { key: REFERENCE_RATES_KEY, label: 'kurs acuan', next: nextRates },
            { key: INVESTMENT_VALUES_KEY, label: 'nilai investasi', next: nextInvestments },
            { key: DEBTS_KEY, label: 'daftar utang', next: nextDebts },
            { key: SAVINGS_GOALS_KEY, label: 'target tabungan', next: nextGoals },
            { key: CREDIT_CARDS_KEY, label: 'kartu kredit', next: nextCards },
            { key: ASSETS_KEY, label: 'aset lain', next: nextAssets },
            { key: CATEGORY_ICONS_KEY, label: 'ikon kategori', next: nextIcons },
            { key: EVENTS_KEY, label: 'acara', next: nextEvents },
            { key: PAY_PERIOD_KEY, label: 'tanggal gajian', next: nextPay },
            { key: BUDGET_ROLLOVER_KEY, label: 'anggaran berlanjut', next: nextRollover },
            { key: MERCHANT_WATCH_KEY, label: 'pantauan tempat belanja', next: nextWatches },
            { key: FRIEND_SPLITS_KEY, label: 'patungan', next: nextSplits },
            { key: WORK_HOURS_KEY, label: 'jam kerja', next: nextWork },
            { key: EMERGENCY_FUND_KEY, label: 'dana darurat', next: nextFund },
            { key: OFFICIAL_INFLATION_KEY, label: 'inflasi resmi', next: nextInflation },
            { key: PORTFOLIO_KEY, label: 'portofolio', next: nextPortfolio },
            { key: KAKEIBO_KEY, label: 'refleksi bulanan', next: nextKakeibo },
            { key: SAVE_RULES_KEY, label: 'aturan nabung', next: nextRules },
            { key: CHALLENGE52_KEY, label: 'tantangan 52 minggu', next: nextChallenge },
            { key: SAVING_TARGETS_KEY, label: 'target hemat', next: nextTargets },
            { key: WEEKLY_BUDGET_KEY, label: 'anggaran mingguan', next: nextWeekly },
            { key: VIEW_MODE_KEY, label: 'mode tampilan', next: nextViewMode },
            { key: COST_PER_USE_KEY, label: 'harga per pakai', next: nextCostPerUse },
            { key: RECEIPT_SPLITS_KEY, label: 'pecahan struk', next: nextReceiptSplits },
            { key: NO_SPEND_KEY, label: 'hari tanpa jajan', next: nextNoSpend },
            { key: NEEDS_WANTS_KEY, label: 'pembagian 50/30/20', next: nextNeedsWants },
            { key: WALLET_MINIMUM_KEY, label: 'saldo minimum dompet', next: nextMinimums },
            { key: BALANCE_CHECKS_KEY, label: 'tanggal cek saldo', next: nextBalanceChecks },
            { key: SUBSCRIPTION_MARKS_KEY, label: 'tanda langganan', next: nextSubscriptionMarks },
            { key: VALUE_HISTORY_KEY, label: 'riwayat nilai', next: nextValueHistory },
            { key: REPORT_EXCLUSIONS_KEY, label: 'transaksi dikecualikan dari laporan', next: nextExclusions },
            { key: WALLET_GROUPS_KEY, label: 'kelompok dompet', next: nextWalletGroups },
            { key: CARD_INSTALLMENTS_KEY, label: 'cicilan kartu', next: nextCardInstallments },
            { key: CARD_EXTRAS_KEY, label: 'limit dan poin kartu', next: nextCardExtras },
            { key: WALLET_INTEREST_KEY, label: 'bunga dompet', next: nextWalletInterest },
            { key: SEMESTER_COSTS_KEY, label: 'biaya awal semester', next: nextSemesterCosts },
            { key: CUSTOM_REPORTS_KEY, label: 'laporan buatan sendiri', next: nextCustomReports },
            { key: SCOPE_BUDGETS_KEY, label: 'anggaran per tag atau dompet', next: nextScopeBudgets },
            { key: MONTH_LOCKS_KEY, label: 'kunci bulan', next: nextMonthLocks },
            { key: WEEK_START_KEY, label: 'hari awal minggu', next: nextWeekStart },
            { key: ENTRY_PLACES_KEY, label: 'lokasi transaksi', next: nextPlaces },
          ];
          const sections = listed.map(section => ({ ...section, raw: locks.claim && section.next !== undefined ? storage.getItem(section.key) : undefined }));
          const bases = [{ key: CATEGORY_SETTINGS_KEY, raw: expectedSettings, message: profileChangedMessage }];
          for (const { key, raw, label } of sections) {
            if (raw !== undefined) bases.push({ key, raw, message: `Pengaturan ${label} berubah di tab lain. Buka kembali cadangan untuk memeriksa ulang.` });
          }
          await withMetadataClaims(storage, locks, bases, async target => {
            if (storage.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
            if (storage.getItem(STORAGE_KEY) !== token) throw new Error(profileChangedMessage);
            replacingLedger = nextLedger !== token;
            await writeRestoredProfile(target, token, nextLedger, expectedSettings, nextSettings);
            if (names) await ledgerWritten(locks, names, release);
            release = undefined;
            // The ledger commit point has passed. A refused optional write leaves the
            // existing section in place and its warning must not undo the restore.
            for (const { key, next, raw, label } of sections) {
              if (next === undefined || next === (raw === undefined ? target.getItem(key) : raw)) continue;
              try {
                if (next === null) target.removeItem(key);
                else target.setItem(key, next);
              } catch { unsavedSections.push(label); }
            }
            // A settings-only restore can preserve the ledger's original formatting.
            // Record those exact bytes while the restored profile is still locked.
            if (!unsavedSections.length) recordBackup(nextLedger, new Date(), target);
          });
        } catch (error) {
          // Recovery and token checks never replace the ledger. After a failed write attempt,
          // retain protection if the ledger changed or the outcome cannot be read.
          if (release) {
            if (replacingLedger) {
              try { replacingLedger = storage.getItem(STORAGE_KEY) !== token; } catch { /* Outcome unknown. */ }
            }
            if (replacingLedger) setTimeout(release, BASE_CLAIM_MS);
            else release();
          }
          throw error;
        }
      });
      this.baseToken = nextLedger;
      this.blockedRaw = null;
      this.knownTokens.set(candidate.data, nextLedger);
      this.update({ data: candidate.data, blocked: false, status: 'saved', pending: false, remoteChanged: false,
        error: unsavedSections.length
          ? `Catatan dan kategori sudah dipulihkan, tetapi ${listWords(unsavedSections)} dari cadangan belum tersimpan. Periksa ruang penyimpanan browser.` : '' });
      this.ports.profileChanged?.();
      this.checkRemote();
      return true;
    } catch (error) {
      // A full-file restore never enters the ledger-only retry or recovery path.
      this.update({ pending: false, status: this.snapshot.blocked ? 'blocked' : 'failed',
        error: error instanceof Error && error.name === 'Error' ? error.message : 'Pemulihan lengkap gagal. Periksa ruang penyimpanan lalu buka kembali file cadangan.' });
      this.ports.profileChanged?.();
      return false;
    }
  }

  /** `photos` (MW-345a) are read from IndexedDB by the caller; the ones of deleted transactions are left out here. */
  exportFullBackup = async (expectedCategoryRaw: string | null, photos: readonly ReceiptPhoto[] = []): Promise<string> => {
    const storage = this.ports.storage(), locks = this.ports.locks();
    if (!storage || (this.snapshot.blocked && this.blockedRaw === null)) throw new Error(unreadableBackupMessage);
    const ledger = this.snapshot.data, token = this.baseToken;
    const verify = () => {
      if (this.snapshot.blocked || this.snapshot.dirty || this.snapshot.pending || this.snapshot.data !== ledger ||
          storage.getItem(RESTORE_JOURNAL) !== null || storage.getItem(STORAGE_KEY) !== token ||
          storage.getItem(CATEGORY_SETTINGS_KEY) !== expectedCategoryRaw) {
        throw new Error(staleBackupMessage);
      }
    };
    const exportCurrent = () => {
      verify();
      const budgets = storage.getItem(BUDGETS_KEY), templates = storage.getItem(TEMPLATES_KEY);
      const totals = storage.getItem(TOTAL_BUDGETS_KEY), rates = storage.getItem(REFERENCE_RATES_KEY), investments = storage.getItem(INVESTMENT_VALUES_KEY);
      const debts = storage.getItem(DEBTS_KEY), goals = storage.getItem(SAVINGS_GOALS_KEY), cards = storage.getItem(CREDIT_CARDS_KEY), assets = storage.getItem(ASSETS_KEY), events = storage.getItem(EVENTS_KEY);
      const icons = storage.getItem(CATEGORY_ICONS_KEY), pay = storage.getItem(PAY_PERIOD_KEY), rollover = storage.getItem(BUDGET_ROLLOVER_KEY);
      const watches = storage.getItem(MERCHANT_WATCH_KEY);
      const splits = storage.getItem(FRIEND_SPLITS_KEY);
      const work = storage.getItem(WORK_HOURS_KEY);
      const fund = storage.getItem(EMERGENCY_FUND_KEY);
      const inflation = storage.getItem(OFFICIAL_INFLATION_KEY), portfolio = storage.getItem(PORTFOLIO_KEY), kakeiboRaw = storage.getItem(KAKEIBO_KEY), saveRules = storage.getItem(SAVE_RULES_KEY), challenge = storage.getItem(CHALLENGE52_KEY), targets = storage.getItem(SAVING_TARGETS_KEY), viewModeRaw = storage.getItem(VIEW_MODE_KEY), receiptSplitsRaw = storage.getItem(RECEIPT_SPLITS_KEY);
      const weekly = storage.getItem(WEEKLY_BUDGET_KEY);
      const costPerUse = storage.getItem(COST_PER_USE_KEY);
      const noSpend = storage.getItem(NO_SPEND_KEY);
      const needsWants = storage.getItem(NEEDS_WANTS_KEY);
      const minimums = storage.getItem(WALLET_MINIMUM_KEY);
      const balanceChecks = storage.getItem(BALANCE_CHECKS_KEY);
      const subscriptionMarks = storage.getItem(SUBSCRIPTION_MARKS_KEY);
      const valueHistory = storage.getItem(VALUE_HISTORY_KEY);
      const exclusions = storage.getItem(REPORT_EXCLUSIONS_KEY);
      const walletGroups = storage.getItem(WALLET_GROUPS_KEY);
      const cardInstallments = storage.getItem(CARD_INSTALLMENTS_KEY);
      const cardExtras = storage.getItem(CARD_EXTRAS_KEY);
      const walletInterest = storage.getItem(WALLET_INTEREST_KEY);
      const semesterCosts = storage.getItem(SEMESTER_COSTS_KEY);
      const customReports = storage.getItem(CUSTOM_REPORTS_KEY);
      const scopeBudgets = storage.getItem(SCOPE_BUDGETS_KEY);
      const monthLocks = storage.getItem(MONTH_LOCKS_KEY);
      const weekStartRaw = storage.getItem(WEEK_START_KEY);
      const placesRaw = storage.getItem(ENTRY_PLACES_KEY);
      const serialize = () => {
        // MW-174: an unreadable stored value refuses the backup, as an unreadable budget does, rather than leaving it out unseen.
        let extras: FullBackupExtras;
        try {
          const referenceRates = parseStoredReferenceRates(rates), payPeriod = parseStoredPayPeriod(pay), kakeibo = parseStoredKakeibo(kakeiboRaw);
          const workHours = parseStoredWorkHours(work), challenge52 = parseStoredChallenge52(challenge), viewMode = parseStoredViewMode(viewModeRaw), receiptSplits = parseStoredReceiptSplits(receiptSplitsRaw);
          extras = { totalBudgets: parseStoredTotalBudgets(totals), investmentValues: parseStoredInvestmentValues(investments), ...(referenceRates ? { referenceRates } : {}),
            debts: parseStoredDebts(debts), savingsGoals: parseStoredSavingsGoals(goals), creditCards: parseStoredCreditCards(cards), assets: parseStoredAssets(assets),
            categoryIcons: parseStoredCategoryIcons(icons), events: parseStoredEvents(events), ...(payPeriod ? { payPeriod } : {}),
            budgetRollover: parseStoredBudgetRollover(rollover),
            merchantWatches: parseStoredMerchantWatches(watches),
            friendSplits: parseStoredFriendSplits(splits), ...(workHours ? { workHours } : {}), emergencyFund: parseStoredEmergencyFund(fund),
            officialInflation: parseStoredOfficialInflation(inflation),
            portfolio: parseStoredPortfolio(portfolio), ...(kakeibo ? { kakeibo } : {}), saveRules: parseStoredSaveRules(saveRules), ...(challenge52 ? { challenge52 } : {}), savingTargets: parseStoredSavingTargets(targets), weeklyBudgets: parseStoredWeeklyBudgets(weekly), ...(viewMode ? { viewMode } : {}), costPerUse: parseStoredUseItems(costPerUse), ...(receiptSplits ? { receiptSplits } : {}), noSpend: parseStoredNoSpend(noSpend), needsWants: parseStoredNeedsWants(needsWants),
            walletMinimums: parseStoredWalletMinimums(minimums), balanceChecks: parseStoredBalanceChecks(balanceChecks),
            subscriptionMarks: parseStoredSubscriptionMarks(subscriptionMarks), valueHistory: parseStoredValueHistory(valueHistory),
            reportExclusions: [...parseStoredReportExclusions(exclusions)], walletGroups: parseStoredWalletGroups(walletGroups),
            cardInstallments: parseStoredCardInstallments(cardInstallments), cardExtras: parseStoredCardExtras(cardExtras),
            walletInterest: parseStoredWalletInterest(walletInterest),
            semesterCosts: parseStoredSemesterCosts(semesterCosts),
            customReports: parseStoredCustomReports(customReports),
            scopeBudgets: parseStoredScopeBudgets(scopeBudgets),
            monthLocks: parseStoredMonthLocks(monthLocks),
            ...(parseStoredWeekStart(weekStartRaw) ? { weekStart: parseStoredWeekStart(weekStartRaw)! } : {}),
            ...(placesRaw !== null ? { places: placesOfEntries(parseStoredEntryPlaces(placesRaw), new Set(ledger.state.entries.map(entry => entry.id))) } : {}),
            ...(photos.length ? { photos: photosOfEntries(photos, new Set(ledger.state.entries.map(entry => entry.id))) } : {}) };
        } catch (error) {
          throw new Error(`Cadangan lengkap belum dapat dibuat. ${error instanceof Error ? error.message : 'Isian tersimpan tidak dapat dibaca.'} Nilai itu tidak ditimpa. Sementara itu, “Cadangkan transaksi saja” tetap bisa dipakai.`);
        }
        const file = serializeFullBackup(ledger, effectiveCategorySettings(expectedCategoryRaw).settings, parseStoredBudgets(budgets), parseStoredTemplates(templates), extras);
        verify();
        return file;
      };
      if (!locks?.claim) return serialize();
      const message = 'Cadangan lengkap belum dapat dibuat. Muat pengaturan terbaru lalu coba lagi.';
      return withMetadataClaims(storage, locks, [
        { key: CATEGORY_SETTINGS_KEY, raw: expectedCategoryRaw, message },
        { key: BUDGETS_KEY, raw: budgets, message },
        { key: TEMPLATES_KEY, raw: templates, message },
        { key: TOTAL_BUDGETS_KEY, raw: totals, message },
        { key: REFERENCE_RATES_KEY, raw: rates, message },
        { key: INVESTMENT_VALUES_KEY, raw: investments, message },
        { key: DEBTS_KEY, raw: debts, message },
        { key: SAVINGS_GOALS_KEY, raw: goals, message },
        { key: CREDIT_CARDS_KEY, raw: cards, message },
        { key: ASSETS_KEY, raw: assets, message },
        { key: CATEGORY_ICONS_KEY, raw: icons, message },
        { key: EVENTS_KEY, raw: events, message },
        { key: PAY_PERIOD_KEY, raw: pay, message },
        { key: BUDGET_ROLLOVER_KEY, raw: rollover, message },
        { key: MERCHANT_WATCH_KEY, raw: watches, message },
        { key: FRIEND_SPLITS_KEY, raw: splits, message },
        { key: WORK_HOURS_KEY, raw: work, message },
        { key: EMERGENCY_FUND_KEY, raw: fund, message },
        { key: OFFICIAL_INFLATION_KEY, raw: inflation, message },
        { key: PORTFOLIO_KEY, raw: portfolio, message },
        { key: KAKEIBO_KEY, raw: kakeiboRaw, message },
        { key: SAVE_RULES_KEY, raw: saveRules, message },
        { key: CHALLENGE52_KEY, raw: challenge, message },
        { key: SAVING_TARGETS_KEY, raw: targets, message },
        { key: WEEKLY_BUDGET_KEY, raw: weekly, message },
        { key: VIEW_MODE_KEY, raw: viewModeRaw, message },
        { key: COST_PER_USE_KEY, raw: costPerUse, message },
        { key: RECEIPT_SPLITS_KEY, raw: receiptSplitsRaw, message },
        { key: NO_SPEND_KEY, raw: noSpend, message },
        { key: NEEDS_WANTS_KEY, raw: needsWants, message },
        { key: WALLET_MINIMUM_KEY, raw: minimums, message },
        { key: BALANCE_CHECKS_KEY, raw: balanceChecks, message },
        { key: SUBSCRIPTION_MARKS_KEY, raw: subscriptionMarks, message },
        { key: VALUE_HISTORY_KEY, raw: valueHistory, message },
        { key: REPORT_EXCLUSIONS_KEY, raw: exclusions, message },
        { key: WALLET_GROUPS_KEY, raw: walletGroups, message },
        { key: CARD_INSTALLMENTS_KEY, raw: cardInstallments, message },
        { key: CARD_EXTRAS_KEY, raw: cardExtras, message },
        { key: WALLET_INTEREST_KEY, raw: walletInterest, message },
        { key: SEMESTER_COSTS_KEY, raw: semesterCosts, message },
        { key: CUSTOM_REPORTS_KEY, raw: customReports, message },
        { key: SCOPE_BUDGETS_KEY, raw: scopeBudgets, message },
        { key: MONTH_LOCKS_KEY, raw: monthLocks, message },
        { key: WEEK_START_KEY, raw: weekStartRaw, message },
        { key: ENTRY_PLACES_KEY, raw: placesRaw, message },
      ], serialize);
    };
    if (!locks) return exportCurrent();
    return withProfileLocks(locks, async () => {
      if (!await recoverProfile(storage, locks)) throw new Error(restorePending);
      // A matching local read can still trail a completed save. Probe the snapshot
      // token before exporting. Both profile locks stay held through serialization.
      if (locks.claim) {
        const release = await locks.claim(await baseClaimName(token));
        if (!release) throw new Error(staleBackupMessage);
        release();
      }
      return exportCurrent();
    });
  };

  private discardConflictingCleanup(): boolean {
    const clean = this.draft?.cleanupBase;
    if (!clean) return false;
    this.draft = null;
    // A trailing tab can still see the old bytes. Keep the same data identity so
    // its cleanup effect waits for a storage change before trying again.
    this.update(clean);
    this.checkRemote();
    return true;
  }

  /** The text stored, or false when nothing was written. */
  private async writeDraft(): Promise<string | false> {
    let draft = this.draft;
    if (!draft || this.snapshot.pending || this.snapshot.newerLedger !== null || this.draftRetryBlocked) return false;
    const locks = this.ports.locks();
    this.update({ pending: true, status: 'saving', error: '', supported: Boolean(locks) });
    const tokenWasValidated = !this.snapshot.blocked && this.draftToken === this.baseToken;
    let result = await commitPrepared(draft, this.draftToken, this.ports.storage(), locks, tokenWasValidated);
    // MW-120c: a new entry is added again to the ledger that replaced its base. The new write takes the same lock,
    // claim and comparison, so it cannot replace a save it has not read either. A read that still shows the base
    // (a view that trails), or that this version cannot read, stops here with the draft kept.
    for (let attempt = 0; result.status === 'conflict' && draft.reapply && attempt < REAPPLY_LIMIT; attempt++) {
      const latest = this.ports.read();
      if (latest.blocked || latest.newerVersion || latest.token === this.draftToken) break;
      let next: PreparedCandidate;
      try { next = prepareCandidate(draft.reapply(loadedData(latest))); }
      catch { break; }
      draft = { ...next, reapply: draft.reapply };
      this.draft = draft;
      this.draftToken = latest.token;
      result = await commitPrepared(draft, latest.token, this.ports.storage(), locks);
    }
    if (result.status === 'saved') {
      this.baseToken = result.token;
      this.blockedRaw = null;
      this.knownTokens.set(result.data, result.token);
      this.draft = null;
      this.update({ data: result.data, blocked: false, pending: false, dirty: false, status: 'saved', error: '', remoteChanged: false });
      // Another tab can acquire the lock immediately after us. This read only
      // synchronizes a clean view; it never writes a now-obsolete snapshot.
      this.checkRemote();
      return result.token;
    }
    if (result.status === 'conflict' && this.discardConflictingCleanup()) return false;
    this.update({ data: draft.data, pending: false, dirty: true, status: result.status, error: result.message, remoteChanged: result.status === 'conflict' || this.snapshot.remoteChanged });
    return false;
  }

  /**
   * MW-126b: puts back the document a save of this tab just replaced, for "Urungkan" after a deletion.
   * `replacedBy` is the token that save stored. The document is written only while that exact text is still
   * what this tab shows and what the browser holds; the comparison is repeated inside the ledger lock.
   * Unlike setCandidate, a refusal leaves no draft and changes nothing on screen: an undo that cannot be
   * done must not turn into unsaved work that could later be written over someone's newer change.
   */
  restorePrevious = async (value: StoredData, replacedBy: string): Promise<RestorePreviousResult> => {
    const before = this.snapshot;
    if (before.pending || before.dirty) return { status: 'failed', message: undoBusyMessage };
    if (before.blocked || before.newerLedger !== null || this.baseToken !== replacedBy) { this.checkRemote(); return { status: 'changed' }; }
    let prepared: PreparedCandidate;
    try { prepared = prepareCandidate(value); }
    catch (reason) { return { status: 'failed', message: reason instanceof Error ? reason.message : 'Data tidak valid.' }; }
    this.update({ pending: true, status: 'saving', error: '' });
    const result = await commitPrepared(prepared, replacedBy, this.ports.storage(), this.ports.locks());
    if (result.status === 'saved') {
      this.baseToken = result.token;
      this.knownTokens.set(result.data, result.token);
      this.update({ data: result.data, pending: false, dirty: false, status: 'saved', error: '', remoteChanged: false });
      this.checkRemote();
      return { status: 'saved' };
    }
    // Nothing was written: the view goes back to what it was, then catches up with storage if that moved.
    this.update({ pending: false, status: before.status, error: before.error });
    this.checkRemote();
    return result.status === 'conflict' ? { status: 'changed' } : { status: 'failed', message: result.message };
  };

  retry = async (): Promise<boolean> => (await this.writeDraft()) !== false;

  recoveryText = (): string => {
    if (this.draft) return this.draft.raw;
    if (this.snapshot.blocked) {
      if (this.blockedRaw !== null) return this.blockedRaw;
      throw new Error(unreadableBackupMessage);
    }
    // Permissions or another tab may change before a focus/storage event arrives.
    let current: string | null, journal: string | null;
    try {
      const storage = this.ports.storage();
      if (!storage) throw new Error();
      journal = storage.getItem(RESTORE_JOURNAL);
      current = storage.getItem(STORAGE_KEY);
    } catch { throw new Error(unreadableBackupMessage); }
    if (journal !== null) throw new Error(restorePending);
    if (current !== this.baseToken) throw new Error('Catatan tersimpan sudah berubah. Muat catatan terbaru sebelum mengunduh cadangan.');
    return ledgerText(this.snapshot.data);
  };

  /** The caller must confirm discarding a dirty draft before invoking this. */
  reloadLatest = (): boolean => {
    if (this.snapshot.pending) return false;
    return this.showLatest(this.ports.read());
  };

  private showLatest(latest: StoredRead): boolean {
    if (latest.blocked) {
      this.blockedRaw = latest.token;
      if (!this.snapshot.dirty) this.baseToken = latest.token;
      this.update({ blocked: true, newerLedger: latest.newerVersion ? latest.token : null, status: 'blocked', error: latest.error ?? 'Data terbaru tidak dapat dibaca.', remoteChanged: true });
      return false;
    }
    const data = loadedData(latest);
    this.baseToken = latest.token;
    this.blockedRaw = null;
    this.draft = null;
    this.draftRetryBlocked = false;
    this.knownTokens.set(data, latest.token);
    const supported = Boolean(this.ports.locks());
    this.update({ data, blocked: false, newerLedger: null, supported, dirty: false, pending: false, remoteChanged: false,
      status: !supported ? 'unsupported' : latest.persisted ? 'saved' : 'unsaved', error: supported ? '' : unsupportedMessage });
    return true;
  }

  checkRemote = (): void => {
    if (this.snapshot.pending) return;
    if (!this.snapshot.dirty) {
      // Identical bytes already have a validated, immutable snapshot. A local
      // successful write and a focus event should not parse and validate the
      // entire ledger again. A changed token still goes through readStored's
      // atomic data/token read below; the next write always checks CAS in-lock.
      // Blocked reads must retry even if the raw token remains null/unchanged.
      try {
        const storage = this.ports.storage();
        if (!this.snapshot.blocked && storage && storage.getItem(STORAGE_KEY) === this.baseToken) return;
      } catch { /* readStored supplies the protected error state below. */ }
      // readStored returns ledger+token from one getItem, avoiding a mismatched
      // data/token pair if a different tab writes while this callback runs.
      const latest = this.ports.read();
      if (latest.token === this.baseToken && !latest.blocked && !this.snapshot.blocked) return;
      if (latest.blocked) {
        this.blockedRaw = latest.token;
        this.baseToken = latest.token;
        this.update({ blocked: true, newerLedger: latest.newerVersion ? latest.token : null, status: 'blocked', error: latest.error ?? 'Data terbaru tidak dapat dibaca.', remoteChanged: true });
        return;
      }
      // MW-111c: show the read just made. Reading again parsed and validated the whole ledger a second time.
      this.showLatest(latest);
      return;
    }
    try {
      const storage = this.ports.storage();
      if (!storage) throw new Error('Storage unavailable');
      const current = storage.getItem(STORAGE_KEY);
      if (current !== this.draftToken || this.snapshot.newerLedger !== null) {
        if (this.discardConflictingCleanup()) return;
        try { protectNewerLedger(current); }
        catch (error) {
          if (!(error instanceof NewerVersionError)) throw error;
          this.blockedRaw = current;
          this.update({ blocked: true, newerLedger: current, status: 'blocked', error: error.message, remoteChanged: true });
          return;
        }
        this.update({ status: 'conflict', error: conflictMessage, remoteChanged: true,
          ...(this.snapshot.newerLedger !== null ? { blocked: false, newerLedger: null } : {}) });
      }
    } catch {
      this.update({ status: 'failed', error: 'Penyimpanan tidak dapat diperiksa. Perubahan lokal tetap tersedia untuk pemulihan.' });
    }
  };
}
