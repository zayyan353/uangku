import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GuidePage, { GuideIntro, GuideTopics } from './GuidePage';
import { PLAN_ROWS } from '../lib/planRows';
import { GUIDE_SECTIONS, guideSectionsFor, QUICK_START } from '../lib/guideSections';

describe('MW-230 Panduan page', () => {
  it('shows the quick start, the index and every section with its open button', () => {
    const html = renderToStaticMarkup(<GuidePage onOpen={() => {}} />);
    for (const step of QUICK_START) expect(html).toContain(step.title);
    for (const section of guideSectionsFor(false)) {
      expect(html).toContain(`id="guide-${section.id}-title"`);
      expect(html).toContain(section.summary);
    }
    expect(html).toContain('Buka Impor mutasi');
    // Section links scroll inside the page: an href would change the hash, which is the page route.
    expect(html).not.toMatch(/href="#/);
  });

  it('MW-381: lists every topic of the new look closed, each leading to its own page', () => {
    const html = renderToStaticMarkup(<GuideTopics onOpen={() => {}} onPlan={() => {}} />);
    for (const section of guideSectionsFor(true)) expect(html).toContain(`id="guide-${section.id}"`);
    expect(html.match(/<details/g)).toHaveLength(guideSectionsFor(true).length + 1);
    expect(html).not.toMatch(/<details[^>]* open/);
    // The old first page and its short mode have no place in the new look, and the other way round.
    expect(html).not.toMatch(/Buka Ringkasan|di Ringkasan|data-guide="(ringkasan|mode-sederhana)"/);
    expect(renderToStaticMarkup(<GuidePage onOpen={() => {}} />)).not.toMatch(/data-guide="(hari-ini|rencana)"/);
    expect(html).toContain('Buka Utang dan cicilan');
    // Every part that can be set up has a topic, apart from the ones a wider topic covers.
    const explained = new Set(GUIDE_SECTIONS.map(section => section.plan));
    expect(PLAN_ROWS.filter(row => !row.always && row.group !== 'lain' && !explained.has(row.id)).map(row => row.id).sort())
      .toEqual(['anggaran-mingguan', 'anggaran-tag', 'kunci-bulan', 'perkiraan-pemasukan', 'rekap-tahunan', 'tempat-sering', 'umur-uang']);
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
