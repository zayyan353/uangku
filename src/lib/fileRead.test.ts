import { describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import type { Wallet } from './finance';
import { answerFileRead, FILE_READ_TIMEOUT_MESSAGE, performFileRead, readFileInWorker, type FileReadReply, type FileReadRequest, type FileReadWorker } from './fileRead';
import { readGenericTables } from './genericImport';
import { parseJagoStatement } from './jagoStatement';
import { syntheticJagoPdf } from './testing/syntheticPdf';

// Synthetic data only.
const wallet: Wallet = { id: 'jago', name: 'Jago contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 };
const csv = (text: string): ArrayBuffer => Uint8Array.from(strToU8(text)).buffer;
const tables = (text = 'Tanggal;Keterangan\n2026-01-02;Kopi\n'): FileReadRequest & { kind: 'tables' } =>
  ({ kind: 'tables', bytes: csv(text), filename: 'mutasi.csv', separator: ';' });
const jagoBytes = () => Uint8Array.from(syntheticJagoPdf([
  { date: '01 Jan 2026', time: '08.00', party: ['Pemindahan dari Akun', 'Lama'], title: ['Pemindahan dari Akun', 'Lama'], id: ['11111111'], amount: '+1.000,50', balance: '1.000,50' },
  { date: '03 Jan 2026', time: '10.05', party: ['PENJUAL CONTOH'], partyDetail: ['BCA 0000111122'], title: ['Transfer Keluar'], id: ['26003T000001'], amount: '-500', balance: '500,50' },
])).buffer;
const xlsx = (): ArrayBuffer => Uint8Array.from(zipSync({
  'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row><c t="inlineStr"><is><t>Tanggal</t></is></c><c><v>12.5</v></c><c><f>1+1</f><v>2</v></c></row></sheetData></worksheet>'),
})).buffer;

/** Stands in for a Worker: `run` decides what happens after the request is posted. */
function fakeWorker(run: (request: FileReadRequest, emit: { message(reply: FileReadReply): void; error(): void; messageerror(): void }) => void) {
  const listeners: Record<string, ((event: never) => void)[]> = {};
  const fire = (type: string, event: unknown) => listeners[type]?.forEach(listener => listener(event as never));
  const worker = {
    posted: [] as FileReadRequest[], terminated: 0,
    postMessage(message: FileReadRequest) {
      worker.posted.push(message);
      run(message, { message: data => fire('message', { data }), error: () => fire('error', {}), messageerror: () => fire('messageerror', {}) });
    },
    terminate() { worker.terminated += 1; },
    addEventListener(type: string, listener: (event: never) => void) { (listeners[type] ??= []).push(listener); },
  };
  return worker as typeof worker & FileReadWorker;
}
/** A worker that answers like the real one, with the request and the reply copied as postMessage does. */
const workingWorker = () => fakeWorker((request, emit) => queueMicrotask(() => emit.message(structuredClone(answerFileRead(structuredClone(request))))));

describe('reading an import file in a worker', () => {
  it('gives the same tables and preview as reading on the calling thread, after both copies between threads', async () => {
    const worker = workingWorker();
    expect(await readFileInWorker(tables(), { createWorker: () => worker })).toEqual(readGenericTables(csv('Tanggal;Keterangan\n2026-01-02;Kopi\n'), 'mutasi.csv', ';'));
    expect(worker.terminated).toBe(1);
    const sheet = { kind: 'tables', bytes: xlsx(), filename: 'mutasi.xlsx', separator: ',' } as const;
    const read = await readFileInWorker(sheet, { createWorker: workingWorker });
    expect(read).toEqual(readGenericTables(xlsx(), 'mutasi.xlsx'));
    expect(read[0].formulas).toBeInstanceOf(Set);
    const preview = await readFileInWorker({ kind: 'jago', bytes: jagoBytes(), wallet, existing: [] }, { createWorker: workingWorker });
    expect(preview).toEqual(parseJagoStatement(jagoBytes(), wallet, []));
    expect(preview.rows).toHaveLength(2);
  });
  it('keeps the bytes with the caller so the file can be read again', async () => {
    const request = tables();
    await readFileInWorker(request, { createWorker: workingWorker });
    expect(request.bytes.byteLength).toBeGreaterThan(0);
    expect(performFileRead(request)).toHaveLength(1);
  });
  it('rejects with the message of the reader', async () => {
    const empty = { ...tables(), bytes: new ArrayBuffer(0) };
    await expect(readFileInWorker(empty, { createWorker: workingWorker })).rejects.toThrow('Pilih file CSV/XLSX berisi data, maksimal 8 MiB.');
    expect(answerFileRead(empty)).toEqual({ ok: false, message: 'Pilih file CSV/XLSX berisi data, maksimal 8 MiB.' });
    await expect(readFileInWorker({ kind: 'jago', bytes: csv('bukan pdf'), wallet, existing: [] }, { createWorker: workingWorker })).rejects.toBeInstanceOf(Error);
  });
  it('reads on the calling thread when no worker can be started', async () => {
    expect(await readFileInWorker(tables())).toHaveLength(1);
    expect(await readFileInWorker(tables(), { createWorker: () => null })).toHaveLength(1);
    expect(await readFileInWorker(tables(), { createWorker: () => { throw new Error('diblokir'); } })).toHaveLength(1);
    await expect(readFileInWorker({ ...tables(), bytes: new ArrayBuffer(0) })).rejects.toThrow('Pilih file CSV/XLSX berisi data');
  });
  it('reads on the calling thread when the worker fails to load or to exchange messages', async () => {
    for (const failure of ['error', 'messageerror'] as const) {
      const worker = fakeWorker((_, emit) => queueMicrotask(emit[failure]));
      expect(await readFileInWorker(tables(), { createWorker: () => worker })).toHaveLength(1);
      expect(worker.terminated).toBe(1);
    }
    const refuses = fakeWorker(() => { throw new Error('DataCloneError'); });
    expect(await readFileInWorker(tables(), { createWorker: () => refuses })).toHaveLength(1);
    expect(refuses.terminated).toBe(1);
  });
  it('stops a read that never ends and says so', async () => {
    vi.useFakeTimers();
    try {
      const worker = fakeWorker(() => { /* never answers */ });
      const outcome = readFileInWorker(tables(), { createWorker: () => worker, timeoutMs: 1000 }).then(() => 'selesai', (reason: Error) => reason.message);
      await vi.advanceTimersByTimeAsync(999);
      expect(worker.terminated).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(await outcome).toBe(FILE_READ_TIMEOUT_MESSAGE);
      expect(worker.terminated).toBe(1);
    } finally { vi.useRealTimers(); }
  });
  it('stops the worker when the caller cancels, and ignores a late answer', async () => {
    let answer = (_reply: FileReadReply) => {};
    const worker = fakeWorker((_, emit) => { answer = emit.message; });
    const abort = new AbortController();
    const outcome = readFileInWorker(tables(), { createWorker: () => worker, signal: abort.signal });
    abort.abort();
    await expect(outcome).rejects.toThrow('Pembacaan file dibatalkan.');
    expect(worker.terminated).toBe(1);
    answer({ ok: true, value: [] });
    expect(worker.terminated).toBe(1);
    const started = vi.fn(() => worker);
    await expect(readFileInWorker(tables(), { createWorker: started, signal: abort.signal })).rejects.toThrow('Pembacaan file dibatalkan.');
    expect(started).not.toHaveBeenCalled();
  });
});
