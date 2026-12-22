/**
 * MW-251 (siap jual D1): when a category is renamed in Kelola kategori, the settings kept per category under their
 * own keys follow the new name, the same way the budgets and templates already do: the icon (MW-198a), the
 * Kakeibo group (MW-205b), the need or want mark (MW-220a), the no-spend choice (MW-215a), the saving targets
 * (MW-232a) and the save rules that match a category. Receipt split lines are records, so they follow only when
 * the owner chose to rename the old records too. Where the new name already has its own setting, that one is kept
 * and the old one is dropped, as with budgets. Weekly budgets, rollover and shop watches are not kept per
 * category, so nothing moves there.
 */
import type { CategoryRename } from './categoryRename';
import { CATEGORY_ICONS_KEY, parseStoredCategoryIcons, type CategoryIcon } from './categoryIcons';
import { saveCategoryIcons } from './categoryIconStore';
import { KAKEIBO_KEY, parseStoredKakeibo, type KakeiboSetting } from './kakeibo';
import { saveKakeibo } from './kakeiboStore';
import { NEEDS_WANTS_KEY, parseStoredNeedsWants, type NeedsWantsMark } from './needsWants';
import { saveNeedsWants } from './needsWantsStore';
import { NO_SPEND_KEY, parseStoredNoSpend, type NoSpendCategories } from './noSpend';
import { saveNoSpend } from './noSpendStore';
import { SAVING_TARGETS_KEY, parseStoredSavingTargets, type SavingTarget } from './savingTargets';
import { saveSavingTargets } from './savingTargetsStore';
import { SAVE_RULES_KEY, parseStoredSaveRules, type SaveRule } from './saveRules';
import { saveSaveRules } from './saveRulesStore';
import { RECEIPT_SPLITS_KEY, parseStoredReceiptSplits, type ReceiptLine, type ReceiptSplits } from './receiptSplits';
import { saveReceiptSplits } from './receiptSplitsStore';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/** Moves the old name's item to the new name, unless the new name already has one; other items stay. */
function moveByName<T>(items: readonly T[], nameOf: (item: T) => string, rename: (item: T) => T, from: string, to: string): T[] {
  const taken = items.some(item => nameOf(item) === to);
  return items.flatMap(item => nameOf(item) !== from ? [item] : taken ? [] : [rename(item)]);
}

export const renameIcon = (icons: readonly CategoryIcon[], from: string, to: string): CategoryIcon[] =>
  moveByName(icons, item => item.name, item => ({ ...item, name: to }), from, to);

export const renameNeedsWants = (marks: readonly NeedsWantsMark[], from: string, to: string): NeedsWantsMark[] =>
  moveByName(marks, item => item.name, item => ({ ...item, name: to }), from, to);

export const renameNoSpend = (categories: NoSpendCategories, from: string, to: string): NoSpendCategories =>
  moveByName(categories, item => item, () => to, from, to);

export function renameKakeibo(setting: KakeiboSetting | null, from: string, to: string): KakeiboSetting | null {
  if (!setting) return setting;
  return { ...setting, groups: moveByName(setting.groups, item => item.category, item => ({ ...item, category: to }), from, to) };
}

/** Targets are per currency, so a target already set for the new name in one currency keeps only that one. */
export function renameSavingTargets(targets: readonly SavingTarget[], from: string, to: string): SavingTarget[] {
  const taken = new Set(targets.filter(item => item.category === to).map(item => item.currency));
  return targets.flatMap(item => item.category !== from ? [item] : taken.has(item.currency) ? [] : [{ ...item, category: to }]);
}

/** A rule is its own goal's plan, so every rule on the old name moves; two rules may then share a category. */
export const renameSaveRules = (rules: readonly SaveRule[], from: string, to: string): SaveRule[] =>
  rules.map(rule => rule.match === 'category' && rule.value === from ? { ...rule, value: to } : rule);

export function renameReceiptSplits(splits: ReceiptSplits | null, from: string, to: string): ReceiptSplits | null {
  if (!splits) return splits;
  const next = new Map<string, ReceiptLine[]>();
  for (const [id, lines] of splits) next.set(id, lines.map(line => line.category === from ? { ...line, category: to } : { ...line }));
  return next;
}

type Step = { key: string; apply(storage: PersistenceStorage, locks: PersistenceLocks | undefined, renames: readonly CategoryRename[]): Promise<boolean> };

/** Reads one key, applies every rename in order and writes it back when it changed, claiming the text it read. */
function step<T>(key: string, parse: (raw: string | null) => T, rename: (value: T, from: string, to: string) => T,
  save: (storage: PersistenceStorage, locks: PersistenceLocks | undefined, next: T, expectedRaw: string | null) => Promise<{ raw: string | null }>,
  only?: (item: CategoryRename) => boolean): Step {
  return {
    key,
    async apply(storage, locks, renames) {
      const raw = storage.getItem(key);
      if (raw === null) return false;
      let value = parse(raw);
      for (const item of renames) if (!only || only(item)) value = rename(value, item.from, item.to.trim().normalize('NFC'));
      const saved = await save(storage, locks, value, raw);
      return saved.raw !== raw;
    },
  };
}

const STEPS: Step[] = [
  step(CATEGORY_ICONS_KEY, parseStoredCategoryIcons, renameIcon, saveCategoryIcons),
  step(KAKEIBO_KEY, parseStoredKakeibo, renameKakeibo, saveKakeibo),
  step(NEEDS_WANTS_KEY, parseStoredNeedsWants, renameNeedsWants, saveNeedsWants),
  step(NO_SPEND_KEY, parseStoredNoSpend, renameNoSpend, saveNoSpend),
  step(SAVING_TARGETS_KEY, parseStoredSavingTargets, renameSavingTargets, (storage, locks, next, raw) => saveSavingTargets(storage, locks, [...next], raw)),
  step(SAVE_RULES_KEY, parseStoredSaveRules, renameSaveRules, saveSaveRules),
  step(RECEIPT_SPLITS_KEY, parseStoredReceiptSplits, renameReceiptSplits, saveReceiptSplits, item => item.updateEntries),
];

/**
 * Moves every per-category setting to the new names. Each key is written on its own; a key that cannot be read or
 * written keeps the old name and is reported by its label, and the others still move. Returns the keys that changed
 * and the labels that failed.
 */
export async function renameCategoryExtras(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  renames: readonly CategoryRename[]): Promise<{ changed: string[]; failed: string[] }> {
  const changed: string[] = [], failed: string[] = [];
  for (const item of STEPS) {
    try { if (await item.apply(storage, locks, renames)) changed.push(item.key); }
    catch { failed.push(LABELS[item.key]); }
  }
  return { changed, failed };
}

const LABELS: Record<string, string> = {
  [CATEGORY_ICONS_KEY]: 'ikon', [KAKEIBO_KEY]: 'kelompok Kakeibo', [NEEDS_WANTS_KEY]: 'tanda kebutuhan/keinginan',
  [NO_SPEND_KEY]: 'hari tanpa jajan', [SAVING_TARGETS_KEY]: 'target hemat', [SAVE_RULES_KEY]: 'aturan nabung', [RECEIPT_SPLITS_KEY]: 'pecahan struk',
};
