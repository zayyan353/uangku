/**
 * MW-221a: a what-if for the financial-independence number. Nothing here is stored; the owner slides the monthly
 * deposit, the return, the spending and the yearly withdrawal and sees how far away the number moves.
 */
export interface FiScenarioInput {
  /** Investment value at the start, in minor units; 0 when none is recorded. */
  start: number;
  /** Added at the end of every month, in minor units. */
  monthlyDeposit: number;
  /** Expected yearly return after inflation, in basis points (300 = 3%). */
  returnBp: number;
  /** Monthly spending the capital has to cover, in minor units. */
  monthlySpending: number;
  /** Share of the capital taken out each year, in basis points (400 = 4%). */
  withdrawBp: number;
}

export interface FiScenario {
  /** Monthly spending × 12 ÷ the withdrawal rate, rounded to the minor unit. */
  target: number;
  /** Months until the value first reaches the target: 0 when it already does, null when not within the horizon. */
  months: number | null;
}

/** Fifty years; past that a scenario says only that the number is not reached. */
export const FI_SCENARIO_MONTHS = 600;
const FI_SCENARIO_RETURN_MAX_BP = 1_500;

/**
 * The value grows each month by the monthly share of the yearly return, compounded so that twelve months give the
 * yearly return, then the deposit is added. Floating point is fine here: the result is an estimate in months.
 */
export function fiScenario({ start, monthlyDeposit, returnBp, monthlySpending, withdrawBp }: FiScenarioInput): FiScenario {
  const counts = [start, monthlyDeposit, monthlySpending];
  if (!counts.every(value => Number.isSafeInteger(value) && value >= 0) || !Number.isSafeInteger(returnBp) || returnBp < 0
    || returnBp > FI_SCENARIO_RETURN_MAX_BP || !Number.isSafeInteger(withdrawBp) || withdrawBp < 100 || withdrawBp > 1_000) {
    throw new RangeError('Skenario kebebasan finansial: angka tidak valid.');
  }
  const target = Math.round(monthlySpending * 12 * 10_000 / withdrawBp);
  if (!Number.isSafeInteger(target)) throw new RangeError('Skenario kebebasan finansial: angka terlalu besar.');
  if (start >= target) return { target, months: 0 };
  const growth = Math.pow(1 + returnBp / 10_000, 1 / 12);
  let value = start;
  for (let month = 1; month <= FI_SCENARIO_MONTHS; month += 1) {
    value = value * growth + monthlyDeposit;
    if (value >= target) return { target, months: month };
  }
  return { target, months: null };
}

/** "3 tahun 4 bulan", "8 bulan", "5 tahun". */
export function durationWords(months: number): string {
  const years = Math.floor(months / 12), rest = months % 12;
  return [years ? `${years} tahun` : '', rest ? `${rest} bulan` : ''].filter(Boolean).join(' ') || '0 bulan';
}
