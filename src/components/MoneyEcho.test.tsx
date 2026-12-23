import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MoneyEcho from './MoneyEcho';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async importOriginal => ({
  ...await importOriginal<typeof import('./PrivacyAmounts')>(),
  usePrivacyAmounts: () => privacy,
}));

const render = (text: string, currency?: 'IDR' | 'TRY') => renderToStaticMarkup(<MoneyEcho text={text} currency={currency} />);

// MW-273: the read-back under every amount field had no test of its own.
describe('MoneyEcho', () => {
  beforeEach(() => { privacy.hidden = false; });

  it('reads a long amount back with thousands separators', () => {
    const html = render('2400000', 'IDR');
    expect(html).toContain('data-testid="money-echo"');
    expect(html).toMatch(/Terbaca: Rp\s?2\.400\.000/);
  });

  it('reads a Lira amount with its decimals', () => {
    expect(render('1250,5', 'TRY')).toMatch(/Terbaca: .*1\.250,50/);
  });

  it('shows nothing for an empty, short or unreadable amount, or with no currency', () => {
    expect(render('', 'IDR')).toBe('');
    expect(render('   ', 'IDR')).toBe('');
    expect(render('950', 'IDR')).toBe('');
    expect(render('dua juta', 'IDR')).toBe('');
    expect(render('2400000')).toBe('');
  });

  it('masks the read-back while amounts are hidden', () => {
    privacy.hidden = true;
    const html = render('2400000', 'IDR');
    expect(html).toContain('Terbaca: IDR •••••');
    expect(html).not.toContain('2.400.000');
  });
});
