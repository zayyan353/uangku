/**
 * Cadangan berfrasa sandi (MW-108). A full backup can be wrapped in an envelope that only the passphrase opens:
 * PBKDF2-SHA-256 (600.000 rounds) derives an AES-GCM key, and the backup text is the ciphertext. WebCrypto only, no
 * dependency. The plain export stays the default; this is chosen per backup.
 *
 * Older Uangku versions read the envelope as an unknown file and refuse it, so it can never be applied by them.
 * A forgotten passphrase cannot be recovered: nothing about it is stored anywhere.
 */
import { RestoreRefusal } from './fullBackup';
import { rejectNewerVersion } from './newerVersion';
import { MAX_RESTORE_BYTES } from './storage';

export const ENCRYPTED_BACKUP_APP = 'uangku-cadangan-terenkripsi';
const VERSION = 1;
export const PASSPHRASE_ITERATIONS = 600_000;
/** Lower and upper bounds accepted from a file, so a tampered header cannot stall the page or weaken the key. */
const MIN_ITERATIONS = 100_000, MAX_ITERATIONS = 10_000_000;
const SALT_BYTES = 16, IV_BYTES = 12, TAG_BYTES = 16;
export const PASSPHRASE_MIN_LENGTH = 8;
export const PASSPHRASE_MAX_LENGTH = 1024;
/** Base64 of the largest restorable backup plus its tag, with room for the header. */
export const MAX_ENCRYPTED_BACKUP_BYTES = Math.ceil((MAX_RESTORE_BYTES + TAG_BYTES) / 3) * 4 + 4096;
const FIELDS = ['app', 'version', 'kdf', 'iterations', 'salt', 'iv', 'data'] as const;

/** A refusal whose own text already tells the user what is wrong; shown as it is, like any restore refusal. */
export class PassphraseRefusal extends RestoreRefusal {}

export const WRONG_PASSPHRASE = 'Frasa sandi tidak cocok dengan file ini, atau filenya rusak. Periksa huruf besar-kecil dan coba lagi.';

function subtle(): SubtleCrypto {
  const api = globalThis.crypto?.subtle;
  if (!api) throw new PassphraseRefusal('Browser ini tidak menyediakan enkripsi yang dibutuhkan. Buka Uangku lewat https di browser yang lebih baru.');
  return api;
}

function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

function fromBase64(text: unknown, expectedBytes?: number): Uint8Array<ArrayBuffer> {
  if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 !== 0) throw new PassphraseRefusal(UNREADABLE);
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  if (expectedBytes !== undefined && bytes.length !== expectedBytes) throw new PassphraseRefusal(UNREADABLE);
  return bytes;
}

const UNREADABLE = 'File cadangan berfrasa sandi ini rusak atau tidak lengkap, jadi tidak bisa dibuka.';

/** Problem with a passphrase the user is about to set, or null when it can be used. */
export function passphraseProblem(passphrase: string, repeat: string): string | null {
  if (passphrase.length < PASSPHRASE_MIN_LENGTH) return `Frasa sandi minimal ${PASSPHRASE_MIN_LENGTH} karakter.`;
  if (passphrase.length > PASSPHRASE_MAX_LENGTH) return `Frasa sandi maksimal ${PASSPHRASE_MAX_LENGTH} karakter.`;
  if (passphrase !== passphrase.trim()) return 'Frasa sandi tidak boleh diawali atau diakhiri spasi.';
  if (passphrase !== repeat) return 'Kedua frasa sandi belum sama.';
  return null;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number, usage: KeyUsage): Promise<CryptoKey> {
  const api = subtle();
  const material = await api.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return api.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

/** Wraps backup text in the passphrase envelope. The result is JSON text, the same kind of file as a plain backup. */
export async function encryptBackup(text: string, passphrase: string, iterations = PASSPHRASE_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES)), iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, iterations, 'encrypt');
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  return JSON.stringify({ app: ENCRYPTED_BACKUP_APP, version: VERSION, kdf: 'PBKDF2-SHA-256', iterations, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(data) });
}

/** True when the text is a passphrase envelope (of any version); cheap enough to run on every chosen file. */
export function isEncryptedBackup(text: string): boolean {
  if (!text.trimStart().startsWith('{') || !text.includes(ENCRYPTED_BACKUP_APP)) return false;
  try { return (JSON.parse(text) as { app?: unknown } | null)?.app === ENCRYPTED_BACKUP_APP; } catch { return false; }
}

/** Opens an envelope. A wrong passphrase and a damaged file are told apart only as far as the file shows it. */
export async function decryptBackup(text: string, passphrase: string): Promise<string> {
  if (text.length > MAX_ENCRYPTED_BACKUP_BYTES) throw new PassphraseRefusal('Ukuran file cadangan berfrasa sandi terlalu besar untuk dipulihkan.');
  let file: Record<string, unknown>;
  try { file = JSON.parse(text); } catch { throw new PassphraseRefusal(UNREADABLE); }
  if (!file || typeof file !== 'object' || file.app !== ENCRYPTED_BACKUP_APP) throw new PassphraseRefusal(UNREADABLE);
  rejectNewerVersion(file.version, VERSION);
  if (file.version !== VERSION || file.kdf !== 'PBKDF2-SHA-256' || Object.keys(file).some(key => !(FIELDS as readonly string[]).includes(key))) throw new PassphraseRefusal(UNREADABLE);
  const iterations = file.iterations;
  if (typeof iterations !== 'number' || !Number.isSafeInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new PassphraseRefusal(UNREADABLE);
  const salt = fromBase64(file.salt, SALT_BYTES), iv = fromBase64(file.iv, IV_BYTES), data = fromBase64(file.data);
  if (data.length < TAG_BYTES) throw new PassphraseRefusal(UNREADABLE);
  const key = await deriveKey(passphrase, salt, iterations, 'decrypt');
  let plain: ArrayBuffer;
  try { plain = await subtle().decrypt({ name: 'AES-GCM', iv }, key, data); } catch { throw new PassphraseRefusal(WRONG_PASSPHRASE); }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(plain); } catch { throw new PassphraseRefusal(UNREADABLE); }
}
