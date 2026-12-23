import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-290: Uangku is used on phones as much as on computers, so the entry form's messages don't say "klik".
describe('words for touch screens', () => {
  it('the entry form names no mouse click', () => {
    const source = readFileSync(new URL('TransactionModal.tsx', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\bklik\b/i);
  });
  it('the template name panel is scrolled into view when it opens', () => {
    const source = readFileSync(new URL('TransactionModal.tsx', import.meta.url), 'utf8');
    expect(source).toContain('templatePanel.current?.scrollIntoView?.({ block: \'nearest\' })');
    expect(source).toContain('<div ref={templatePanel} className="template-save-panel"');
  });
});
