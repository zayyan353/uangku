import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isQuickEntryHash, QUICK_ENTRY_ID, quickEntryAddress, quickEntryFromHash } from './quickEntry';

const wallets = [
  { id: 'w1', name: 'Bank Sintetis', currency: 'IDR' as const },
  { id: 'w2', name: 'Dompet Lira', currency: 'TRY' as const },
];
const categories = ['Belum dikategorikan', 'Makan', 'Transportasi', 'Gaji'];

describe('MW-185a quick-entry address', () => {
  it('is only #/catat, alone or with a query', () => {
    expect(isQuickEntryHash('#/catat')).toBe(true);
    expect(isQuickEntryHash('#/catat?nominal=1')).toBe(true);
    for (const hash of ['', '#/', '#/catatan', '#/catat/x', '#/transaksi', 'catat']) expect(isQuickEntryHash(hash), hash).toBe(false);
    expect(quickEntryFromHash('#/transaksi', wallets, categories)).toBeNull();
  });

  it('fills an expense from every field, matching names without case', () => {
    const quick = quickEntryFromHash('#/catat?jenis=keluar&nominal=25.000&kategori=makan&catatan=Kopi%20sore&dompet=bank+sintetis', wallets, categories, 'w2');
    expect(quick).toEqual({ warnings: [], template: { id: QUICK_ENTRY_ID, name: 'Catat cepat', type: 'expense', walletId: 'w1', currency: 'IDR', category: 'Makan', note: 'Kopi sore', amount: 2_500_000 } });
  });

  it('opens a bare address as an expense in the fallback wallet, with nothing filled', () => {
    expect(quickEntryFromHash('#/catat', wallets, categories, 'w2')).toEqual({ warnings: [], template: { id: QUICK_ENTRY_ID, name: 'Catat cepat', type: 'expense', walletId: 'w2', currency: 'TRY', category: 'Belum dikategorikan', note: '' } });
    expect(quickEntryFromHash('#/catat', wallets, categories, 'gone')?.template.walletId).toBe('w1');
  });

  it('reads income and the amount in the wallet currency', () => {
    const quick = quickEntryFromHash('#/catat?jenis=masuk&nominal=12,50&dompet=Dompet%20Lira&kategori=Gaji', wallets, categories);
    expect(quick?.template).toMatchObject({ type: 'income', walletId: 'w2', currency: 'TRY', amount: 1250, category: 'Gaji' });
  });

  it('says what it could not fill instead of guessing', () => {
    const quick = quickEntryFromHash('#/catat?jenis=hutang&nominal=abc&kategori=Hobi&dompet=Bank%20Lain', wallets, categories, 'w1')!;
    expect(quick.template).toEqual({ id: QUICK_ENTRY_ID, name: 'Catat cepat', type: 'expense', walletId: 'w1', currency: 'IDR', category: 'Belum dikategorikan', note: '' });
    expect(quick.warnings).toEqual([
      'Jenis “hutang” tidak dikenal, jadi formulir dibuka sebagai pengeluaran. Pakai jenis=keluar atau jenis=masuk.',
      'Dompet “Bank Lain” tidak ditemukan. Periksa dompet sebelum menyimpan.',
      'Nominal “abc” belum bisa dibaca. Isi nominal di formulir.',
      'Kategori “Hobi” tidak ada. Pilih kategori sebelum menyimpan.',
    ]);
    expect(quickEntryFromHash('#/catat?nominal=-5000', wallets, categories)?.warnings).toEqual(['Nominal “-5000” belum bisa dibaca. Isi nominal di formulir.']);
  });

  it('drops control characters and long notes, and needs a wallet', () => {
    const quick = quickEntryFromHash(`#/catat?catatan=${encodeURIComponent(`a\nb${'x'.repeat(3000)}`)}`, wallets, categories)!;
    expect(quick.template.note.startsWith('a b')).toBe(true);
    expect(quick.template.note).toHaveLength(2000);
    expect(quickEntryFromHash('#/catat', [], categories)).toBeNull();
  });

  it('is what the installed app offers on a long press', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8')) as { shortcuts: Array<{ name: string; url: string }> };
    expect(manifest.shortcuts.map(item => [item.name, item.url])).toEqual([['Catat pengeluaran', './#/catat?jenis=keluar'], ['Catat pemasukan', './#/catat?jenis=masuk']]);
    for (const item of manifest.shortcuts) {
      const quick = quickEntryFromHash(item.url.slice(2), wallets, categories)!;
      expect(quick.warnings).toEqual([]);
    }
  });
});

describe('MW-185b quick-entry address to copy', () => {
  const place = { origin: 'https://contoh.example', pathname: '/uangku/' };
  it('builds the address of this copy for each kind, and reads back as the same kind', () => {
    expect(quickEntryAddress(place, 'expense')).toBe('https://contoh.example/uangku/#/catat?jenis=keluar');
    expect(quickEntryAddress(place, 'income')).toBe('https://contoh.example/uangku/#/catat?jenis=masuk');
    const wallets = [{ id: 'w1', name: 'Dompet sintetis', currency: 'TRY' as const }];
    for (const type of ['expense', 'income'] as const) {
      const hash = new URL(quickEntryAddress(place, type)).hash;
      const entry = quickEntryFromHash(hash, wallets, []);
      expect(entry?.template.type).toBe(type);
      expect(entry?.warnings).toEqual([]);
    }
  });
});
