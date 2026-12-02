import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CategoryManager from './CategoryManager';
import { defaultCategorySettings } from '../lib/categorySettings';

// The provider reads browser storage; the manager only needs the flag.
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: false }) }));

function render(unreadableRaw?: string) {
  return renderToStaticMarkup(<CategoryManager settings={{ ...defaultCategorySettings(), rules: [] }} unreadableRaw={unreadableRaw}
    onSave={async () => true} onClose={() => undefined} />);
}
function saveButton(html: string) {
  const end = html.lastIndexOf('Simpan pengaturan</button>');
  return end < 0 ? '' : html.slice(html.lastIndexOf('<button', end), end);
}

describe('MW-102a CategoryManager with unreadable stored settings', () => {
  it('keeps Simpan pengaturan off and offers the raw download first', () => {
    const html = render('{bad');
    expect(html).toContain('Unduh pengaturan lama (mentah)');
    expect(saveButton(html)).toContain('disabled=""');
    expect(saveButton(html)).toContain('aria-describedby="category-unreadable-help"');
    // The broken text itself is offered as a file, never rendered into the page.
    expect(html).not.toContain('{bad');
  });
  it('is unchanged for readable settings', () => {
    const html = render();
    expect(html).not.toContain('Unduh pengaturan lama (mentah)');
    expect(saveButton(html)).not.toBe('');
    expect(saveButton(html)).not.toContain('disabled');
  });
});
