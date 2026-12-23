import { describe, expect, it } from 'vitest';
import { indexedDbPhotoStore } from './receiptPhotoStore';

const PHOTO_SCOPE = 'profil-1';

const photo = { id: 'foto-1', entryId: 'tx-1', type: 'image/jpeg' as const, data: '/9j/AAAAAAAA', width: 90, height: 120, addedOn: '2026-12-20' };

describe('MW-345b receipt photo store without IndexedDB', () => {
  it('has no photos to show, and says why one cannot be saved', async () => {
    const store = indexedDbPhotoStore(undefined);
    await expect(store.readAll(PHOTO_SCOPE)).resolves.toEqual([]);
    await expect(store.put(PHOTO_SCOPE, photo)).rejects.toThrow('Browser ini belum bisa menyimpan foto bukti');
    await expect(store.replaceAll(PHOTO_SCOPE, [photo])).rejects.toThrow('Browser ini belum bisa menyimpan foto bukti');
  });

  it('refuses a damaged photo before touching the browser', async () => {
    const store = indexedDbPhotoStore(undefined);
    await expect(store.put(PHOTO_SCOPE, { ...photo, data: 'bukan-gambar' })).rejects.toThrow('Foto bukti');
  });
});
