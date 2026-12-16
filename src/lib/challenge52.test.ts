import { describe, expect, it } from 'vitest';
import { challengeStatus, mondayOf, parseStoredChallenge52, serializeChallenge52, startChallenge52, tickChallenge52, untickChallenge52 } from './challenge52';

// Sample data only.
const challenge = { currency: 'IDR' as const, unit: 1_000_000, start: '2026-11-30', done: 0 };

describe('MW-207a: the 52-week challenge', () => {
  it('round-trips the challenge and removes the key for none', () => {
    expect(parseStoredChallenge52(serializeChallenge52(challenge))).toEqual(challenge);
    expect(serializeChallenge52(null)).toBeNull();
    expect(parseStoredChallenge52(null)).toBeNull();
    expect(() => parseStoredChallenge52('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredChallenge52(JSON.stringify({ ...challenge, start: '2026-12-01' }))).toThrow('hari Senin');
    expect(() => parseStoredChallenge52(JSON.stringify({ ...challenge, done: 53 }))).toThrow('jumlah minggu');
    expect(() => parseStoredChallenge52(JSON.stringify({ ...challenge, extra: 1 }))).toThrow('isi tidak dikenal');
  });

  it('starts on the Monday of the chosen week', () => {
    expect(mondayOf('2026-12-16')).toBe('2026-12-14');
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(startChallenge52('10.000', 'IDR', '2026-12-16')).toEqual({ currency: 'IDR', unit: 1_000_000, start: '2026-12-14', done: 0 });
    expect(() => startChallenge52('nol', 'IDR', '2026-12-16')).toThrow('Isi nominal satu bagian dalam IDR');
  });

  it('carries missed weeks into the next tick', () => {
    // 16 December is in week 3 (30 Nov, 7 Dec, 14 Dec): weeks 1 to 3 are due, 6 parts.
    const status = challengeStatus(challenge, '2026-12-16');
    expect(status).toMatchObject({ current: 3, saved: 0, total: 1_378_000_000, due: 6_000_000, missed: 2, finished: false });
    expect(status.weeks.slice(0, 4).map(week => week.state)).toEqual(['missed', 'missed', 'current', 'later']);
    const ticked = tickChallenge52(challenge, '2026-12-16');
    expect(ticked.done).toBe(3);
    expect(challengeStatus(ticked, '2026-12-16')).toMatchObject({ saved: 6_000_000, due: 0, missed: 0 });
    expect(() => tickChallenge52(ticked, '2026-12-16')).toThrow('Minggu ini sudah dicentang.');
    expect(untickChallenge52(ticked).done).toBe(2);
    expect(() => untickChallenge52(challenge)).toThrow('Belum ada minggu');
  });

  it('waits before the start and finishes after the last week', () => {
    expect(challengeStatus(challenge, '2026-11-29')).toMatchObject({ current: 0, due: 0 });
    expect(() => tickChallenge52(challenge, '2026-11-29')).toThrow('belum mulai');
    const late = challengeStatus({ ...challenge, done: 51 }, '2028-01-01');
    expect(late).toMatchObject({ current: 52, due: 52_000_000 });
    expect(challengeStatus({ ...challenge, done: 52 }, '2028-01-01')).toMatchObject({ finished: true, saved: 1_378_000_000, due: 0 });
  });
});
