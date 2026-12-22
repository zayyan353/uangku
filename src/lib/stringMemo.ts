/** MW-236a: remember a pure function's answer for each string it has seen, so a
 * report over thousands of records does not redo the same date check or text cleanup.
 * The memory is bounded: once it holds `limit` strings it starts over. */
export function memoizeString<T>(compute: (value: string) => T, limit = 4096): (value: string) => T {
  const seen = new Map<string, T>();
  return (value: string): T => {
    const known = seen.get(value);
    if (known !== undefined || seen.has(value)) return known as T;
    const answer = compute(value);
    if (seen.size >= limit) seen.clear();
    seen.set(value, answer);
    return answer;
  };
}
