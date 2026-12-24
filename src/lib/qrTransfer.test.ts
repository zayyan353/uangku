import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { describe, expect, it } from 'vitest';
import { createQrReceiver, encodeQrTransfer, formatCodeList, parseCodeList, QR_PIECE_BYTES, QR_PIECES_PER_CODE, qrCodeCount, qrFramePath } from './qrTransfer';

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
    const frames = set.frames('biasa');
    expect(frames.length).toBeGreaterThan(2);
    expect(frames.every(frame => frame.length <= QR_PIECE_BYTES * QR_PIECES_PER_CODE.biasa + 17)).toBe(true);
    const receiver = createQrReceiver();
    expect(await receiver.add(bytesOf('https://contoh.invalid/'))).toEqual({ state: 'other' });
    const order = frames.map((_, i) => i).reverse();
    expect(await receiver.add(bytesOf(frames[order[0]]))).toMatchObject({ state: 'progress', got: 1, total: frames.length });
    expect(await receiver.add(bytesOf(frames[order[0]]))).toMatchObject({ state: 'repeat', got: 1, total: frames.length });
    let last;
    for (const i of order.slice(1)) last = await receiver.add(bytesOf(frames[i]));
    expect(last).toEqual({ state: 'done', text });
  });

  it('refuses frames of a second transfer and a payload that does not match its hash', async () => {
    const one = await encodeQrTransfer(syntheticBackup(300)), two = await encodeQrTransfer(syntheticBackup(301));
    const receiver = createQrReceiver();
    await receiver.add(bytesOf(one.frames('biasa')[0]));
    expect(await receiver.add(bytesOf(two.frames('biasa')[1]))).toMatchObject({ state: 'failed', restart: false });
    // What was read of the first transfer is kept.
    expect(await receiver.add(bytesOf(one.frames('biasa')[0]))).toMatchObject({ state: 'repeat', got: 1 });

    const tampered = createQrReceiver();
    const frames = one.frames('biasa').map(bytesOf);
    frames[0][20] ^= 0xff;
    let result;
    for (const frame of frames) result = await tampered.add(frame);
    expect(result).toEqual({ state: 'failed', message: 'Isi kode QR tidak cocok setelah digabung. Mulai pindai lagi dari awal.', restart: true });
  });

  it('draws frames that a camera reader decodes to the same bytes', async () => {
    const set = await encodeQrTransfer(syntheticBackup(200));
    for (const frame of [set.frames('biasa')[0], set.frames('besar').at(-1)!]) {
      expect(scan(frame)?.binaryData).toEqual(bytesOf(frame));
      const { size, path } = qrFramePath(frame);
      expect(size).toBeGreaterThan(21);
      expect(path).toMatch(/^M\d+ \d+h\d+v1H\d+z/);
    }
  });

  it('MW-356a: keeps what was read when the sender switches between dense and big codes', async () => {
    const text = syntheticBackup(500);
    const set = await encodeQrTransfer(text);
    const dense = set.frames('biasa'), big = set.frames('besar');
    expect(dense).toHaveLength(qrCodeCount(set.pieces, 'biasa'));
    expect(big).toHaveLength(set.pieces);
    expect(big.length).toBeGreaterThan(dense.length);
    const receiver = createQrReceiver();
    // Half the dense codes, then the rest as big codes: nothing read is lost and the count follows the new size.
    const half = Math.floor(dense.length / 2);
    for (let i = 0; i < half; i++) await receiver.add(bytesOf(dense[i]));
    const switched = await receiver.add(bytesOf(big[0]));
    expect(switched).toMatchObject({ state: 'repeat', got: half * QR_PIECES_PER_CODE.biasa, total: big.length });
    let last;
    for (let i = half * QR_PIECES_PER_CODE.biasa; i < big.length; i++) last = await receiver.add(bytesOf(big[i]));
    expect(last).toEqual({ state: 'done', text });
  });

  it('MW-356a: lists the codes still missing, in the numbering the sender shows', async () => {
    const set = await encodeQrTransfer(syntheticBackup(300));
    const frames = set.frames('biasa');
    const receiver = createQrReceiver();
    let result;
    for (let i = 0; i < frames.length; i++) if (i !== 2 && i !== 5 && i !== 6) result = await receiver.add(bytesOf(frames[i]));
    expect(result).toMatchObject({ state: 'progress', got: frames.length - 3, total: frames.length, missing: [2, 5, 6] });
    expect(formatCodeList([2, 5, 6])).toBe('3, 6–7');
    expect(parseCodeList('3, 6–7', frames.length)).toEqual([2, 5, 6]);
    expect(parseCodeList('6-7 3 3 999 x', frames.length)).toEqual([2, 5, 6]);
    expect(parseCodeList('', frames.length)).toEqual([]);
  });

  it('MW-356a: refuses a code whose length does not fit its pieces', async () => {
    const set = await encodeQrTransfer(syntheticBackup(300));
    const receiver = createQrReceiver();
    expect(await receiver.add(bytesOf(set.frames('biasa')[0]).slice(0, -1))).toEqual({ state: 'other' });
  });

  it('MW-356a: a "Kamera jelek" code is still read off a blurred, dim, low-resolution camera picture; a dense one is not', async () => {
    const set = await encodeQrTransfer(syntheticBackup(600));
    // A made-up camera picture: the code spans 220 px of a 320 px frame, either slightly blurred in a dim room (dark
    // 80, light 150 instead of black on white) or more blurred in good light.
    const camera = (frame: string, radius: number, dark: number, light: number) => {
      const code = qrcode(0, 'L');
      code.addData(frame, 'Byte');
      code.make();
      const modules = code.getModuleCount(), side = modules + 8, size = 320, span = 220, from = (size - span) / 2;
      const grey = new Float32Array(size * size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const row = Math.floor((y - from) / span * side) - 4, col = Math.floor((x - from) / span * side) - 4;
        grey[y * size + x] = row >= 0 && col >= 0 && row < modules && col < modules && code.isDark(row, col) ? dark : light;
      }
      const blurred = new Float32Array(size * size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let sum = 0, n = 0;
        for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
          const yy = Math.min(size - 1, Math.max(0, y + dy)), xx = Math.min(size - 1, Math.max(0, x + dx));
          sum += grey[yy * size + xx]; n++;
        }
        blurred[y * size + x] = sum / n;
      }
      const pixels = new Uint8ClampedArray(size * size * 4);
      for (let i = 0; i < size * size; i++) pixels.fill(blurred[i], i * 4, i * 4 + 3), pixels[i * 4 + 3] = 255;
      return jsQR(pixels, size, size, { inversionAttempts: 'dontInvert' });
    };
    const big = set.frames('besar')[1], usual = set.frames('biasa')[1], dense = set.frames('padat')[1];
    for (const [radius, dark, light] of [[1, 80, 150], [2, 0, 255]]) {
      expect(camera(big, radius, dark, light)?.binaryData).toEqual(bytesOf(big));
      expect(camera(dense, radius, dark, light)).toBeNull();
    }
    // MW-356b: "Biasa" is read off a picture that is blurred or dim, one at a time; blurred and dim together is left
    // to "Kamera jelek".
    expect(camera(usual, 1, 80, 150)?.binaryData).toEqual(bytesOf(usual));
    expect(camera(usual, 1, 0, 255)?.binaryData).toEqual(bytesOf(usual));
  });
});
