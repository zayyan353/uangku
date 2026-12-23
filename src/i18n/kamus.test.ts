import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript helper shared with `npm run teks-layar`
import { collectScreenText } from '../../scripts/teks-layar.mjs';
import en from './en.json';
import tr from './tr.json';

/** MW-326a (idea 49): the English and Turkish dictionaries, keyed by the Indonesian screen text in the code. */
const screen = collectScreenText() as Map<string, Set<string>>;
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

  it('collects sentences, templates and props, but not code', () => {
    expect(screen.has('{0} catatan perlu dirapikan')).toBe(true);
    expect(screen.has('Menu akun')).toBe(true);
    expect([...screen.keys()].filter(text => /^nav-item\b|^button\b|^modal-/.test(text))).toEqual([]);
  });
});
