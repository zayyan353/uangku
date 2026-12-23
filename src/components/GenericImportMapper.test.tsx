import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GenericImportMapper from './GenericImportMapper';
import type { Wallet } from '../lib/finance';

vi.mock('./PrivacyAmounts', async original => ({ ...await original<typeof import('./PrivacyAmounts')>(), usePrivacyAmounts: () => ({ hidden: false }) }));

const wallet: Wallet = { id: 'w', name: 'Dompet sintetis', kind: 'ewallet', currency: 'IDR', openingBalance: 0 };

describe('MW-342b: pasting a table into the general import', () => {
  it('offers a paste box beside the file picker, with its button off until text is typed', () => {
    const html = renderToStaticMarkup(<GenericImportMapper wallet={wallet} entries={[]} onPreview={() => undefined} onSavePlain={async () => true} />);
    expect(html).toContain('data-testid="paste-import"');
    expect(html).toContain('Atau tempel tabel sebagai teks');
    expect(html).toContain('aria-label="Tabel yang ditempel"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*?Baca teks yang ditempel<\/button>/);
    expect(html).toContain('begitu juga tabel yang ditempel');
  });

  it('locks the paste box while the import is busy elsewhere', () => {
    const html = renderToStaticMarkup(<GenericImportMapper wallet={wallet} entries={[]} disabled onPreview={() => undefined} />);
    expect(html).toMatch(/<textarea[^>]*disabled=""[^>]*aria-label="Tabel yang ditempel"|<textarea[^>]*aria-label="Tabel yang ditempel"[^>]*disabled=""/);
  });
});
