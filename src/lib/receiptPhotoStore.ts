/**
 * MW-345b (idea 112): where the receipt photos live in this browser.
 *
 * Photos are kept in their own IndexedDB database, outside the 8 MiB storage of the ledger, one record per
 * photo under `scope/id`. The scope is the open profile's id (MW-353a), so each profile keeps its own photos and a
 * full backup holds only the open profile's photos, as it holds only that profile's records. One record per photo means two tabs adding photos at the
 * same time cannot overwrite each other's work, and a restore replaces a scope in one transaction, so it is
 * all or nothing.
 */
import { validateReceiptPhotos, type ReceiptPhoto } from './receiptPhotos';

export interface PhotoStore {
  readAll(scope: string): Promise<ReceiptPhoto[]>;
  put(scope: string, photo: ReceiptPhoto): Promise<void>;
  remove(scope: string, id: string): Promise<void>;
  /** Removes every photo of the scope and writes `rows`, in one transaction. */
  replaceAll(scope: string, rows: readonly ReceiptPhoto[]): Promise<void>;
}

const PHOTO_DB = 'uangku-foto';
const PHOTO_STORE = 'foto';
const unsupported = 'Browser ini belum bisa menyimpan foto bukti. Coba Chrome atau Safari terbaru.';

const keyOf = (scope: string, id: string) => `${scope}/${id}`;
const rangeOf = (scope: string) => IDBKeyRange.bound(`${scope}/`, `${scope}/\uffff`);

function opened(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(PHOTO_DB, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(PHOTO_STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(unsupported));
    request.onblocked = () => reject(new Error('Penyimpanan foto sedang dipakai tab lain. Tutup tab Uangku lain lalu coba lagi.'));
  });
}

async function run<T>(factory: IDBFactory | undefined, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  if (!factory) throw new Error(unsupported);
  const database = await opened(factory);
  try {
    const transaction = database.transaction(PHOTO_STORE, mode, { durability: 'strict' });
    let result: T | undefined;
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('Foto bukti belum bisa disimpan di browser ini.'));
    });
    const request = work(transaction.objectStore(PHOTO_STORE));
    if (request) request.onsuccess = () => { result = request.result; };
    await done;
    return result;
  } finally { database.close(); }
}

/** The photos in this browser's IndexedDB. A damaged record throws instead of being dropped, so nothing is overwritten unseen. */
export function indexedDbPhotoStore(factory: IDBFactory | undefined = globalThis.indexedDB): PhotoStore {
  return {
    // A browser without IndexedDB has no photos to show or back up; adding one still says why it cannot.
    readAll: async scope => !factory ? [] : validateReceiptPhotos((await run<unknown[]>(factory, 'readonly', store => store.getAll(rangeOf(scope)))) ?? []),
    put: async (scope, photo) => { validateReceiptPhotos([photo]); await run(factory, 'readwrite', store => { store.put(photo, keyOf(scope, photo.id)); }); },
    remove: async (scope, id) => { await run(factory, 'readwrite', store => { store.delete(keyOf(scope, id)); }); },
    replaceAll: async (scope, rows) => {
      const valid = validateReceiptPhotos([...rows]);
      await run(factory, 'readwrite', store => {
        store.delete(rangeOf(scope));
        for (const photo of valid) store.put(photo, keyOf(scope, photo.id));
      });
    },
  };
}
