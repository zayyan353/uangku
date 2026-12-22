import { describe, expect, it } from 'vitest';
import {
  FI_SCENARIO_KEY, readFiScenario, readSavingsRateRange, readWalletChart, SAVINGS_RATE_RANGE_KEY, WALLET_CHART_KEY,
  writeFiScenario, writeSavingsRateRange, writeWalletChart,
} from './viewChoices';

function memory(start: Record<string, string> = {}) {
  const items = new Map(Object.entries(start));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

const refusing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('blocked'); } };

describe('MW-254 view choices remembered on this device', () => {
  it('keeps the savings-rate range and forgets the default', () => {
    const storage = memory();
    expect(readSavingsRateRange(storage)).toBe(6);
    expect(writeSavingsRateRange(storage, 12)).toBe(true);
    expect(storage.items.get(SAVINGS_RATE_RANGE_KEY)).toBe('12');
    expect(readSavingsRateRange(storage)).toBe(12);
    writeSavingsRateRange(storage, 6);
    expect(storage.items.has(SAVINGS_RATE_RANGE_KEY)).toBe(false);
    expect(readSavingsRateRange(memory({ [SAVINGS_RATE_RANGE_KEY]: '7' }))).toBe(6);
  });

  it('keeps the scenario sliders until “Kembalikan” and refuses values the sliders cannot give', () => {
    const storage = memory();
    const choice = { depositPct: 35, returnBp: 325, spendingPct: 80, withdrawBp: 350 };
    writeFiScenario(storage, choice);
    expect(readFiScenario(storage)).toEqual(choice);
    writeFiScenario(storage, null);
    expect(storage.items.has(FI_SCENARIO_KEY)).toBe(false);
    for (const raw of ['{', '[]', '{"depositPct":10}', JSON.stringify({ ...choice, depositPct: 500 }), JSON.stringify({ ...choice, withdrawBp: 1.5 }), JSON.stringify({ ...choice, extra: 1 })]) {
      expect(readFiScenario(memory({ [FI_SCENARIO_KEY]: raw }))).toBeNull();
    }
  });

  it('keeps the chart wallet and range, falling back per field', () => {
    const storage = memory();
    expect(readWalletChart(storage)).toEqual({ walletId: '', range: 6 });
    writeWalletChart(storage, { walletId: 'w-bank', range: 12 });
    expect(readWalletChart(storage)).toEqual({ walletId: 'w-bank', range: 12 });
    expect(readWalletChart(memory({ [WALLET_CHART_KEY]: '{"walletId":5,"range":3}' }))).toEqual({ walletId: '', range: 3 });
    writeWalletChart(storage, { walletId: '', range: 6 });
    expect(storage.items.has(WALLET_CHART_KEY)).toBe(false);
  });

  it('falls back to the defaults when storage is blocked', () => {
    expect(readSavingsRateRange(refusing)).toBe(6);
    expect(readFiScenario(refusing)).toBeNull();
    expect(readWalletChart(refusing)).toEqual({ walletId: '', range: 6 });
    expect(writeSavingsRateRange(refusing, 12)).toBe(false);
    expect(writeFiScenario(undefined, null)).toBe(false);
  });
});
