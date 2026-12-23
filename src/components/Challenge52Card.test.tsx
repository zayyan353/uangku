import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Challenge52 } from '../lib/challenge52';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ setting: null as Challenge52 | null, error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useChallenge52', () => ({ useChallenge52: () => ({ setting: stored.setting, raw: null, error: stored.error, save: vi.fn() }) }));
const { default: Challenge52Card, exampleText } = await import('./Challenge52Card');

// Sample data only.
const render = (demo = false) => renderToStaticMarkup(<Challenge52Card demo={demo} currency="IDR" currencies={['IDR']} today="2026-12-16" />);

describe('MW-207a 52-week challenge card', () => {
  it('offers to start, and nothing with sample data', () => {
    stored.setting = null; stored.error = ''; privacy.hidden = false;
    expect(render()).toContain('Mulai tantangan');
    expect(render(true)).toContain('bisa dimulai setelah kamu memakai data sendiri');
    expect(render(true)).not.toContain('Mulai tantangan');
  });

  it('names the currency in the worked example (MW-277)', () => {
    stored.setting = null; stored.error = ''; privacy.hidden = false;
    expect(render().replace(/\u00a0/g, ' ')).toContain('Dengan Rp 10.000 per bagian, totalnya Rp 13.780.000 setahun.');
    expect(exampleText('TRY')).toBe('Dengan ₺10 per bagian, totalnya ₺13.780 setahun.');
    expect(exampleText('IDR', true)).toBe('Dengan 10.000 IDR per bagian, totalnya 13.780.000 IDR setahun.');
  });

  it('keeps the worked example free of money amounts in privacy mode (MW-283)', () => {
    stored.setting = null; stored.error = ''; privacy.hidden = true;
    const html = render();
    privacy.hidden = false;
    expect(html).toContain('Dengan 10.000 IDR per bagian');
    expect(html).not.toMatch(/Rp[ \u00a0]*\d/);
  });

  it('shows the week, what is due with missed weeks, and 52 boxes', () => {
    stored.setting = { currency: 'IDR', unit: 1_000_000, start: '2026-11-30', done: 1 }; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Minggu ke-3 dari 52');
    expect(html).toContain('data-testid="challenge-due" data-amount="5000000" data-missed="1"');
    expect(html).toContain('termasuk 1 minggu yang kelewat');
    expect(html.match(/class="challenge-week /g)).toHaveLength(52);
    expect(html).toMatch(/aria-label="Minggu 1, Rp.10.000, sudah"/);
    expect(html).toContain('Sudah nabung minggu ini');
    expect(html).toContain('Batalkan centang terakhir');
  });

  it('hides amounts while amounts are hidden', () => {
    stored.setting = { currency: 'IDR', unit: 1_000_000, start: '2026-11-30', done: 1 }; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('aria-label="Minggu 1, sudah"');
  });
});
