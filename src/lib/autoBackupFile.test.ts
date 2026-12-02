import { describe, expect, it, vi } from 'vitest';
import {
  AUTO_BACKUP_LOCK, AutoBackupFile, autoBackupLabel, autoBackupMessages, autoBackupNotice, autoBackupOff, autoBackupSupported,
  pickAutoBackupFile, type AutoBackupHandle, type AutoBackupHandleStore, type AutoBackupProblem, type AutoBackupState,
} from './autoBackupFile';

/** A file that, like the browser's, only takes new content when the writer is closed. */
function fakeFile(name = 'cadangan.json') {
  const file = {
    content: 'isi lama', permission: 'granted', asked: 0, writers: 0,
    failWrite: null as Error | null, failClose: null as Error | null, shortBy: 0,
    handle: null as unknown as AutoBackupHandle,
  };
  file.handle = {
    name,
    async createWritable() {
      file.writers += 1;
      let staged = '';
      return {
        async write(data: string) { if (file.failWrite) throw file.failWrite; staged = data; },
        async close() { if (file.failClose) throw file.failClose; file.content = staged; },
        async abort() { staged = ''; },
      };
    },
    async getFile() { return { size: new TextEncoder().encode(file.content).length - file.shortBy }; },
    async queryPermission() { return file.permission; },
    async requestPermission() { file.asked += 1; return file.permission; },
  };
  return file;
}
function memoryStore(initial: AutoBackupHandle | null = null) {
  const store = { handle: initial, saves: 0, failLoad: null as Error | null };
  const port: AutoBackupHandleStore = {
    async load() { if (store.failLoad) throw store.failLoad; return store.handle; },
    async save(handle) { store.saves += 1; store.handle = handle; },
    async clear() { store.handle = null; },
  };
  return { store, port };
}
function setup(options: { stored?: AutoBackupHandle | null; pick?: AutoBackupHandle | null } = {}) {
  const { store, port } = memoryStore(options.stored ?? null);
  const locks: string[] = [];
  const controller = new AutoBackupFile({
    store: port, pick: async () => options.pick ?? null,
    runExclusive: async (name, task) => { locks.push(name); return task(); },
    now: () => new Date('2026-12-02T09:30:00.000Z'),
  });
  return { controller, store, port, locks };
}
const text = (value: string) => async () => value;

