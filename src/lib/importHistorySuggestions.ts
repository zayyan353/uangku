import { indexBankWording } from './bankWording';
import { createHistorySuggester, SAMPLE_SIZE } from './categoryLearning';
import { isUncategorized, type CategorySettings } from './categorySettings';
import { createCategorySuggester } from './categorySuggestions';
import type { ImportRow } from './importer';
import type { SourceDocument } from './sourceModel';
import { archivedReadOnlyEntryIds } from './walletLifecycle';

/** `strong`: every one of the last five saved entries for this merchant agrees (MW-177d). */
export interface ImportHistorySuggestion { category: string; reason: string; merchant: string; strong: boolean }

/**
 * MW-177a: categories learned from saved history, for rows of an import preview.
 * Read-only: no row, entry or setting changes; the caller decides how to show it.
 * Evidence is the same as "Isi kategori otomatis" (MW-147b): saved income and
 * expense entries outside cash and archived wallets. Rows of the file itself are
 * not evidence, so one statement cannot confirm its own guess.
 * A row qualifies when it is new, its type is not a transfer or a movement between
 * own accounts, and either a keyword rule filled its category (MW-347a) or no keyword
 * or bank rule matches it and its category is still
 * empty or only the general fallback category given while reading the file.
 * MW-177d (owner's decision, 15 Dec 2026): a `strong` suggestion, five of the last
 * five agreeing, is filled in by the preview when the file is read; the owner can
 * still change it before saving. Weaker ones stay suggestions.
 */
export function importHistorySuggestions(data: SourceDocument, rows: readonly ImportRow[], settings: CategorySettings): Map<string, ImportHistorySuggestion> {
  const result = new Map<string, ImportHistorySuggestion>();
  const suggestRule = createCategorySuggester(settings);
  // MW-347a (idea 118): a row whose category a keyword rule filled is a candidate too. When the owner kept
  // correcting that guess at this place, the saved entries disagree with the rule and the history wins.
  const ruleFilled = new Map<string, string>();
  const candidates = rows.filter(row => {
    if (row.duplicate || row.classification === 'transfer' || row.classification === 'movement') return false;
    const match = suggestRule(row.originalDescription ?? row.description, row.classification, row.amount, row.fingerprintVersion);
    if (match.kind === 'auto' && match.suggestions[0]?.category === row.category && !match.suggestions[0].ruleId.startsWith('bank-') && !isUncategorized(row.category)) {
      ruleFilled.set(row.id, row.category);
      return true;
    }
    if (!isUncategorized(row.category) && row.category !== row.fallbackCategory) return false;
    return match.kind === 'none';
  });
  if (!candidates.length) return result;
  const wording = indexBankWording(data);
  const cash = new Set(data.state.wallets.filter(wallet => wallet.kind === 'cash').map(wallet => wallet.id));
  const archived = archivedReadOnlyEntryIds(data);
  const evidence = data.state.entries.filter(entry => !(cash.has(entry.walletId) || !!entry.toWalletId && cash.has(entry.toWalletId) || archived.has(entry.id)));
  const history = createHistorySuggester(evidence, entry => wording.get(entry.id)?.description ?? entry.note, settings.names);
  for (const row of candidates) {
    const learned = history(row.originalDescription ?? row.description, row.date);
    if (!learned || learned.category === row.category) continue;
    const rule = ruleFilled.get(row.id);
    result.set(row.id, { category: learned.category, merchant: learned.merchant, strong: learned.matches >= SAMPLE_SIZE,
      reason: rule ? `${learned.reason} Aturan kata kunci menebak ${rule}, tetapi riwayatnya dipakai karena lebih baru.` : learned.reason });
  }
  return result;
}
