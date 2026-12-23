import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CategoryManager from './CategoryManager';
import { defaultCategorySettings } from '../lib/categorySettings';

// The provider reads browser storage; the manager only needs the flag.
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: false }) }));

function render(unreadableRaw?: string) {
  return renderToStaticMarkup(<CategoryManager settings={{ ...defaultCategorySettings(), rules: [] }} unreadableRaw={unreadableRaw}
    onSave={async () => true} onClose={() => undefined} />);
}
function saveButton(html: string) {
  const end = html.lastIndexOf('Simpan pengaturan</button>');
  return end < 0 ? '' : html.slice(html.lastIndexOf('<button', end), end);
}

describe('MW-130d overall monthly limit in the budget tab', () => {
  const manager = (props: { totals?: Record<string, number>; totalsError?: string }) => renderToStaticMarkup(<CategoryManager
    settings={{ ...defaultCategorySettings(), rules: [] }} currency="IDR" currencies={['IDR']} {...props} onSave={async () => true} onClose={() => undefined} />);
  const field = (html: string) => /<input[^>]*aria-label="Batas seluruh pengeluaran \(IDR\)"[^>]*>/.exec(html)?.[0] ?? '';

  it('offers an empty optional field when no limit is stored', () => {
    const html = manager({});
    expect(field(html)).toContain('value=""');
    expect(field(html)).toContain('placeholder="Tanpa batas"');
    expect(html).toContain('ikut file “Cadangkan semuanya”');
    expect(html).not.toContain('belum ikut file cadangan');
  });
  it('shows the stored limit of the selected currency', () => {
    expect(field(manager({ totals: { IDR: 500000000 } }))).toContain('value="5000000"');
  });
  it('replaces the field with a notice when the stored value cannot be read', () => {
    const html = manager({ totalsError: 'Batas seluruh pengeluaran tersimpan tidak dapat dibaca.' });
    expect(field(html)).toBe('');
    expect(html).toContain('Batas seluruh pengeluaran tersimpan tidak dapat dibaca.');
  });
});

describe('MW-102a CategoryManager with unreadable stored settings', () => {
  it('keeps Simpan pengaturan off and offers the raw download first', () => {
    const html = render('{bad');
    expect(html).toContain('Unduh pengaturan lama (mentah)');
    expect(saveButton(html)).toContain('disabled=""');
    expect(saveButton(html)).toContain('aria-describedby="category-unreadable-help"');
    // The broken text itself is offered as a file, never rendered into the page.
    expect(html).not.toContain('{bad');
  });
  it('is unchanged for readable settings', () => {
    const html = render();
    expect(html).not.toContain('Unduh pengaturan lama (mentah)');
    expect(saveButton(html)).not.toBe('');
    expect(saveButton(html)).not.toContain('disabled');
  });
});

describe('MW-193b fill limits from history in the budget tab', () => {
  const suggestions = { average: { label: 'Rata-rata 3 bulan terakhir', limits: { Makan: 1_240_000 } }, lastMonth: { label: 'Pengeluaran November 2026', limits: {} } };
  const manager = (suggest?: () => typeof suggestions | null, budgetsError = '') => renderToStaticMarkup(<CategoryManager
    settings={{ ...defaultCategorySettings(), rules: [] }} currency="IDR" currencies={['IDR']} budgetsError={budgetsError} suggestBudgets={suggest}
    onSave={async () => true} onClose={() => undefined} />);
  const group = (html: string) => /<div class="category-budget-history"[\s\S]*?<\/span><\/div>/.exec(html)?.[0] ?? '';

  it('offers both bases and turns off one with no spending', () => {
    const html = group(manager(() => suggestions));
    expect(html).toContain('data-testid="manager-budget-suggest"');
    expect(html).toMatch(/<button type="button" class="button secondary small">Rata-rata 3 bulan<\/button>/);
    expect(html).toMatch(/<button type="button" class="button secondary small" disabled="">Bulan lalu<\/button>/);
    expect(html).toContain('Belum disimpan sampai kamu klik Simpan pengaturan.');
  });
  it('offers nothing without earlier spending, without the source, or while the limits are unreadable', () => {
    expect(group(manager(() => null))).toBe('');
    expect(group(manager())).toBe('');
    expect(group(manager(() => suggestions, 'Anggaran tersimpan tidak dapat dibaca.'))).toBe('');
  });
});

describe('MW-338a: ready-made category packs', () => {
  it('offers the three packs with the names the chosen one adds', () => {
    const html = render();
    expect(html).toContain('Paket kategori siap pakai');
    expect(html).toContain('<option value="pelajar" selected="">Pelajar</option><option value="pekerja">Pekerja</option><option value="perantau">Perantau</option>');
    expect(html).toContain('Isinya: Biaya kuliah, Buku &amp; alat tulis, Fotokopi &amp; cetak, Kegiatan kampus, Uang saku, Kiriman keluarga. Yang sudah ada tidak ditambah dua kali.');
    expect(html).toContain('Tambahkan paket</button>');
  });
});
