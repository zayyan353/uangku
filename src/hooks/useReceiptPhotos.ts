import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { makeId } from '../lib/finance';
import { shrinkPhoto } from '../lib/photoShrink';
import { openProfileId } from '../lib/profileSwitch';
import { indexedDbPhotoStore, type PhotoStore } from '../lib/receiptPhotoStore';
import { attachPhoto, type ReceiptPhoto } from '../lib/receiptPhotos';

/** Same-tab signal: every view of the photos reloads them after a change. */
const PHOTOS_SAVED = 'uangku:photos-saved';
const unreadable = 'Foto bukti di browser ini belum bisa dibaca, jadi foto tidak ditampilkan dan tidak bisa ditambah dulu. Catatan lainnya tidak terpengaruh.';

interface Snapshot { rows: ReceiptPhoto[]; ready: boolean; error: string }

/**
 * MW-345b (idea 112): the receipt photos of this browser, read from IndexedDB once and again after each change.
 * The photos are those of the open profile (MW-353a); opening another profile reloads the page, and the scope is
 * read again at each call so a restore that changed the open profile is followed. `store` is swapped in tests.
 */
const browserStore = indexedDbPhotoStore();

export function useReceiptPhotos(store: PhotoStore = browserStore) {
  const [snapshot, setSnapshot] = useState<Snapshot>({ rows: [], ready: false, error: '' });
  useEffect(() => {
    let live = true;
    const refresh = () => {
      store.readAll(openProfileId())
        .then(rows => { if (live) setSnapshot({ rows, ready: true, error: '' }); })
        .catch(() => { if (live) setSnapshot({ rows: [], ready: true, error: unreadable }); });
    };
    refresh();
    // Another tab cannot signal IndexedDB changes, so its photos are read again when this tab comes back.
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener(PHOTOS_SAVED, refresh);
    window.addEventListener(PROFILE_CHANGED, refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      window.removeEventListener(PHOTOS_SAVED, refresh);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [store]);

  const changed = () => {
    window.dispatchEvent(new Event(PHOTOS_SAVED));
    // The automatic backup file rewrites itself, as it does after the other values in the full backup.
    window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
  };

  /** Shrinks the picture, checks the limits against the photos already kept, and stores it. Rejects with a message. */
  async function attach(entryId: string, file: Blob, today: string): Promise<ReceiptPhoto> {
    if (snapshot.error) throw new Error(snapshot.error);
    const shrunk = await shrinkPhoto(file);
    const photo: ReceiptPhoto = { id: makeId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'foto', entryId, addedOn: today, ...shrunk };
    const current = await store.readAll(openProfileId());
    attachPhoto(current, photo);
    await store.put(openProfileId(), photo);
    changed();
    return photo;
  }

  async function remove(id: string): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    await store.remove(openProfileId(), id);
    changed();
  }

  /** Replaces every photo, for a full restore. Rejects with a message and leaves the photos as they were. */
  async function replaceAll(rows: readonly ReceiptPhoto[]): Promise<void> {
    await store.replaceAll(openProfileId(), rows);
    changed();
  }

  /** The photos to write into a full backup, read fresh so another tab's photo is not missed. */
  async function forBackup(): Promise<ReceiptPhoto[]> {
    try { return await store.readAll(openProfileId()); }
    catch { throw new Error('Cadangan lengkap belum dapat dibuat, karena foto bukti di browser ini belum bisa dibaca. Sementara itu, “Cadangkan transaksi saja” tetap bisa dipakai.'); }
  }

  return { ...snapshot, attach, remove, replaceAll, forBackup };
}
