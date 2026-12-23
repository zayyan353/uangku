/**
 * MW-100d: optional automatic backup to one file the user picked (File System Access API,
 * Chromium on desktop only).
 *
 * Nothing here reads or writes the ledger keys. The file content comes from the caller, which
 * reads it through the persistence controller. The only thing kept in the browser is the picked
 * file handle, in its own IndexedDB database that exists only after the user picks a file.
 * A problem with the file is reported and never reaches the save that came before it.
 */
import { dateLocale } from './language';
const AUTO_BACKUP_DB = 'uangku-auto-backup';
export const AUTO_BACKUP_LOCK = 'uangku:auto-backup-file';
const AUTO_BACKUP_SUGGESTED_NAME = 'uangku-cadangan-otomatis.json';
const STORE = 'handles', HANDLE_KEY = 'file';

interface AutoBackupWritable {
  write(data: string): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}
/** The part of FileSystemFileHandle used here. */
export interface AutoBackupHandle {
  name: string;
  createWritable(): Promise<AutoBackupWritable>;
  getFile(): Promise<{ size: number }>;
  queryPermission?(descriptor: { mode: 'readwrite' }): Promise<string>;
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<string>;
}
export interface AutoBackupHandleStore {
  /** The stored handle, or null. Must not create anything when nothing was stored. */
  load(): Promise<AutoBackupHandle | null>;
  save(handle: AutoBackupHandle): Promise<void>;
  clear(): Promise<void>;
}
export interface AutoBackupPorts {
  store: AutoBackupHandleStore;
  /** Opens the browser's save dialog; null when the user closed it. */
  pick: () => Promise<AutoBackupHandle | null>;
  /** One writer at a time across tabs. */
  runExclusive: <T>(name: string, task: () => T | Promise<T>) => Promise<T>;
  now?: () => Date;
  byteLength?: (text: string) => number;
}

type AutoBackupStatus = 'off' | 'ready' | 'needs-permission' | 'failed';
export interface AutoBackupState {
  status: AutoBackupStatus;
  fileName: string;
  /** ISO time of the last write confirmed by this tab since it was opened. */
  writtenAt: string | null;
  error: string;
  detail: string;
}
export interface AutoBackupProblem { kind: 'failed' | 'needs-permission'; message: string; detail: string; fileName: string }
export type AutoBackupOutcome = 'written' | 'unchanged' | 'skipped' | 'off' | 'needs-permission' | 'failed';

const OFF: AutoBackupState = { status: 'off', fileName: '', writtenAt: null, error: '', detail: '' };
export const autoBackupOff = (): AutoBackupState => OFF;

export const autoBackupMessages = {
  permission: 'Cadangan otomatis berhenti: browser meminta izin menulis ke file itu lagi. Catatan di browser tetap tersimpan.',
  write: 'Cadangan otomatis gagal ditulis ke file. Catatan di browser tetap tersimpan; pakai “Cadangkan semuanya” sampai filenya bisa ditulis lagi.',
  produce: 'Cadangan otomatis belum dapat dibuat dari catatan yang tersimpan, jadi filenya belum diperbarui. Catatan di browser tetap tersimpan.',
  handle: 'Pilihan file cadangan otomatis tidak dapat dibaca dari browser ini. Catatan di browser tetap tersimpan.',
  remember: 'Pilihan file belum dapat diingat browser ini, jadi cadangan otomatis tidak diaktifkan.',
  pick: 'File cadangan otomatis belum dapat dipilih di browser ini.',
};

class ExportRefused extends Error {
  constructor(cause: unknown) { super('export', { cause }); }
}

function describe(reason: unknown): string {
  if (reason instanceof Error) return reason.name && reason.name !== 'Error' ? `${reason.name}: ${reason.message}` : reason.message;
  return typeof reason === 'string' ? reason : '';
}

async function permission(handle: AutoBackupHandle, ask: boolean): Promise<boolean> {
  const method = ask ? handle.requestPermission : handle.queryPermission;
  // Handles without the permission methods (the origin-private file system) are always writable.
  if (typeof method !== 'function') return true;
  return await method.call(handle, { mode: 'readwrite' }) === 'granted';
}

