import { deflateSync, Inflate, strFromU8, strToU8 } from 'fflate';
import qrcode from 'qrcode-generator';

/**
 * MW-325a: a full backup moved to another device as a run of QR codes, offline. The sender deflates the backup
 * text and cuts it into frames; the receiver collects them in any order and checks the whole against its
 * SHA-256 before handing the text to the usual restore. Nothing leaves either device.
 *
 * Frame bytes: "UQ" · version 1 · 8 bytes of the payload's SHA-256 · index (u16) · count (u16) · data.
 */
const MAGIC_0 = 0x55, MAGIC_1 = 0x51, VERSION = 1;
const HEADER = 2 + 1 + 8 + 2 + 2;
/** Raw bytes per frame: a version 20-ish code at level L, readable by a phone camera off a laptop or phone screen. */
export const QR_FRAME_BYTES = 700;
/** 2000 frames × 700 bytes ≈ 1.3 MiB compressed, far above a real ledger; a larger set is refused, not cut. */
const QR_MAX_FRAMES = 2000;
/** The text a restore accepts, so a receiver never inflates more than the file picker would read. */
const MAX_TEXT_BYTES = 32 * 1024 * 1024;

export interface QrFrameSet {
  /** First 8 bytes of the deflated payload's SHA-256, as hex: one transfer, so frames of two codes never mix. */
  id: string;
  /** Each frame as a binary string (one char per byte), ready for a QR code in byte mode. */
  frames: string[];
}

const hex = (bytes: Uint8Array) => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const binary = (bytes: Uint8Array) => { let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return text; };

async function digest(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

/** Splits backup text into frames. Throws a message for the owner when the backup is too large for codes. */
export async function encodeQrTransfer(text: string): Promise<QrFrameSet> {
  const payload = deflateSync(strToU8(text), { level: 9 });
  const count = Math.max(1, Math.ceil(payload.length / QR_FRAME_BYTES));
  if (count > QR_MAX_FRAMES) throw new RangeError('Datanya terlalu besar untuk dipindah lewat kode QR. Pakai file cadangan saja.');
  const hash = (await digest(payload)).slice(0, 8);
  const frames = Array.from({ length: count }, (_, index) => {
    const data = payload.subarray(index * QR_FRAME_BYTES, (index + 1) * QR_FRAME_BYTES);
    const frame = new Uint8Array(HEADER + data.length);
    frame.set([MAGIC_0, MAGIC_1, VERSION], 0);
    frame.set(hash, 3);
    frame.set([index >> 8, index & 0xff, count >> 8, count & 0xff], 11);
    frame.set(data, HEADER);
    return binary(frame);
  });
  return { id: hex(hash), frames };
}

/** The dark modules of one frame's QR code, as one SVG path in module units, plus its size. */
export function qrFramePath(frame: string): { size: number; path: string } {
  const code = qrcode(0, 'L');
  code.addData(frame, 'Byte');
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!code.isDark(row, col)) continue;
      // Neighbouring dark modules on a row are one run, so the path stays short.
      let end = col;
      while (end + 1 < size && code.isDark(row, end + 1)) end++;
      path += `M${col} ${row}h${end - col + 1}v1H${col}z`;
      col = end;
    }
  }
  return { size, path };
}

/** Inflates in pieces and stops past the restore's size limit, so a crafted code cannot fill the memory. */
function inflateBounded(payload: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const stream = new Inflate(chunk => {
    size += chunk.length;
    if (size > MAX_TEXT_BYTES) throw new RangeError('Isi kode QR terlalu besar.');
    chunks.push(chunk);
  });
  for (let at = 0; at < payload.length; at += 4096) stream.push(payload.subarray(at, at + 4096), at + 4096 >= payload.length);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

export type QrScanResult =
  | { state: 'other' }
  | { state: 'repeat' | 'progress'; got: number; total: number }
  | { state: 'done'; text: string }
  | { state: 'failed'; message: string };

/**
 * Collects frames from the camera. The first Uangku frame fixes the transfer; frames of another one are refused
 * with a message, so two senders side by side cannot mix. Codes that are not Uangku's are ignored.
 */
export function createQrReceiver() {
  let id = '', total = 0, finished = false;
  const parts = new Map<number, Uint8Array>();
  return {
    get got() { return parts.size; },
    get total() { return total; },
    async add(bytes: ArrayLike<number>): Promise<QrScanResult> {
      if (finished) return { state: 'repeat', got: parts.size, total };
      if (bytes.length <= HEADER || bytes[0] !== MAGIC_0 || bytes[1] !== MAGIC_1) return { state: 'other' };
      if (bytes[2] !== VERSION) return { state: 'failed', message: 'Kode QR ini dari versi Uangku lain. Perbarui Uangku di kedua perangkat, lalu coba lagi.' };
      const frame = Uint8Array.from(bytes);
      const frameId = hex(frame.subarray(3, 11));
      const index = frame[11] << 8 | frame[12], count = frame[13] << 8 | frame[14];
      if (count < 1 || count > QR_MAX_FRAMES || index >= count) return { state: 'other' };
      if (!id) { id = frameId; total = count; }
      else if (frameId !== id || count !== total) {
        return { state: 'failed', message: 'Ada kode QR dari pengiriman lain. Tutup salah satu layar pengirim, lalu mulai pindai lagi.' };
      }
      if (parts.has(index)) return { state: 'repeat', got: parts.size, total };
      parts.set(index, frame.slice(HEADER));
      if (parts.size < total) return { state: 'progress', got: parts.size, total };
      finished = true;
      const length = [...parts.values()].reduce((sum, part) => sum + part.length, 0);
      const payload = new Uint8Array(length);
      let offset = 0;
      for (let i = 0; i < total; i++) { const part = parts.get(i)!; payload.set(part, offset); offset += part.length; }
      if (hex((await digest(payload)).slice(0, 8)) !== id) {
        return { state: 'failed', message: 'Isi kode QR tidak cocok setelah digabung. Mulai pindai lagi dari awal.' };
      }
      try {
        return { state: 'done', text: strFromU8(inflateBounded(payload)) };
      } catch {
        return { state: 'failed', message: 'Isi kode QR tidak dapat dibuka. Mulai pindai lagi dari awal.' };
      }
    },
  };
}
