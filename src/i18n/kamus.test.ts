import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript helper shared with `npm run teks-layar`
import { collectScreenText } from '../../scripts/teks-layar.mjs';
import en from './en.json';
import tr from './tr.json';

/** MW-326a (idea 49): the English and Turkish dictionaries, keyed by the Indonesian screen text in the code. */
const screen = collectScreenText() as Map<string, Set<string>>;
/**
 * MW-326c: files whose strings match bank statements or other software, never shown as Indonesian prose. Their words
 * stay as the bank or the file format writes them.
 */
const MATCHED_DATA = /^lib\/(bankDescription|cashflowReport|categorization|categoryBankMappings|categoryKeywordDefinitions|genericImport|importer|jagoStatement|storage)\.ts$|^components\/GenericImportMapper\.tsx$/;
/** Names, units and code that read the same in every language. */
const SAME_IN_EVERY_LANGUAGE = new Set([
  'ActualBalanceUnavailableError', 'Byte', 'English', 'IndexedDB', 'Rp', 'Storage unavailable', 'Türkçe',
  'PRODID:-//Uangku//Jatuh tempo//ID', 'X-WR-CALNAME:Jatuh tempo Uangku',
  'script, style, textarea, code, pre, [translate="no"], [contenteditable="true"]',
  // A SankeyMATIC text, shown in a text box the translator leaves alone, so it reads the same as the copied file.
  '// Belum ada pemasukan atau pengeluaran positif.', '// Dilewati karena nominalnya nol atau negatif: {0}', '// Uangku · {0} · {1}',
]);
const slots = (text: string) => [...text.matchAll(/\{(\d+)\}/g)].map(match => match[1]).sort().join(',');

describe('screen text dictionaries', () => {
  it('translate the same texts in both languages', () => {
    expect(Object.keys(tr).sort()).toEqual(Object.keys(en).sort());
  });

  it('only hold texts that are still on screen', () => {
    // A key whose source text changed or went away would never be used; it has to follow the new wording.
    expect(Object.keys(en).filter(text => !screen.has(text))).toEqual([]);
  });

  it('keep every changing part and leave no translation empty', () => {
    for (const dictionary of [en, tr] as Record<string, string>[]) {
      for (const [source, target] of Object.entries(dictionary)) {
        expect(target.trim(), source).not.toBe('');
        expect(target, source).toBe(target.trim());
        expect(slots(target), source).toBe(slots(source));
      }
    }
  });

  it('translate every screen text', () => {
    // A new or changed text needs its English and Turkish line, or the screen shows Indonesian in the middle.
    const missing = [...screen].filter(([text, files]) => !(text in en) && !SAME_IN_EVERY_LANGUAGE.has(text) && ![...files].every(file => MATCHED_DATA.test(file)));
    expect(missing.map(([text, files]) => `${[...files].join(', ')}: ${text}`)).toEqual([]);
  });

  it('quote a button or label with the same words the screen shows', () => {
    // The Panduan and hints name buttons in “…”; a reader looks for exactly those words.
    const differ: string[] = [];
    for (const dictionary of [en, tr] as Record<string, string>[]) {
      for (const [source, target] of Object.entries(dictionary)) {
        for (const [, quoted] of source.matchAll(/“([^”]+)”/g)) {
          const shown = dictionary[quoted];
          if (shown && !target.includes(`“${shown}”`)) differ.push(`${source} → ${shown}`);
        }
      }
    }
    expect(differ).toEqual([]);
  });

  it('collects sentences, templates and props, but not code', () => {
    expect(screen.has('{0} catatan perlu dirapikan')).toBe(true);
    expect(screen.has('Menu akun')).toBe(true);
    expect([...screen.keys()].filter(text => /^nav-item\b|^button\b|^modal-/.test(text))).toEqual([]);
  });
});
