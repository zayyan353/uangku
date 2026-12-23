import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SourceDocument } from '../lib/sourceModel';

const stored = vi.hoisted(() => ({ categories: [] as string[], error: '' }));
vi.mock('../hooks/useNoSpend', () => ({ useNoSpend: () => ({ categories: stored.categories, raw: null, error: stored.error, save: vi.fn() }) }));
const { default: NoSpendCard } = await import('./NoSpendCard');

// Sample data only.
const data = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }], entries: [
    { id: 'e1', date: '2026-12-02', type: 'expense', walletId: 'bank', amount: 10_000, category: 'Jajan', note: '' },
  ] },
} as unknown as SourceDocument;
const render = (demo = false) => renderToStaticMarkup(<NoSpendCard demo={demo} data={data} currency="IDR" today="2026-12-03" categoryNames={['Jajan', 'Belanja']} />);

describe('MW-215a no-spend card', () => {
  it('shows the count, the run and one square per day', () => {
    stored.categories = []; stored.error = '';
    const html = render();
    expect(html).toContain('data-testid="no-spend-count" data-clear="1" data-elapsed="2"');
    expect(html).toContain('1 dari 2 hari');
    expect(html).toContain('aria-label="1 Des 2026: sebelum catatan pertama"');
    expect(html).toContain('Desember 2026');
    expect(html).toContain('data-testid="no-spend-streak">1 hari');
    expect((html.match(/class="no-spend-day /g) ?? []).length).toBe(31);
    expect(html).toContain('aria-label="2 Des 2026: ada jajan"');
    expect(html).toContain('Dihitung jajan: semua pengeluaran');
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
  });

  it('MW-311: lines the days up under weekday names and explains the colours', () => {
    stored.categories = []; stored.error = '';
    const html = render();
    expect(html).toContain('<span>Sen</span><span>Sel</span>');
    // 1 December 2026 is a Tuesday, the second column.
    expect(html).toContain('class="no-spend-day is-before starts-2"');
    expect(html).toContain('Tanpa jajan</span>');
    expect(html).toContain('Belum lewat</span>');
  });

  it('MW-268: an empty ledger shows where counting starts instead of a run', () => {
    stored.categories = []; stored.error = '';
    const empty = { ...data, state: { ...data.state, entries: [] } } as unknown as SourceDocument;
    const html = renderToStaticMarkup(<NoSpendCard demo={false} data={empty} currency="IDR" today="2026-12-03" categoryNames={['Jajan']} />);
    expect(html).toContain('data-testid="no-spend-empty"');
    expect(html).toContain('dihitung mulai dari catatan pertamamu di IDR');
    expect(html).not.toContain('data-testid="no-spend-count"');
    expect(html).not.toContain('no-spend-days');
  });

  it('names the picked categories and locks when the pick is unreadable', () => {
    stored.categories = ['Belanja']; stored.error = '';
    expect(render()).toContain('data-clear="2"');
    expect(render()).toContain('Dihitung jajan: Belanja.');
    stored.error = 'Pilihan hari tanpa jajan tersimpan tidak dapat dibaca.';
    expect(render()).toContain('role="alert"');
    expect(render()).not.toContain('Pilih yang dihitung jajan');
  });

  it('MW-215b offers the months since the records began', () => {
    stored.categories = []; stored.error = '';
    expect(render()).not.toContain('Bulan hari tanpa jajan');
    const older = { ...data, state: { ...data.state, entries: [...data.state.entries,
      { id: 'e0', date: '2026-10-20', type: 'expense', walletId: 'bank', amount: 5_000, category: 'Jajan', note: '' }] } } as unknown as SourceDocument;
    const html = renderToStaticMarkup(<NoSpendCard demo={false} data={older} currency="IDR" today="2026-12-03" categoryNames={['Jajan']} />);
    expect(html).toContain('aria-label="Bulan hari tanpa jajan"');
    expect(html).toContain('<option value="2026-12" selected="">Desember 2026</option><option value="2026-11">November 2026</option><option value="2026-10">Oktober 2026</option></select>');
    expect(html).toContain('Berturut-turut sampai hari ini');
  });
});
