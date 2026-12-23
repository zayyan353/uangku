import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { filterGuideSections, GUIDE_SECTIONS, QUICK_START, rankGuideSections } from './guideSections';

const allText = (section: typeof GUIDE_SECTIONS[number]) => [section.title, section.summary, ...section.steps, ...(section.notes ?? [])].join('\n');

/** Every non-test .tsx under src/, to check that a label the guide quotes is still on screen. */
function appSource(): string {
  const root = new URL('../', import.meta.url);
  const walk = (dir: URL): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? walk(new URL(`${entry.name}/`, dir))
    : entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [readFileSync(new URL(entry.name, dir), 'utf8')] : []);
  return walk(root).join('\n');
}

// Labels of the phone's own system, not of Uangku.
const SYSTEM_LABELS = new Set(['Instal aplikasi']);

describe('MW-230 guide sections', () => {
  it('have unique ids and something to do in each section', () => {
    const ids = GUIDE_SECTIONS.map(section => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of GUIDE_SECTIONS) {
      expect(section.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(section.steps.length, section.id).toBeGreaterThan(0);
      expect(section.title.trim(), section.id).not.toBe('');
    }
    expect(QUICK_START).toHaveLength(4);
  });

  it('cover the features that are live now', () => {
    const text = GUIDE_SECTIONS.map(allText).join('\n');
    for (const label of ['Cadangkan semuanya', 'Pulihkan cadangan', 'Uji file cadangan', 'Gabung jadi transfer', 'Bukan transfer', 'Aman dibelanjakan hari ini',
      'Utang dan cicilan', 'Isi kategori otomatis', 'Saran dari riwayat', 'Cek saldo', 'Rutin bulan ini', 'Simpan sebagai template', 'Kelola kategori', 'Kelola mata uang', 'Impor mutasi']) {
      expect(text, label).toContain(label);
    }
  });

  it('quote only labels that the app really shows', () => {
    const source = appSource();
    const text = [...GUIDE_SECTIONS.map(allText), ...QUICK_START.map(step => step.text)].join('\n');
    const quoted = [...new Set([...text.matchAll(/“([^”]+)”/g)].map(match => match[1]))]
      .filter(label => !label.includes('…') && !SYSTEM_LABELS.has(label));
    expect(quoted.length).toBeGreaterThan(30);
    expect(quoted.filter(label => !source.includes(label))).toEqual([]);
  });

  it('finds sections by every word typed, whatever the case', () => {
    expect(filterGuideSections('')).toBe(GUIDE_SECTIONS);
    expect(filterGuideSections('   ')).toBe(GUIDE_SECTIONS);
    expect(filterGuideSections('CICILAN').map(section => section.id)).toContain('utang');
    expect(filterGuideSections('frasa sandi').map(section => section.id)).toEqual(['cadangan']);
    // MW-349c: the section named by the words comes first, whatever its place on the page, and the rest keep page order.
    const ranked = rankGuideSections('cadangan').map(section => section.id);
    expect(ranked[0]).toBe('cadangan');
    expect([...ranked].sort()).toEqual(filterGuideSections('cadangan').map(section => section.id).sort());
    expect(ranked.slice(1)).toEqual(filterGuideSections('cadangan').map(section => section.id).filter(id => id !== 'cadangan'));
    expect(filterGuideSections('tidak-ada-kata-ini')).toEqual([]);
  });
});
