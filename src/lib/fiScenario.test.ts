import { describe, expect, it } from 'vitest';
import { durationWords, FI_SCENARIO_MONTHS, fiScenario } from './fiScenario';

const base = { start: 0, monthlyDeposit: 0, returnBp: 0, monthlySpending: 100_000, withdrawBp: 400 };

describe('MW-221a: financial independence scenario', () => {
  it('sets the target from spending and the yearly withdrawal', () => {
    expect(fiScenario(base).target).toBe(30_000_000);
    expect(fiScenario({ ...base, withdrawBp: 300 }).target).toBe(40_000_000);
    expect(fiScenario({ ...base, monthlySpending: 50_000 }).target).toBe(15_000_000);
  });

  it('counts the months until deposits and growth reach it', () => {
    // 30.000.000 at 1.000.000 a month without growth: 30 months.
    expect(fiScenario({ ...base, monthlyDeposit: 1_000_000 }).months).toBe(30);
    // Growth only shortens it.
    expect(fiScenario({ ...base, monthlyDeposit: 1_000_000, returnBp: 500 }).months).toBe(29);
    expect(fiScenario({ ...base, start: 30_000_000 }).months).toBe(0);
    expect(fiScenario(base).months).toBeNull();
    // A tiny deposit never gets there within the horizon.
    expect(fiScenario({ ...base, monthlyDeposit: 1 }).months).toBeNull();
    expect(FI_SCENARIO_MONTHS).toBe(600);
  });

  it('refuses numbers outside the sliders', () => {
    for (const bad of [{ start: -1 }, { monthlyDeposit: 0.5 }, { returnBp: 1_501 }, { withdrawBp: 50 }, { withdrawBp: 1_001 }]) {
      expect(() => fiScenario({ ...base, ...bad }), JSON.stringify(bad)).toThrow(RangeError);
    }
  });

  it('says a length of time in words', () => {
    expect(durationWords(40)).toBe('3 tahun 4 bulan');
    expect(durationWords(8)).toBe('8 bulan');
    expect(durationWords(60)).toBe('5 tahun');
  });
});
