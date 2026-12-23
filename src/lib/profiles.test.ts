import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addProfile, DEVICE_KEYS, FIRST_PROFILE_ID, parseProfiles, PROFILE_KEYS, PROFILE_LIMIT, PROFILES_KEY, readProfiles, recoverProfileSwitch, renameProfile, switchProfile } from './profiles';

class MemoryStorage {
  values = new Map<string, string>();
  /** Refuses a write once the total text would pass this many characters, like a browser that is full. */
  limit = Infinity;
  constructor(initial: Record<string, string> = {}) { for (const [key, value] of Object.entries(initial)) this.values.set(key, value); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) {
    const used = [...this.values].reduce((sum, [name, text]) => sum + (name === key ? 0 : text.length), 0);
    if (used + value.length > this.limit) throw new DOMException('full', 'QuotaExceededError');
    this.values.set(key, value);
  }
  removeItem(key: string) { this.values.delete(key); }
  dump() { return Object.fromEntries(this.values); }
}

// Sample records only.
const first = { 'uangku:v1': '{"ledger":"pribadi-contoh"}', 'uangku:debts:v1': '[{"id":"utang-contoh"}]', 'uangku:theme:v1': 'dark' };

describe('MW-329a: profiles', () => {
  it('reads a browser with no list as one profile, and stores nothing for it', () => {
    const storage = new MemoryStorage(first);
    expect(readProfiles(storage)).toEqual({ open: FIRST_PROFILE_ID, profiles: [{ id: FIRST_PROFILE_ID, name: 'Profil 1' }] });
    expect(renameProfile(storage, FIRST_PROFILE_ID, '  Profil   1 ').profiles[0].name).toBe('Profil 1');
    expect(storage.getItem(PROFILES_KEY)).toBeNull();
  });

  it('parks the open profile byte for byte, opens an empty one, and brings the first one back', () => {
    const storage = new MemoryStorage(first);
    addProfile(storage, 'Usaha');
    expect(storage.dump()).toMatchObject(first);
    expect(switchProfile(storage, 'profil-2').open).toBe('profil-2');
    // The theme belongs to the browser; the records belong to the profile.
    expect(storage.getItem('uangku:theme:v1')).toBe('dark');
    expect(storage.getItem('uangku:v1')).toBeNull();
    expect(storage.getItem('uangku:debts:v1')).toBeNull();
    storage.setItem('uangku:v1', '{"ledger":"usaha-contoh"}');
    switchProfile(storage, FIRST_PROFILE_ID);
    expect(storage.getItem('uangku:v1')).toBe(first['uangku:v1']);
    expect(storage.getItem('uangku:debts:v1')).toBe(first['uangku:debts:v1']);
    expect(storage.getItem('uangku:profile:profil-1:v1')).toBeNull();
    switchProfile(storage, 'profil-2');
    expect(storage.getItem('uangku:v1')).toBe('{"ledger":"usaha-contoh"}');
    expect(storage.getItem('uangku:debts:v1')).toBeNull();
  });

  it('refuses a switch that does not fit and leaves the open profile as it was', () => {
    const storage = new MemoryStorage(first);
    addProfile(storage, 'Usaha');
    const before = storage.dump();
    storage.limit = JSON.stringify(before).length;
    expect(() => switchProfile(storage, 'profil-2')).toThrow('Penyimpanan browser penuh, jadi profil belum diganti.');
    expect(storage.dump()).toEqual(before);
  });

  it('finishes a switch that wrote everything, and undoes one that stopped halfway', () => {
    const storage = new MemoryStorage(first);
    addProfile(storage, 'Usaha');
    switchProfile(storage, 'profil-2');
    storage.setItem('uangku:v1', '{"ledger":"usaha-contoh"}');
    switchProfile(storage, FIRST_PROFILE_ID);
    // A tab closed after the usual keys were written but before the list said so.
    const registry = JSON.parse(storage.getItem(PROFILES_KEY)!);
    storage.setItem('uangku:profile:profil-1:v1', JSON.stringify({ format: 1, keys: { 'uangku:v1': first['uangku:v1'], 'uangku:debts:v1': first['uangku:debts:v1'] } }));
    storage.setItem(PROFILES_KEY, JSON.stringify({ ...registry, switching: 'profil-2' }));
    storage.setItem('uangku:v1', '{"ledger":"usaha-contoh"}');
    storage.removeItem('uangku:debts:v1');
    expect(recoverProfileSwitch(storage).open).toBe('profil-2');
    expect(storage.getItem('uangku:profile:profil-2:v1')).toBeNull();
    expect(readProfiles(storage).switching).toBeUndefined();
    // A tab closed halfway: the profile that was open is written back.
    switchProfile(storage, FIRST_PROFILE_ID);
    const halfway = JSON.parse(storage.getItem(PROFILES_KEY)!);
    storage.setItem('uangku:profile:profil-1:v1', JSON.stringify({ format: 1, keys: { 'uangku:v1': first['uangku:v1'] } }));
    storage.setItem(PROFILES_KEY, JSON.stringify({ ...halfway, switching: 'profil-2' }));
    storage.removeItem('uangku:v1');
    expect(recoverProfileSwitch(storage).open).toBe(FIRST_PROFILE_ID);
    expect(storage.getItem('uangku:v1')).toBe(first['uangku:v1']);
  });

  it('checks names and the number of profiles', () => {
    const storage = new MemoryStorage();
    expect(() => addProfile(storage, ' ')).toThrow('Isi nama profil dulu.');
    expect(() => addProfile(storage, 'profil 1')).toThrow('Sudah ada profil bernama profil 1.');
    expect(() => addProfile(storage, 'x'.repeat(31))).toThrow('paling panjang 30 huruf');
    for (let n = 2; n <= PROFILE_LIMIT; n++) addProfile(storage, `Profil contoh ${n}`);
    expect(() => addProfile(storage, 'Satu lagi')).toThrow(`Paling banyak ${PROFILE_LIMIT} profil`);
    expect(() => switchProfile(storage, 'profil-99')).toThrow('Profil itu tidak ada di browser ini.');
  });

  it('refuses a damaged list in words', () => {
    for (const bad of ['{', '[]', '{"open":"profil-1","profiles":[]}', '{"open":"profil-2","profiles":[{"id":"profil-1","name":"A"}]}',
      '{"open":"profil-1","profiles":[{"id":"profil-1","name":"A"},{"id":"profil-2","name":"a"}]}']) {
      expect(() => parseProfiles(bad)).toThrow('Daftar profil di browser ini tidak dapat dibaca');
    }
  });

  it('names every stored key either as part of a profile or as part of the browser', () => {
    const walk = (dir: URL): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
      ? walk(new URL(`${entry.name}/`, dir)) : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [readFileSync(new URL(entry.name, dir), 'utf8')] : []);
    const found = new Set(walk(new URL('../', import.meta.url)).flatMap(code => [...code.matchAll(/'(uangku:(?:[a-z0-9-]+:)?v[0-9]+(?::unreadable)?)'/g)].map(match => match[1])));
    const named = new Set<string>([...PROFILE_KEYS, ...DEVICE_KEYS]);
    expect([...found].filter(key => !named.has(key)).sort()).toEqual([]);
    expect(PROFILE_KEYS.filter(key => (DEVICE_KEYS as readonly string[]).includes(key))).toEqual([]);
  });
});
