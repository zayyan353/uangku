import { isValidDate } from './finance';

/**
 * MW-345a (idea 112) “Foto bukti”: a photo of a receipt or a transfer slip attached to a transaction.
 *
 * The browser shrinks each picture before it is kept (MW-345b), so one photo is at most PHOTO_MAX_BYTES.
 * Photos live in IndexedDB, not in the 8 MiB ledger storage, and are written into “Cadangkan semuanya” as
 * base64, as the owner chose (“Ikut cadangan utama”). A restore file may be 32 MiB in all, so the photos
 * together stay under PHOTOS_LIMIT and leave room for the ledger and the other sections.
 *
 * Example: a coffee receipt of 1200×1600 pixels becomes a JPEG of 900×1200 pixels and about 140 KB,
 * attached to the transaction “Kopi”. Deleting the transaction leaves the photo out of the next backup.
 */
export interface ReceiptPhoto {
  id: string;
  /** The id of the transaction the photo belongs to. */
  entryId: string;
  type: PhotoType;
  /** The picture's bytes, base64 without a data: prefix. */
  data: string;
  width: number;
  height: number;
  /** The day the photo was attached. */
  addedOn: string;
}

type PhotoType = 'image/jpeg' | 'image/webp' | 'image/png';

const PHOTO_TYPES: readonly PhotoType[] = ['image/jpeg', 'image/webp', 'image/png'];
/** The most one shrunk photo may weigh, in bytes. */
export const PHOTO_MAX_BYTES = 200 * 1024;
/** The longest side a kept photo may have, in pixels. */
export const PHOTO_MAX_SIDE = 1600;
/** All photos together, as JSON in the backup file. */
export const PHOTOS_LIMIT = 24 * 1024 * 1024;
export const PHOTOS_PER_ENTRY = 3;
const MAX_PHOTOS = 600;
const FIELDS = ['id', 'entryId', 'type', 'data', 'width', 'height', 'addedOn'] as const;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Foto bukti: ${detail}`);
}

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

/** Bytes held by a base64 text, padding taken off. */
export function base64Bytes(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return data.length / 4 * 3 - padding;
}

/** Checks the first bytes, so a photo marked JPEG really is one and a file of another kind is never shown. */
function matchesType(data: string, type: PhotoType): boolean {
  const head = data.slice(0, 16);
  if (type === 'image/jpeg') return head.startsWith('/9j/');
  if (type === 'image/png') return head.startsWith('iVBORw0KGgo');
  return head.startsWith('UklGR') && atobSafe(data.slice(0, 16)).slice(8, 12) === 'WEBP';
}

function atobSafe(text: string): string {
  try { return atob(text); } catch { return ''; }
}

function validPhoto(record: Record<string, unknown>): ReceiptPhoto {
  if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
  const { id, entryId, type, data, width, height, addedOn } = record;
  if (typeof id !== 'string' || !ID.test(id)) throw invalid('id tidak valid.');
  if (typeof entryId !== 'string' || !entryId || entryId.length > 200 || /[\u0000-\u001f\u007f]/.test(entryId)) throw invalid('transaksi tidak valid.');
  if (typeof type !== 'string' || !(PHOTO_TYPES as readonly string[]).includes(type)) throw invalid('jenis gambar tidak dikenal.');
  if (typeof data !== 'string' || !data || data.length % 4 !== 0 || !BASE64.test(data)) throw invalid('isi gambar tidak valid.');
  if (base64Bytes(data) > PHOTO_MAX_BYTES) throw invalid('satu foto paling besar 200 KB.');
  if (!matchesType(data, type as PhotoType)) throw invalid('isi gambar tidak sesuai jenisnya.');
  for (const side of [width, height]) {
    if (typeof side !== 'number' || !Number.isSafeInteger(side) || side < 1 || side > PHOTO_MAX_SIDE) throw invalid('ukuran gambar tidak valid.');
  }
  if (typeof addedOn !== 'string' || !isValidDate(addedOn)) throw invalid('tanggal tidak valid.');
  return { id, entryId, type: type as PhotoType, data, width: width as number, height: height as number, addedOn };
}

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateReceiptPhotos(value: unknown): ReceiptPhoto[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_PHOTOS) throw invalid(`paling banyak ${MAX_PHOTOS} foto.`);
  const ids = new Set<string>(), perEntry = new Map<string, number>();
  const rows = value.map((item: unknown) => {
    const photo = validPhoto(plainRecord(item));
    if (ids.has(photo.id)) throw invalid('id ganda.');
    ids.add(photo.id);
    const count = (perEntry.get(photo.entryId) ?? 0) + 1;
    if (count > PHOTOS_PER_ENTRY) throw invalid(`paling banyak ${PHOTOS_PER_ENTRY} foto per transaksi.`);
    perEntry.set(photo.entryId, count);
    return photo;
  });
  return sortPhotos(rows);
}

function sortPhotos(rows: ReceiptPhoto[]): ReceiptPhoto[] {
  return [...rows].sort((a, b) => a.entryId < b.entryId ? -1 : a.entryId > b.entryId ? 1
    : a.addedOn < b.addedOn ? -1 : a.addedOn > b.addedOn ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** The JSON size of the photos, as the backup file counts it. */
function photosJsonBytes(rows: readonly ReceiptPhoto[]): number {
  return rows.length ? JSON.stringify(rows).length : 0;
}

/** The section for “Cadangkan semuanya”, or null when there is nothing to keep. */
export function serializeReceiptPhotos(rows: readonly ReceiptPhoto[] | null): string | null {
  if (!rows?.length) return null;
  const valid = validateReceiptPhotos(rows);
  const text = JSON.stringify(valid);
  if (text.length > PHOTOS_LIMIT) throw invalid('semua foto bersama melewati 24 MiB.');
  return text;
}

/** The photos whose transaction still exists, so a deleted transaction's photo is left out of the backup. */
export function photosOfEntries(rows: readonly ReceiptPhoto[], entryIds: ReadonlySet<string>): ReceiptPhoto[] {
  return rows.filter(photo => entryIds.has(photo.entryId));
}

export function photosFor(rows: readonly ReceiptPhoto[], entryId: string): ReceiptPhoto[] {
  return rows.filter(photo => photo.entryId === entryId);
}

/** Adds a photo. Refuses a fourth photo on one transaction and a photo that would push the total past the limit. */
export function attachPhoto(rows: readonly ReceiptPhoto[], photo: ReceiptPhoto): ReceiptPhoto[] {
  if (photosFor(rows, photo.entryId).length >= PHOTOS_PER_ENTRY) throw invalid(`paling banyak ${PHOTOS_PER_ENTRY} foto per transaksi.`);
  if (rows.some(row => row.id === photo.id)) throw invalid('id ganda.');
  const next = validateReceiptPhotos([...rows, photo]);
  if (photosJsonBytes(next) > PHOTOS_LIMIT) throw invalid('ruang foto sudah penuh. Hapus foto lama dulu sebelum menambah yang baru.');
  return next;
}

export function removePhoto(rows: readonly ReceiptPhoto[], id: string): ReceiptPhoto[] {
  return rows.filter(photo => photo.id !== id);
}

/** The size to draw a picture at: the longest side at most `maxSide`, the shape kept, never enlarged. */
export function fitWithin(width: number, height: number, maxSide = PHOTO_MAX_SIDE): { width: number; height: number } {
  if (!(width > 0 && height > 0)) throw invalid('ukuran gambar tidak valid.');
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A photo's share of the space, for the line under the picker: “Ruang foto terpakai 3,1 dari 24 MiB.” */
export function photoSpaceText(rows: readonly ReceiptPhoto[]): string {
  const mib = photosJsonBytes(rows) / 1024 / 1024;
  return `Ruang foto terpakai ${mib.toLocaleString('id-ID', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} dari 24 MiB.`;
}
