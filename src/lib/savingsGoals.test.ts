import { describe, expect, it } from 'vitest';
import {
  addToGoal, applySavingsGoalInput, goalPlan, markedTotals, parseStoredSavingsGoals, planSchedule, removeSavingsGoal, repeatGoalNextYear,
  savingsGoalInput, serializeSavingsGoals, validateSavingsGoals, type SavingsGoal,
} from './savingsGoals';

// Sample data only: Rp12.000.000 needed on 1 Jun 2027, planned from Jul 2026 (12 months, Rp1.000.000 a month).
const ticket: SavingsGoal = { id: 'g1', name: 'Tiket contoh', currency: 'IDR', target: 1_200_000_000, saved: 500_000_000, startMonth: '2026-07', dueOn: '2027-06-01' };

describe('MW-182a savings goal storage', () => {
  it('round-trips in one canonical text and removes the key when empty', () => {
    const raw = serializeSavingsGoals([{ dueOn: ticket.dueOn, saved: ticket.saved, id: 'g1', target: ticket.target, startMonth: '2026-07', name: 'Tiket contoh', currency: 'IDR' }]);
    expect(raw).toBe(JSON.stringify([ticket]));
    expect(parseStoredSavingsGoals(raw)).toEqual([ticket]);
    expect(serializeSavingsGoals([])).toBeNull();
    expect(parseStoredSavingsGoals(null)).toEqual([]);
  });

  it('refuses unknown fields, a saved amount past the target, bad dates and duplicate ids', () => {
    for (const bad of [
      [{ ...ticket, extra: 1 }], [{ ...ticket, saved: ticket.target + 1 }], [{ ...ticket, dueOn: '2027-02-30' }],
      [{ ...ticket, startMonth: '2027-07' }], [ticket, ticket], [{ ...ticket, target: 0 }], [{ ...ticket, name: ' x' }], {},
    ]) expect(() => validateSavingsGoals(bad), JSON.stringify(bad)).toThrow(/^Target tabungan:/);
    expect(() => parseStoredSavingsGoals('[')).toThrow('Target tabungan tersimpan tidak dapat dibaca.');
  });
});

describe('MW-182a goal plan', () => {
  it('is on schedule when the months already over are covered', () => {
    expect(goalPlan(ticket, '2026-12-15')).toEqual({ state: 'onTrack', remaining: 700_000_000, perMonth: 100_000_000, monthsLeft: 7, expected: 600_000_000, thisMonth: 100_000_000 });
  });

  it('is behind with less, and catches up over the months to go', () => {
    const plan = goalPlan({ ...ticket, saved: 400_000_000 }, '2026-12-15');
    expect(plan.state).toBe('behind');
    expect(plan.perMonth).toBe(114_285_715);
    expect(plan.thisMonth).toBe(114_285_715);
  });

  it('spreads the rest over the months after this one once this month is covered, and is ahead a month early', () => {
    expect(goalPlan({ ...ticket, saved: 600_000_000 }, '2026-12-15')).toMatchObject({ state: 'onTrack', monthsLeft: 6, perMonth: 100_000_000, thisMonth: 0 });
    expect(goalPlan({ ...ticket, saved: 700_000_000 }, '2026-12-15')).toMatchObject({ state: 'ahead', monthsLeft: 6, thisMonth: 0 });
  });

  it('leaves only what is open this month, never more than the monthly pace', () => {
    expect(goalPlan({ ...ticket, saved: 550_000_000 }, '2026-12-15')).toMatchObject({ state: 'onTrack', thisMonth: 50_000_000, perMonth: 92_857_143 });
  });

  it('is done at the target and overdue after the date', () => {
    expect(goalPlan({ ...ticket, saved: ticket.target }, '2026-12-15')).toMatchObject({ state: 'done', perMonth: 0, thisMonth: 0 });
    expect(goalPlan(ticket, '2027-06-02')).toMatchObject({ state: 'overdue', perMonth: 700_000_000, thisMonth: 700_000_000 });
    expect(goalPlan(ticket, '2027-06-01')).toMatchObject({ state: 'behind', monthsLeft: 1, perMonth: 700_000_000 });
  });

  it('draws the even plan from nothing to the target', () => {
    const points = planSchedule(ticket);
    expect(points).toHaveLength(13);
    expect(points[0]).toEqual({ month: '2026-06', amount: 0 });
    expect(points[6]).toEqual({ month: '2026-12', amount: 600_000_000 });
    expect(points[12]).toEqual({ month: '2027-06', amount: 1_200_000_000 });
  });

  it('adds the marked amounts per currency', () => {
    expect(markedTotals([ticket, { ...ticket, id: 'g2', saved: 1 }, { ...ticket, id: 'g3', currency: 'TRY', saved: 5 }])).toEqual([
      { currency: 'IDR', marked: 500_000_001, goals: 2 }, { currency: 'TRY', marked: 5, goals: 1 },
    ]);
  });
});

