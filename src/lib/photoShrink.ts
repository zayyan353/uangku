/**
 * MW-345b (idea 112): shrinks a picture in the browser before it is kept as a receipt photo.
 *
 * The picture is drawn again on a canvas and saved as JPEG, first at the largest size and a good quality,
 * then at lower qualities and smaller sizes until it fits in PHOTO_MAX_BYTES. Drawing it again also drops the
 * camera's hidden details (place, time, phone model), so they never reach the backup file. Nothing leaves
 * the browser.
 */
import { fitWithin, PHOTO_MAX_BYTES, PHOTO_MAX_SIDE } from './receiptPhotos';

/** The JPEG qualities tried in turn at each size. */
const QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42];
/** The longest sides tried when even the lowest quality is too big. */
const SIDES = [PHOTO_MAX_SIDE, 1200, 900, 640];
/** A picture larger than this is refused before it is read, so a phone is not asked to decode a huge file. */
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

export interface ShrunkPhoto { type: 'image/jpeg'; data: string; width: number; height: number }

async function decode(file: Blob): Promise<ImageBitmap> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('Gambar ini belum bisa dibaca browser. Coba foto JPEG atau PNG.'); }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Foto belum bisa dikecilkan di browser ini.')), 'image/jpeg', quality));
}

async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(text);
}

export async function shrinkPhoto(file: Blob, doc: Document = document): Promise<ShrunkPhoto> {
  if (!file.type.startsWith('image/')) throw new Error('Pilih file gambar, misalnya foto struk.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('Gambar ini lebih dari 25 MB. Pilih foto yang lebih kecil.');
  const bitmap = await decode(file);
  try {
    for (const side of SIDES) {
      const size = fitWithin(bitmap.width, bitmap.height, side);
      const canvas = doc.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Foto belum bisa dikecilkan di browser ini.');
      // A white page under a transparent PNG, so the JPEG is not black where the picture was clear.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      for (const quality of QUALITIES) {
        const blob = await toBlob(canvas, quality);
        if (blob.size <= PHOTO_MAX_BYTES) return { type: 'image/jpeg', data: await base64Of(blob), ...size };
      }
    }
  } finally { bitmap.close(); }
  throw new Error('Foto ini belum bisa dikecilkan sampai 200 KB. Coba potong bagian yang tidak perlu dulu.');
}
