import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrivacyNotice } from './PrivacyNotice';

const OFFLINE_SENTENCE = 'Di situs terbitnya (alamat https), setelah pernah dibuka dengan internet, Uangku bisa dibuka lagi tanpa internet: browser menyimpan salinan halaman aplikasi, bukan catatanmu, dan memakainya hanya saat jaringan tidak terjangkau, jadi yang terbuka adalah versi terakhir yang pernah dimuat di perangkat ini.';

describe('MW-114c offline opening is disclosed', () => {
  it('says it once in "Privasi dan cadangan", next to where the records are kept', () => {
    const html = renderToStaticMarkup(<PrivacyNotice onClose={() => {}} />);
    expect(html.split(OFFLINE_SENTENCE)).toHaveLength(2);
    expect(html.indexOf('Di mana catatanmu disimpan')).toBeLessThan(html.indexOf(OFFLINE_SENTENCE));
    expect(html.indexOf(OFFLINE_SENTENCE)).toBeLessThan(html.indexOf('Supaya tidak hilang'));
  });
  it('says it in the README section on storage', () => {
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
    const section = readme.slice(readme.indexOf('## Penyimpanan dan cadangan'), readme.indexOf('### Tambah ke Layar Utama'));
    expect(section).toContain('bisa dibuka lagi tanpa internet');
    expect(section).toContain('bukan catatan');
  });
});
