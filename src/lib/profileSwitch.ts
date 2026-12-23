/**
 * MW-329b (idea 50): opening another profile in this browser, with the locks every writer of the usual keys uses.
 * The automatic backup file, the ledger and the category settings are each held while the keys change, so no tab
 * writes one profile's records over another's.
 */
import { AUTO_BACKUP_LOCK } from './autoBackupFile';
import { finishInterruptedRestore, RESTORE_JOURNAL, restorePending, withProfileLocks } from './fullRestoreStorage';
import type { PersistenceLocks, PersistenceStorage } from './persistence';
import { addProfile, FIRST_PROFILE_ID, PROFILES_KEY, readProfiles, recoverProfileSwitch, renameProfile, switchProfile, type ProfileRegistry } from './profiles';

const noLocks = 'Browser ini belum bisa mengganti profil dengan aman. Pakai Chrome atau Safari versi terbaru.';

function withSwitchLocks<T>(locks: PersistenceLocks, action: () => T): Promise<T> {
  return locks.runExclusive(AUTO_BACKUP_LOCK, () => withProfileLocks(locks, action));
}

/** Parks the open profile and opens `id`. The caller reloads the page when this resolves. */
export async function openProfile(storage: PersistenceStorage, locks: PersistenceLocks | undefined, id: string): Promise<ProfileRegistry> {
  if (!locks) throw new Error(noLocks);
  await finishInterruptedRestore(storage, locks);
  return withSwitchLocks(locks, () => {
    if (storage.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    return switchProfile(storage, id);
  });
}

/**
 * Run before the app first reads its keys: a tab closed in the middle of a switch left them half written. Costs
 * nothing on an ordinary start, where no switch was under way.
 */
export async function recoverProfileOnStart(storage: PersistenceStorage, locks: PersistenceLocks | undefined): Promise<void> {
  // A browser that refuses storage throws here; the app then opens as it would without profiles.
  let raw: string | null;
  try { raw = storage.getItem(PROFILES_KEY); } catch { return; }
  if (raw === null || !raw.includes('"switching"') || !locks) return;
  try { await withSwitchLocks(locks, () => recoverProfileSwitch(storage)); }
  catch { /* The profiles dialog shows why; the app still opens what is stored. */ }
}

/** The open profile's id, or the first one when the list or the storage itself cannot be read. */
export function openProfileId(storage: () => PersistenceStorage | undefined = () => globalThis.localStorage): string {
  try { const store = storage(); return store ? readProfiles(store).open : FIRST_PROFILE_ID; } catch { return FIRST_PROFILE_ID; }
}

/** Adds or renames a profile under the same locks, since either may first finish another tab's interrupted switch. */
export async function changeProfiles(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  change: { add: string } | { rename: string; name: string }): Promise<ProfileRegistry> {
  if (!locks) throw new Error(noLocks);
  return withSwitchLocks(locks, () => 'add' in change ? addProfile(storage, change.add) : renameProfile(storage, change.rename, change.name));
}

/** What the profiles dialog shows: the list, or why it cannot be read. */
export function profilesForScreen(storage: () => PersistenceStorage | undefined = () => globalThis.localStorage): { registry: ProfileRegistry; problem?: string } {
  try {
    const store = storage();
    if (store) return { registry: readProfiles(store) };
  } catch (error) {
    return { registry: { open: FIRST_PROFILE_ID, profiles: [{ id: FIRST_PROFILE_ID, name: 'Profil 1' }] }, problem: error instanceof Error ? error.message : String(error) };
  }
  return { registry: { open: FIRST_PROFILE_ID, profiles: [{ id: FIRST_PROFILE_ID, name: 'Profil 1' }] }, problem: 'Penyimpanan browser tidak dapat dibuka, jadi profil tidak bisa dipakai.' };
}
