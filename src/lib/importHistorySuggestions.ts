import { indexBankWording } from './bankWording';
import { createHistorySuggester } from './categoryLearning';
import { isUncategorized, type CategorySettings } from './categorySettings';
import { createCategorySuggester } from './categorySuggestions';
import type { ImportRow } from './importer';
import type { SourceDocument } from './sourceModel';
import { archivedReadOnlyEntryIds } from './walletLifecycle';

export interface ImportHistorySuggestion { category: string; reason: string; merchant: string }

/**
 * MW-177a: categories learned from saved history, for rows of an import preview.
 * Read-only: no row, entry or setting changes; the caller decides how to show it.
 * Evidence is the same as "Isi kategori otomatis" (MW-147b): saved income and
 * expense entries outside cash and archived wallets. Rows of the file itself are
 * not evidence, so one statement cannot confirm its own guess.
 * A row qualifies when it is new, its type is not a transfer or a movement between
 * own accounts, no keyword or bank rule matches it, and its category is still
 * empty or only the general fallback category given while reading the file.
 */
export function importHistorySuggestions(data: SourceDocument, rows: readonly ImportRow[], settings: CategorySettings): Map<string, ImportHistorySuggestion> {
  const result = new Map<string, ImportHistorySuggestion>();
  const suggestRule = createCategorySuggester(settings);
  const candidates = rows.filter(row => {
    if (row.duplicate || row.classification === 'transfer' || row.classification === 'movement') return false;
    if (!isUncategorized(row.category) && row.category !== row.fallbackCategory) return false;
    return suggestRule(row.originalDescription ?? row.description, row.classification, row.amount, row.fingerprintVersion).kind === 'none';
  });
  if (!candidates.length) return result;
  const wording = indexBankWording(data);
  const cash = new Set(data.state.wallets.filter(wallet => wallet.kind === 'cash').map(wallet => wallet.id));
  const archived = archivedReadOnlyEntryIds(data);
  const evidence = data.state.entries.filter(entry => !(cash.has(entry.walletId) || !!entry.toWalletId && cash.has(entry.toWalletId) || archived.has(entry.id)));
  const history = createHistorySuggester(evidence, entry => wording.get(entry.id)?.description ?? entry.note, settings.names);
  for (const row of candidates) {
    const learned = history(row.originalDescription ?? row.description, row.date);
    if (learned && learned.category !== row.category) result.set(row.id, { category: learned.category, reason: learned.reason, merchant: learned.merchant });
  }
  return result;
}