/**
 * Holds the state of the automatic backup file for one tab. Writes are coalesced: while one is
 * running, only the newest request is kept and it reads the content again when its turn comes.
 */
export class AutoBackupFile {
  private state: AutoBackupState = OFF;
  private listeners = new Set<() => void>();
  private next: { produce: () => Promise<string>; report?: (problem: AutoBackupProblem) => void; strict: boolean } | null = null;
  private running: Promise<AutoBackupOutcome> | null = null;
  private lastText: string | null = null;
  /** Bumped when the choice changes here (pick, allow, stop), so a write already under way cannot undo it. */
  private generation = 0;

  constructor(private readonly ports: AutoBackupPorts) {}

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;

  private set(next: AutoBackupState) {
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  /** Reads the stored choice again (another tab may have made or ended it). Never writes. */
  refresh = async (): Promise<void> => {
    let handle: AutoBackupHandle | null;
    try { handle = await this.ports.store.load(); } catch { return; }
    if (!handle) { this.lastText = null; if (this.state.status !== 'off') this.set(OFF); return; }
    let granted = false;
    try { granted = await permission(handle, false); } catch { granted = false; }
    const sameFile = this.state.fileName === handle.name;
    if (!granted) {
      if (this.state.status !== 'needs-permission' || !sameFile) this.set({ status: 'needs-permission', fileName: handle.name, writtenAt: sameFile ? this.state.writtenAt : null, error: autoBackupMessages.permission, detail: '' });
      return;
    }
    if (this.state.status === 'failed' && sameFile) return;
    if (this.state.status !== 'ready' || !sameFile) this.set({ status: 'ready', fileName: handle.name, writtenAt: sameFile ? this.state.writtenAt : null, error: '', detail: '' });
  };

  /** Opens the save dialog and remembers the picked file. Resolves false when the dialog was closed. */
  choose = async (): Promise<boolean> => {
    let handle: AutoBackupHandle | null;
    try { handle = await this.ports.pick(); }
    catch (reason) { throw new Error(autoBackupMessages.pick, { cause: reason }); }
    if (!handle) return false;
    try { await this.ports.store.save(handle); }
    catch (reason) { throw new Error(autoBackupMessages.remember, { cause: reason }); }
    this.generation += 1;
    this.lastText = null;
    this.set({ status: 'ready', fileName: handle.name, writtenAt: null, error: '', detail: '' });
    return true;
  };

  /** Asks the browser for write permission again; must be called from a click. */
  allow = async (): Promise<boolean> => {
    let granted = false;
    try {
      const handle = await this.ports.store.load();
      if (!handle) { this.set(OFF); return false; }
      granted = await permission(handle, true);
      if (granted) { this.generation += 1; this.lastText = null; this.set({ status: 'ready', fileName: handle.name, writtenAt: null, error: '', detail: '' }); }
    } catch { granted = false; }
    return granted;
  };

  /** Forgets the file. The file itself is left as it is. */
  stop = async (): Promise<void> => {
    await this.ports.store.clear();
    this.generation += 1;
    this.next = null;
    this.lastText = null;
    this.set(OFF);
  };

  /**
   * Asks for the file to be rewritten with what `produce` returns. Resolves when no request is
   * left. Never rejects: a problem becomes the state, and `report` hears of it once, when the
   * state turns into that problem. `force` writes even when the content is the one written last.
   * A `produce` that throws is 'skipped' (what is stored may just have moved on); with `strict`
   * it is a failure, for the second try.
   */
  request = (produce: () => Promise<string>, report?: (problem: AutoBackupProblem) => void, options: { force?: boolean; strict?: boolean } = {}): Promise<AutoBackupOutcome> => {
    if (this.state.status === 'off') return Promise.resolve('off');
    if (options.force) this.lastText = null;
    this.next = { produce, report, strict: options.strict === true };
    this.running ??= this.drain().finally(() => { this.running = null; });
    return this.running;
  };

  private async drain(): Promise<AutoBackupOutcome> {
    let outcome: AutoBackupOutcome = 'skipped';
    while (this.next) {
      const { produce, report, strict } = this.next;
      this.next = null;
      outcome = await this.writeOnce(produce, report, strict);
    }
    return outcome;
  }

  private problem(kind: AutoBackupProblem['kind'], fileName: string, message: string, detail: string, report?: (problem: AutoBackupProblem) => void, generation = this.generation): AutoBackupOutcome {
    // The choice changed while this write was running (stopped or another file picked): its result no longer applies.
    if (generation !== this.generation) return 'skipped';
    const turned = this.state.status !== kind;
    this.set({ status: kind, fileName, writtenAt: this.state.fileName === fileName ? this.state.writtenAt : null, error: message, detail });
    if (turned) report?.({ kind, message, detail, fileName });
    return kind;
  }

  private async writeOnce(produce: () => Promise<string>, report: ((problem: AutoBackupProblem) => void) | undefined, strict: boolean): Promise<AutoBackupOutcome> {
    const generation = this.generation;
    let handle: AutoBackupHandle | null;
    try { handle = await this.ports.store.load(); }
    catch (reason) { return this.problem('failed', this.state.fileName, autoBackupMessages.handle, describe(reason), report, generation); }
    if (!handle) { if (generation === this.generation) { this.lastText = null; this.set(OFF); } return 'off'; }
    const fileName = handle.name;
    try {
      if (!await permission(handle, false)) return this.problem('needs-permission', fileName, autoBackupMessages.permission, '', report, generation);
    } catch (reason) { return this.problem('failed', fileName, autoBackupMessages.write, describe(reason), report, generation); }
    const target = handle;
    try {
      const result = await this.ports.runExclusive(AUTO_BACKUP_LOCK, async (): Promise<'written' | 'unchanged' | 'skipped' | 'off'> => {
        // Stopped here, or in another tab, while waiting for the lock: the file is left alone.
        if (generation !== this.generation || !await this.ports.store.load()) return 'off';
        let text: string;
        // What is stored may have moved on: the request that follows the next save, or the caller's second try, writes it.
        try { text = await produce(); }
        catch (reason) { if (strict) throw new ExportRefused(reason); return 'skipped'; }
        if (generation !== this.generation) return 'off';
        if (text === this.lastText && this.state.status === 'ready' && this.state.fileName === fileName) return 'unchanged';
        // The browser writes to a temporary copy and replaces the file only at close(), so a failed write keeps the old content.
        const writable = await target.createWritable();
        try { await writable.write(text); await writable.close(); }
        catch (reason) { try { await writable.abort?.(); } catch { /* the first failure is the one to report */ } throw reason; }
        const size = (await target.getFile()).size, expected = (this.ports.byteLength ?? utf8Length)(text);
        if (size !== expected) throw new Error(`Ukuran file ${size} byte, seharusnya ${expected} byte.`);
        this.lastText = text;
        return 'written';
      });
      if (generation !== this.generation) return result === 'written' ? 'written' : 'skipped';
      if (result === 'off') { this.lastText = null; this.set(OFF); return 'off'; }
      if (result === 'written') this.set({ status: 'ready', fileName, writtenAt: (this.ports.now?.() ?? new Date()).toISOString(), error: '', detail: '' });
      return result;
    } catch (reason) {
      if (generation !== this.generation) return 'skipped';
      this.lastText = null;
      if (reason instanceof ExportRefused) return this.problem('failed', fileName, autoBackupMessages.produce, describe(reason.cause), report, generation);
      return this.problem('failed', fileName, autoBackupMessages.write, describe(reason), report, generation);
    }
  }
}

function utf8Length(text: string): number { return new TextEncoder().encode(text).length; }

/** Short note for the top bar and the account menu; null while there is nothing to tell. */
export function autoBackupNotice(state: AutoBackupState): { short: string; full: string; hint: string } | null {
  if (state.status === 'failed') return { short: 'Cadangan otomatis: gagal', full: 'Cadangan otomatis: gagal', hint: `${state.error} Buka Privasi dan cadangan untuk mencoba lagi atau mengganti file.` };
  if (state.status === 'needs-permission') return { short: 'Cadangan otomatis: perlu izin', full: 'Cadangan otomatis: perlu izin', hint: 'Browser meminta izin menulis ke file cadangan lagi. Buka Privasi dan cadangan untuk mengizinkannya.' };
  return null;
}

const writtenTimeFormat = (timeZone?: string) => new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) });

