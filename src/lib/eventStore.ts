/** MW-188a: the write of the events (`src/lib/events.ts`), apart from the pure codec like the other side values. */
import { parseStoredEvents, serializeEvents, EVENTS_KEY, type MoneyEvent } from './events';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveEvents(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly MoneyEvent[], expectedRaw: string | null): Promise<{ raw: string | null; events: MoneyEvent[] }> {
  const raw = serializeEvents(next);
  const events = parseStoredEvents(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Acara berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: EVENTS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(EVENTS_KEY);
      else guarded.setItem(EVENTS_KEY, raw);
    }
    return { raw, events };
  }));
}
