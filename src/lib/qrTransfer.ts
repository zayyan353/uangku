import { deflateSync, Inflate, strFromU8, strToU8 } from 'fflate';
import qrcode from 'qrcode-generator';

/**
 * MW-325a: a full backup moved to another device as a run of QR codes, offline. The sender deflates the backup
 * text and cuts it into frames; the receiver collects them in any order and checks the whole against its
 * SHA-256 before handing the text to the usual restore. Nothing leaves either device.
 *
 * MW-356a: the payload is cut into fixed pieces of QR_PIECE_BYTES, and a code carries one or more whole pieces,
 * so the sender can switch between smaller dense codes and bigger sparse ones without the receiver losing what it
 * has read. Frame bytes: "UQ" · version 2 · 8 bytes of the payload's SHA-256 · piece count (u16) · first piece
 * (u16) · pieces in this code (u8) · pieces per code at this size (u8) · data.
 */
const MAGIC_0 = 0x55, MAGIC_1 = 0x51, VERSION = 2;
const HEADER = 2 + 1 + 8 + 2 + 2 + 1 + 1;
/** Raw bytes per piece: one piece makes a version 7 code (45 modules), still read off a blurred, dim camera picture. */
export const QR_PIECE_BYTES = 120;
/**
 * "padat": 6 pieces, a version 18 code like MW-325a's, fewest codes for a sharp camera; "biasa": 2 pieces, a version
 * 10 code, still read off a camera picture that is blurred or dim (MW-356b: 3 pieces, version 13, was read off
 * neither); "besar" (Kamera jelek): 1 piece, a version 7 code, read off a picture that is blurred and dim at once.
 */
export type QrDensity = 'padat' | 'biasa' | 'besar';
export const QR_PIECES_PER_CODE: Record<QrDensity, number> = { padat: 6, biasa: 2, besar: 1 };
/** 12000 pieces × 120 bytes ≈ 1.4 MiB compressed, far above a real ledger; a larger set is refused, not cut. */
const QR_MAX_PIECES = 12000;
/** The text a restore accepts, so a receiver never inflates more than the file picker would read. */
const MAX_TEXT_BYTES = 32 * 1024 * 1024;

export interface QrFrameSet {
  /** First 8 bytes of the deflated payload's SHA-256, as hex: one transfer, so codes of two transfers never mix. */
  id: string;
  /** Size of the deflated payload, in bytes. */
  bytes: number;
  pieces: number;
  /** Each code of one density as a binary string (one char per byte), ready for a QR code in byte mode. */
  frames: (density: QrDensity) => string[];
}

const hex = (bytes: Uint8Array) => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const binary = (bytes: Uint8Array) => { let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return text; };

