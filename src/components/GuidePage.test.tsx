import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GuidePage, { GuideIntro } from './GuidePage';
import { GUIDE_SECTIONS, QUICK_START } from '../lib/guideSections';

describe('MW-230 Panduan page', () => {
  it('shows the quick start, the index and every section with its open button', () => {
    const html = renderToStaticMarkup(<GuidePage onOpen={() => {}} />);
    for (const step of QUICK_START) expect(html).toContain(step.title);
    for (const section of GUIDE_SECTIONS) {
      expect(html).toContain(`id="guide-${section.id}-title"`);
      expect(html).toContain(section.summary);
    }
    expect(html).toContain('Buka Impor mutasi');
    // Section links scroll inside the page: an href would change the hash, which is the page route.
    expect(html).not.toMatch(/href="#/);
  });

  it('MW-185b: offers to copy the quick-entry address only in its own section', () => {
    const html = renderToStaticMarkup(<GuidePage onOpen={() => {}} />);
    expect(html.match(/data-testid="quick-entry-copy"/g)).toHaveLength(1);
    const section = html.slice(html.indexOf('data-guide="catat-cepat"'));
    expect(section.slice(0, section.indexOf('</section>'))).toContain('Salin alamat pengeluaran');
    expect(html).toContain('Salin alamat pemasukan');
  });

  it('keeps the intro closed with the four first steps and a way to the full guide', () => {
    const html = renderToStaticMarkup(<GuideIntro onOpenGuide={() => {}} />);
    expect(html).toMatch(/^<details class="guide-intro"/);
    expect(html).toContain('Baru di sini? Lihat 4 langkah awal');
    expect(html.match(/<li>/g)).toHaveLength(4);
    expect(html).toContain('Baca panduan lengkap');
  });
});
