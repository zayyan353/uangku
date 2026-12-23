import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-289: an empty field showed the browser's own "Please fill out this field.", which follows the
// device language (English or Turkish), not Uangku's Indonesian. These forms show their own message.
describe('forms that write their own messages', () => {
  for (const file of ['TransactionModal.tsx', 'WalletEditor.tsx']) {
    it(`${file} turns off the browser's message`, () => {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      const forms = source.match(/<form\b[^>]*>/g) ?? [];
      expect(forms.length).toBeGreaterThan(0);
      for (const form of forms) expect(form).toContain('noValidate');
    });
  }
});