/** Text for the privacy window (`timeZone` is for tests). */
export function autoBackupLabel(state: AutoBackupState, timeZone?: string): { answer: string; detail: string } {
  const written = state.writtenAt ? `Terakhir ditulis ${writtenTimeFormat(timeZone).format(new Date(state.writtenAt))}.` : 'Belum ditulis sejak halaman ini dibuka.';
  switch (state.status) {
    case 'off': return { answer: 'tidak aktif', detail: 'Pilih satu file sekali. Sesudah itu, setiap kali catatan berhasil disimpan, Uangku menulis ulang cadangan lengkap ke file itu.' };
    case 'ready': return { answer: 'aktif', detail: `File: ${state.fileName}. ${written}` };
    case 'needs-permission': return { answer: 'menunggu izin', detail: `Browser meminta izin menulis ke ${state.fileName} lagi, biasanya sesudah browser dibuka ulang. File belum diperbarui sampai diizinkan.` };
    case 'failed': return { answer: 'gagal', detail: `File: ${state.fileName}. ${state.error}` };
  }
}

interface PickerScope {
  showSaveFilePicker?: (options: unknown) => Promise<AutoBackupHandle>;
  indexedDB?: IDBFactory;
}

/** True where the browser offers the save dialog and can remember the handle. Phones do not offer it. */
export function autoBackupSupported(scope: PickerScope = globalThis as PickerScope): boolean {
  try { return typeof scope.showSaveFilePicker === 'function' && typeof scope.indexedDB?.open === 'function'; }
  catch { return false; }
}