async function digest(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

/** How many codes a payload of `pieces` pieces takes at one density. */
export const qrCodeCount = (pieces: number, density: QrDensity) => Math.ceil(pieces / QR_PIECES_PER_CODE[density]);

/** Splits backup text into codes. Throws a message for the owner when the backup is too large for codes. */
export async function encodeQrTransfer(text: string): Promise<QrFrameSet> {
  const payload = deflateSync(strToU8(text), { level: 9 });
  const pieces = Math.max(1, Math.ceil(payload.length / QR_PIECE_BYTES));
  if (pieces > QR_MAX_PIECES) throw new RangeError('Datanya terlalu besar untuk dipindah lewat kode QR. Pakai file cadangan saja.');
  const hash = (await digest(payload)).slice(0, 8);
  const cache = new Map<QrDensity, string[]>();
  const frames = (density: QrDensity) => {
    const known = cache.get(density);
    if (known) return known;
    const per = QR_PIECES_PER_CODE[density];
    const list = Array.from({ length: qrCodeCount(pieces, density) }, (_, code) => {
      const first = code * per, count = Math.min(per, pieces - first);
      const data = payload.subarray(first * QR_PIECE_BYTES, (first + count) * QR_PIECE_BYTES);
      const frame = new Uint8Array(HEADER + data.length);
      frame.set([MAGIC_0, MAGIC_1, VERSION], 0);
      frame.set(hash, 3);
      frame.set([pieces >> 8, pieces & 0xff, first >> 8, first & 0xff, count, per], 11);
      frame.set(data, HEADER);
      return binary(frame);
    });
    cache.set(density, list);
    return list;
  };
  return { id: hex(hash), bytes: payload.length, pieces, frames };
}

/**
 * MW-356a: reads the code numbers the receiver says are missing, as "3, 7, 12-15". Numbers out of range are left
 * out; an empty or unreadable list gives an empty array, which means "all codes".
 */
export function parseCodeList(text: string, count: number): number[] {
  const out = new Set<number>();
  for (const part of text.split(/[,;\s]+/)) {
    const match = /^(\d+)(?:[-–](\d+))?$/.exec(part.trim());
    if (!match) continue;
    const from = Number(match[1]), to = Number(match[2] ?? match[1]);
    for (let n = Math.max(1, Math.min(from, to)); n <= Math.min(count, Math.max(from, to)); n++) out.add(n - 1);
  }
  return [...out].sort((a, b) => a - b);
}

/** MW-356a: code numbers (1-based) as short ranges, "3, 7, 12–15", for the owner to read out to the sender. */
export function formatCodeList(indexes: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < indexes.length; i++) {
    let j = i;
    while (j + 1 < indexes.length && indexes[j + 1] === indexes[j] + 1) j++;
    parts.push(j === i ? `${indexes[i] + 1}` : `${indexes[i] + 1}–${indexes[j] + 1}`);
    i = j;
  }
  return parts.join(', ');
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
  | { state: 'repeat' | 'progress'; got: number; total: number; missing: number[] }
  | { state: 'done'; text: string }
  /** `restart`: what was read cannot be used, so the next scan starts from nothing. */
  | { state: 'failed'; message: string; restart: boolean };

/**
 * Collects codes from the camera. The first Uangku code fixes the transfer; codes of another one are refused
 * with a message, so two senders side by side cannot mix. Codes that are not Uangku's are ignored. What has been
 * read is kept by piece, so a missed code, a paused camera or a change of code size never starts the reading over.
 * Progress is counted in codes of the size the sender shows now.
 */
export function createQrReceiver() {
  let id = '', pieces = 0, per = 1, finished = false;
  const parts = new Map<number, Uint8Array>();
  const status = () => {
    const total = Math.ceil(pieces / per), missing: number[] = [];
    for (let code = 0; code < total; code++) {
      for (let piece = code * per; piece < Math.min(pieces, (code + 1) * per); piece++) {
        if (!parts.has(piece)) { missing.push(code); break; }
      }
    }
    return { got: total - missing.length, total, missing };
  };
  return {
    get got() { return parts.size; },
    get total() { return pieces; },
    async add(bytes: ArrayLike<number>): Promise<QrScanResult> {
      if (finished) return { state: 'repeat', ...status() };
      if (bytes.length <= HEADER || bytes[0] !== MAGIC_0 || bytes[1] !== MAGIC_1) return { state: 'other' };
      if (bytes[2] !== VERSION) return { state: 'failed', message: 'Kode QR ini dari versi Uangku lain. Perbarui Uangku di kedua perangkat, lalu coba lagi.', restart: !id };
      const frame = Uint8Array.from(bytes);
      const frameId = hex(frame.subarray(3, 11));
      const count = frame[11] << 8 | frame[12], first = frame[13] << 8 | frame[14], inCode = frame[15], size = frame[16];
      const data = frame.subarray(HEADER);
      if (count < 1 || count > QR_MAX_PIECES || inCode < 1 || inCode > size || first % size || first + inCode > count) return { state: 'other' };
      // Every piece is full but the payload's last one, which holds 1 to QR_PIECE_BYTES bytes.
      const full = (inCode - 1) * QR_PIECE_BYTES;
      if (first + inCode < count ? data.length !== inCode * QR_PIECE_BYTES : data.length <= full || data.length > full + QR_PIECE_BYTES) return { state: 'other' };
      if (!id) { id = frameId; pieces = count; }
      else if (frameId !== id || count !== pieces) {
        return { state: 'failed', message: 'Ada kode QR dari pengiriman lain. Tutup salah satu layar pengirim, lalu pindai lagi. Kode yang sudah terbaca tetap tersimpan.', restart: false };
      }
      // Progress is counted in codes of the size the sender shows now.
      per = size;
      let fresh = false;
      for (let i = 0; i < inCode; i++) {
        if (parts.has(first + i)) continue;
        parts.set(first + i, data.slice(i * QR_PIECE_BYTES, (i + 1) * QR_PIECE_BYTES));
        fresh = true;
      }
      if (parts.size < pieces) return { state: fresh ? 'progress' : 'repeat', ...status() };
      finished = true;
      const length = [...parts.values()].reduce((sum, part) => sum + part.length, 0);
      const payload = new Uint8Array(length);
      let offset = 0;
      for (let i = 0; i < pieces; i++) { const part = parts.get(i)!; payload.set(part, offset); offset += part.length; }
      if (hex((await digest(payload)).slice(0, 8)) !== id) {
        return { state: 'failed', message: 'Isi kode QR tidak cocok setelah digabung. Mulai pindai lagi dari awal.', restart: true };
      }
      try {
        return { state: 'done', text: strFromU8(inflateBounded(payload)) };
      } catch {
        return { state: 'failed', message: 'Isi kode QR tidak dapat dibuka. Mulai pindai lagi dari awal.', restart: true };
      }
    },
  };
}
