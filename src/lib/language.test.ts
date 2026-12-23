import { describe, expect, it } from 'vitest';
import { compileDictionary, dateLocale, sanitizeLanguage, translateText } from './language';

const dictionary = compileDictionary({
  Dompet: 'Wallets',
  'Makan & minum': 'Food & drinks',
  '{0} catatan perlu dirapikan': '{0} records need tidying',
  'Kode {0} dari {1}': '{1} kodun {0}.',
  'Anggaran {0}': 'Budget for {0}',
  'Anggaran {0} bulan ini': '{0} budget this month',
  '{0} sampai {1}': '{0} to {1}',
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

  it('keeps a short pattern from swallowing a whole sentence', () => {
    expect(translateText('1 Mei sampai 3 Mei', dictionary)).toBe('1 Mei to 3 Mei');
    expect(translateText('Mutasi baru tersimpan di dompet ini sampai 3 Mei', dictionary)).toBe('Mutasi baru tersimpan di dompet ini sampai 3 Mei');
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

describe('dateLocale', () => {
  it('follows the screen language for month and weekday names', () => {
    expect(dateLocale('id')).toBe('id-ID');
    expect(dateLocale('en')).toBe('en-US');
    expect(dateLocale('tr')).toBe('tr-TR');
    expect(new Intl.DateTimeFormat(dateLocale('en'), { month: 'long', timeZone: 'UTC' }).format(new Date('2026-05-01T12:00:00Z'))).toBe('May');
  });

  it('falls back to Indonesian when no language is saved', () => {
    expect(dateLocale()).toBe('id-ID');
  });
});