export async function pickAutoBackupFile(scope: PickerScope = globalThis as PickerScope): Promise<AutoBackupHandle | null> {
  if (typeof scope.showSaveFilePicker !== 'function') throw new Error(autoBackupMessages.pick);
  try {
    return await scope.showSaveFilePicker({
      suggestedName: AUTO_BACKUP_SUGGESTED_NAME,
      types: [{ description: 'Cadangan Uangku', accept: { 'application/json': ['.json'] } }],
    });
  } catch (reason) {
    if (reason instanceof Error && reason.name === 'AbortError') return null;
    throw reason;
  }
}

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
  });
}

/** Opens the handle database. With `create` false a database that does not exist yet is not created: resolves null. */
async function openDatabase(factory: IDBFactory, create: boolean): Promise<IDBDatabase | null> {
  if (!create && typeof factory.databases === 'function') {
    // Where the browser can list databases, a profile that never picked a file is not even opened.
    try { if (!(await factory.databases()).some(info => info.name === AUTO_BACKUP_DB)) return null; }
    catch { /* fall through to the open that refuses to create */ }
  }
  return new Promise((resolve, reject) => {
    let refused = false;
    const request = factory.open(AUTO_BACKUP_DB, 1);
    request.onupgradeneeded = () => {
      if (create) request.result.createObjectStore(STORE);
      else { refused = true; request.transaction?.abort(); }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = event => {
      if (refused) { event.preventDefault(); resolve(null); }
      else reject(request.error ?? new Error('IndexedDB'));
    };
    request.onblocked = () => reject(new Error('IndexedDB sedang dipakai tab lain.'));
  });
}

/**
 * MW-329b: each profile picks its own file, so one profile's backup never overwrites another's. The first profile
 * keeps the key it always had.
 */
export function profileHandleKey(profileId: string): string {
  return profileId === 'profil-1' ? HANDLE_KEY : `${HANDLE_KEY}:${profileId}`;
}

/** The picked handle under its own IndexedDB database; structured clone keeps it a usable handle. */
export function browserHandleStore(factory: IDBFactory, key = HANDLE_KEY): AutoBackupHandleStore {
  async function withStore<T>(create: boolean, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    const database = await openDatabase(factory, create);
    if (!database) return null;
    try {
      const transaction = database.transaction(STORE, mode);
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB'));
      });
      const [value] = await Promise.all([settle(run(transaction.objectStore(STORE))), done]);
      return value;
    } finally { database.close(); }
  }
  return {
    load: async () => (await withStore<AutoBackupHandle | undefined>(false, 'readonly', store => store.get(key))) ?? null,
    save: async handle => { await withStore(true, 'readwrite', store => store.put(handle, key)); },
    clear: async () => { await withStore(false, 'readwrite', store => store.delete(key)); },
  };
}
