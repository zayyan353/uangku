import FileReadThread from './fileRead.worker?worker&inline';
import { readFileInWorker, type FileReadRequest, type FileReadResult } from './fileRead';

/** Reads an import file off the main thread. The worker is inlined so the app stays one HTML file and works offline. */
export function readImportFile<R extends FileReadRequest>(request: R, signal?: AbortSignal): Promise<FileReadResult<R>> {
  return readFileInWorker(request, { signal, createWorker: () => typeof Worker === 'undefined' ? null : new FileReadThread() });
}
