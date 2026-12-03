import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

// MW-152b kelompok 1: nama-nama ini hanya dipakai di berkasnya sendiri.
// Tidak diekspor lagi supaya knip tidak melaporkannya dan API modul tetap sempit.
// MW-174: REFERENCE_RATES_LIMIT diekspor lagi karena pembaca cadangan lengkap memakainya.
const internalOnly: Record<string, string[]> = {
  '../hooks/useCategorySettings.tsx': ['unreadableBudgets'],
  '../hooks/useLedgerStorage.ts': ['PERSISTENCE_LABELS'],
  '../hooks/useTransactionTemplates.ts': ['unreadableTemplates'],
  './aiSummaryText.ts': ['OTHER_PERSON'],
  './backupReminder.ts': ['BACKUP_REMINDER_DAYS'],
  './persistence.ts': ['PERSISTENCE_BYTES'],
  './sourceCommands.ts': ['chronologicalSourceRows'],
  './sourceModel.ts': ['SOURCE_TABLE_LIMIT', 'SOURCE_STATEMENT_LIMIT', 'SOURCE_STATEMENT_ROWS', 'sourceError', 'validateSourceMetadata'],
  './transactionTemplates.ts': ['validateTemplate'],
  './walletFreshness.ts': ['statementReach'],
};

describe('export yang hanya dipakai di dalam berkasnya', () => {
  for (const [file, names] of Object.entries(internalOnly)) {
    const source = read(file);
    it.each(names)(`${file}: %s tetap ada tetapi tidak diekspor`, name => {
      expect(source).toMatch(new RegExp(`^(?:const|function) ${name}\\b`, 'm'));
      expect(source).not.toMatch(new RegExp(`^export (?:const|function) ${name}\\b`, 'm'));
    });
  }
});

// MW-152b kelompok sisa: tipe yang hanya dipakai di berkasnya tidak diekspor lagi.
const internalTypes: Record<string, string[]> = {
  './balanceForecast.ts': ['DailySpending'],
  './cashflowReport.ts': ['CashflowBreakdown'],
  './categorySettings.ts': ['KeywordPackVersion'],
  './importCommit.ts': ['ImportDecision', 'ManualOverlap'],
  './monthlyTrend.ts': ['MonthlyTrendMonth'],
  './recurringDetection.ts': ['RecurringCadence'],
  './recurringOverview.ts': ['RecurringMonthStatus'],
  './sourceCommands.ts': ['SourcedImportDecision', 'SourceReviewStatus', 'SourceReview'],
  './sourceModel.ts': ['SourceDisposition', 'SourceBaseline', 'SourceBaselineDecision', 'SourceCompletion', 'SourceCreationOrigin',
    'TransferUnpairing', 'TransferTombstone', 'WalletArchive', 'VisibleCurrency'],
  './transferPostings.ts': ['PostingMetadata', 'PostingDateBasis'],
};

describe('tipe yang hanya dipakai di dalam berkasnya', () => {
  for (const [file, names] of Object.entries(internalTypes)) {
    const source = read(file);
    it.each(names)(`${file}: %s tetap ada tetapi tidak diekspor`, name => {
      expect(source).toMatch(new RegExp(`^(?:interface|type) ${name}\\b`, 'm'));
      expect(source).not.toMatch(new RegExp(`^export (?:interface|type) ${name}\\b`, 'm'));
    });
  }
});

// Tanpa pemakai sama sekali (termasuk tes, scripts, dan tools/uangku-mcp): dihapus.
const removed: Record<string, string[]> = {
  './reconciliation.ts': ['statementFacts'],
  './transferPostings.ts': ['entryPostingDates', 'entryMatchesPostingMonth', 'entrySortPostingDate', 'entryHasFuturePosting',
    'entryHasUndatedPosting', 'transferPostingStatus', 'TransferPostingStatus', 'WalletScope'],
  './finance.ts': ['AppState', 'FinanceState'],
};

describe('kode tanpa pemakai sudah dihapus', () => {
  for (const [file, names] of Object.entries(removed)) {
    const source = read(file);
    it.each(names)(`${file}: %s tidak ada lagi`, name => {
      expect(source).not.toMatch(new RegExp(`\\b${name}\\b`));
    });
  }
});

// Re-export yang tidak dipakai lewat modul perantara. Asalnya tetap mengekspor nama itu.
const reexports: Array<[string, string, string[]]> = [
  ['./bankAutoMappings.ts', './categoryBankMappings.ts', ['BANK_AUTOMATIC_RULE_UPDATES', 'BANK_PREPAID_CREDIT_RULE', 'CURRENT_BANK_CATEGORY_RULES']],
  ['./categorization.ts', './categoryKeywordDefinitions.ts', ['BUNDLED_GOOGLE_YOUTUBE_RULE', 'BUNDLED_GRATIS_RULE', 'BUNDLED_TRENDYOL_SERVICE_RULES']],
  ['./finance.ts', './currencyCatalog.ts', ['CURRENCY_CATALOG', 'LEGACY_CURRENCY_CODES', 'currencyDigits', 'currencyScale', 'isCurrencyCode',
    'convertMinorCurrency', 'deriveCurrencyRate', 'isCurrencyConversionConsistent']],
  ['./persistence.ts', './metadataClaims.ts', ['BASE_CLAIM_MS']],
];

describe('re-export ganda yang tidak dipakai', () => {
  for (const [file, origin, names] of reexports) {
    const exportLines = read(file).split(/\r?\n/).filter(line => line.startsWith('export {'));
    const originSource = read(origin);
    it.each(names)(`${file}: %s tidak diekspor ulang, tetap diekspor ${origin}`, name => {
      expect(exportLines.some(line => new RegExp(`\\b${name}\\b`).test(line))).toBe(false);
      expect(originSource).toMatch(new RegExp(`^export (?:const|function) ${name}\\b`, 'm'));
    });
  }
});

// MW-152c: satu nilai, satu nama export. knip melaporkan export ganda sebagai temuan, dan knip kini pemblokir CI.
describe('tidak ada export ganda untuk nilai yang sama', () => {
  it('Modal hanya diekspor sebagai default', () => {
    const source = read('../components/Modal.tsx');
    expect(source).toMatch(/^function Modal\(/m);
    expect(source).not.toMatch(/^export function Modal\b/m);
    expect(source).toMatch(/^export default Modal;$/m);
  });

  it('saldo dompet hanya diekspor sebagai walletBalanceAt, tanpa alias actualWalletBalance', () => {
    const source = read('./finance.ts');
    expect(source).toMatch(/^export function walletBalanceAt\b/m);
    expect(source).not.toMatch(/\bactualWalletBalance\b/);
  });
});