describe('MW-100d automatic backup file', () => {
  it('does nothing until a file is picked', async () => {
    const { controller, store } = setup();
    const produce = vi.fn(text('{}'));
    await controller.refresh();
    expect(await controller.request(produce)).toBe('off');
    expect(produce).not.toHaveBeenCalled();
    expect(store.saves).toBe(0);
    expect(controller.getSnapshot()).toEqual(autoBackupOff());
    expect(autoBackupNotice(controller.getSnapshot())).toBeNull();
  });

  it('stays off when the save dialog is closed', async () => {
    const { controller, store } = setup({ pick: null });
    expect(await controller.choose()).toBe(false);
    expect(store.saves).toBe(0);
    expect(controller.getSnapshot().status).toBe('off');
  });

  it('rewrites the picked file with the whole backup under the shared lock', async () => {
    const file = fakeFile();
    const { controller, store, locks } = setup({ pick: file.handle });
    expect(await controller.choose()).toBe(true);
    expect(store.handle).toBe(file.handle);
    expect(file.content).toBe('isi lama');
    expect(await controller.request(text('{"cadangan":"satu — ünï"}'))).toBe('written');
    expect(file.content).toBe('{"cadangan":"satu — ünï"}');
    expect(locks).toEqual([AUTO_BACKUP_LOCK]);
    expect(controller.getSnapshot()).toEqual({ status: 'ready', fileName: 'cadangan.json', writtenAt: '2026-12-02T09:30:00.000Z', error: '', detail: '' });
    expect(await controller.request(text('{"cadangan":"dua"}'))).toBe('written');
    expect(file.content).toBe('{"cadangan":"dua"}');
    // The same content is not written twice in a row.
    expect(await controller.request(text('{"cadangan":"dua"}'))).toBe('unchanged');
    expect(file.writers).toBe(2);
    expect(await controller.request(text('{"cadangan":"dua"}'), undefined, { force: true })).toBe('written');
    expect(file.writers).toBe(3);
  });

  it('reports a failed write once, keeps the old file content, and recovers on the next good write', async () => {
    const file = fakeFile();
    const { controller } = setup({ stored: file.handle });
    await controller.refresh();
    await controller.request(text('baik'));
    const problems: AutoBackupProblem[] = [];
    const report = (problem: AutoBackupProblem) => { problems.push(problem); };
    file.failWrite = new Error('disk penuh');
    await expect(controller.request(text('baru'), report)).resolves.toBe('failed');
    expect(file.content).toBe('baik');
    expect(controller.getSnapshot()).toMatchObject({ status: 'failed', fileName: 'cadangan.json', error: autoBackupMessages.write, writtenAt: '2026-12-02T09:30:00.000Z' });
    expect(controller.getSnapshot().detail).toContain('disk penuh');
    await controller.request(text('baru lagi'), report);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ kind: 'failed', message: autoBackupMessages.write, fileName: 'cadangan.json' });
    expect(autoBackupNotice(controller.getSnapshot())?.short).toBe('Cadangan otomatis: gagal');
    file.failWrite = null;
    file.failClose = new Error('tutup gagal');
    await controller.request(text('masih gagal'), report);
    expect(file.content).toBe('baik');
    file.failClose = null;
    expect(await controller.request(text('pulih'), report)).toBe('written');
    expect(file.content).toBe('pulih');
    expect(controller.getSnapshot().status).toBe('ready');
    expect(problems).toHaveLength(1);
  });

  it('treats a file shorter than the backup as a failure', async () => {
    const file = fakeFile();
    const { controller } = setup({ stored: file.handle });
    await controller.refresh();
    file.shortBy = 3;
    expect(await controller.request(text('lengkap'))).toBe('failed');
    expect(controller.getSnapshot().detail).toContain('byte');
  });

  it('waits for permission instead of writing, and asks only from allow()', async () => {
    const file = fakeFile();
    file.permission = 'prompt';
    const { controller } = setup({ stored: file.handle });
    await controller.refresh();
    expect(controller.getSnapshot()).toMatchObject({ status: 'needs-permission', fileName: 'cadangan.json' });
    const problems: AutoBackupProblem[] = [];
    expect(await controller.request(text('x'), problem => { problems.push(problem); })).toBe('needs-permission');
    expect(file.writers).toBe(0);
    expect(file.asked).toBe(0);
    // Already known from refresh, so the write does not announce it a second time.
    expect(problems).toHaveLength(0);
    expect(autoBackupNotice(controller.getSnapshot())?.short).toBe('Cadangan otomatis: perlu izin');
    expect(await controller.allow()).toBe(false);
    expect(controller.getSnapshot().status).toBe('needs-permission');
    file.permission = 'granted';
    expect(await controller.allow()).toBe(true);
    expect(file.asked).toBe(2);
    expect(controller.getSnapshot().status).toBe('ready');
    expect(await controller.request(text('x'))).toBe('written');
  });

  it('reports permission lost in the middle of a session once', async () => {
    const file = fakeFile();
    const { controller } = setup({ stored: file.handle });
    await controller.refresh();
    file.permission = 'prompt';
    const problems: AutoBackupProblem[] = [];
    await controller.request(text('a'), problem => { problems.push(problem); });
    await controller.request(text('b'), problem => { problems.push(problem); });
    expect(problems.map(problem => problem.kind)).toEqual(['needs-permission']);
    expect(file.content).toBe('isi lama');
  });

  it('skips when the stored state cannot be exported, and fails only on the strict second try', async () => {
    const file = fakeFile();
    const { controller } = setup({ stored: file.handle });
    await controller.refresh();
    const refuse = async (): Promise<string> => { throw new Error('catatan berubah'); };
    const problems: AutoBackupProblem[] = [];
    expect(await controller.request(refuse, problem => { problems.push(problem); })).toBe('skipped');
    expect(controller.getSnapshot().status).toBe('ready');
    expect(file.writers).toBe(0);
    expect(await controller.request(refuse, problem => { problems.push(problem); }, { strict: true })).toBe('failed');
    expect(file.content).toBe('isi lama');
    expect(problems).toEqual([{ kind: 'failed', message: autoBackupMessages.produce, detail: 'catatan berubah', fileName: 'cadangan.json' }]);
  });

  it('keeps only the newest request while a write is running', async () => {
    const file = fakeFile();
    const { controller } = setup({ stored: file.handle });
    await controller.refresh();
    let release: (() => void) | null = null;
    const first = controller.request(() => new Promise<string>(resolve => { release = () => resolve('satu'); }));
    const second = vi.fn(text('dua')), third = vi.fn(text('tiga'));
    void controller.request(second);
    const last = controller.request(third);
    await vi.waitFor(() => expect(release).not.toBeNull());
    release!();
    expect(await first).toBe('written');
    await last;
    expect(second).not.toHaveBeenCalled();
    expect(third).toHaveBeenCalledTimes(1);
    expect(file.content).toBe('tiga');
    expect(file.writers).toBe(2);
  });

  it('stops for every tab that shares the stored choice and leaves the file alone', async () => {
    const file = fakeFile();
    const { store, port } = memoryStore(file.handle);
    const ports = { store: port, pick: async () => null, runExclusive: async <T,>(_: string, task: () => T | Promise<T>) => task() };
    const here = new AutoBackupFile(ports), other = new AutoBackupFile(ports);
    await here.refresh(); await other.refresh();
    await here.request(text('sebelum berhenti'));
    await here.stop();
    expect(store.handle).toBeNull();
    expect(here.getSnapshot().status).toBe('off');
    // The other tab still thinks it is on; its next write finds no file and turns itself off.
    expect(other.getSnapshot().status).toBe('ready');
    expect(await other.request(text('sesudah berhenti'))).toBe('off');
    expect(other.getSnapshot().status).toBe('off');
    expect(file.content).toBe('sebelum berhenti');
  });

  it('does not write or turn itself back on when stopped while a write waits', async () => {
    const file = fakeFile();
    const { controller, store } = setup({ stored: file.handle });
    await controller.refresh();
    let release: (() => void) | null = null;
    const pending = controller.request(() => new Promise<string>(resolve => { release = () => resolve('sesudah berhenti'); }));
    await vi.waitFor(() => expect(release).not.toBeNull());
    await controller.stop();
    release!();
    expect(await pending).toBe('skipped');
    expect(store.handle).toBeNull();
    expect(file.writers).toBe(0);
    expect(file.content).toBe('isi lama');
    expect(controller.getSnapshot().status).toBe('off');
  });

  it('leaves the file alone when another tab stopped it before this write got the lock', async () => {
    const file = fakeFile();
    const { store, port } = memoryStore(file.handle);
    let wait: Promise<void> = Promise.resolve();
    const controller = new AutoBackupFile({ store: port, pick: async () => null, runExclusive: async (_name, task) => { await wait; return task(); } });
    await controller.refresh();
    let open: () => void = () => undefined;
    wait = new Promise<void>(resolve => { open = resolve; });
    const produce = vi.fn(text('sesudah berhenti'));
    const pending = controller.request(produce);
    await port.clear();
    open();
    expect(await pending).toBe('off');
    expect(produce).not.toHaveBeenCalled();
    expect(file.writers).toBe(0);
    expect(store.handle).toBeNull();
    expect(controller.getSnapshot().status).toBe('off');
  });

  it('picks up a file chosen in another tab on refresh, without writing', async () => {
    const file = fakeFile('lain.json');
    const { controller, store } = setup();
    await controller.refresh();
    store.handle = file.handle;
    await controller.refresh();
    expect(controller.getSnapshot()).toMatchObject({ status: 'ready', fileName: 'lain.json', writtenAt: null });
    expect(file.writers).toBe(0);
    expect(store.saves).toBe(0);
  });

  it('reports a stored choice that cannot be read', async () => {
    const file = fakeFile();
    const { controller, store } = setup({ stored: file.handle });
    await controller.refresh();
    store.failLoad = new Error('IndexedDB tertutup');
    expect(await controller.request(text('x'))).toBe('failed');
    expect(controller.getSnapshot()).toMatchObject({ status: 'failed', error: autoBackupMessages.handle });
    expect(file.writers).toBe(0);
  });

  it('gives a message when the choice cannot be remembered', async () => {
    const file = fakeFile();
    const { controller, port } = setup({ pick: file.handle });
    port.save = async () => { throw new Error('kuota'); };
    await expect(controller.choose()).rejects.toThrow(autoBackupMessages.remember);
    expect(controller.getSnapshot().status).toBe('off');
    expect(file.writers).toBe(0);
  });
});

