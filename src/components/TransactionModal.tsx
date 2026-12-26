import EntryPlaceField from './EntryPlaceField';
import { categoryIcon } from './entryIcon';
import { categoryIconMap } from '../lib/categoryIcons';
import { figureSize } from '../lib/todayFigure';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { placeCategorySuggestion, type EntryPlace } from '../lib/entryPlaces';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bookmark, BookmarkPlus, Check, ChevronDown, ChevronLeft, ChevronRight, Hash, Lightbulb, Pencil, Trash2 } from 'lucide-react';
import { entryFormSubtitle, entryNotePlaceholder, typeHints } from '../lib/entryTypeLabels';
import { entrySignedAmount, formatDate, formatMoney, isValidDate, makeId, parseMoney, subcategoriesOf, validateEntry, walletBalanceAt, type Currency, type Entry, type State } from '../lib/finance';
import { moneyInputProblem } from '../lib/moneyInputProblem';
import { CategorySettingsContext } from '../hooks/useCategorySettings';
import { categoryChoices, isUncategorized } from '../lib/categorySettings';
import { orderCategories } from '../lib/categoryOrder';
import { createCategorySuggester } from '../lib/categorySuggestions';
import { createBankEntryHintLookup } from '../lib/bankEntryHints';
import { transferPostingDates } from '../lib/transferPostings';
import { formatMoneyInput } from '../lib/moneyFormatting';
import { preferredDestination } from '../lib/preferences';
import { convertMinorCurrency, deriveCurrencyRate, currencyDigits, isCurrencyConversionConsistent } from '../lib/currencyCatalog';
import { transferCandidates } from '../lib/review';
import { latestTransferRate } from '../lib/transferRate';
import { isAmbiguousRateText } from '../lib/referenceRates';
import type { StoredData } from '../lib/storage';
import { isWalletArchived, archivedReadOnlyEntryIds } from '../lib/walletLifecycle';
import { routineEndOptions, templateFill, type TransactionTemplate } from '../lib/transactionTemplates';
import { repeatEntryFill } from '../lib/repeatEntry';
import type { QuickEntry } from '../lib/quickEntry';
import { dayBefore, deviceDay } from '../lib/today';
import { budgetRemaining, countedInBudget, type BudgetMap } from '../lib/budgets';
import { buildCashflowReport } from '../lib/cashflowReport';
import { monthLabel, previousMonth } from '../lib/historyView';
import { rollBudgetLimits } from '../lib/budgetRollover';
import { useBudgetRollover } from '../hooks/useBudgetRollover';
import { useMerchantWatches } from '../hooks/useMerchantWatches';
import { merchantsOverAfter } from '../lib/merchantWatch';
import Modal from './Modal';
import { useUnloadWarning } from '../hooks/useUnloadWarning';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { usePayPeriod } from '../hooks/usePayPeriod';
import { payPeriodOf } from '../lib/payPeriod';
import MoneyEcho from './MoneyEcho';
import { completeTag, tagSuggestions, tagsInUse } from '../lib/tags';
import { PrivateAmount, PrivateValue, maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';
import SourceDetails from './SourceDetails';
import { balanceCheckEntry, defaultDifferenceCategory, defaultDifferenceMode, type DifferenceMode } from '../lib/balanceDifference';
export type TxMode = 'expense' | 'income' | 'transfer' | 'adjustment' | 'movement';
const today = () => deviceDay();
const yesterday = () => dayBefore(today());
const moneyInput = formatMoneyInput;
const editableRate = new Intl.NumberFormat('id-ID', { useGrouping: false, maximumSignificantDigits: 17 });
const typeLabels = { expense: 'Pengeluaran', income: 'Pemasukan', transfer: 'Transfer', movement: 'Perpindahan dana', adjustment: 'Penyesuaian', unreviewed: 'Perlu dicek' };
const DUE_DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
export interface EntrySaveOptions { /** MW-370: from “Catat”, which has its own answer on “Hari ini”. */ quick?: true; reason: string; sourceDate: string | null; destinationDate: string | null; declareDates?: true;
  /** MW-181: the entry is a new balance check's difference, computed from the balance the form saw. */
  balanceCheck?: true;
  /** MW-293: two plain rows joined from "Transfer antar dompet"; the join can be taken back from its message. */
  joinedPair?: true }

export default function TransactionModal({ data, state, receipt, undatedWallets, initialMode, initialWallet, existing, onSave, onSaveTemplate, onRemoveTemplate, onRenameTemplate, onSetTemplateDueDay, onSetRoutineEndMonth, onTemplateRecorded, initialTemplate, initialRepeat, initialQuick, templates = [], templatesError = '', budgets, onClose, onBalanceMatched, balanceNeedsRecovery = false, onDelete, onUnpair, disabled = false, photos, place, newLook = false }: {
  receipt?: ReactNode;
  data: StoredData; state: State; undatedWallets: ReadonlySet<string>; initialMode: TxMode; initialWallet?: string; existing?: Entry;
  onSave: (entry: Entry, removeIds: string[], keepOpen?: boolean, options?: EntrySaveOptions) => Promise<boolean>; onClose: () => void; onBalanceMatched?: (walletName: string, walletId: string, day: string) => void; onDelete?: () => void; onUnpair?: () => void; disabled?: boolean;
  /** MW-345c: the receipt photos of a saved transaction, kept apart from this form's save. */
  photos?: ReactNode;
  /** MW-348b: the stored transaction places, and how to keep this transaction's point once it is saved. */
  place?: { rows: readonly EntryPlace[]; error: string; save: (entryId: string, point: EntryPlace | null) => Promise<void> };
  /** The ledger on screen is a recovery draft or the stored ledger could not be read. */
  balanceNeedsRecovery?: boolean;
  /** Saves a template only; it never records a transaction. Rejects with a message on failure. */
  onSaveTemplate?: (template: TransactionTemplate) => Promise<void>;
  /** Template upkeep. Both reject with a message and leave the stored list as it was. */
  onRemoveTemplate?: (id: string) => Promise<void>;
  onRenameTemplate?: (id: string, name: string) => Promise<void>;
  /** Sets or clears (null) the monthly due day; a template with one is listed under "Rutin bulan ini". */
  onSetTemplateDueDay?: (id: string, dueDay: number | null) => Promise<void>;
  /** MW-323: sets or clears (null) the last month a routine is due. */
  onSetRoutineEndMonth?: (id: string, endMonth: string | null) => Promise<void>;
  /** Called after a transaction filled from a template was saved with the template's type. */
  onTemplateRecorded?: (id: string, day: string) => void;
  /** Fills the new form from this template when it opens ("Catat" on a monthly routine). */
  initialTemplate?: TransactionTemplate;
  /** Fills the new form from this earlier entry, dated today ("Catat lagi seperti ini"). The entry itself is not touched. */
  initialRepeat?: Entry;
  /** MW-185a: fills the new form from a quick-entry address. Its template is never saved or marked. */
  initialQuick?: QuickEntry;
  /** Saved templates offered as quick fills above a new expense or income form. */
  templates?: readonly TransactionTemplate[];
  templatesError?: string;
  /** Monthly limits, read only. Left out for sample data, so the form then shows no budget line. */
  budgets?: BudgetMap;
  newLook?: boolean;
}) {
  const { hidden } = usePrivacyAmounts();
  // Options, labels and buttons use plain text so they keep a single interactive control.
  function moneyText(value: number, currency: Currency) {
    return hidden ? maskedMoney(currency) : formatMoney(value, currency);
  }
  const validationRef = useRef<HTMLDivElement>(null);
  const icons = useCategoryIcons().icons, emojis = useMemo(() => categoryIconMap(icons), [icons]);
  const categorySettings = useContext(CategorySettingsContext);
  const bankHint = useMemo(() => existing ? createBankEntryHintLookup(data)(existing) : null, [data, existing]);
  const readOnlyEntryIds = useMemo(() => archivedReadOnlyEntryIds(data), [data]);
  const activeWallets = state.wallets.filter(wallet => wallet.kind !== 'cash' && !isWalletArchived(data, wallet.id));
  const importedPending = existing?.type === 'unreviewed';
  const importedFlow = importedPending || existing?.type === 'movement';
  const incomingPending = importedFlow && existing.amount > 0;
  const [type, setType] = useState<TxMode>(existing?.type === 'unreviewed' ? (existing.amount > 0 ? 'income' : 'expense') : existing?.type ?? initialMode);
  const [walletId, setWallet] = useState(existing?.walletId ?? initialWallet ?? activeWallets[0]?.id ?? '');
  const source = state.wallets.find(w => w.id === walletId);
  const balanceDay = today();
  const adjustment = useMemo(() => {
    if (type !== 'adjustment' || !walletId) return null;
    try {
      if (!existing && balanceNeedsRecovery) throw new Error('Saldo belum dapat dipastikan. Selesaikan pemulihan di status penyimpanan, lalu cek saldo lagi.');
      if (!source) throw new Error('Dompet ini tidak tersedia lagi. Pilih dompet yang masih ada.');
      if (undatedWallets.has(walletId)) throw new Error('Tanggal posting belum diketahui.');
      const current = walletBalanceAt(state, walletId, balanceDay, data.metadata);
      const beforeEdit = existing
        ? walletBalanceAt({ ...state, entries: state.entries.filter(entry => entry.id !== existing.id) }, walletId, balanceDay, data.metadata)
        : current;
      return { current, beforeEdit, error: '' };
    } catch (reason) {
      return { current: null, beforeEdit: null, error: reason instanceof Error ? reason.message : 'Saldo aktual belum tersedia.' };
    }
  }, [type, walletId, balanceDay, state, data.metadata, existing, undatedWallets, balanceNeedsRecovery, source]);
  const [toWalletId, setToWallet] = useState(existing?.toWalletId ?? preferredDestination(activeWallets, walletId));
  const [movementDirection, setMovementDirection] = useState<'in' | 'out'>(existing && entrySignedAmount(existing) > 0 ? 'in' : 'out');
  const [amount, setAmount] = useState(() => {
    if (!existing) return '';
    const initial = existing.type === 'adjustment' ? adjustment?.current : Math.abs(existing.amount);
    return initial == null ? '' : moneyInput(initial, state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR');
  });
  const [received, setReceived] = useState(existing?.toAmount ? moneyInput(existing.toAmount, state.wallets.find(wallet => wallet.id === existing.toWalletId)?.currency ?? 'IDR') : '');
  const [rateInput, setRateInput] = useState(() => ({ text: existing?.rate ? editableRate.format(existing.rate) : '', inverse: false }));
  const [showInverse, setShowInverse] = useState(false);
  const [fxMode, setFxMode] = useState<'rate' | 'received'>('rate');
  const [fee, setFee] = useState(existing?.fee ? moneyInput(existing.fee, state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR') : '');
  const [date, setDate] = useState(existing?.date ?? today());
  const originalDates = existing?.type === 'transfer' ? transferPostingDates(existing, data.metadata) : null;
  const [destinationDate, setDestinationDate] = useState(originalDates?.destination ?? (existing ? '' : today()));
  const [sourceDate, setSourceDate] = useState(originalDates?.source ?? (existing && existing.amount > 0 ? '' : existing?.date ?? today()));
  const [declareDates, setDeclareDates] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState(existing?.note ?? '');
  const [category, setCategory] = useState(() => existing?.category
    || (!existing && initialMode === 'adjustment' ? defaultDifferenceCategory(categoryChoices(categorySettings, '')) : 'Belum dikategorikan'));
  // MW-233b: free text, offered from the sub-categories already used in the chosen category.
  const [subcategory, setSubcategory] = useState(existing?.subcategory ?? '');
  /** The sub-category that a change of category cleared, and the category it belonged to. */
  const [droppedSubcategory, setDroppedSubcategory] = useState<{ name: string; from: string } | null>(null);
  // MW-181: null follows the wallet's kind (e-wallet counts as spending); a press makes the choice explicit.
  const [differenceChoice, setDifferenceChoice] = useState<DifferenceMode | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [pairId, setPairId] = useState('');
  // A new transfer starts with one date for both sides. An existing one always shows both: its dates can be
  // unknown or differ, and that must stay visible rather than be filled in by a guess.
  const [datesSplit, setDatesSplit] = useState(false);
  const splitDates = datesSplit || !!existing || !!pairId || sourceDate !== destinationDate;
  const [error, setError] = useState('');
  useEffect(() => { if (error) { validationRef.current?.scrollIntoView({ block: 'nearest' }); validationRef.current?.focus({ preventScroll: true }); } }, [error]);
  const amountRef = useRef<HTMLInputElement>(null);
  const draft = { type, walletId, toWalletId, movementDirection, amount, received, rateInput, fxMode, fee,
    date, destinationDate, sourceDate, declareDates, reason, note, category, subcategory, confirmed, pairId, differenceChoice };
  const cleanDraft = useRef(draft);
  const saving = useRef(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [templateName, setTemplateName] = useState<string | null>(null);
  // MW-290: on a phone the name field opened below the fold, so the Save button was out of sight.
  const templatePanel = useRef<HTMLDivElement>(null);
  const templateOpen = templateName !== null;
  useEffect(() => { if (templateOpen) templatePanel.current?.scrollIntoView?.({ block: 'nearest' }); }, [templateOpen]);
  const initialTemplateName = useRef('');
  const [templateError, setTemplateError] = useState('');
  const [savedTemplateName, setSavedTemplateName] = useState('');
  const [templateSaving, setTemplateSaving] = useState(false);
  const [fillNotice, setFillNotice] = useState<{ name: string; warnings: string[]; quick?: true; text?: string } | null>(null);
  // The template the form was last filled from; saving that transaction is what marks a routine as recorded.
  const filledTemplate = useRef<{ id: string; type: TransactionTemplate['type'] } | null>(null);
  const [repeatNotice, setRepeatNotice] = useState<{ date: string; warnings: string[] } | null>(null);
  const [manageTemplates, setManageTemplates] = useState(false);
  const [templateEdit, setTemplateEdit] = useState<{ id: string; name: string } | null>(null);
  const [templateManageError, setTemplateManageError] = useState('');
  const [templateBusy, setTemplateBusy] = useState(false);
  async function changeTemplates(action: () => Promise<void>) {
    if (templateBusy || saving.current || disabled) return;
    setTemplateBusy(true); setTemplateManageError('');
    try { await action(); setTemplateEdit(null); setFillNotice(null); }
    catch (reason) { setTemplateManageError(reason instanceof Error ? reason.message : 'Template belum berubah.'); }
    finally { setTemplateBusy(false); }
  }
  function templateErrorText(message: string) {
    if (!hidden) return message;
    if (message.startsWith('Nama template “') && message.endsWith('” sudah dipakai.')) return 'Nama template sudah dipakai.';
    // Template validators sometimes prefix the reason with the stored or newly entered name.
    for (const name of [templateName, templateEdit?.name, ...templates.map(template => template.name)]) {
      const normalized = name?.trim().normalize('NFC');
      if (!normalized) continue;
      if (message.startsWith(normalized + ': ') || message.startsWith(normalized + ' · ')) return 'Template' + message.slice(normalized.length);
      if (message.startsWith(`Template ${normalized}: `)) return 'Template' + message.slice(('Template ' + normalized).length);
    }
    return message;
  }
  const canManageTemplates = !!onRemoveTemplate && !!onRenameTemplate && !templatesError && templates.length > 0;
  // Categories this kind of entry already uses come first; the rest keep the order of the settings.
  const categoryOrder = useMemo(() => orderCategories(categoryChoices(categorySettings, category), state.entries, type), [categorySettings, category, state.entries, type]);
  const suggestCategory = useMemo(() => createCategorySuggester(categorySettings), [categorySettings]);
  // Manual entries only: imported rows get their suggestions from the bank wording in the review tools.
  // MW-322: once the last word starts with #, offer tags already used elsewhere, one tap to finish it.
  const knownTags = useMemo(() => hidden ? [] : tagsInUse(data.state.entries.map(entry => entry.note)).map(item => item.tag), [hidden, data.state.entries]);
  const tagHints = tagSuggestions(note, knownTags);
  const noteSuggestions = useMemo(() => existing?.sourceKey || !note.trim() || !isUncategorized(category) || type !== 'expense' && type !== 'income' ? []
    : [...new Set(suggestCategory(note, type).suggestions.map(item => item.category))].filter(name => categorySettings.names.includes(name)).slice(0, 3),
  [existing, note, category, type, suggestCategory, categorySettings.names]);
  // Confirmed spending of the entry's month for all accounts in the wallet's currency, as in the Ringkasan warning.
  // Cash wallets are outside that report, so an expense from one would never reach the total shown.
  const budgetLimits = type === 'expense' && source && source.kind !== 'cash' && !balanceNeedsRecovery ? budgets?.[source.currency] : undefined;
  const budgetCurrency = source?.currency;
  // MW-189c: with a payday set, the limit is counted over the pay period the entry's date falls in, as on Ringkasan.
  const payStartDay = usePayPeriod().setting?.startDay ?? 1;
  const payRange = payStartDay > 1 && isValidDate(date) ? payPeriodOf(date, payStartDay) : null;
  const budgetMonth = payRange?.month ?? (isValidDate(date) ? date.slice(0, 7) : '');
  const budgetStartDay = payRange ? payStartDay : undefined;
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  // MW-192b: with rollover on for the currency, the limit is the one Ringkasan shows: last month's leftover added
  // or its overspend taken off, for the entry's own month.
  const rollover = useBudgetRollover();
  const rolls = !!budgetCurrency && rollover.rollover.includes(budgetCurrency);
  const budgetTotals = useMemo(() => {
    if (!budgetLimits || !budgetCurrency || !budgetMonth || !Object.hasOwn(budgetLimits, category)) return null;
    try {
      const report = buildCashflowReport(data, { currency: budgetCurrency, month: budgetMonth, today: balanceDay, period: 'month', startDay: budgetStartDay, splits });
      if (report.notStarted) return null;
      const before = rolls ? previousMonth(budgetMonth) : null;
      const last = before ? buildCashflowReport(data, { currency: budgetCurrency, month: before, today: balanceDay, period: 'month', startDay: budgetStartDay, splits }) : null;
      const rolled = last && !last.notStarted ? rollBudgetLimits(budgetLimits, last.categoryTotals) : null;
      return { totals: report.categoryTotals, limits: rolled?.limits ?? budgetLimits, carry: rolled?.carry[category] ?? 0 };
    } catch {
      // A monthly total outside the safe range cannot support a budget comparison.
      return null;
    }
  }, [budgetLimits, budgetCurrency, budgetMonth, budgetStartDay, category, data, balanceDay, splits, rolls]);
  const continueButton = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (askDiscard) continueButton.current?.focus();
    else if (previousFocus.current) {
      previousFocus.current.focus();
      previousFocus.current = null;
    }
  }, [askDiscard]);

  function requestClose() {
    if (disabled || saving.current) return;
    if (!hasUnsavedInput()) return onClose();
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : amountRef.current;
    setAskDiscard(true);
  }
  const destination = state.wallets.find(w => w.id === toWalletId);
  const crossCurrency = type === 'transfer' && source && destination && source.currency !== destination.currency;
  const minor = parseMoney(amount, source?.currency ?? 'IDR');
  // A saved expense in this category and month is already part of the confirmed total.
  const budgetCounted = !!budgetCurrency && countedInBudget(existing, existing && state.wallets.find(wallet => wallet.id === existing.walletId), category, payRange ?? budgetMonth, budgetCurrency, balanceDay);
  const budgetLeft = budgetTotals && budgetCurrency ? budgetRemaining(budgetTotals.limits, budgetTotals.totals, category, budgetCounted ? null : minor) : null;
  const budgetCarry = budgetTotals?.carry ?? 0;
  const carryFrom = payRange ? 'periode sebelumnya' : 'bulan sebelumnya';
  const carryText = budgetCarry > 0 ? ` Batasnya termasuk sisa ${carryFrom}.` : budgetCarry < 0 ? ` Batasnya sudah dipotong lewat ${carryFrom}.` : '';
  // Watched places stay on calendar months; only the category limit follows the pay period.
  const monthPeriod = !isValidDate(date) ? '' : date.slice(0, 7) === balanceDay.slice(0, 7) ? 'bulan ini' : monthLabel(date.slice(0, 7));
  const budgetPeriod = !payRange ? monthPeriod
    : balanceDay >= payRange.start && balanceDay <= payRange.end ? 'periode gajian ini' : `periode gajian ${formatDate(payRange.start)}–${formatDate(payRange.end)}`;
  // MW-195b: a watched place that this expense would push past its monthly limit, as the card in Ringkasan counts it.
  const merchantWatches = useMerchantWatches().watches;
  const merchantsOver = useMemo(() => {
    if (type !== 'expense' || !source || minor === null || minor <= 0 || !note.trim()) return [];
    try { return merchantsOverAfter(data, merchantWatches, { id: existing?.id, currency: source.currency, date, note, amount: minor }); } catch { return []; }
  }, [type, source, minor, note, data, merchantWatches, existing, date]);
  // Changing the displayed direction must not round-trip a stored rate through its reciprocal.
  // Only a keystroke replaces the original quote and the direction in which it was entered.
  const rawRate = /^\d+(?:[.,]\d+)?$/.test(rateInput.text.trim()) && !isAmbiguousRateText(rateInput.text) ? Number(rateInput.text.replace(',', '.')) : NaN;
  const rateNumber = rateInput.inverse ? 1 / rawRate : rawRate;
  const canInvert = rawRate > 0 && Number.isFinite(rawRate) && Number.isFinite(1 / rawRate);
  const displayedRate = showInverse === rateInput.inverse ? rateInput.text : canInvert ? editableRate.format(1 / rawRate) : '';
  const quoteFrom = showInverse ? destination?.currency : source?.currency;
  const quoteTo = showInverse ? source?.currency : destination?.currency;
  const lastRate = useMemo(() => crossCurrency ? latestTransferRate(state, source.currency, destination.currency, existing?.id) : undefined,
    [crossCurrency, state, source, destination, existing?.id]);
  let toMinor: number | null = !crossCurrency ? minor : null;
  let effectiveRate = crossCurrency ? rateNumber : 1;
  let conversionFailed = false;
  if (crossCurrency && source && destination) {
    // A stored target may differ by one minor unit from exact rate rounding.
    // Preserve that accepted historical tuple when only annotations change;
    // newly entered conversion fields still use strict overflow checking.
    if (existing?.type === 'transfer' && walletId === existing.walletId && toWalletId === existing.toWalletId
      && minor === existing.amount && rateNumber === existing.rate && typeof existing.toAmount === 'number'
      && typeof existing.rate === 'number' && parseMoney(received, destination.currency) === existing.toAmount
      && isCurrencyConversionConsistent(existing.amount, source.currency, destination.currency, existing.rate, existing.toAmount)) {
      toMinor = existing.toAmount; effectiveRate = existing.rate;
    } else {
      try {
        toMinor = fxMode === 'received' ? parseMoney(received, destination.currency)
          : minor !== null && Number.isFinite(rateNumber) ? convertMinorCurrency(minor, source.currency, destination.currency, rateNumber) : null;
        if (fxMode === 'received') effectiveRate = minor && toMinor ? deriveCurrencyRate(minor, source.currency, toMinor, destination.currency) : NaN;
      } catch { toMinor = null; effectiveRate = NaN; conversionFailed = true; }
    }
  }
  // A new balance check is always about today; an existing one keeps its own editable date.
  const lockedToday = type === 'adjustment' && !existing;
  const adjustmentDifference = type === 'adjustment' && amount.trim() && minor !== null && adjustment?.beforeEdit != null ? minor - adjustment.beforeEdit : null;
  // A new balance check that finds no difference is a success with nothing to record: the main button says so and
  // closes. An existing check is left alone: there a zero difference means its record should go, which is not a close.
  const differenceMode: DifferenceMode = differenceChoice ?? defaultDifferenceMode(source?.kind);
  // MW-233b: a sub-category belongs to a real category of an expense or income.
  const subcategoryShown = (type === 'expense' || type === 'income') && !isUncategorized(category);
  const subcategoryOptions = useMemo(() => subcategoryShown ? subcategoriesOf(state.entries, category) : [], [subcategoryShown, state.entries, category]);
  /** Another category starts without a sub-category, since the old one belonged to the old category. */
  // MW-348b (idea 113): a point read in this form, kept only once the transaction is saved. Undefined leaves the stored one.
  const storedPlace = existing && place ? place.rows.find(row => row.entryId === existing.id) ?? null : null;
  const [placeDraft, setPlaceDraft] = useState<EntryPlace | null | undefined>(undefined);
  const placeShown = placeDraft === undefined ? storedPlace : placeDraft;
  const placeSuggestion = placeDraft && place && !existing?.sourceKey && isUncategorized(category) && (type === 'expense' || type === 'income')
    ? placeCategorySuggestion(state, place.rows, placeDraft, categorySettings.names, type) : null;
  function chooseCategory(name: string) {
    if (name === category) return;
    // A sub-category belongs to its category, so it is cleared, but not without a word: the notice below offers
    // to keep it under the new category, and going back to the old category brings it back.
    const typed = subcategory.trim();
    if (typed) { setDroppedSubcategory({ name: typed, from: category }); setSubcategory(''); }
    else if (droppedSubcategory?.from === name) { setSubcategory(droppedSubcategory.name); setDroppedSubcategory(null); }
    setCategory(name);
  }
  const countedDifference = lockedToday && differenceMode === 'counted' && !!adjustmentDifference;
  const balanceMatches = lockedToday && !!source && date === balanceDay && !isWalletArchived(data, walletId) && adjustmentDifference === 0 && !!onBalanceMatched;
  // A matching balance has nothing to record, but leaving can still discard a typed note.
  const hasUnsavedInput = () => JSON.stringify(draft) !== JSON.stringify(cleanDraft.current) && !(balanceMatches && !note.trim());
  // Typing a template name can be the only unsaved input in an otherwise untouched transaction form.
  useUnloadWarning(() => hasUnsavedInput()
    || (templateName !== null && templateName !== initialTemplateName.current)
    || (templateEdit !== null && templateEdit.name !== templates.find(template => template.id === templateEdit.id)?.name));
  const invalidFx = !!crossCurrency && (conversionFailed || (fxMode === 'rate' && !!rateInput.text.trim() && (!Number.isFinite(rateNumber) || rateNumber <= 0 || minor !== null && toMinor === null)) || (fxMode === 'received' && !!received.trim() && (toMinor === null || toMinor <= 0)) || (toMinor !== null && !Number.isSafeInteger(toMinor)));
  const pairCandidates = type === 'transfer' && existing ? state.entries.filter(e =>
    e.id !== existing.id && !readOnlyEntryIds.has(e.id) && !state.wallets.some(w => w.kind === 'cash' && w.id === e.walletId) && (e.type === 'unreviewed' || e.type === 'movement') && e.walletId === (incomingPending ? walletId : toWalletId)
    && (incomingPending ? e.amount < 0 : e.amount > 0)
    && Math.abs(new Date(e.date).getTime() - new Date(date).getTime()) <= 3 * 86400000,
  ) : [];
  const suggestedPairs = importedFlow && existing ? transferCandidates({ ...state, wallets: activeWallets, entries: state.entries.filter(e => activeWallets.some(w => w.id === e.walletId)) }, existing.id).slice(0, 4) : [];
  function useSuggestedPair(id: string) {
    const pair = state.entries.find(e => e.id === id);
    if (!pair || !existing || !suggestedPairs.some(candidate => candidate.id === id)) return;
    setType('transfer'); setPairId(pair.id); setConfirmed(false); setError(''); setFee(''); setFxMode('received');
    if (incomingPending) {
      setWallet(pair.walletId); setToWallet(existing.walletId);
      setAmount(moneyInput(Math.abs(pair.amount), state.wallets.find(wallet => wallet.id === pair.walletId)?.currency ?? 'IDR')); setReceived(moneyInput(existing.amount, state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR'));
      setSourceDate(pair.date); setDestinationDate(existing.date);
    } else {
      setWallet(existing.walletId); setToWallet(pair.walletId);
      setAmount(moneyInput(Math.abs(existing.amount), state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR')); setReceived(moneyInput(pair.amount, state.wallets.find(wallet => wallet.id === pair.walletId)?.currency ?? 'IDR'));
      setSourceDate(existing.date); setDestinationDate(pair.date);
    }
  }
  function changeType(next: TxMode) {
    if (next === type) return;
    setType(next); setError(''); setPairId(''); setConfirmed(false);
    if (next === 'transfer' && importedFlow && incomingPending) {
      setToWallet(existing.walletId);
      const from = activeWallets.find(w => w.id !== existing.walletId);
      setWallet(from?.id ?? '');
      setReceived(moneyInput(existing.amount, state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR')); setFxMode('received');
      setSourceDate(''); setDestinationDate(existing.date);
      setAmount(from?.currency === state.wallets.find(w => w.id === existing.walletId)?.currency ? moneyInput(existing.amount, state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR') : '');
    } else if (next === 'transfer') {
      setToWallet(preferredDestination(activeWallets, walletId));
    } else if (next === 'adjustment') {
      if (existing) setWallet(existing.walletId); else setDate(today());
      setAmount('');
    } else if (existing) { setWallet(existing.walletId); setAmount(moneyInput(Math.abs(existing.amount), state.wallets.find(wallet => wallet.id === existing.walletId)?.currency ?? 'IDR')); }
  }
  function selectPair(id: string) {
    setPairId(id); setConfirmed(false);
    const pair = state.entries.find(e => e.id === id);
    if (!pair) return;
    if (incomingPending) setAmount(moneyInput(Math.abs(pair.amount), state.wallets.find(wallet => wallet.id === pair.walletId)?.currency ?? 'IDR'));
    else setReceived(moneyInput(pair.amount, state.wallets.find(wallet => wallet.id === pair.walletId)?.currency ?? 'IDR'));
    setSourceDate(incomingPending ? pair.date : existing?.date ?? date);
    setDestinationDate(incomingPending ? existing?.date ?? date : pair.date);
    setFxMode('received');
  }
  const canTemplate = !existing && !!onSaveTemplate && (type === 'expense' || type === 'income' || type === 'transfer');
  const showTemplates = !existing && (initialMode === 'expense' || initialMode === 'income' || initialMode === 'transfer') && (templates.length > 0 || !!templatesError);
  // MW-133c: a transfer template names its destination instead of a category.
  function templateSummary(template: TransactionTemplate) {
    if (template.type !== 'transfer') return `${template.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} · ${template.category}`;
    return `Transfer ke ${state.wallets.find(wallet => wallet.id === template.toWalletId)?.name ?? 'dompet yang sudah tidak ada'}`;
  }
  function useTemplate(template: TransactionTemplate, quick?: QuickEntry) {
    if (saving.current || disabled) return;
    const fill = templateFill(template, activeWallets, categorySettings.names, today());
    setType(fill.type); setPairId(''); setConfirmed(false); setError('');
    if (fill.walletId) setWallet(fill.walletId);
    const currency = state.wallets.find(wallet => wallet.id === (fill.walletId || walletId))?.currency ?? template.currency;
    setAmount(fill.amount !== null ? moneyInput(fill.amount, currency) : '');
    setCategory(fill.category || 'Belum dikategorikan'); setSubcategory(''); setDroppedSubcategory(null); setNote(fill.note); setDate(fill.date);
    if (fill.type === 'transfer') {
      // MW-133c: a destination that is gone, or that is now the source, is left for the user to pick. No rate is filled.
      const from = fill.walletId || walletId;
      setToWallet(fill.toWalletId && fill.toWalletId !== from ? fill.toWalletId : '');
      setFee(fill.fee ? moneyInput(fill.fee, currency) : '');
      setReceived(''); setRateInput({ text: '', inverse: false }); setFxMode('rate');
      setSourceDate(fill.date); setDestinationDate(fill.date); setDatesSplit(false);
    }
    setTemplateName(null); setTemplateError(''); setSavedTemplateName('');
    setFillNotice(quick ? { name: template.name, warnings: [...quick.warnings, ...fill.warnings], quick: true, ...(quick.notice ? { text: quick.notice } : {}) } : { name: template.name, warnings: fill.warnings }); setRepeatNotice(null);
    filledTemplate.current = quick ? null : { id: template.id, type: template.type };
    requestAnimationFrame(() => amountRef.current?.focus());
  }
  // MW-133d: the earlier entry only supplies starting values. The form stays a new transaction with a new id, so
  // nothing links the two, no template is marked, and saving goes through the same path as any typed entry.
  function useRepeat(entry: Entry) {
    const fill = repeatEntryFill(entry, activeWallets, categorySettings.names, today());
    if (!fill) return;
    const currency = state.wallets.find(wallet => wallet.id === fill.walletId)?.currency ?? 'IDR';
    setType(fill.type); setWallet(fill.walletId); setPairId(''); setConfirmed(false); setError('');
    if (fill.toWalletId) setToWallet(fill.toWalletId);
    setAmount(moneyInput(fill.amount, currency)); setFee(fill.fee ? moneyInput(fill.fee, currency) : '');
    setReceived(''); setRateInput({ text: '', inverse: false });
    setCategory(fill.category || 'Belum dikategorikan'); setNote(fill.note);
    setSubcategory(fill.category === entry.category ? entry.subcategory ?? '' : ''); setDroppedSubcategory(null);
    setDate(fill.date); setSourceDate(fill.date); setDestinationDate(fill.date);
    setRepeatNotice({ date: entry.date, warnings: fill.warnings });
    requestAnimationFrame(() => amountRef.current?.focus());
  }
  const startTemplate = useRef(existing ? undefined : initialTemplate);
  const startRepeat = useRef(existing ? undefined : initialRepeat);
  const startQuick = useRef(existing ? undefined : initialQuick);
  useEffect(() => {
    const template = startTemplate.current, repeat = startRepeat.current, quick = startQuick.current;
    startTemplate.current = undefined; startRepeat.current = undefined; startQuick.current = undefined;
    if (quick) useTemplate(quick.template, quick);
    else if (template) useTemplate(template);
    else if (repeat) useRepeat(repeat);
  }, []);
  function openTemplate() {
    setTemplateError(''); setSavedTemplateName('');
    initialTemplateName.current = (note.trim() || (type !== 'transfer' && category !== 'Belum dikategorikan' ? category : typeLabels[type])).slice(0, 60);
    setTemplateName(initialTemplateName.current);
  }
  async function saveTemplate() {
    if (!onSaveTemplate || templateName === null || templateSaving || saving.current || disabled) return;
    if (type !== 'expense' && type !== 'income' && type !== 'transfer') return;
    setTemplateError(''); setSavedTemplateName('');
    if (!source) return setTemplateError('Pilih dompet untuk template ini.');
    const name = templateName.trim();
    if (!name) return setTemplateError('Isi nama template.');
    const templateAmount = amount.trim() ? parseMoney(amount, source.currency) : null;
    if (amount.trim() && (templateAmount === null || templateAmount <= 0)) return setTemplateError('Nominal template harus lebih besar dari nol, atau kosongkan nominal bila berubah-ubah.');
    let transferFields: Pick<TransactionTemplate, 'toWalletId' | 'fee'> = {};
    if (type === 'transfer') {
      if (!destination || destination.id === source.id) return setTemplateError('Pilih dompet tujuan yang berbeda untuk template ini.');
      const templateFee = fee.trim() ? parseMoney(fee, source.currency) : 0;
      if (templateFee === null || templateFee < 0) return setTemplateError('Biaya tambahan template belum valid. Kosongkan bila tidak ada biaya.');
      // The rate is never stored: it belongs to one transaction (MW-133c).
      transferFields = { toWalletId: destination.id, ...(templateFee ? { fee: templateFee } : {}) };
    }
    const template: TransactionTemplate = { id: makeId(), name, type, walletId: source.id, currency: source.currency, category: type === 'transfer' ? '' : category, note: note.trim(), ...(templateAmount ? { amount: templateAmount } : {}), ...transferFields };
    setTemplateSaving(true);
    try {
      await onSaveTemplate(template);
      setTemplateName(null);
      setSavedTemplateName(name);
    } catch (reason) {
      setTemplateError(reason instanceof Error ? reason.message : 'Template belum tersimpan.');
    } finally { setTemplateSaving(false); }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving.current || disabled || askDiscard || templateSaving) return;
    setError('');
    if (isWalletArchived(data, walletId) || type === 'transfer' && isWalletArchived(data, toWalletId) || existing && readOnlyEntryIds.has(existing.id)) return setError('Dompet diarsipkan. Pulihkan sebelum mengubah atau mencatat transaksi.');
    // Midnight can pass after the last render, even while the button still shows the old comparison.
    if (type === 'adjustment' && (date !== today() || date !== balanceDay)) return setError('Cek saldo membandingkan saldo aktual hari ini. Gunakan tanggal hari ini; transaksi masa depan tetap bisa dicatat sebagai pemasukan, pengeluaran, atau transfer.');
    if (type === 'adjustment' && !existing && adjustment?.error) return setError(adjustment.error);
    if (balanceMatches) return onBalanceMatched(source.name, source.id, balanceDay);
    if (!source) return setError('Pilih dompetnya dulu.');
    if (minor === null) return setError(moneyInputProblem(amount, source.currency) ?? 'Isi nominal yang valid.');
    if (type === 'movement' && minor <= 0) return setError('Isi nominal perpindahan lebih besar dari nol; gunakan pilihan arah untuk masuk atau keluar rekening.');
    if (crossCurrency && (!Number.isFinite(effectiveRate) || effectiveRate <= 0 || toMinor === null || !Number.isSafeInteger(toMinor) || toMinor <= 0)) return setError('Kurs dan nominal diterima harus valid dan lebih besar dari nol. Periksa kolom kurs atau jumlah diterima.');
    if (crossCurrency && !confirmed) return setError('Konfirmasi kurs transaksi ini terlebih dahulu.');
    const feeMinor = fee.trim() ? parseMoney(fee, source.currency) : 0;
    if (feeMinor === null || feeMinor < 0) return setError('Biaya transfer belum valid.');
    if (importedPending || existing?.type === 'movement' && type === 'transfer') {
      if (type === 'transfer' && incomingPending && (toWalletId !== existing.walletId || walletId === existing.walletId)) return setError('Dompet penerima harus tetap sama dengan rekening pada mutasi.');
      if ((!incomingPending || type !== 'transfer') && walletId !== existing.walletId) return setError('Dompet harus tetap sama dengan rekening pada mutasi.');
      if (type === 'transfer' && incomingPending && toMinor !== existing.amount) return setError('Nominal diterima harus sama dengan nominal masuk pada mutasi.');
      if ((!incomingPending || type !== 'transfer') && minor !== Math.abs(existing.amount)) return setError('Nominal harus tetap sesuai dengan mutasi yang diimpor.');
      if (type === 'transfer' && !incomingPending && feeMinor) return setError('Nominal keluar sudah sesuai mutasi. Catat biaya dari baris biaya bank yang terpisah.');
    }
    const removeIds = existing ? [existing.id] : [];
    const pair = pairId ? state.entries.find(e => e.id === pairId) : undefined;
    if (pair && type === 'transfer') {
      if (incomingPending && feeMinor) return setError('Nominal pasangan sudah sesuai mutasi. Catat biaya bank dari barisnya sendiri.');
      if (!['unreviewed', 'movement'].includes(pair.type) || pair.walletId !== (incomingPending ? walletId : toWalletId)
        || Math.abs(pair.amount) !== (incomingPending ? minor : toMinor)) return setError('Transaksi pasangan belum cocok dengan nominal transfer.');
      removeIds.push(pair.id);
    }
    if (type === 'transfer' && (!existing || existing.type !== 'transfer' || declareDates) && (!sourceDate || !destinationDate)) return setError('Isi tanggal debit dan tanggal kredit masing-masing. Tanggal yang belum diketahui tidak akan ditebak.');
    const cleanState = { ...state, entries: state.entries.filter(e => !removeIds.includes(e.id)) };
    const entry: Entry = {
      id: existing?.id ?? makeId(), type, walletId, amount: minor, date: type === 'transfer' ? sourceDate || date : date,
      category: type === 'expense' || type === 'income' || type === 'movement' ? category : '', note: note.trim(),
      ...(existing?.sourceKey && !(type === 'transfer' && incomingPending) ? { sourceKey: existing.sourceKey } : {}),
      ...(existing?.importBatch ? { importBatch: existing.importBatch } : {}),
      ...(subcategoryShown && subcategory.trim() ? { subcategory: subcategory.trim() } : {}),
    };
    if (type === 'movement') entry.amount = movementDirection === 'out' ? -minor : minor;
    let saved = entry;
    if (type === 'adjustment') {
      if (adjustment?.beforeEdit == null) return setError(adjustment?.error || 'Saldo aktual belum tersedia.');
      entry.amount = minor - adjustment.beforeEdit;
      if (!existing) saved = balanceCheckEntry(entry, differenceMode, category, source.name);
    }
    if (type === 'transfer') {
      entry.toWalletId = toWalletId; entry.toAmount = toMinor ?? 0; entry.rate = effectiveRate; entry.fee = feeMinor;
      if (incomingPending) { if (existing?.sourceKey) entry.toSourceKey = existing.sourceKey; if (pair?.sourceKey) entry.sourceKey = pair.sourceKey; }
      else if (pair?.sourceKey) entry.toSourceKey = pair.sourceKey;
      else if (existing?.toSourceKey) entry.toSourceKey = existing.toSourceKey;
    }
    const problem = validateEntry(cleanState, saved);
    if (problem) return setError(problem);
    // The domain command and guarded storage validate all balances atomically.
    // Keep field checks here without scanning every wallet a second time.
    const repeat = !existing && (type === 'expense' || type === 'income')
      && (e.nativeEvent as SubmitEvent).submitter?.getAttribute('data-repeat') === 'true';
    const hasFacts = data.metadata?.links.some(link => link.entryId === existing?.id);
    const signed = entrySignedAmount;
    const changedMoney = existing && (existing.walletId !== entry.walletId || existing.date !== entry.date || signed(existing) !== signed(entry) || existing.toAmount !== entry.toAmount || existing.toWalletId !== entry.toWalletId || (existing.fee ?? 0) !== (entry.fee ?? 0));
    if (hasFacts && changedMoney && !reason.trim() && !pair) return setError('Isi alasan perubahan agar perbedaan dari data bank dapat ditelusuri.');
    const options: EntrySaveOptions = { reason: reason.trim(), sourceDate: type === 'transfer' ? sourceDate || null : null, destinationDate: type === 'transfer' ? destinationDate || null : null, ...(declareDates || !existing || existing.type !== 'transfer' ? { declareDates: true } : {}), ...(lockedToday ? { balanceCheck: true } : {}) };
    saving.current = true;
    try {
      const done = await onSave(saved, removeIds, repeat, options);
      if (done && place && placeDraft !== undefined && (saved.type === 'expense' || saved.type === 'income')) { const point = placeDraft; setPlaceDraft(undefined); void place.save(saved.id, point); }
      const used = filledTemplate.current;
      if (done && used && used.type === entry.type) { filledTemplate.current = null; onTemplateRecorded?.(used.id, entry.date); }
      if (done && repeat) {
        cleanDraft.current = { ...draft, amount: '', note: '' };
        setAmount(''); setNote(''); setError('');
        // MW-133d: the copy is saved now, so "Belum ada yang dicatat" would no longer be true for the emptied form.
        setRepeatNotice(null);
        requestAnimationFrame(() => amountRef.current?.focus());
      }
    } finally {
      saving.current = false;
    }
  }
  // The reason matters only where money, wallet or date can move away from the bank's facts: not while checking an
  // imported row whose fields are locked, and not when two imported rows are merely joined into one transfer.
  const showReason = !!existing && (type === 'transfer' ? existing.type === 'transfer' || !pairId : !!(existing.sourceKey || existing.toSourceKey) && !importedPending);
  // The message stays in one box; the field it is about is also marked.
  const invalid = { amount: /nominal|saldo yang/i.test(error), date: /tanggal/i.test(error), wallet: /dompet/i.test(error) && !/nominal/i.test(error), confirm: /^Konfirmasi kurs/.test(error) };
  const options: TxMode[] = importedPending ? (incomingPending ? ['income', 'movement', 'transfer'] : ['expense', 'movement', 'transfer']) : ['expense', 'income', 'movement', 'transfer', 'adjustment'];
  const title = importedPending ? 'Cek transaksi ini' : type === 'adjustment' ? 'Cek saldo' : existing ? 'Ubah transaksi' : type === 'transfer' ? 'Pindah uang' : 'Catat transaksi';
  const subtitle = entryFormSubtitle(type, importedPending);
  // MW-402: in the new look the amount leads, the kinds are three plain words, the usual categories are buttons, and what
  // is seldom needed waits under “Lainnya”. The fields, what they check and what is saved are the same in both looks.
  const usual = newLook && (type === 'expense' || type === 'income' || type === 'movement') ? categoryOrder.frequent.slice(0, 8) : [];
  const amountField = <label className={newLook ? 'field full tx-amount' : 'field full'}><span className="field-label"><span id="transaction-amount-label">{type === 'adjustment' ? 'Saldo yang benar sekarang' : type === 'transfer' ? 'Nominal yang keluar' : 'Nominal'}</span> <span id="transaction-amount-currency" className="field-currency">{source?.currency}</span></span><input ref={amountRef} data-autofocus data-size={newLook ? figureSize(amount) : undefined} required autoComplete="off" className="field-input amount-input" inputMode="decimal" aria-labelledby="transaction-amount-label" aria-describedby="transaction-amount-currency" aria-invalid={invalid.amount || undefined} placeholder="0" value={amount} disabled={importedPending && (!incomingPending || type !== 'transfer')} onChange={e => { setAmount(e.target.value); setConfirmed(false); }} /><MoneyEcho text={amount} currency={source?.currency} />{source && currencyDigits(source.currency) !== 2 && <span className="field-help">{source.currency} memakai {currencyDigits(source.currency)} desimal.{currencyDigits(source.currency) > 0 ? ' Gunakan koma untuk desimal; titik tunggal dengan tiga digit ditolak karena ambigu.' : ' Isi nominal bulat tanpa pecahan.'}</span>}{type === 'adjustment' && source && <span className="field-help">{adjustment?.current != null ? <>Saldo catatan hari ini ({formatDate(balanceDay)}) {moneyText(adjustment.current, source.currency)}. <span data-testid="adjustment-difference" data-difference={hidden ? undefined : adjustmentDifference ?? ''}>{adjustmentDifference === null ? 'Isi saldo yang benar untuk melihat selisihnya.' : adjustmentDifference === 0 ? 'Sama dengan catatan, jadi tidak ada selisih untuk dicatat.' : `Selisih ${hidden ? '' : adjustmentDifference > 0 ? '+' : '−'}${moneyText(Math.abs(adjustmentDifference), source.currency)} akan dicatat sebagai ${countedDifference ? adjustmentDifference < 0 ? 'pengeluaran' : 'pemasukan' : 'penyesuaian'}.`}</span></> : adjustment?.error}</span>}</label>;
  const categoryFields = <>
    {(type === 'expense' || type === 'income' || type === 'movement') && <label className="field full">{newLook && usual.length > 0 ? <span className="field-label">Kategori lain</span> : <span className="field-label">Kategori <span className="optional">boleh nanti</span></span>}<select className="select-input" aria-label="Kategori" aria-describedby={budgetLeft ? 'transaction-budget-remaining' : undefined} value={category} onChange={e => chooseCategory(e.target.value)}>{categoryOrder.frequent.length === 0 ? categoryOrder.rest.map(c => <option key={c}>{c}</option>) : <>{categoryOrder.rest.filter(isUncategorized).map(c => <option key={c}>{c}</option>)}<optgroup label={`Sering dipakai untuk ${type === 'income' ? 'pemasukan' : type === 'movement' ? 'perpindahan dana' : 'pengeluaran'}`}>{categoryOrder.frequent.map(c => <option key={c}>{c}</option>)}</optgroup><optgroup label="Kategori lain">{categoryOrder.rest.filter(c => !isUncategorized(c)).map(c => <option key={c}>{c}</option>)}</optgroup></>}</select>{budgetLeft && budgetCurrency && <span className="field-help budget-remaining" id="transaction-budget-remaining" data-testid="budget-remaining">{hidden
      ? `Sisa anggaran ${category} ${budgetPeriod}: ${maskedMoney(budgetCurrency)}.${carryText}`
      : <>{budgetLeft.remaining >= 0 ? `Sisa anggaran ${category} ${budgetPeriod}: ${formatMoney(budgetLeft.remaining, budgetCurrency)}.` : `Anggaran ${category} ${budgetPeriod} sudah lewat ${formatMoney(-budgetLeft.remaining, budgetCurrency)}.`}{budgetCounted ? ' Sudah termasuk transaksi ini.' : budgetLeft.after !== undefined && (budgetLeft.after >= 0 ? ` Setelah transaksi ini: sisa ${formatMoney(budgetLeft.after, budgetCurrency)}.` : ` Setelah transaksi ini: lewat ${formatMoney(-budgetLeft.after, budgetCurrency)}.`)}{carryText}</>} Dari pengeluaran terkonfirmasi di semua rekening {budgetCurrency}.</span>}</label>}
    {droppedSubcategory && !subcategory.trim() && (type === 'expense' || type === 'income') && <p className="field full field-help subcategory-dropped" role="status" data-testid="subcategory-dropped">Sub-kategori “{droppedSubcategory.name}” milik {droppedSubcategory.from} dilepas karena kategorinya diganti.{subcategoryShown && <> <button type="button" className="text-link" onClick={() => { setSubcategory(droppedSubcategory.name); setDroppedSubcategory(null); }}>Pakai juga di {category}</button></>}</p>}
    {subcategoryShown && <label className="field full"><span className="field-label">Sub-kategori <span className="optional">opsional</span></span><input className="field-input" aria-label="Sub-kategori" maxLength={80} list="transaction-subcategories" value={subcategory} placeholder={`Contoh: rincian dari ${category}`} onChange={e => { setSubcategory(e.target.value); setDroppedSubcategory(null); }} />{subcategoryOptions.length > 0 && <datalist id="transaction-subcategories">{subcategoryOptions.map(name => <option key={name} value={name} />)}</datalist>}</label>}
  </>;
  const templateField = canTemplate && <div className="field full template-save">
          {templateName === null ? <button type="button" className="button secondary small" onClick={openTemplate}><BookmarkPlus size={16} /> Simpan sebagai template</button> : <div ref={templatePanel} className="template-save-panel" aria-busy={templateSaving}>
            <label className="field"><span className="field-label">Nama template</span><input className="field-input" aria-label="Nama template" maxLength={60} value={templateName} disabled={templateSaving} onChange={e => { setTemplateName(e.target.value); setTemplateError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void saveTemplate(); } }} /><span className="field-help">{type === 'transfer' ? 'Menyimpan dompet asal dan tujuan, nominal yang keluar, biaya tambahan, dan keterangan di atas. Kurs dan tanggal tidak disimpan.' : 'Menyimpan jenis, dompet, kategori, nominal, dan keterangan di atas.'} Kosongkan nominal bila jumlahnya berubah-ubah. Tidak mencatat transaksi.</span></label>
            <div className="template-save-actions"><button type="button" className="button secondary small" disabled={templateSaving} onClick={() => { setTemplateName(null); setTemplateError(''); }}>Batal</button><button type="button" className="button primary small" disabled={templateSaving} onClick={() => void saveTemplate()}><BookmarkPlus size={16} /> {templateSaving ? 'Menyimpan…' : 'Simpan template'}</button></div>
          </div>}
          {templateError && <p className="notice error" role="alert">{templateErrorText(templateError)}</p>}
          {savedTemplateName && <p className="notice success" role="status">Template{!hidden && ` “${savedTemplateName}”`} tersimpan. Transaksi belum dicatat; pilih Simpan transaksi bila ingin mencatatnya sekarang.</p>}
        </div>;
  const placeField = (type === 'expense' || type === 'income') && place && <EntryPlaceField shown={placeShown} pending={placeDraft !== undefined} error={place.error} hidden={hidden}
          suggestion={placeSuggestion} onRead={setPlaceDraft} onRemove={() => setPlaceDraft(storedPlace ? null : undefined)} onUseCategory={chooseCategory} />;
  const otherTypes = importedPending ? [] : options.filter(option => (option === 'movement' || option === 'adjustment') && option !== type);
  const extras = (otherTypes.length > 0 || templateField || placeField) && <>
    {otherTypes.length > 0 && !existing && <div className="tx-other-types" role="group" aria-label="Jenis lain">{otherTypes.map(option => <button key={option} type="button" className="button secondary" onClick={() => changeType(option)}>{option === 'adjustment' ? 'Cek saldo' : typeLabels[option]}</button>)}</div>}
    {templateField}{placeField}</>;
  return <Modal title={askDiscard ? 'Buang isian transaksi?' : title} subtitle={askDiscard || newLook ? undefined : subtitle} onClose={askDiscard ? () => setAskDiscard(false) : requestClose}>
    {!askDiscard && receipt}
    {askDiscard && <>
      <div className="modal-body"><p className="confirm-copy" id="discard-draft-help">Perubahan di formulir ini belum disimpan.</p></div>
      <div className="modal-footer">
        <button type="button" className="button primary" ref={continueButton} aria-describedby="discard-draft-help" onClick={() => setAskDiscard(false)}>Lanjut mengisi</button>
        <button type="button" className="button danger" disabled={disabled} onClick={onClose}>Buang isian</button>
      </div>
    </>}
    <form className={newLook ? 'tx-form' : undefined} onSubmit={submit} hidden={askDiscard} noValidate><fieldset className="fieldset-contents" disabled={disabled || !!existing && readOnlyEntryIds.has(existing.id)}><div className="modal-body">
      {(isWalletArchived(data, walletId) || type === 'transfer' && isWalletArchived(data, toWalletId) || existing && readOnlyEntryIds.has(existing.id)) && <div className="notice warning">Dompet terkait sudah diarsipkan. Pulihkan di menu Dompet sebelum menyimpan; isian tetap dipertahankan.</div>}
      {bankHint && bankHint.kind !== 'none' && <div className={`notice ${bankHint.pending ? 'warning' : ''} bank-operation-hint`} data-bank-operation={bankHint.kind}><strong>{bankHint.label}.</strong> {bankHint.warning}</div>}
      {(type === 'transfer' ? sourceDate > today() || destinationDate > today() : date > today()) && <div className="notice warning" role="note">Tanggal masa depan: catatan ini belum masuk saldo aktual sampai tanggal posting masing-masing tiba.</div>}
      {showTemplates && <div className="template-quick" role="group" aria-label="Template transaksi">
        <div className="template-quick-head"><span className="field-label"><Bookmark size={16} /> Isi cepat dari template</span>{canManageTemplates && <button type="button" className="text-link" aria-pressed={manageTemplates} onClick={() => { setManageTemplates(open => !open); setTemplateEdit(null); setTemplateManageError(''); }}>{manageTemplates ? 'Selesai' : 'Kelola template'}</button>}</div>
        {templatesError ? <p className="notice warning">{templatesError}</p> : manageTemplates && canManageTemplates ? <ul className="template-manage-list" aria-busy={templateBusy}>{templates.map((template, index) => {
          const label = hidden ? String(index + 1) : template.name;
          return <li key={template.id}>{templateEdit?.id === template.id
            ? <><input className="field-input" aria-label={`Nama baru untuk template ${label}`} maxLength={60} autoFocus value={templateEdit.name} disabled={templateBusy} onChange={e => { setTemplateEdit({ id: template.id, name: e.target.value }); setTemplateManageError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void changeTemplates(() => onRenameTemplate!(template.id, templateEdit.name)); } else if (e.key === 'Escape') { e.stopPropagation(); setTemplateEdit(null); setTemplateManageError(''); } }} /><button type="button" className="button primary small" disabled={templateBusy || !templateEdit.name.trim()} onClick={() => void changeTemplates(() => onRenameTemplate!(template.id, templateEdit.name))}>Simpan nama</button><button type="button" className="button secondary small" disabled={templateBusy} onClick={() => { setTemplateEdit(null); setTemplateManageError(''); }}>Batal</button></>
            : <><span className="template-manage-name"><strong>{hidden ? `Template ${label}` : label}</strong><span>{templateSummary(template)}{template.amount && <> · <PrivateAmount value={template.amount} currency={template.currency} /></>}</span></span>{onSetTemplateDueDay && <select className="field-input template-due" aria-label={`Jatuh tempo bulanan template ${label}`} title="Tanggal jatuh tempo tiap bulan" value={template.dueDay ?? ''} disabled={templateBusy} onChange={e => { const value = e.target.value; void changeTemplates(() => onSetTemplateDueDay(template.id, value ? Number(value) : null)); }}><option value="">Bukan rutin</option>{DUE_DAYS.map(day => <option key={day} value={day}>Tiap tgl {day}</option>)}</select>}{onSetRoutineEndMonth && template.dueDay !== undefined && <select className="field-input template-due" aria-label={`Rutin template ${label} berakhir`} title="Bulan terakhir rutin ini" value={template.endMonth ?? ''} disabled={templateBusy} onChange={e => { const value = e.target.value; void changeTemplates(() => onSetRoutineEndMonth(template.id, value || null)); }}><option value="">Tanpa akhir</option>{routineEndOptions(balanceDay, template.endMonth).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>}<button type="button" className="icon-button" aria-label={`Ganti nama template ${label}`} title="Ganti nama" disabled={templateBusy} onClick={() => { setTemplateEdit({ id: template.id, name: template.name }); setTemplateManageError(''); }}><Pencil size={16} /></button><button type="button" className="icon-button danger" aria-label={`Hapus template ${label}`} title="Hapus template" disabled={templateBusy} onClick={() => void changeTemplates(() => onRemoveTemplate!(template.id))}><Trash2 size={16} /></button></>}</li>;
        })}</ul> : <div className="template-quick-list">{templates.map((template, index) => {
          const label = hidden ? String(index + 1) : template.name;
          return <button key={template.id} type="button" className={`button secondary small${template.type === 'income' ? ' template-income' : ''}`} aria-label={`Isi dari template ${label}`} title={`${templateSummary(template)}${template.amount ? ` · ${moneyText(template.amount, template.currency)}` : ''}`} onClick={() => useTemplate(template)}>{hidden ? `Template ${label}` : label}</button>;
        })}</div>}
        {manageTemplates && templateManageError && <p className="notice error" role="alert">{templateErrorText(templateManageError)}</p>}
        {manageTemplates && canManageTemplates && <p className="field-help">Menghapus atau mengganti nama template tidak mengubah transaksi yang sudah dicatat.{onSetTemplateDueDay && ' Template bertanggal jatuh tempo tampil di “Rutin bulan ini” pada Ringkasan; tidak ada yang dicatat otomatis. Bulan yang lebih pendek memakai hari terakhirnya. Rutin yang punya bulan terakhir, misalnya langganan promo tiga bulan, berhenti tampil sesudah bulan itu. Memilih “Bukan rutin” juga menghapus tanda “sudah dicatat” dan bulan terakhirnya.'}</p>}
        {fillNotice && !fillNotice.quick && <div className={`notice ${fillNotice.warnings.length ? 'warning' : 'success'}`} role="status">Formulir diisi dari template{!hidden && ` “${fillNotice.name}”`} dengan tanggal hari ini. Periksa lalu simpan.{fillNotice.warnings.map(warning => <span key={warning} className="template-fill-warning">{warning}</span>)}</div>}
      </div>}
      {fillNotice?.quick && <div className={`notice ${fillNotice.warnings.length ? 'warning' : 'success'}`} role="status" data-testid="quick-entry-notice">{fillNotice.text ?? 'Formulir diisi dari alamat Catat cepat dengan tanggal hari ini.'} Belum ada yang dicatat; periksa lalu simpan.{fillNotice.warnings.map(warning => <span key={warning} className="template-fill-warning">{warning}</span>)}</div>}
      {repeatNotice && <div className={`notice ${repeatNotice.warnings.length ? 'warning' : 'success'}`} role="status" data-testid="repeat-notice">Formulir diisi dari transaksi {formatDate(repeatNotice.date)} dengan tanggal hari ini. Belum ada yang dicatat; periksa lalu simpan.{repeatNotice.warnings.map(warning => <span key={warning} className="template-fill-warning">{warning}</span>)}</div>}
      {newLook ? <TypeTabs options={importedPending ? options : options.filter(option => option === type || option !== 'movement' && option !== 'adjustment')} type={type} onChange={changeType} focusActive={importedPending} />
        : <TypeChoices options={options} type={type} onChange={changeType} focusActive={importedPending} />}
      {(!newLook || type === 'movement' || type === 'adjustment') && <p className="field-help type-hint" data-testid="type-hint">{typeHints[type]}</p>}
      {suggestedPairs.length > 0 && <div className="transfer-suggestion"><strong>Mungkin pasangan transfer</strong><p>Nominal sama, arah berlawanan, di dompet lain. Pilih pasangan yang benar, lalu simpan. Dua catatan itu digabung jadi satu transfer.</p>{suggestedPairs.map(candidate => {
        const pair = state.entries.find(e => e.id === candidate.id)!;
        const pairWallet = state.wallets.find(w => w.id === pair.walletId)!;
        return <button key={pair.id} className={`button secondary small${pairId === pair.id ? ' chosen' : ''}`} type="button" aria-pressed={pairId === pair.id} aria-label={`Cocokkan transfer ${pairWallet.name} pada ${formatDate(pair.date)}`} title={hidden ? undefined : pair.note || undefined} onClick={() => useSuggestedPair(pair.id)}>{pairId === pair.id ? <Check size={16} /> : <ArrowLeftRight size={16} />}<span className="pair-text">{pairWallet.name} · {formatDate(pair.date)} · {moneyText(Math.abs(pair.amount), pairWallet.currency)}{!hidden && pair.note && <span className="pair-note"> · {pair.note.slice(0, 45)}</span>}</span></button>;
      })}</div>}
      <div className="form-grid">
        {newLook && amountField}
        {newLook && usual.length > 0 && <div className="field full"><span className="field-label" id="transaction-usual-label">Kategori</span><div className="quick-categories" role="group" aria-labelledby="transaction-usual-label">{usual.map(name => {
          const known = categoryIcon(name), Icon = type === 'income' && known === ArrowUpRight ? ArrowDownLeft : known, emoji = emojis.get(name);
          return <button key={name} type="button" aria-pressed={name === category} onClick={() => chooseCategory(name)}>{emoji ? <span className="transaction-emoji" aria-hidden="true">{emoji}</span> : <Icon size={18} aria-hidden="true" />}<span>{name}</span></button>;
        })}</div></div>}
        {newLook && categoryFields}
        <label className="field"><span id="transaction-wallet-label" className="field-label">{type === 'transfer' ? 'Dari dompet' : 'Dompet'}</span><select required aria-labelledby="transaction-wallet-label" aria-invalid={invalid.wallet || undefined} className="select-input" value={walletId} disabled={importedPending && (!incomingPending || type !== 'transfer')} onChange={e => { setWallet(e.target.value); if (type === 'transfer' && !incomingPending) setToWallet(preferredDestination(activeWallets, e.target.value)); setPairId(''); setConfirmed(false); }}>{walletId && !activeWallets.some(wallet => wallet.id === walletId) && <option value={walletId} disabled>{source?.name ?? 'Dompet tidak tersedia'} (tidak aktif)</option>}{activeWallets.filter(w => !(incomingPending && type === 'transfer' && w.id === existing.walletId)).map(w => <option key={w.id} value={w.id}>{w.name} · {w.currency}</option>)}</select></label>
        {type === 'transfer' ? <label className="field"><span id="transaction-destination-label" className="field-label">Ke dompet</span><select required aria-labelledby="transaction-destination-label" className="select-input" value={toWalletId} disabled={!!incomingPending} onChange={e => { setToWallet(e.target.value); setPairId(''); setConfirmed(false); }}>{!toWalletId && <option value="" disabled>Pilih dompet tujuan</option>}{toWalletId && !activeWallets.some(wallet => wallet.id === toWalletId) && <option value={toWalletId} disabled>{destination?.name ?? 'Dompet tidak tersedia'} (tidak aktif)</option>}{activeWallets.filter(w => w.id !== walletId).map(w => <option key={w.id} value={w.id}>{w.name} · {w.currency}</option>)}</select></label> : <div className="field"><label className="field"><span id="transaction-date-label" className="field-label">Tanggal</span><input aria-labelledby="transaction-date-label" aria-describedby={lockedToday ? 'transaction-date-help' : undefined} required type="date" className="field-input" aria-invalid={invalid.date || undefined} value={date} disabled={!!importedPending || lockedToday} onChange={e => setDate(e.target.value)} />{lockedToday && <span id="transaction-date-help" className="field-help">Cek saldo selalu memakai tanggal hari ini.</span>}</label>{!importedPending && type !== 'adjustment' && <div className="date-shortcuts" role="group" aria-label="Tanggal cepat"><span className="field-help date-echo" data-testid="date-echo">{date ? formatDate(date) : ''}</span><button type="button" className="text-link" aria-pressed={date === today()} onClick={() => setDate(today())}>Hari ini</button><button type="button" className="text-link" aria-pressed={date === yesterday()} onClick={() => setDate(yesterday())}>Kemarin</button></div>}</div>}
        {type === 'movement' && <label className="field full"><span className="field-label">Arah perpindahan dana</span><select aria-label="Arah perpindahan dana" className="select-input" value={movementDirection} disabled={!!importedPending} onChange={e => setMovementDirection(e.target.value as 'in' | 'out')}><option value="out">Keluar dari rekening</option><option value="in">Masuk ke rekening</option></select></label>}
        {!newLook && amountField}
        {lockedToday && !!adjustmentDifference && source && <div className="field full balance-difference" data-testid="balance-difference">
          <span className="field-label" id="balance-difference-label">Selisihnya dicatat sebagai</span>
          <div className="segmented-control compact" role="group" aria-labelledby="balance-difference-label">
            <button type="button" aria-pressed={differenceMode === 'counted'} className={differenceMode === 'counted' ? 'active' : ''} onClick={() => setDifferenceChoice('counted')}>{adjustmentDifference < 0 ? 'Pengeluaran' : 'Pemasukan'}</button>
            <button type="button" aria-pressed={differenceMode === 'adjustment'} className={differenceMode === 'adjustment' ? 'active' : ''} onClick={() => setDifferenceChoice('adjustment')}>Penyesuaian saldo</button>
          </div>
          <span className="field-help">{differenceMode === 'counted'
            ? adjustmentDifference < 0
              ? 'Cocok untuk dompet tanpa mutasi: semua yang terpakai sejak cek terakhir jadi satu baris pengeluaran dan masuk total belanja.'
              : 'Jadi satu baris pemasukan. Kalau saldonya naik karena isi saldo dari rekeningmu sendiri, pilih Penyesuaian saldo atau catat sebagai transfer supaya tidak terhitung dua kali.'
            : 'Hanya membetulkan saldo. Tidak dihitung sebagai pemasukan atau pengeluaran.'}</span>
        </div>}
        {countedDifference && <label className="field full"><span className="field-label">Kategori selisih</span><select className="select-input" aria-label="Kategori selisih" value={category} onChange={e => setCategory(e.target.value)}>{categoryChoices(categorySettings, category).map(c => <option key={c}>{c}</option>)}</select></label>}
        {crossCurrency && <div className="field full fx-section">
          <div className="segmented-control compact" role="group" aria-label="Cara mengisi kurs"><button type="button" aria-pressed={fxMode === 'rate'} className={fxMode === 'rate' ? 'active' : ''} disabled={!!incomingPending} onClick={() => { setFxMode('rate'); setConfirmed(false); }}>Isi kurs</button><button type="button" aria-pressed={fxMode === 'received'} className={fxMode === 'received' ? 'active' : ''} onClick={() => { setFxMode('received'); setConfirmed(false); }}>Isi jumlah diterima</button></div>
          {fxMode === 'rate' ? <>
            <label className="field"><span className="field-label">1 {quoteFrom} = berapa {quoteTo}?</span>
              <input required aria-invalid={invalidFx} aria-describedby="fx-input-help fx-input-feedback" inputMode="decimal" className="field-input"
                placeholder={`Jumlah ${quoteTo} untuk 1 ${quoteFrom}`} value={displayedRate}
                onChange={e => { setRateInput({ text: e.target.value, inverse: showInverse }); setConfirmed(false); }} />
            </label>
            <button type="button" className="text-link" aria-pressed={showInverse} disabled={!!rateInput.text && !canInvert}
              onClick={() => { setShowInverse(!showInverse); setConfirmed(false); }}>Balik arah kurs</button>
          </> : <label className="field"><span id="transaction-received-label" className="field-label">Nominal yang diterima ({destination.currency})</span><input required aria-labelledby="transaction-received-label" aria-invalid={invalidFx} aria-describedby="fx-input-help fx-input-feedback" className="field-input" inputMode="decimal" placeholder="0" value={received} disabled={!!incomingPending} onChange={e => { setReceived(e.target.value); setConfirmed(false); }} /><MoneyEcho text={received} currency={destination.currency} /></label>}
          <p id="fx-input-help" className="field-help">{fxMode === 'rate' ? `Isi kurs dari transaksi tanpa titik ribuan; pecahan memakai koma. Jumlah ${destination.currency} dihitung dari nominal di atas.` : `Isi jumlah ${destination.currency} yang benar-benar masuk; kursnya dihitung sendiri.`}</p>{invalidFx && <p id="fx-input-feedback" className="notice error" role="alert">Kurs atau nominal diterima belum valid. Tulis kurs tanpa titik ribuan; pecahan memakai koma.</p>}<div className="rate-preview"><ArrowLeftRight size={18} /><div><strong>{toMinor !== null && Number.isSafeInteger(toMinor) ? <PrivateAmount value={toMinor} currency={destination.currency} /> : '—'} diterima</strong><span>1 {source.currency} = {Number.isFinite(effectiveRate) ? <PrivateValue text={`${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 8 }).format(effectiveRate)} ${destination.currency}`} currency={destination.currency} /> : `… ${destination.currency}`}</span>{Number.isFinite(effectiveRate) && effectiveRate > 0 && effectiveRate < 1 && <span data-testid="rate-inverse">atau 1 {destination.currency} ≈ <PrivateValue text={`${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(1 / effectiveRate)} ${source.currency}`} currency={source.currency} /></span>}</div></div>
          {lastRate && Number.isFinite(effectiveRate) && effectiveRate > 0 && !invalidFx
            && (effectiveRate > lastRate.rate * 100 || effectiveRate < lastRate.rate / 100) &&
            <p className="notice warning" role="status" data-testid="fx-rate-warning">
              Periksa arah dan angka kurs. Selisihnya lebih dari 100 kali dibanding transfer {formatDate(lastRate.date)}
              {' '}(1 {source.currency} ≈ <PrivateValue text={`${editableRate.format(lastRate.rate)} ${destination.currency}`} currency={destination.currency} />).
            </p>}
          <label className={`checkbox-row${invalid.confirm ? ' invalid' : ''}`}><input type="checkbox" aria-invalid={invalid.confirm || undefined} checked={confirmed} onChange={e => { setConfirmed(e.target.checked); if (e.target.checked && invalid.confirm) setError(''); }} />Kurs ini sesuai transaksi saya</label><p className="field-help">Kurs ini disimpan untuk transaksi ini. Tidak mengikuti perubahan kurs harian.</p>
        </div>}
        {type === 'transfer' && <>
          {!crossCurrency && (!destination || destination.id === walletId || !!(parseMoney(fee || '0', source?.currency ?? 'IDR'))) && <div className="notice full"><ArrowLeftRight size={16} />{!destination || destination.id === walletId ? 'Pilih dompet tujuan yang berbeda.' : toMinor === null || toMinor <= 0 ? `Isi nominal untuk melihat jumlah yang masuk ke ${destination.name}.` : <><PrivateAmount value={toMinor} currency={destination.currency} /> masuk ke {destination.name}.</>}</div>}
          {splitDates ? <>
          <label className="field"><span className="field-label">Tanggal debit</span><input aria-label="Tanggal debit" aria-invalid={invalid.date || undefined} required={!existing || existing.type !== 'transfer' || declareDates} type="date" className="field-input" value={sourceDate} disabled={!!pairId} onChange={e => { setSourceDate(e.target.value); setDeclareDates(true); }} />{sourceDate && <span className="field-help date-echo">{formatDate(sourceDate)}</span>}</label>
          <label className="field"><span className="field-label">Tanggal kredit</span><input aria-label="Tanggal kredit" aria-invalid={invalid.date || undefined} required={!existing || existing.type !== 'transfer' || declareDates} type="date" className="field-input" value={destinationDate} disabled={!!pairId} onChange={e => { setDestinationDate(e.target.value); setDeclareDates(true); }} />{destinationDate && <span className="field-help date-echo">{formatDate(destinationDate)}</span>}</label>
          </> : <div className="field full"><label className="field"><span className="field-label">Tanggal</span><input aria-invalid={invalid.date || undefined} required type="date" className="field-input" value={sourceDate} onChange={e => { setSourceDate(e.target.value); setDestinationDate(e.target.value); setDeclareDates(true); }} /></label><div className="date-shortcuts"><span className="field-help"><span className="date-echo" data-testid="date-echo">{sourceDate ? `${formatDate(sourceDate)}. ` : ''}</span>Uang keluar dan masuk di tanggal yang sama.</span><button type="button" className="text-link" onClick={() => setDatesSplit(true)}>Tanggal masuk berbeda?</button></div></div>}
          {originalDates?.basis === 'legacy-assumed' && <p className="field-help full">Transfer lama memakai satu tanggal untuk pencatatan. Tanggal bank kedua sisi belum terbukti. Mengubah tanggal menyatakan keputusan baru berdasarkan informasi yang kamu miliki.</p>}
          <label className="field full"><span className="field-label">Biaya tambahan ({source?.currency})</span><input inputMode="decimal" className="field-input" placeholder="0" value={fee} disabled={importedPending && !incomingPending} onChange={e => setFee(e.target.value)} /><MoneyEcho text={fee} currency={source?.currency} /><span className="field-help">{importedPending && !incomingPending ? 'Biaya bank yang ada di mutasi dicatat dari barisnya sendiri.' : 'Biaya dibebankan di luar nominal transfer.'}</span></label>
          {existing && <label className="field full"><span className="field-label">Catatan pasangan di dompet {incomingPending ? 'asal' : 'tujuan'}</span><select className="select-input" value={pairId} onChange={e => selectPair(e.target.value)}><option value="">Belum tercatat, buat sisi pasangannya</option>{pairCandidates.map(e => <option key={e.id} value={e.id}>{formatDate(e.date)} · {moneyText(Math.abs(e.amount), state.wallets.find(w => w.id === e.walletId)!.currency)}{!hidden && ` · ${e.note.slice(0, 45)}`}</option>)}</select><span className="field-help">Pilih jika sisi transfer ini sudah diimpor. Dua catatan akan digabung supaya saldo tidak dihitung dua kali.</span></label>}
        </>}
        {!newLook && categoryFields}
        <label className="field full"><span className="field-label">Keterangan <span className="optional">opsional</span></span><input className="field-input" maxLength={2000} value={note} placeholder={entryNotePlaceholder(type)} onChange={e => setNote(e.target.value)} />{tagHints.length > 0 && <span className="category-suggest" role="group" aria-label="Tag yang pernah dipakai"><Hash size={16} aria-hidden="true" /> Tag:{tagHints.map(tag => <button key={tag} type="button" className="text-link" onClick={e => { e.preventDefault(); setNote(completeTag(note, tag)); }}>#{tag}</button>)}</span>}{noteSuggestions.length > 0 && <span className="category-suggest" role="group" aria-label="Saran kategori dari keterangan"><Lightbulb size={16} aria-hidden="true" /> Saran kategori:{noteSuggestions.map(name => <button key={name} type="button" className="text-link" onClick={e => { e.preventDefault(); chooseCategory(name); }}>{name}</button>)}</span>}{merchantsOver.length > 0 && <span className="field-help merchant-over" role="status" data-testid="merchant-over">{hidden
          ? `Kalau disimpan, ${merchantsOver.length === 1 ? 'satu tempat' : `${merchantsOver.length} tempat`} yang dipantau lewat batas ${monthPeriod}.`
          : merchantsOver.map(row => `Kalau disimpan, pantauan “${row.watch.name}” ${monthPeriod} jadi ${formatMoney(row.spent, row.watch.currency)} dari batas ${formatMoney(row.watch.limit, row.watch.currency)}, lewat ${formatMoney(-row.left, row.watch.currency)}.`).join(' ')}</span>}</label>
        {!newLook && templateField}
        {existing && <SourceDetails data={data} entry={existing} />}
        {newLook ? extras && <details className="tx-more" open={!!placeShown || templateName !== null || undefined} data-testid="tx-more"><summary>Lainnya<ChevronDown size={18} aria-hidden="true" /></summary><div>{extras}</div></details> : placeField}
        {existing && photos}
        {showReason && <label className="field full"><span className="field-label">Alasan perubahan finansial atau tanggal</span><input aria-label="Alasan perubahan" className="field-input" maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} placeholder="Contoh: koreksi nominal sesuai bukti pembayaran" /><span className="field-help">Kategori dan keterangan dapat dirapikan; data bank asli tetap disimpan terpisah.</span></label>}
        {error && <div ref={validationRef} tabIndex={-1} className="notice error full" role="alert">{error}</div>}
      </div>
    </div><div className={`modal-footer ${!existing && (type === 'expense' || type === 'income') ? 'repeat-entry-footer' : ''}`}>{existing && onDelete && <button type="button" className="button danger small footer-start" onClick={onDelete}><Trash2 size={16} /> Hapus</button>}{existing?.type === 'transfer' && onUnpair && <button type="button" className="button secondary small" onClick={onUnpair}>Pisahkan transfer</button>}<button type="button" className="button secondary" onClick={requestClose}>Batal</button><button className="button primary" type="submit"><Check size={16} /> {balanceMatches ? 'Saldo cocok · tutup' : importedPending ? 'Simpan hasil cek' : 'Simpan transaksi'}</button>{!existing && (type === 'expense' || type === 'income') && <button className="button secondary" type="submit" data-repeat="true">Simpan &amp; catat lagi</button>}</div></fieldset></form>
  </Modal>;
}

const TAB_LABELS: Partial<Record<TxMode, string>> = { expense: 'Keluar', income: 'Masuk', transfer: 'Pindah' };
/** MW-402: the kinds in plain words, all in sight. `focusActive` as for TypeChoices. */
function TypeTabs({ options, type, onChange, focusActive }: { options: TxMode[]; type: TxMode; onChange: (type: TxMode) => void; focusActive?: boolean }) {
  return <div className="tab-group tx-types" role="group" aria-label="Jenis transaksi">{options.map(option =>
    <button key={option} type="button" className={type === option ? 'active' : ''} aria-pressed={type === option} data-autofocus={focusActive && type === option ? '' : undefined} onClick={() => onChange(option)}>{TAB_LABELS[option] ?? (option === 'adjustment' ? 'Cek saldo' : typeLabels[option])}</button>)}</div>;
}

/** Jenis transaksi dalam satu baris; bila tidak muat, baris bisa digeser dan pilihan aktif selalu terlihat. */
/** focusActive: MW-296, an imported row to check opens on its type choice, the one decision the form asks for. */
function TypeChoices({ options, type, onChange, focusActive }: { options: TxMode[]; type: TxMode; onChange: (type: TxMode) => void; focusActive?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>('button.active');
    if (active) {
      const start = active.offsetLeft, end = start + active.offsetWidth;
      // Keep the active choice clear of the edge fade and the scroll arrows (MW-40).
      const edge = el.scrollWidth > el.clientWidth ? 34 : 4;
      if (start - edge < el.scrollLeft) el.scrollLeft = start - edge;
      else if (end + edge > el.scrollLeft + el.clientWidth) el.scrollLeft = end - el.clientWidth + edge;
    }
    const update = () => setEdges(current => {
      const before = el.scrollLeft > 2, after = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      return current.before === before && current.after === after ? current : { before, after };
    });
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => { el.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, [type, options.length]);
  const nudge = (direction: 1 | -1) => { const el = row.current; if (el) el.scrollBy({ left: direction * el.clientWidth * 0.6, behavior: 'smooth' }); };
  return <div className="type-choices">
    {edges.before && <button type="button" className="type-scroll before" tabIndex={-1} aria-hidden="true" onClick={() => nudge(-1)}><ChevronLeft size={16} /></button>}
    <div ref={row} className="segmented-control transaction-types" role="group" aria-label="Jenis transaksi" data-more-before={edges.before || undefined} data-more-after={edges.after || undefined}>{options.map(t => <button key={t} type="button" aria-pressed={type === t} data-autofocus={focusActive && type === t ? '' : undefined} className={type === t ? 'active' : ''} onClick={() => onChange(t)}>{t === 'adjustment' ? 'Cek saldo' : typeLabels[t]}</button>)}</div>
    {edges.after && <button type="button" className="type-scroll after" tabIndex={-1} aria-hidden="true" onClick={() => nudge(1)}><ChevronRight size={16} /></button>}
  </div>;
}
