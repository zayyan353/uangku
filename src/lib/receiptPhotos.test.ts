import { describe, expect, it } from 'vitest';
import { attachPhoto, base64Bytes, fitWithin, PHOTO_MAX_BYTES, photosFor, photosOfEntries, photoSpaceText, removePhoto, serializeReceiptPhotos, validateReceiptPhotos, type ReceiptPhoto } from './receiptPhotos';

// Synthetic pictures only: a JPEG start and filler bytes, never a real receipt.
const jpeg = (size = 1_000) => '/9j/' + 'A'.repeat(Math.ceil((size * 4 / 3 - 4) / 4) * 4);
const photo = (id: string, entryId: string, extra: Partial<ReceiptPhoto> = {}): ReceiptPhoto =>
  ({ id, entryId, type: 'image/jpeg', data: jpeg(), width: 900, height: 1200, addedOn: '2026-12-20', ...extra });

describe('MW-345a receipt photos', () => {
  it('validates, sorts and counts a list', () => {
    const rows = validateReceiptPhotos([photo('b', 'kopi'), photo('a', 'beras', { addedOn: '2026-12-21' })]);
    expect(rows.map(row => row.id)).toEqual(['a', 'b']);
    expect(base64Bytes('QUJD')).toBe(3);
    expect(base64Bytes('QUI=')).toBe(2);
    expect(photosFor(rows, 'kopi').map(row => row.id)).toEqual(['b']);
    expect(photosOfEntries(rows, new Set(['kopi'])).map(row => row.id)).toEqual(['b']);
    expect(photoSpaceText(rows)).toMatch(/^Ruang foto terpakai 0,0 dari 24 MiB\.$/);
  });

  it('refuses damaged or oversized photos', () => {
    const bad: unknown[] = [
      {}, [photo('a', 'x', { type: 'image/gif' as never })], [photo('a', 'x', { data: 'bukan base64!' })],
      [photo('a', 'x', { data: 'iVBORw0KGgoAAAAA' })], [photo('a', 'x', { width: 4000 })],
      [photo('a', 'x', { addedOn: '2026-13-01' })], [{ ...photo('a', 'x'), extra: 1 }],
      [photo('a', 'x'), photo('a', 'y')], [photo('a', 'x', { data: jpeg(PHOTO_MAX_BYTES + 10) })],
      [photo('a', 'x'), photo('b', 'x'), photo('c', 'x'), photo('d', 'x')],
    ];
    for (const value of bad) expect(() => validateReceiptPhotos(value)).toThrow(/^Foto bukti:/);
    expect(validateReceiptPhotos([photo('p', 'x', { type: 'image/png', data: 'iVBORw0KGgoAAAAA' })])).toHaveLength(1);
  });

  it('attaches at most three photos to one transaction and removes one', () => {
    let rows: ReceiptPhoto[] = [];
    for (const id of ['a', 'b', 'c']) rows = attachPhoto(rows, photo(id, 'kopi'));
    expect(() => attachPhoto(rows, photo('d', 'kopi'))).toThrow('paling banyak 3 foto per transaksi');
    expect(() => attachPhoto(rows, photo('a', 'beras'))).toThrow('id ganda');
    rows = removePhoto(rows, 'b');
    expect(rows.map(row => row.id)).toEqual(['a', 'c']);
  });

  it('writes nothing for no photos and keeps a photo through its codec', () => {
    expect(serializeReceiptPhotos([])).toBeNull();
    expect(serializeReceiptPhotos(null)).toBeNull();
    const text = serializeReceiptPhotos([photo('a', 'kopi')])!;
    expect(validateReceiptPhotos(JSON.parse(text))).toEqual([photo('a', 'kopi')]);
  });

  it('fits a picture inside the longest side without enlarging it', () => {
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(4000, 3000, 900)).toEqual({ width: 900, height: 675 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(() => fitWithin(0, 10)).toThrow();
  });
});
