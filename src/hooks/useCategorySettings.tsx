import { createContext, useEffect, useState } from 'react';
import { NewerVersionError, newerVersionMessage } from '../lib/newerVersion';
import { STORAGE_KEY } from '../lib/storage';
import { CATEGORY_SETTINGS_KEY, defaultCategorySettings, KEYWORD_PACK_VERSION, validateCategorySettings, type CategorySettings } from '../lib/categorySettings';
import { effectiveCategorySettings } from '../lib/categorySettingsUpgrade';
import { keepUnreadableCategorySettings } from '../lib/categorySettingsRescue';
import { BUDGETS_KEY, isEmptyBudgets, parseStoredBudgets, parseStoredTotalBudgets, serializeBudgets, serializeTotalBudgets, TOTAL_BUDGETS_KEY, type BudgetMap, type TotalBudgets } from '../lib/budgets';
import { browserLocks, CATEGORY_LOCK, finishInterruptedRestore, PROFILE_CHANGED, RESTORE_JOURNAL, restorePending } from '../lib/fullRestoreStorage';
import { withMetadataClaims } from '../lib/metadataClaims';

export const CategorySettingsContext = createContext<CategorySettings>(defaultCategorySettings());
export const unreadableBudgets = 'Anggaran tersimpan tidak dapat dibaca. Bagian anggaran dikunci agar anggaran lama tidak tertimpa.';
/** A budget change saved together with category settings, guarded by its own raw token. */
export interface BudgetChange { budgets: BudgetMap; expectedRaw: string | null }
function loadBudgets(): { budgetsRaw: string | null; budgets: BudgetMap; budgetsError: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(BUDGETS_KEY);
    return { budgetsRaw: raw, budgets: parseStoredBudgets(raw), budgetsError: '' };
  } catch { return { budgetsRaw: raw, budgets: {}, budgetsError: unreadableBudgets }; }
}
const unreadableTotalBudgets = 'Batas seluruh pengeluaran tersimpan tidak dapat dibaca. Kolomnya dikunci agar nilai lama tidak tertimpa.';
/** A change to the overall monthly limits saved together with category settings, guarded by its own raw token. */
export interface TotalBudgetChange { totals: TotalBudgets; expectedRaw: string | null }
function loadTotals(): { totalsRaw: string | null; totals: TotalBudgets; totalsError: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(TOTAL_BUDGETS_KEY);
    return { totalsRaw: raw, totals: parseStoredTotalBudgets(raw), totalsError: '' };
  } catch { return { totalsRaw: raw, totals: {}, totalsError: unreadableTotalBudgets }; }
}
function load() { return { ...loadCategories(), ...loadBudgets(), ...loadTotals() }; }
function loadCategories() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CATEGORY_SETTINGS_KEY);
    if (localStorage.getItem(RESTORE_JOURNAL) !== null) {
      return { raw, settings: { ...defaultCategorySettings(), rules: [] }, packAdded: 0, packUpdated: 0, error: restorePending };
    }
    const effective = effectiveCategorySettings(raw);
    return { raw, settings: effective.settings, packAdded: effective.added, packUpdated: effective.updated ?? 0, error: effective.error };
  } catch (reason) { return { raw, settings: { ...defaultCategorySettings(), rules: [] }, packAdded: 0, packUpdated: 0, error: reason instanceof NewerVersionError ? newerVersionMessage : 'Pengaturan kategori belum dapat dibaca. Pencocokan otomatis dihentikan sementara. Buka Kelola kategori untuk mengunduh pengaturan lama; sesudah itu menyimpan formulir akan mengganti pengaturan yang tidak terbaca.' }; }
}
export function useCategorySettings() {
  const [snapshot, setSnapshot] = useState(load);
  const recovering = snapshot.error === restorePending;
  useEffect(() => {
    let active = true;
    async function refresh() {
      try { await finishInterruptedRestore(localStorage, browserLocks()); } catch { /* load reports a protected state */ }
      if (active) setSnapshot(load());
    }
    const changed = (event: StorageEvent) => {
      if (event.key === CATEGORY_SETTINGS_KEY || event.key === BUDGETS_KEY || event.key === TOTAL_BUDGETS_KEY || event.key === RESTORE_JOURNAL || event.key === null ||
          (recovering && event.key === STORAGE_KEY)) void refresh();
    };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    if (recovering) window.addEventListener('focus', refresh);
    try { if (recovering || localStorage.getItem(RESTORE_JOURNAL) !== null) void refresh(); } catch { /* initial load reported the error */ }
    return () => {
      active = false;
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [recovering]);
  async function save(next: CategorySettings, expectedRaw: string | null, budgetChange?: BudgetChange, totalChange?: TotalBudgetChange) {
    if (snapshot.error === newerVersionMessage) throw new NewerVersionError();
    if (recovering) throw Error(restorePending);
    const checked = validateCategorySettings(next);
    const settings = validateCategorySettings({ ...checked, keywordPackVersion: KEYWORD_PACK_VERSION }), raw = JSON.stringify(settings);
    // Validate before the lock; an empty map removes the key instead of storing "{}".
    const budgets = budgetChange ? parseStoredBudgets(serializeBudgets(budgetChange.budgets)) : undefined;
    const budgetsRaw = budgets && !isEmptyBudgets(budgets) ? serializeBudgets(budgets) : null;
    // The overall limits have their own key; it is removed, never stored as "{}", when no limit is left.
    const totals = totalChange ? parseStoredTotalBudgets(serializeTotalBudgets(totalChange.totals)) : undefined;
    const totalsRaw = totals ? serializeTotalBudgets(totals) : null;
    const locks = browserLocks();
    if (!locks) throw Error('Browser ini belum mendukung koordinasi pengaturan. Coba browser yang mendukung Web Locks.');
    await finishInterruptedRestore(localStorage, locks);
    const bases = [{ key: CATEGORY_SETTINGS_KEY, raw: expectedRaw, message: 'Pengaturan berubah di tab lain. Tutup lalu buka kembali pengelola kategori sebelum menyimpan.' }];
    if (budgetChange) bases.push({ key: BUDGETS_KEY, raw: budgetChange.expectedRaw, message: 'Anggaran berubah di tab lain. Tutup lalu buka kembali pengelola kategori sebelum menyimpan.' });
    if (totalChange) bases.push({ key: TOTAL_BUDGETS_KEY, raw: totalChange.expectedRaw, message: 'Batas seluruh pengeluaran berubah di tab lain. Tutup lalu buka kembali pengelola kategori sebelum menyimpan.' });
    try {
      await locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(localStorage, locks, bases, storage => {
        if (storage.getItem(RESTORE_JOURNAL) !== null) throw Error(restorePending);
        // Unreadable text is copied aside before anything is replaced; a refused copy stops the save.
        keepUnreadableCategorySettings(storage, expectedRaw);
        const writeBudgets = budgetChange !== undefined && budgetsRaw !== budgetChange.expectedRaw;
        const writeTotals = totalChange !== undefined && totalsRaw !== totalChange.expectedRaw;
        const put = (key: string, value: string | null) => { if (value === null) storage.removeItem(key); else storage.setItem(key, value); };
        const staged: Array<{ key: string; previous: string | null }> = [];
        try {
          if (writeBudgets) { staged.push({ key: BUDGETS_KEY, previous: budgetChange.expectedRaw }); put(BUDGETS_KEY, budgetsRaw); }
          if (writeTotals) { staged.push({ key: TOTAL_BUDGETS_KEY, previous: totalChange.expectedRaw }); put(TOTAL_BUDGETS_KEY, totalsRaw); }
          storage.setItem(CATEGORY_SETTINGS_KEY, raw);
        } catch (error) {
          // Restore the previous limits if a later write of the same save fails.
          for (const item of staged.reverse()) {
            try { put(item.key, item.previous); } catch { /* The snapshot below reloads the actual stored limits. */ }
          }
          throw error;
        }
        setSnapshot({ raw, settings, packAdded: 0, packUpdated: 0, error: '', ...(budgets ? { budgetsRaw, budgets, budgetsError: '' } : loadBudgets()),
          ...(totals ? { totalsRaw, totals, totalsError: '' } : loadTotals()) });
      }));
      return { raw, settings };
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, recovering, newerVersion: snapshot.error === newerVersionMessage, save };
}
