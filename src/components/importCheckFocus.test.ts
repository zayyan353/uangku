import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const modal = readFileSync(new URL('./TransactionModal.tsx', import.meta.url), 'utf8');
const source = readFileSync(new URL('./SourceDetails.tsx', import.meta.url), 'utf8');

describe('MW-296: checking an imported row', () => {
  it('opens on the chosen type, since the other fields follow the bank', () => {
    expect(modal).toContain('focusActive={importedPending}');
    expect(modal).toContain("data-autofocus={focusActive && type === t ? '' : undefined}");
  });

  it('writes a bank debit with the same minus sign as the rest of the app', () => {
    expect(source).toContain("formatMinorMoney(fact.signedAmount, fact.currency, 'unicode')");
    expect(source).not.toContain('<PrivateAmount value={fact.signedAmount}');
  });
});
