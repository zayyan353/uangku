import { describe, expect, it } from 'vitest';
import { isSubscription, parseStoredSubscriptionMarks, serializeSubscriptionMarks, toggleSubscriptionMark, validateSubscriptionMarks } from './subscriptionMarks';

// Sample data only.
const music = { walletId: 'bank', merchant: 'musik contoh' };

describe('MW-187b subscription marks', () => {
  it('round-trips in one canonical text and removes the key when empty', () => {
    const raw = serializeSubscriptionMarks([{ merchant: 'musik contoh', walletId: 'bank' } as typeof music]);
    expect(raw).toBe('[{"walletId":"bank","merchant":"musik contoh"}]');
    expect(parseStoredSubscriptionMarks(raw)).toEqual([music]);
    expect(serializeSubscriptionMarks([])).toBeNull();
    expect(parseStoredSubscriptionMarks(null)).toEqual([]);
  });

  it('refuses unknown fields, empty or padded names, duplicates and unreadable text', () => {
    for (const bad of [{}, [{ ...music, extra: 1 }], [{ walletId: 'bank' }], [{ ...music, merchant: '' }], [{ ...music, merchant: ' musik' }], [music, music]]) {
      expect(() => validateSubscriptionMarks(bad)).toThrow(/^Tanda langganan:/);
    }
    expect(() => parseStoredSubscriptionMarks('{')).toThrow('Tanda langganan tersimpan tidak dapat dibaca.');
  });

  it('marks and unmarks one pattern by wallet and merchant', () => {
    const marked = toggleSubscriptionMark([], 'bank', 'musik contoh', true);
    expect(marked).toEqual([music]);
    expect(isSubscription(marked, 'bank', 'musik contoh')).toBe(true);
    expect(isSubscription(marked, 'cash', 'musik contoh')).toBe(false);
    expect(toggleSubscriptionMark(marked, 'bank', 'musik contoh', true)).toEqual([music]);
    expect(toggleSubscriptionMark(marked, 'bank', 'musik contoh', false)).toEqual([]);
    const full = Array.from({ length: 200 }, (_, index) => ({ walletId: 'bank', merchant: `tagihan ${index}` }));
    expect(() => toggleSubscriptionMark(full, 'bank', 'baru', true)).toThrow('Sudah ada 200 tanda langganan.');
  });
});
