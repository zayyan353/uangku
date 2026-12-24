import { describe, expect, it } from 'vitest';
import { dayOfWeek, firstWeekday, parseStoredWeekStart, serializeWeekStart, validateWeekStart, weekdayNames } from './weekStart';

describe('MW-344a: the day a week starts on', () => {
  it('counts days from the chosen first weekday', () => {
    // Wednesday 16 December 2026.
    expect(dayOfWeek('2026-12-16')).toBe(2);
    expect(dayOfWeek('2026-12-16', 'sabtu')).toBe(4);
    expect(dayOfWeek('2026-12-16', 'minggu')).toBe(3);
    expect(dayOfWeek('2026-12-12', 'sabtu')).toBe(0);
    expect(dayOfWeek('2026-12-18', 'sabtu')).toBe(6);
    expect(dayOfWeek('2026-12-13', 'minggu')).toBe(0);
    expect(weekdayNames('sabtu')).toEqual(['Sabtu', 'Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']);
    expect(weekdayNames()[0]).toBe('Senin');
  });

  it('stores only a choice other than Senin and never overwrites a value it cannot read', () => {
    expect(serializeWeekStart({ first: 'senin' })).toBeNull();
    expect(serializeWeekStart(null)).toBeNull();
    expect(serializeWeekStart({ first: 'sabtu' })).toBe('{"first":"sabtu"}');
    expect(parseStoredWeekStart('{"first":"minggu"}')).toEqual({ first: 'minggu' });
    expect(firstWeekday(parseStoredWeekStart(null))).toBe('senin');
    expect(() => parseStoredWeekStart('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredWeekStart('x'.repeat(300))).toThrow('melewati batas');
    expect(() => validateWeekStart({ first: 'jumat' })).toThrow('pilihan tidak dikenal');
    expect(() => validateWeekStart({ first: 'sabtu', extra: 1 })).toThrow('isi tidak dikenal');
    expect(() => validateWeekStart([])).toThrow('format tidak valid');
  });
});
