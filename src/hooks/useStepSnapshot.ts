/** MW-331a: the newest copy kept before a big step (`src/lib/stepSnapshot.ts`), read once and after each new copy. */
import { useEffect, useMemo, useState } from 'react';
import { indexedDbSnapshotStore, keepSnapshot, latestSnapshot, makeSnapshot, SNAPSHOT_SAVE_FAILED, snapshotKey, type SnapshotReason, type StepSnapshot } from '../lib/stepSnapshot';

/** `profileId` is the open profile (MW-329b); null when the profile list can't be read, and then no copy is kept or offered. */
export function useStepSnapshot(profileId?: string | null) {
  const key = snapshotKey(profileId ?? undefined);
  const store = useMemo(() => profileId === null || typeof indexedDB === 'undefined' ? null : indexedDbSnapshotStore(indexedDB), [profileId]);
  const [snapshot, setSnapshot] = useState<StepSnapshot | null>(null);
  useEffect(() => {
    let live = true;
    if (store) void latestSnapshot(store, key).then(found => { if (live) setSnapshot(found); });
    return () => { live = false; };
  }, [store, key]);
  /** Keeps the full backup `text` as the copy before `reason`; throws in plain words when it cannot be kept. */
  async function keep(reason: SnapshotReason, text: string): Promise<StepSnapshot> {
    const made = makeSnapshot(reason, text, new Date().toISOString());
    if (!store) throw new Error(SNAPSHOT_SAVE_FAILED);
    const kept = await keepSnapshot(store, key, made);
    setSnapshot(kept);
    return kept;
  }
  return { snapshot, keep };
}
