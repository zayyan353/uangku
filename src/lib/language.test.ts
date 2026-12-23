import { describe, expect, it } from 'vitest';
import { compileDictionary, sanitizeLanguage, translateText } from './language';

const dictionary = compileDictionary({
  Dompet: 'Wallets',
  'Makan & minum': 'Food & drinks',
  '{0} catatan perlu dirapikan': '{0} records need tidying',
  'Kode {0} dari {1}': '{1} kodun {0}.',
  'Anggaran {0}': 'Budget for {0}',
  'Anggaran {0} bulan ini': '{0} budget this month',
});

describe('translateText', () => {
  it('keeps the spaces around a text, as React writes them next to an icon', () => {
    expect(translateText(' Dompet', dictionary)).toBe(' Wallets');
    expect(translateText('Dompet\n ', dictionary)).toBe('Wallets\n ');
  });

  it('fills the changing parts, in the order the language needs', () => {
    expect(translateText('3 catatan perlu dirapikan', dictionary)).toBe('3 records need tidying');
    expect(translateText('Kode 2 dari 12', dictionary)).toBe('12 kodun 2.');
  });

  it('translates a changing part only when it is a known text of its own', () => {
    expect(translateText('Anggaran Makan & minum', dictionary)).toBe('Budget for Food & drinks');
    expect(translateText('Anggaran Kopi Senja', dictionary)).toBe('Budget for Kopi Senja');
  });

  it('prefers the pattern with more fixed words', () => {
    expect(translateText('Anggaran Makan & minum bulan ini', dictionary)).toBe('Food & drinks budget this month');
  });

  it('leaves unknown text, numbers and blank text as they are', () => {
    expect(translateText('Teks baru', dictionary)).toBe('Teks baru');
    expect(translateText('Rp 12.000', dictionary)).toBe('Rp 12.000');
    expect(translateText('  ', dictionary)).toBe('  ');
  });

  it('reads only the known languages', () => {
    expect(sanitizeLanguage('tr')).toBe('tr');
    expect(sanitizeLanguage('fr')).toBe('id');
  });
});
