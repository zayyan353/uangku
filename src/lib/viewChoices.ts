import { SAVINGS_RATE_RANGES, type SavingsRateRange } from './savingsRate';
import { BALANCE_RANGES, type BalanceRange } from './walletBalanceHistory';

/**
 * MW-254: choices of this device that used to reset each time the page opened: the "Rasio tabungan" range, the
 * "Coba skenario" sliders and the wallet and range of "Grafik saldo per dompet". Like the theme and the "Tren"
 * range, they are not money data and are not written into “Cadangkan semuanya”. Each has its own key, a missing or
 * unreadable value falls back to the card's default, and a refused write keeps the choice for this tab only.
 */
export const SAVINGS_RATE_RANGE_KEY = 'uangku:savings-rate-range:v1';
export const FI_SCENARIO_KEY = 'uangku:fi-scenario:v1';
export const WALLET_CHART_KEY = 'uangku:wallet-chart:v1';

export interface FiScenarioChoice { depositPct: number; returnBp: number; spendingPct: number; withdrawBp: number }
export interface WalletChartChoice { walletId: string; range: BalanceRange }

type Reader = Pick<Storage, 'getItem'> | undefined;
type Writer = Pick<Storage, 'setItem' | 'removeItem'> | undefined;

/** This browser's storage, or undefined when merely touching it throws (storage blocked by the browser). */
export function choiceStorage(): Storage | undefined {
  try { return globalThis.localStorage ?? undefined; } catch { return undefined; }
}

function readRaw(storage: Reader, key: string): string | null {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}

function readJson(storage: Reader, key: string): unknown {
  const raw = readRaw(storage, key);
  if (raw === null) return null;
  try { return JSON.parse(raw) as unknown; } catch { return null; }
}

function write(storage: Writer, key: string, value: string | null): boolean {
  try {
    if (!storage) return false;
    if (value === null) storage.removeItem(key); else storage.setItem(key, value);
    return true;
  } catch { return false; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A whole number from min to max. Not tied to the steps: the return starts from the recorded one, which may sit between them. */
function inLimits(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function readSavingsRateRange(storage: Reader): SavingsRateRange {
  const value = Number(readRaw(storage, SAVINGS_RATE_RANGE_KEY));
  return SAVINGS_RATE_RANGES.find(range => range === value) ?? 6;
}

export function writeSavingsRateRange(storage: Writer, range: SavingsRateRange): boolean {
  return write(storage, SAVINGS_RATE_RANGE_KEY, range === 6 ? null : String(range));
}

/** The same limits and steps as the four sliders of “Coba skenario”. */
export const FI_SCENARIO_LIMITS = {
  depositPct: { min: 0, max: 200, step: 5 },
  returnBp: { min: 0, max: 1_000, step: 50 },
  spendingPct: { min: 50, max: 150, step: 5 },
  withdrawBp: { min: 300, max: 500, step: 25 },
} as const satisfies Record<keyof FiScenarioChoice, { min: number; max: number; step: number }>;

export function readFiScenario(storage: Reader): FiScenarioChoice | null {
  const value = readJson(storage, FI_SCENARIO_KEY);
  if (!isRecord(value)) return null;
  const keys = Object.keys(FI_SCENARIO_LIMITS) as (keyof FiScenarioChoice)[];
  if (Object.keys(value).length !== keys.length) return null;
  for (const key of keys) {
    const { min, max } = FI_SCENARIO_LIMITS[key];
    if (!inLimits(value[key], min, max)) return null;
  }
  return { depositPct: value.depositPct as number, returnBp: value.returnBp as number, spendingPct: value.spendingPct as number, withdrawBp: value.withdrawBp as number };
}

/** Remembers the sliders, or forgets them with null (“Kembalikan”). */
export function writeFiScenario(storage: Writer, choice: FiScenarioChoice | null): boolean {
  return write(storage, FI_SCENARIO_KEY, choice === null ? null : JSON.stringify({
    depositPct: choice.depositPct, returnBp: choice.returnBp, spendingPct: choice.spendingPct, withdrawBp: choice.withdrawBp,
  }));
}

export function readWalletChart(storage: Reader): WalletChartChoice {
  const value = readJson(storage, WALLET_CHART_KEY);
  const fallback: WalletChartChoice = { walletId: '', range: 6 };
  if (!isRecord(value)) return fallback;
  const walletId = typeof value.walletId === 'string' && value.walletId.length <= 200 ? value.walletId : '';
  const range = BALANCE_RANGES.find(item => item === value.range) ?? 6;
  return { walletId, range };
}

export function writeWalletChart(storage: Writer, choice: WalletChartChoice): boolean {
  return write(storage, WALLET_CHART_KEY, choice.walletId === '' && choice.range === 6 ? null : JSON.stringify({ walletId: choice.walletId, range: choice.range }));
}
