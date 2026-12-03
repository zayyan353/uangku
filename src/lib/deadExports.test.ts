import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-152b kelompok 1: nama-nama ini hanya dipakai di berkasnya sendiri.
// Tidak diekspor lagi supaya knip tidak melaporkannya dan API modul tetap sempit.
const internalOnly: Record<string, string[]> = {
  '../hooks/useCategorySettings.tsx': ['unreadableBudgets'],
  '../hooks/useLedgerStorage.ts': ['PERSISTENCE_LABELS'],
  '../hooks/useTransactionTemplates.ts': ['unreadableTemplates'],
  './aiSummaryText.ts': ['OTHER_PERSON'],
  './backupReminder.ts': ['BACKUP_REMINDER_DAYS'],
  './persistence.ts': ['PERSISTENCE_BYTES'],
  './referenceRates.ts': ['REFERENCE_RATES_LIMIT'],
  './sourceCommands.ts': ['chronologicalSourceRows'],
  './sourceModel.ts': ['SOURCE_TABLE_LIMIT', 'SOURCE_STATEMENT_LIMIT', 'SOURCE_STATEMENT_ROWS', 'sourceError', 'validateSourceMetadata'],
  './transactionTemplates.ts': ['validateTemplate'],
  './walletFreshness.ts': ['statementReach'],
};

describe('export yang hanya dipakai di dalam berkasnya', () => {
  for (const [file, names] of Object.entries(internalOnly)) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    it.each(names)(`${file}: %s tetap ada tetapi tidak diekspor`, name => {
      expect(source).toMatch(new RegExp(`^(?:const|function) ${name}\\b`, 'm'));
      expect(source).not.toMatch(new RegExp(`^export (?:const|function) ${name}\\b`, 'm'));
    });
  }
});
