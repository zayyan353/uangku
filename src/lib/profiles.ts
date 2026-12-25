/**
 * MW-329a (idea 50): several profiles in one browser, for example "Pribadi" and "Usaha".
 *
 * The open profile keeps its records in the usual keys, so every other part of the app, the full backup included,
 * reads and writes the open profile without knowing about profiles. A profile that is not open is parked in one key
 * of its own as an exact copy of its keys' text. Opening another profile parks the open one, writes the other one's
 * text back into the usual keys, and the page reloads. Nothing is parsed or rewritten on the way, so a profile comes
 * back byte for byte.
 *
 * The first profile is the data the browser already holds; nothing moves until a second profile is opened.
 * The owner chose on 23 Dec 2026 that a full backup holds only the open profile, and that restoring a backup never
 * touches the other profiles.
 */
import { STORAGE_KEY } from './storage';
import { CATEGORY_SETTINGS_KEY } from './categorySettings';
import type { PersistenceStorage } from './persistence';

export const PROFILES_KEY = 'uangku:profiles:v1';
export const FIRST_PROFILE_ID = 'profil-1';
export const PROFILE_LIMIT = 8;
export const PROFILE_NAME_MAX = 30;
const REGISTRY_LIMIT = 4 * 1024;
const parkedKey = (id: string) => `uangku:profile:${id}:v1`;

/**
 * Every key that belongs to one profile: the records a full backup holds, and the profile's own notes that stay
 * out of the backup (when it was last backed up, the last currency and wallets chosen, the nickname).
 */
export const PROFILE_KEYS = [
  STORAGE_KEY, CATEGORY_SETTINGS_KEY, 'uangku:categories:v1:unreadable',
  'uangku:budgets:v1', 'uangku:templates:v1', 'uangku:budget-total:v1', 'uangku:reference-rates:v1', 'uangku:investments:v1',
  'uangku:debts:v1', 'uangku:savings-goals:v1', 'uangku:credit-cards:v1', 'uangku:assets:v1', 'uangku:category-icons:v1',
  'uangku:events:v1', 'uangku:pay-period:v1', 'uangku:budget-rollover:v1', 'uangku:merchant-watch:v1', 'uangku:friend-splits:v1',
  'uangku:work-hours:v1', 'uangku:emergency-fund:v1', 'uangku:official-inflation:v1', 'uangku:portfolio:v1', 'uangku:kakeibo:v1',
  'uangku:save-rules:v1', 'uangku:challenge-52:v1', 'uangku:saving-targets:v1', 'uangku:weekly-budget:v1', 'uangku:view-mode:v1',
  'uangku:cost-per-use:v1', 'uangku:receipt-splits:v1', 'uangku:no-spend:v1', 'uangku:needs-wants:v1', 'uangku:wallet-minimum:v1',
  'uangku:balance-checks:v1', 'uangku:subscription-marks:v1', 'uangku:value-history:v1', 'uangku:report-exclusions:v1',
  'uangku:wallet-groups:v1',
  'uangku:card-installments:v1', 'uangku:card-extras:v1', 'uangku:wallet-interest:v1', 'uangku:semester-costs:v1',
  'uangku:custom-reports:v1', 'uangku:scope-budgets:v1', 'uangku:month-locks:v1', 'uangku:week-start:v1', 'uangku:entry-places:v1',
  'uangku:last-backup:v1', 'uangku:backup-reminder-dismissed:v1', 'uangku:preferences:v1', 'uangku:nickname:v1',
] as const;

/** Kept by this browser whichever profile is open: how the screen looks, and the app's own bookkeeping. */
export const DEVICE_KEYS = [
  'uangku:theme:v1', 'uangku:privacy:v1', 'uangku:readability:v1', 'uangku:language:v1', 'uangku:trend-range:v1',
  'uangku:savings-rate-range:v1', 'uangku:wallet-chart:v1', 'uangku:fi-scenario:v1', 'uangku:new-look:v1', 'uangku:ledger-source:v1',
  'uangku:full-restore:v1', 'uangku:full-restore-unreadable:v1', PROFILES_KEY,
] as const;

