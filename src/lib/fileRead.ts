import type { Entry, Wallet } from './finance';
import { readGenericTables, type GenericTable } from './genericImport';
import { parseZiraatWorkbook, type ImportPreview } from './importer';
import { parseJagoStatement } from './jagoStatement';

/**
 * Reading an import file (MW-106c). The readers are synchronous and a damaged file can keep them
 * busy for seconds, so the app runs them in a Web Worker: the page stays usable and a read that
 * never ends can be stopped. A worker only turns bytes into a preview; it never touches storage.
 */
export type FileReadRequest =
  | { kind: 'ziraat' | 'jago'; bytes: ArrayBuffer; wallet: Wallet; existing: readonly Entry[] }
  | { kind: 'tables'; bytes: ArrayBuffer; filename: string; separator: ',' | ';' | '\t' };
export type FileReadResult<R extends FileReadRequest> = R extends { kind: 'tables' } ? GenericTable[] : ImportPreview;

/** What the worker posts back. `message` is null when the reader threw something that is not an Error. */
export type FileReadReply = { ok: true; value: unknown } | { ok: false; message: string | null };

/** The part of `Worker` this module uses, so tests can stand in for it. */
export interface FileReadWorker {
  postMessage(message: FileReadRequest): void;
  terminate(): void;
  addEventListener(type: 'message', listener: (event: { data: FileReadReply }) => void): void;
  addEventListener(type: 'error' | 'messageerror', listener: (event: { preventDefault?: () => void }) => void): void;
}

export interface FileReadOptions {
  /** Starts the worker. Returning null or throwing means the read runs on the calling thread. */
  createWorker?: () => FileReadWorker | null;
  /** Stops the worker when the caller no longer wants the answer. */
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Longer than any file within the size and cell limits should need, also on a slow phone. */
const FILE_READ_TIMEOUT_MS = 60_000;
export const FILE_READ_TIMEOUT_MESSAGE = 'File terlalu lama dibaca, jadi pembacaan dihentikan. Catatanmu tidak berubah. Coba ekspor ulang dari bank dengan periode yang lebih pendek.';
const CANCELLED_MESSAGE = 'Pembacaan file dibatalkan.';

/** Runs the reader on the current thread. */
export function performFileRead<R extends FileReadRequest>(request: R): FileReadResult<R>;
export function performFileRead(request: FileReadRequest): GenericTable[] | ImportPreview {
  if (request.kind === 'tables') return readGenericTables(request.bytes, request.filename, request.separator);
  return request.kind === 'jago'
    ? parseJagoStatement(request.bytes, request.wallet, request.existing)
    : parseZiraatWorkbook(request.bytes, request.wallet, [...request.existing]);
}

/** The worker's side: a reader failure becomes a reply instead of an uncaught worker error. */
export function answerFileRead(request: FileReadRequest): FileReadReply {
  try { return { ok: true, value: performFileRead(request) }; }
  catch (reason) { return { ok: false, message: reason instanceof Error ? reason.message : null }; }
}

/**
 * Reads the file in a worker and resolves with the same value, or rejects with the same message,
 * as `performFileRead`. When the worker cannot start or cannot exchange messages (old browser,
 * blocked worker), the read runs on the calling thread as it did before workers were used.
 */
export function readFileInWorker<R extends FileReadRequest>(request: R, options: FileReadOptions = {}): Promise<FileReadResult<R>> {
  return new Promise<FileReadResult<R>>((resolve, reject) => {
    const { signal, timeoutMs = FILE_READ_TIMEOUT_MS } = options;
    if (signal?.aborted) { reject(new Error(CANCELLED_MESSAGE)); return; }
    let worker: FileReadWorker | null = null, timer: ReturnType<typeof setTimeout> | undefined, settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      try { worker?.terminate(); } catch { /* already stopped */ }
      settle();
    };
    const cancel = () => finish(() => reject(new Error(CANCELLED_MESSAGE)));
    const here = () => finish(() => { try { resolve(performFileRead(request)); } catch (reason) { reject(reason); } });
    try { worker = options.createWorker?.() ?? null; } catch { worker = null; }
    if (!worker) { here(); return; }
    signal?.addEventListener('abort', cancel);
    worker.addEventListener('message', event => {
      const reply = event.data;
      finish(() => reply.ok ? resolve(reply.value as FileReadResult<R>) : reject(reply.message === null ? undefined : new Error(reply.message)));
    });
    // The reader reports its own failures as a reply, so these mean the worker itself is unusable.
    worker.addEventListener('error', event => { event.preventDefault?.(); here(); });
    worker.addEventListener('messageerror', here);
    timer = setTimeout(() => finish(() => reject(new Error(FILE_READ_TIMEOUT_MESSAGE))), timeoutMs);
    // The bytes are copied, not transferred: the caller keeps them for the fallback and for re-reading.
    try { worker.postMessage(request); } catch { here(); }
  });
}
