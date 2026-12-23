import { describe, expect, it } from 'vitest';
import { completeTag, noteTags, tagQuery, tagSuggestions, tagsInUse } from './tags';

describe('MW-322 tag dari keterangan', () => {
  it('membaca #kata sebagai tag, huruf kecil, tanpa dobel', () => {
    expect(noteTags('Makan malam #Bali #kantor #bali')).toEqual(['bali', 'kantor']);
    expect(noteTags('#liburan-2027 tiket')).toEqual(['liburan-2027']);
    expect(noteTags('Oleh-oleh #Çay #ödeme')).toEqual(['çay', 'ödeme']);
  });

  it('tidak menganggap angka, alamat, atau kata tengah sebagai tag', () => {
    expect(noteTags('Kamar #2 lantai #12')).toEqual([]);
    expect(noteTags('https://contoh.id/#bagian dan a#b dan &#39;')).toEqual([]);
    expect(noteTags('##dobel')).toEqual([]);
    expect(noteTags('akhir #rapi-_ saja')).toEqual(['rapi']);
  });

  it('pencarian satu tag dikenali, sisanya tetap pencarian biasa', () => {
    expect(tagQuery(' #Bali ')).toBe('bali');
    expect(tagQuery('#bali makan')).toBeNull();
    expect(tagQuery('bali')).toBeNull();
    expect(tagQuery('#12')).toBeNull();
  });

  it('daftar tag terurut menurut seringnya', () => {
    expect(tagsInUse(['a #kopi', 'b #bali', 'c #bali #kopi', 'd #bali', 'tanpa tag'])).toEqual([
      { tag: 'bali', count: 3 }, { tag: 'kopi', count: 2 }]);
  });

  it('menyarankan tag yang sudah dipakai saat kata terakhir diawali #', () => {
    const known = ['bali', 'bandung', 'kopi'];
    expect(tagSuggestions('Tiket #ba', known)).toEqual(['bali', 'bandung']);
    expect(tagSuggestions('Tiket #', known)).toEqual(['bali', 'bandung', 'kopi']);
    expect(tagSuggestions('Tiket #bali', known)).toEqual([]);
    expect(tagSuggestions('#bali kopi #', known)).toEqual(['bandung', 'kopi']);
    expect(tagSuggestions('Tiket bali', known)).toEqual([]);
    expect(completeTag('Tiket #ba', 'bali')).toBe('Tiket #bali ');
  });
});
