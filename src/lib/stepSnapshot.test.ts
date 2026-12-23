import { describe, expect, it } from 'vitest';
import { UNCATEGORIZED, type CategorySettings } from './categorySettings';
import { serializeFullBackup } from './fullBackup';
import type { StoredData } from './storage';
import { keepSnapshot, latestSnapshot, makeSnapshot, readSnapshot, SNAPSHOT_SAVE_FAILED, snapshotDetail, snapshotKey, type SnapshotStore, type StepSnapshot } from './stepSnapshot';

const settings: CategorySettings = { version: 1, keywordPackVersion: 5, names: [UNCATEGORIZED], rules: [] };
const data: StoredData = {
  app: 'uangku', version: 1, demo: false,
  state: {
    version: 1,
    wallets: [{ id: 'bank', name: 'Bank sintetis', kind: 'bank', currency: 'TRY', openingBalance: 5000 }],
    entries: [
      { id: 'a', date: '2026-10-16', type: 'expense', walletId: 'bank', amount: 250, category: 'Makan', note: 'Contoh' },
      { id: 'b', date: '2026-10-17', type: 'income', walletId: 'bank', amount: 900, category: 'Gaji', note: 'Contoh' },
    ],
  },
};
const text = serializeFullBackup(data, settings);

function memoryStore(): SnapshotStore & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    read: async key => values.get(key),
    write: async (key, snapshot) => { values.set(key, structuredClone(snapshot)); },
    remove: async key => { values.delete(key); },
  };
}

describe('step snapshots', () => {
  it('builds the copy from a readable full backup and counts what it holds', () => {
    expect(makeSnapshot('restore', text, '2026-12-23T12:00:00.000Z')).toEqual({ format: 1, reason: 'restore', savedAt: '2026-12-23T12:00:00.000Z', text, wallets: 1, entries: 2 });
    expect(() => makeSnapshot('import', '{"app":"lain"}', '2026-12-23T12:00:00.000Z')).toThrow();
  });

  it('keeps one copy per profile, the first profile under the plain key', () => {
    expect(snapshotKey()).toBe('sebelum');
    expect(snapshotKey('profil-1')).toBe('sebelum');
    expect(snapshotKey('profil-2')).toBe('sebelum:profil-2');
  });

  it('replaces the older copy and reads the newest back', async () => {
    const store = memoryStore();
    await keepSnapshot(store, 'sebelum', makeSnapshot('restore', text, '2026-12-23T12:00:00.000Z'));
    const newer = makeSnapshot('import', text, '2026-12-23T13:00:00.000Z');
    expect(await keepSnapshot(store, 'sebelum', newer)).toEqual(newer);
    expect(await latestSnapshot(store, 'sebelum')).toEqual(newer);
    expect(await latestSnapshot(store, 'sebelum:profil-2')).toBeNull();
  });

  it('throws in plain words when the copy cannot be written or does not read back the same', async () => {
    const snapshot = makeSnapshot('restore', text, '2026-12-23T12:00:00.000Z');
    const refusing: SnapshotStore = { read: async () => undefined, write: async () => { throw new DOMException('full', 'QuotaExceededError'); }, remove: async () => undefined };
    await expect(keepSnapshot(refusing, 'sebelum', snapshot)).rejects.toThrow(SNAPSHOT_SAVE_FAILED);
    const lossy: SnapshotStore = { read: async () => ({ ...snapshot, text: text.slice(0, 10) }), write: async () => undefined, remove: async () => undefined };
    await expect(keepSnapshot(lossy, 'sebelum', snapshot)).rejects.toThrow(SNAPSHOT_SAVE_FAILED);
  });

  it('never offers a copy it cannot read, and a broken store reads as no copy', async () => {
    const good: StepSnapshot = makeSnapshot('import', text, '2026-12-23T12:00:00.000Z');
    expect(readSnapshot(good)).toEqual(good);
    for (const broken of [null, 'x', [], { ...good, format: 2 }, { ...good, reason: 'other' }, { ...good, savedAt: 'kemarin' }, { ...good, text: '' }, { ...good, entries: -1 }, { ...good, extra: true }]) {
      expect(readSnapshot(broken)).toBeNull();
    }
    const failing: SnapshotStore = { read: async () => { throw new Error('closed'); }, write: async () => undefined, remove: async () => undefined };
    expect(await latestSnapshot(failing, 'sebelum')).toBeNull();
  });
});

describe('the menu item that takes the step back', () => {
  it('says when the copy was made and what it holds', () => {
    expect(snapshotDetail(makeSnapshot('restore', text, '2026-12-23T12:05:00.000Z'), 'UTC')).toMatch(/^Salinan .*12[.:]05.*: 1 dompet, 2 transaksi\. /);
  });
});