describe('MW-182a goal form', () => {
  it('starts a new goal this month and keeps the start of an edited one', () => {
    const [added] = applySavingsGoalInput([], 'g9', { name: ' Biaya  tahunan ', currency: 'IDR', target: '3.000.000', saved: '', dueOn: '2027-12-01' }, '2026-12-15');
    expect(added).toEqual({ id: 'g9', name: 'Biaya tahunan', currency: 'IDR', target: 300_000_000, saved: 0, startMonth: '2026-12', dueOn: '2027-12-01' });
    const [edited] = applySavingsGoalInput([ticket], 'g1', { ...savingsGoalInput(ticket, 'IDR'), dueOn: '2027-09-01' }, '2026-12-15');
    expect(edited).toMatchObject({ startMonth: '2026-07', dueOn: '2027-09-01', saved: 500_000_000 });
  });

  it('explains what is wrong in the form', () => {
    const input = { name: 'Tiket', currency: 'IDR' as const, target: '1.000', saved: '', dueOn: '2027-01-01' };
    expect(() => applySavingsGoalInput([], 'g', { ...input, name: '' }, '2026-12-15')).toThrow(/^Nama target/);
    expect(() => applySavingsGoalInput([], 'g', { ...input, target: '0' }, '2026-12-15')).toThrow(/^Jumlah target/);
    expect(() => applySavingsGoalInput([], 'g', { ...input, saved: '2.000' }, '2026-12-15')).toThrow(/lebih besar dari target/);
    expect(() => applySavingsGoalInput([], 'g', { ...input, dueOn: '2026-12-14' }, '2026-12-15')).toThrow(/sudah lewat/);
    expect(() => applySavingsGoalInput([], 'g', { ...input, dueOn: '' }, '2026-12-15')).toThrow(/^Tanggal target/);
  });

  it('marks a deposit up to the target and removes a goal', () => {
    expect(addToGoal([ticket], 'g1', 100_000_000)[0].saved).toBe(600_000_000);
    expect(addToGoal([ticket], 'g1', 9_000_000_000)[0].saved).toBe(ticket.target);
    expect(() => addToGoal([ticket], 'g1', null)).toThrow(/nominal positif/);
    expect(() => addToGoal([{ ...ticket, saved: ticket.target }], 'g1', 1)).toThrow('Target ini sudah tercapai.');
    expect(removeSavingsGoal([ticket], 'g1')).toEqual([]);
  });
});

describe('MW-182b: a yearly bill repeats', () => {
  const fee: SavingsGoal = { id: 'g2', name: 'Biaya tahunan contoh', currency: 'IDR', target: 300_000_000, saved: 300_000_000, startMonth: '2026-01', dueOn: '2026-12-10' };
  it('starts over for the same day next year once the date has passed', () => {
    const [next, other] = repeatGoalNextYear([fee, ticket], 'g2', '2026-12-15');
    expect(next).toEqual({ ...fee, saved: 0, startMonth: '2026-12', dueOn: '2027-12-10' });
    expect(other).toEqual(ticket);
    expect(goalPlan(next, '2026-12-15').state).not.toBe('overdue');
  });
  it('skips years that have already passed, and moves 29 February to the 28th', () => {
    expect(repeatGoalNextYear([{ ...fee, dueOn: '2024-03-01' }], 'g2', '2026-12-15')[0].dueOn).toBe('2027-03-01');
    expect(repeatGoalNextYear([{ ...fee, startMonth: '2023-03', dueOn: '2024-02-29' }], 'g2', '2025-01-10')[0].dueOn).toBe('2025-02-28');
  });
  it('refuses a goal whose date has not passed, or that is gone', () => {
    expect(() => repeatGoalNextYear([fee], 'g2', '2026-12-10')).toThrow('belum lewat');
    expect(() => repeatGoalNextYear([fee], 'nope', '2026-12-15')).toThrow('sudah tidak ada');
  });
});
