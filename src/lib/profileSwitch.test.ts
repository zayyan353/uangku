import { describe, expect, it } from 'vitest';
import { profileHandleKey } from './autoBackupFile';
import type { PersistenceLocks } from './persistence';
import { changeProfiles, openProfile, openProfileId, profilesForScreen, recoverProfileOnStart } from './profileSwitch';
import { PROFILES_KEY } from './profiles';

class MemoryStorage {
  values = new Map<string, string>();
  constructor(initial: Record<string, string> = {}) { for (const [key, value] of Object.entries(initial)) this.values.set(key, value); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

/** Records which locks are held, in order, around each task. */
function recordingLocks() {
  const held: string[] = [], seen: string[][] = [];
  const locks: PersistenceLocks = {
    runExclusive: async (name, task) => {
      if (held.includes(name)) throw new Error(`lock ${name} taken twice`);
      held.push(name);
      try { seen.push([...held]); return await task(); } finally { held.pop(); }
    },
  };
  return { locks, seen };
}

// Sample records only.
const ledger = '{"ledger":"pribadi-contoh"}';

describe('MW-329b: switching profiles in the browser', () => {
  it('opens another profile under the backup-file, ledger and category locks', async () => {
    const storage = new MemoryStorage({ 'uangku:v1': ledger });
    const { locks, seen } = recordingLocks();
    await changeProfiles(storage, locks, { add: 'Usaha' });
    const registry = await openProfile(storage, locks, 'profil-2');
    expect(registry.open).toBe('profil-2');
    expect(storage.getItem('uangku:v1')).toBeNull();
    expect(seen.at(-1)).toEqual(['uangku:auto-backup-file', 'uangku:v1:coordinated-write', 'uangku:category-settings']);
    expect(openProfileId(() => storage)).toBe('profil-2');
    await openProfile(storage, locks, 'profil-1');
    expect(storage.getItem('uangku:v1')).toBe(ledger);
  });

  it('refuses without browser locks and changes nothing', async () => {
    const storage = new MemoryStorage({ 'uangku:v1': ledger });
    await expect(openProfile(storage, undefined, 'profil-2')).rejects.toThrow('belum bisa mengganti profil dengan aman');
    await expect(changeProfiles(storage, undefined, { add: 'Usaha' })).rejects.toThrow('belum bisa mengganti profil dengan aman');
    expect([...storage.values.keys()]).toEqual(['uangku:v1']);
  });

  it('touches nothing on an ordinary start, and undoes a switch left halfway', async () => {
    const plain = new MemoryStorage({ 'uangku:v1': ledger });
    const { locks, seen } = recordingLocks();
    await recoverProfileOnStart(plain, locks);
    expect(seen).toEqual([]);
    const parked = JSON.stringify({ format: 1, keys: { 'uangku:v1': ledger } });
    const halfway = new MemoryStorage({
      [PROFILES_KEY]: JSON.stringify({ open: 'profil-1', profiles: [{ id: 'profil-1', name: 'Profil 1' }, { id: 'profil-2', name: 'Usaha' }], switching: 'profil-2' }),
      'uangku:profile:profil-1:v1': parked,
      'uangku:profile:profil-2:v1': JSON.stringify({ format: 1, keys: { 'uangku:v1': '{"ledger":"usaha-contoh"}' } }),
    });
    await recoverProfileOnStart(halfway, locks);
    expect(halfway.getItem('uangku:v1')).toBe(ledger);
    expect(profilesForScreen(() => halfway).registry.switching).toBeUndefined();
  });

  it('starts quietly when the browser refuses to read storage', async () => {
    const refusing = new MemoryStorage({});
    refusing.getItem = () => { throw new DOMException('blocked', 'SecurityError'); };
    const { locks, seen } = recordingLocks();
    await expect(recoverProfileOnStart(refusing, locks)).resolves.toBeUndefined();
    expect(seen).toEqual([]);
  });

  it('reports an unreadable list in words and falls back to the first profile', () => {
    const broken = new MemoryStorage({ [PROFILES_KEY]: '{broken' });
    const shown = profilesForScreen(() => broken);
    expect(shown.problem).toContain('tidak dapat dibaca');
    expect(openProfileId(() => broken)).toBe('profil-1');
    expect(openProfileId(() => { throw new DOMException('blocked', 'SecurityError'); })).toBe('profil-1');
  });

  it('gives each profile its own automatic backup file, keeping the first profile\'s choice', () => {
    expect(profileHandleKey('profil-1')).toBe('file');
    expect(profileHandleKey('profil-2')).toBe('file:profil-2');
  });
});
