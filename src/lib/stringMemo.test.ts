import { describe, expect, it, vi } from 'vitest';
import { memoizeString } from './stringMemo';

describe('MW-236a: memoizeString', () => {
  it('computes each string once and gives the same answer', () => {
    const compute = vi.fn((value: string) => value.length);
    const memo = memoizeString(compute);
    expect(memo('abc')).toBe(3);
    expect(memo('abc')).toBe(3);
    expect(memo('')).toBe(0);
    expect(memo('')).toBe(0);
    expect(compute).toHaveBeenCalledTimes(2);
  });
  it('remembers false and undefined answers too', () => {
    const compute = vi.fn((value: string) => (value === 'x' ? undefined : false));
    const memo = memoizeString(compute);
    memo('x'); memo('x'); memo('y'); memo('y');
    expect(compute).toHaveBeenCalledTimes(2);
  });
  it('starts over once the limit is reached, without changing answers', () => {
    const compute = vi.fn((value: string) => value.toUpperCase());
    const memo = memoizeString(compute, 2);
    expect([memo('a'), memo('b'), memo('c'), memo('a')]).toEqual(['A', 'B', 'C', 'A']);
    expect(compute).toHaveBeenCalledTimes(4);
  });
});
