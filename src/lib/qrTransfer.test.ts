import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { describe, expect, it } from 'vitest';
import { createQrReceiver, encodeQrTransfer, QR_FRAME_BYTES, qrFramePath } from './qrTransfer';

// Synthetic text only: a made-up backup body with enough variety that deflate cannot shrink it to one frame.
function syntheticBackup(rows: number): string {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
  const entries = Array.from({ length: rows }, (_, i) => ({ id: `contoh-${i}-${next().toString(36)}`, amount: next() % 900_000, note: `Catatan contoh ${next().toString(36)}` }));
  return JSON.stringify({ app: 'uangku', kind: 'contoh', entries });
}
const bytesOf = (frame: string) => Array.from(frame, char => char.charCodeAt(0));

/** Draws one frame the way a screen shows it (4px modules, 4-module quiet zone) and reads it back with jsQR. */
function scan(frame: string) {
  const code = qrcode(0, 'L');
  code.addData(frame, 'Byte');
  code.make();
  const modules = code.getModuleCount(), scale = 4, quiet = 4, side = (modules + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const row = Math.floor(y / scale) - quiet, col = Math.floor(x / scale) - quiet;
    if (row >= 0 && col >= 0 && row < modules && col < modules && code.isDark(row, col)) pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
  }
  return jsQR(pixels, side, side);
}

describe('MW-325a: moving a backup with QR codes', () => {
  it('splits a backup into frames and joins them back in any order, ignoring repeats and other codes', async () => {
    const text = syntheticBackup(400);
    const set = await encodeQrTransfer(text);
    expect(set.frames.length).toBeGreaterThan(2);
    expect(set.frames.every(frame => frame.length <= QR_FRAME_BYTES + 15)).toBe(true);
    const receiver = createQrReceiver();
    expect(await receiver.add(bytesOf('https://contoh.invalid/'))).toEqual({ state: 'other' });
    const order = set.frames.map((_, i) => i).reverse();
    expect(await receiver.add(bytesOf(set.frames[order[0]]))).toEqual({ state: 'progress', got: 1, total: set.frames.length });
    expect(await receiver.add(bytesOf(set.frames[order[0]]))).toEqual({ state: 'repeat', got: 1, total: set.frames.length });
    let last;
    for (const i of order.slice(1)) last = await receiver.add(bytesOf(set.frames[i]));
    expect(last).toEqual({ state: 'done', text });
  });

  it('refuses frames of a second transfer and a payload that does not match its hash', async () => {
    const one = await encodeQrTransfer(syntheticBackup(300)), two = await encodeQrTransfer(syntheticBackup(301));
    const receiver = createQrReceiver();
    await receiver.add(bytesOf(one.frames[0]));
    expect(await receiver.add(bytesOf(two.frames[1]))).toMatchObject({ state: 'failed' });

    const tampered = createQrReceiver();
    const frames = one.frames.map(bytesOf);
    frames[0][20] ^= 0xff;
    let result;
    for (const frame of frames) result = await tampered.add(frame);
    expect(result).toEqual({ state: 'failed', message: 'Isi kode QR tidak cocok setelah digabung. Mulai pindai lagi dari awal.' });
  });

  it('draws frames that a camera reader decodes to the same bytes', async () => {
    const set = await encodeQrTransfer(syntheticBackup(200));
    for (const frame of [set.frames[0], set.frames.at(-1)!]) {
      expect(scan(frame)?.binaryData).toEqual(bytesOf(frame));
      const { size, path } = qrFramePath(frame);
      expect(size).toBeGreaterThan(21);
      expect(path).toMatch(/^M\d+ \d+h\d+v1H\d+z/);
    }
  });
});