interface Profile { id: string; name: string }
export interface ProfileRegistry {
  open: string;
  profiles: Profile[];
  /** Set only while one profile's text is being written into the usual keys. */
  switching?: string;
}

const defaultRegistry = (): ProfileRegistry => ({ open: FIRST_PROFILE_ID, profiles: [{ id: FIRST_PROFILE_ID, name: 'Profil 1' }] });
const unreadable = 'Daftar profil di browser ini tidak dapat dibaca, jadi profil tidak diganti. Isi profil yang terbuka tidak berubah.';

function isId(value: unknown): value is string { return typeof value === 'string' && /^profil-[1-9][0-9]{0,3}$/.test(value); }

/** Trims and joins spaces; refuses an empty name, a long one, or one that another profile already has. */
function profileName(value: string, others: readonly Profile[]): string {
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Isi nama profil dulu.');
  if ([...name].length > PROFILE_NAME_MAX) throw new Error(`Nama profil paling panjang ${PROFILE_NAME_MAX} huruf.`);
  if (others.some(profile => profile.name.toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID'))) throw new Error(`Sudah ada profil bernama ${name}.`);
  return name;
}

export function parseProfiles(raw: string | null): ProfileRegistry {
  if (raw === null) return defaultRegistry();
  let value: unknown;
  try { value = raw.length > REGISTRY_LIMIT ? null : JSON.parse(raw); } catch { value = null; }
  const fail = () => { throw new Error(unreadable); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  const { open, profiles, switching, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length || !isId(open) || !Array.isArray(profiles) || !profiles.length || profiles.length > PROFILE_LIMIT) return fail();
  const seen: Profile[] = [];
  for (const row of profiles) {
    if (!row || typeof row !== 'object' || Object.keys(row).length !== 2) return fail();
    const { id, name } = row as Record<string, unknown>;
    if (!isId(id) || typeof name !== 'string' || seen.some(profile => profile.id === id)) return fail();
    try { if (profileName(name, seen) !== name) return fail(); } catch { return fail(); }
    seen.push({ id, name });
  }
  if (!seen.some(profile => profile.id === open)) return fail();
  if (switching !== undefined && (!isId(switching) || switching === open || !seen.some(profile => profile.id === switching))) return fail();
  return switching === undefined ? { open, profiles: seen } : { open, profiles: seen, switching };
}

/** The usual one-profile browser stores no list at all, so the first profile changes nothing that is stored. */
function writeRegistry(storage: PersistenceStorage, registry: ProfileRegistry) {
  const plain = registry.profiles.length === 1 && registry.switching === undefined && registry.open === FIRST_PROFILE_ID
    && registry.profiles[0].id === FIRST_PROFILE_ID && registry.profiles[0].name === 'Profil 1';
  if (plain) storage.removeItem(PROFILES_KEY);
  else storage.setItem(PROFILES_KEY, JSON.stringify(registry));
}

export function readProfiles(storage: PersistenceStorage): ProfileRegistry { return parseProfiles(storage.getItem(PROFILES_KEY)); }

type Snapshot = Record<string, string>;

function snapshot(storage: PersistenceStorage): Snapshot {
  const keys: Snapshot = {};
  for (const key of PROFILE_KEYS) { const raw = storage.getItem(key); if (raw !== null) keys[key] = raw; }
  return keys;
}

function readParked(storage: PersistenceStorage, id: string): Snapshot | null {
  const raw = storage.getItem(parkedKey(id));
  if (raw === null) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { value = null; }
  const keys = value && typeof value === 'object' && (value as { format?: unknown }).format === 1 ? (value as { keys?: unknown }).keys : null;
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error('Isi profil yang mau dibuka tidak dapat dibaca, jadi profil tidak diganti. Isi profil yang terbuka tidak berubah.');
  const known = new Set<string>(PROFILE_KEYS), result: Snapshot = {};
  for (const [key, text] of Object.entries(keys)) {
    if (!known.has(key) || typeof text !== 'string') throw new Error('Isi profil yang mau dibuka tidak dapat dibaca, jadi profil tidak diganti. Isi profil yang terbuka tidak berubah.');
    result[key] = text;
  }
  return result;
}

function same(left: Snapshot, right: Snapshot) {
  const a = Object.keys(left), b = Object.keys(right);
  return a.length === b.length && a.every(key => right[key] === left[key]);
}

/** Removals first, so a profile that is larger than the one it replaces has the most room to be written. */
function apply(storage: PersistenceStorage, keys: Snapshot) {
  for (const key of PROFILE_KEYS) if (!(key in keys)) storage.removeItem(key);
  for (const key of PROFILE_KEYS) if (key in keys && storage.getItem(key) !== keys[key]) storage.setItem(key, keys[key]);
}

const fullMessage = 'Penyimpanan browser penuh, jadi profil belum diganti. Isi profil yang terbuka tidak berubah. Cadangkan lalu kosongkan profil yang tidak dipakai untuk memberi ruang.';

/**
 * Finishes or undoes a switch that a closed tab left halfway. Callers hold both writer locks.
 * The profile that was open was parked whole before any usual key changed, so it can always be written back.
 */
export function recoverProfileSwitch(storage: PersistenceStorage): ProfileRegistry {
  const registry = readProfiles(storage);
  if (registry.switching === undefined) return registry;
  const target = registry.switching, current = snapshot(storage);
  const wanted = readParked(storage, target) ?? {};
  if (same(current, wanted)) {
    const done = { open: target, profiles: registry.profiles };
    writeRegistry(storage, done);
    storage.removeItem(parkedKey(target));
    return done;
  }
  const source = readParked(storage, registry.open);
  if (source === null) throw new Error(unreadable);
  apply(storage, source);
  const back = { open: registry.open, profiles: registry.profiles };
  writeRegistry(storage, back);
  return back;
}

/**
 * Parks the open profile and writes `target` into the usual keys. Callers hold both writer locks, have finished any
 * interrupted full restore, and reload the page afterwards. A profile never opened before starts empty.
 */
export function switchProfile(storage: PersistenceStorage, target: string): ProfileRegistry {
  const registry = recoverProfileSwitch(storage);
  if (target === registry.open) return registry;
  if (!registry.profiles.some(profile => profile.id === target)) throw new Error('Profil itu tidak ada di browser ini.');
  if (storage.getItem('uangku:ledger-source:v1') !== null) throw new Error('Catatan sedang memakai salinan penyimpanan lain, jadi profil belum bisa diganti.');
  const wanted = readParked(storage, target) ?? {};
  const source = registry.open;
  try { storage.setItem(parkedKey(source), JSON.stringify({ format: 1, keys: snapshot(storage) })); }
  catch { throw new Error(fullMessage); }
  writeRegistry(storage, { ...registry, switching: target });
  try { apply(storage, wanted); }
  catch {
    recoverProfileSwitch(storage);
    throw new Error(fullMessage);
  }
  const done = { open: target, profiles: registry.profiles };
  writeRegistry(storage, done);
  storage.removeItem(parkedKey(target));
  return done;
}

/** Adds an empty profile; it is filled the first time it is opened. */
export function addProfile(storage: PersistenceStorage, name: string): ProfileRegistry {
  const registry = recoverProfileSwitch(storage);
  if (registry.profiles.length >= PROFILE_LIMIT) throw new Error(`Paling banyak ${PROFILE_LIMIT} profil di satu browser.`);
  let n = 1;
  while (registry.profiles.some(profile => profile.id === `profil-${n}`)) n++;
  const next = { ...registry, profiles: [...registry.profiles, { id: `profil-${n}`, name: profileName(name, registry.profiles) }] };
  writeRegistry(storage, next);
  return next;
}

export function renameProfile(storage: PersistenceStorage, id: string, name: string): ProfileRegistry {
  const registry = recoverProfileSwitch(storage);
  if (!registry.profiles.some(profile => profile.id === id)) throw new Error('Profil itu tidak ada di browser ini.');
  const others = registry.profiles.filter(profile => profile.id !== id);
  const next = { ...registry, profiles: registry.profiles.map(profile => profile.id === id ? { id, name: profileName(name, others) } : profile) };
  writeRegistry(storage, next);
  return next;
}

export function openProfileName(registry: ProfileRegistry): string {
  return registry.profiles.find(profile => profile.id === registry.open)?.name ?? 'Profil 1';
}
