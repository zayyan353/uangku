import { useEffect, useLayoutEffect, useState } from 'react';
import { applyReadability, readReadability, READABILITY_KEY, sanitizeReadability, writeReadability, type Readability } from '../lib/readability';

/** MW-217a: lives in the account menu, which is always mounted, so the choice applies on every page. */
export function useReadability() {
  const [value, setValue] = useState(readReadability);
  useLayoutEffect(() => { applyReadability(value); }, [value]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === READABILITY_KEY || event.key === null) setValue(readReadability());
    };
    globalThis.addEventListener('storage', changed);
    return () => globalThis.removeEventListener('storage', changed);
  }, []);
  function choose(next: Partial<Readability>) {
    const clean = sanitizeReadability({ ...value, ...next });
    applyReadability(clean);
    setValue(clean);
    writeReadability(clean);
  }
  return { value, choose };
}
