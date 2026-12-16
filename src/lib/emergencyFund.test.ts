import { describe, expect, it } from 'vitest';
import { emergencyProgress, parseStoredEmergencyFund, serializeEmergencyFund, setEmergencyFund, validateEmergencyFund, EMERGENCY_FUND_LIMIT } from './emergencyFund';
import type { SourceDocument } from './sourceModel';

// Sample data only.
const data = {
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'daily', name: 'Harian contoh', currency: 'IDR', kind: 'bank', openingBalance: 100_000_000 },
      { id: 'fund', name: 'Tabungan contoh', currency: 'IDR', kind: 'bank', openingBalance: 500_000_000 },
      { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 10_000 },
    ],
    entries: [
      { id: 'in', date: '2026-12-01', type: 'income', walletId: 'fund', amount: 100_000_000, category: 'Gaji', note: '' },
    ],
  },
} as unknown as SourceDocument;

describe('MW-200a: emergency fund', () => {
  it('measures the chosen accounts against months of spending', () => {
    // Rp600.000 saved against 6 × Rp200.000.
    expect(emergencyProgress(data, 'IDR', { months: 6, wallets: ['fund'] }, 20_000_000)).toEqual({
      target: 120_000_000, saved: 600_000_000, skipped: 0, percent: 100, missing: 0, covered: 30,
    });
    expect(emergencyProgress(data, 'IDR', { months: 6, wallets: ['fund'] }, 200_000_000)).toEqual({
      target: 1_200_000_000, saved: 600_000_000, skipped: 0, percent: 50, missing: 600_000_000, covered: 3,
    });
  });

  it('skips accounts that are gone or hold another currency, and refuses a spending of zero', () => {
    const result = emergencyProgress(data, 'IDR', { months: 3, wallets: ['daily', 'gone', 'usd'] }, 300_000_000);
    expect(result.saved).toBe(100_000_000);
    expect(result.skipped).toBe(2);
    expect(result.percent).toBe(11);
    expect(result.covered).toBe(0.3);
    expect(() => emergencyProgress(data, 'IDR', { months: 3, wallets: [] }, 0)).toThrow();
  });

  it('stores canonical text per currency, removes the key when empty and refuses anything unknown', () => {
    const value = setEmergencyFund({}, 'IDR', { months: 6, wallets: ['z', 'a'] });
    const raw = serializeEmergencyFund(value)!;
    expect(raw).toBe('{"IDR":{"months":6,"wallets":["a","z"]}}');
    expect(parseStoredEmergencyFund(raw)).toEqual(value);
    expect(serializeEmergencyFund(setEmergencyFund(value, 'IDR', null))).toBeNull();
    expect(parseStoredEmergencyFund(null)).toEqual({});
    expect(() => parseStoredEmergencyFund('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredEmergencyFund('x'.repeat(EMERGENCY_FUND_LIMIT + 1))).toThrow('8 KiB');
    for (const bad of [
      [], { XXX: { months: 6, wallets: [] } }, { IDR: { months: 0, wallets: [] } }, { IDR: { months: 25, wallets: [] } },
      { IDR: { months: 6, wallets: ['a', 'a'] } }, { IDR: { months: 6, wallets: [''] } }, { IDR: { months: 6, wallets: [], extra: 1 } },
    ]) expect(() => validateEmergencyFund(bad)).toThrow(/^Dana darurat: /);
  });
});
