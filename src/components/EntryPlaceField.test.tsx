import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import EntryPlaceField from './EntryPlaceField';

const point = { entryId: 'kopi', lat: -7.25, lon: 112.75, accuracy: 15 };
const noop = () => undefined;
const field = (props: Partial<Parameters<typeof EntryPlaceField>[0]> = {}) => renderToStaticMarkup(<EntryPlaceField shown={null} pending={false} error="" hidden={false}
  suggestion={null} onRead={noop} onRemove={noop} onUseCategory={noop} location={undefined} {...props} />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replaceAll('&amp;', '&').trim();

describe('the location field of a transaction (MW-348b, idea 113)', () => {
  it('asks nothing until the button is pressed, and says where the point goes', () => {
    expect(field()).toBe('Lokasi opsional Simpan lokasi sekarang Browser akan minta izin dulu. Titiknya disimpan persis di browser ini, buat daftar tempat yang sering kamu datangi, dan ikut “Cadangkan semuanya”.');
  });

  it('shows a stored point with its accuracy, and only that a point is kept in privacy mode', () => {
    expect(field({ shown: point })).toBe('Lokasi opsional Lokasi tersimpan, akurat sekitar 15 m. Hapus lokasi');
    expect(field({ shown: point, hidden: true })).toBe('Lokasi opsional Lokasi tersimpan. Hapus lokasi');
    expect(field({ shown: point, pending: true })).toBe('Lokasi opsional Lokasi terbaca, akurat sekitar 15 m. Ikut tersimpan saat kamu menekan Simpan transaksi. Hapus lokasi');
    expect(field({ shown: null, pending: true })).toContain('Lokasi dihapus saat kamu menekan Simpan transaksi.');
  });

  it('offers the category used most at the place', () => {
    expect(field({ shown: point, pending: true, suggestion: { category: 'Makan & minum', matches: 3, visits: 3, name: 'kopi contoh', reason: '3 dari 3 transaksi di “kopi contoh” memakai Makan & minum.' } }))
      .toContain('Saran dari tempat ini: Makan & minum 3 dari 3 transaksi di “kopi contoh” memakai Makan & minum.');
  });

  it('shows nothing but the problem when the stored places are unreadable', () => {
    expect(field({ shown: point, error: 'Lokasi transaksi tersimpan tidak dapat dibaca.' })).toBe('Lokasi opsional Lokasi transaksi tersimpan tidak dapat dibaca.');
  });
});
