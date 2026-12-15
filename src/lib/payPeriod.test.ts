import { describe, expect, it } from 'vitest';
import { daysUntil, parseStoredPayPeriod, payPeriodInput, payPeriodOf, payPeriodRange, serializePayPeriod, validatePayPeriod } from './payPeriod';

describe('MW-189a pay period codec', () => {
  it('round-trips the setting and removes the key for none', () => {
    expect(serializePayPeriod({ startDay: 25 })).toBe('{"startDay":25}');
    expect(parseStoredPayPeriod('{"startDay":25}')).toEqual({ startDay: 25 });
    expect(serializePayPeriod(null)).toBeNull();
    expect(parseStoredPayPeriod(null)).toBeNull();
  });

  it('refuses damaged or unknown values', () => {
    for (const bad of [[], {}, { startDay: 1 }, { startDay: 32 }, { startDay: 2.5 }, { startDay: 25, extra: 1 }, null]) {
      expect(() => validatePayPeriod(bad)).toThrow(/^Periode gajian: /);
    }
    expect(() => parseStoredPayPeriod('{')).toThrow('Periode gajian tersimpan tidak dapat dibaca.');
  });
});

describe('MW-189a pay period dates', () => {
  it('names a period after the month payday falls in', () => {
    expect(payPeriodRange('2026-12', 25)).toEqual({ month: '2026-12', start: '2026-12-25', end: '2027-01-24', next: '2027-01-25' });
    expect(payPeriodRange('2026-12', 1)).toEqual({ month: '2026-12', start: '2026-12-01', end: '2026-12-31', next: '2027-01-01' });
  });

  it('uses the last day of a shorter month', () => {
    expect(payPeriodRange('2027-01', 31)).toEqual({ month: '2027-01', start: '2027-01-31', end: '2027-02-27', next: '2027-02-28' });
    expect(payPeriodRange('2027-02', 31)).toEqual({ month: '2027-02', start: '2027-02-28', end: '2027-03-30', next: '2027-03-31' });
  });

  it('finds the period a day falls in and counts the days to the next payday', () => {
    expect(payPeriodOf('2026-12-10', 25).month).toBe('2026-11');
    expect(payPeriodOf('2026-12-25', 25).month).toBe('2026-12');
    expect(payPeriodOf('2027-01-05', 25).month).toBe('2026-12');
    expect(daysUntil('2026-12-15', '2026-12-25')).toBe(10);
  });

  it('reads the form: empty or 1 means the calendar month', () => {
    expect(payPeriodInput(' 25 ')).toEqual({ startDay: 25 });
    expect(payPeriodInput('')).toBeNull();
    expect(payPeriodInput('1')).toBeNull();
    expect(() => payPeriodInput('32')).toThrow('Isi tanggal gajian dengan angka 1 sampai 31.');
    expect(() => payPeriodInput('dua')).toThrow('Isi tanggal gajian');
  });
});