describe('MW-100d browser support and wording', () => {
  it('is offered only where the save dialog and IndexedDB exist', () => {
    const indexedDB = { open: () => undefined } as unknown as IDBFactory;
    expect(autoBackupSupported({ showSaveFilePicker: async () => fakeFile().handle, indexedDB })).toBe(true);
    expect(autoBackupSupported({ indexedDB })).toBe(false);
    expect(autoBackupSupported({ showSaveFilePicker: async () => fakeFile().handle })).toBe(false);
    expect(autoBackupSupported({})).toBe(false);
  });

  it('treats a closed save dialog as no choice and passes other refusals on', async () => {
    const options: unknown[] = [];
    const file = fakeFile();
    expect(await pickAutoBackupFile({ showSaveFilePicker: async value => { options.push(value); return file.handle; } })).toBe(file.handle);
    expect(options[0]).toMatchObject({ suggestedName: 'uangku-cadangan-otomatis.json' });
    const abort = Object.assign(new Error('batal'), { name: 'AbortError' });
    expect(await pickAutoBackupFile({ showSaveFilePicker: async () => { throw abort; } })).toBeNull();
    const refused = Object.assign(new Error('ditolak'), { name: 'SecurityError' });
    await expect(pickAutoBackupFile({ showSaveFilePicker: async () => { throw refused; } })).rejects.toThrow('ditolak');
    await expect(pickAutoBackupFile({})).rejects.toThrow(autoBackupMessages.pick);
  });

  it('words each state for the privacy window', () => {
    const state = (patch: Partial<AutoBackupState>): AutoBackupState => ({ ...autoBackupOff(), ...patch });
    expect(autoBackupLabel(state({})).answer).toBe('tidak aktif');
    expect(autoBackupLabel(state({ status: 'ready', fileName: 'a.json' })).detail).toBe('File: a.json. Belum ditulis sejak halaman ini dibuka.');
    expect(autoBackupLabel(state({ status: 'ready', fileName: 'a.json', writtenAt: '2026-12-02T09:30:00.000Z' }), 'Europe/Istanbul').detail).toMatch(/^File: a\.json\. Terakhir ditulis 2 Des.*12[.:]30\.$/);
    expect(autoBackupLabel(state({ status: 'needs-permission', fileName: 'a.json' })).answer).toBe('menunggu izin');
    expect(autoBackupLabel(state({ status: 'failed', fileName: 'a.json', error: autoBackupMessages.write })).detail).toContain(autoBackupMessages.write);
  });
});
