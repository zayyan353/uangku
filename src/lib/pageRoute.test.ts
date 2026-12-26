import { describe, expect, it } from 'vitest';
import { addressForPage, hashForPage, pageFromHash, planFromHash, type RoutePage } from './pageRoute';
import { PLAN_GROUPS, PLAN_ROWS } from './planRows';

describe('MW-113a page routes', () => {
  it('gives each page its own address and Ringkasan the plain one', () => {
    expect((['overview', 'wallets', 'transactions', 'import', 'guide'] as RoutePage[]).map(page => hashForPage(page))).toEqual(['', '#/dompet', '#/transaksi', '#/impor', '#/panduan']);
  });
  it('reads a page back from its hash', () => {
    for (const page of ['overview', 'wallets', 'transactions', 'import', 'guide'] as RoutePage[]) expect(pageFromHash(hashForPage(page))).toBe(page);
  });
  it('opens Ringkasan for an empty, bare or unknown hash instead of failing', () => {
    for (const hash of ['', '#', '#/', '#/tidak-ada', '#dompet', '#/dompet/', '#/Dompet', '#/transaksi?x=1', '#/constructor', '#/__proto__']) expect(pageFromHash(hash), hash).toBe('overview');
  });
  it('MW-364: the new look opens on “Hari ini” and keeps the old cards under “Rencana”', () => {
    const pages = ['today', 'overview', 'wallets', 'transactions', 'import', 'guide'] as RoutePage[];
    expect(pages.map(page => hashForPage(page, true))).toEqual(['', '#/rencana', '#/dompet', '#/transaksi', '#/impor', '#/panduan']);
    for (const page of pages) expect(pageFromHash(hashForPage(page, true), true)).toBe(page);
    for (const hash of ['', '#', '#/', '#/tidak-ada']) expect(pageFromHash(hash, true), hash).toBe('today');
    // An address saved in the new look still opens the same cards after switching back.
    expect(pageFromHash('#/rencana')).toBe('overview');
    expect(addressForPage('https://contoh.invalid/uangku/#/dompet', 'overview', true)).toBe('https://contoh.invalid/uangku/#/rencana');
    expect(addressForPage('https://contoh.invalid/uangku/#/dompet', 'today', true)).toBe('https://contoh.invalid/uangku/');
  });
  it('MW-372: gives every row of “Rencana” an address of its own', () => {
    const home = 'https://contoh.invalid/uangku/';
    for (const { id } of PLAN_ROWS) {
      const { hash } = new URL(addressForPage(home, 'overview', true, id));
      expect(hash).toBe(`#/rencana/${id}`);
      expect([pageFromHash(hash, true), planFromHash(hash)]).toEqual(['overview', id]);
      // The old look has the same cards on one page.
      expect(pageFromHash(hash)).toBe('overview');
      expect(addressForPage(home, 'overview', false, id)).toBe(home);
    }
    for (const hash of ['#/rencana', '#/rencana/', '#/rencana/tidak-ada', '#/dompet', '#/rencana/anggaran/x', '#/rencana/constructor']) expect(planFromHash(hash), hash).toBeNull();
    expect(addressForPage(home, 'wallets', true, 'anggaran')).toBe(`${home}#/dompet`);
  });
  it('MW-372: has no two rows alike, and no group without rows', () => {
    expect(new Set(PLAN_ROWS.map(row => row.id)).size).toBe(PLAN_ROWS.length);
    // MW-390: “Fitur lain” has two pages, from “Rencana” and from “Dompet”; neither is a row of its own in PLAN_ROWS' lists.
    const named = PLAN_ROWS.filter(row => row.group !== 'lain');
    expect(new Set(named.map(row => row.label)).size).toBe(named.length);
    for (const group of PLAN_GROUPS) expect(PLAN_ROWS.some(row => row.group === group.id), group.id).toBe(true);
  });
  it('writes the page into the address it is given, whatever the path looks like', () => {
    expect(addressForPage('https://zayyan353.github.io/uangku/', 'wallets')).toBe('https://zayyan353.github.io/uangku/#/dompet');
    expect(addressForPage('https://zayyan353.github.io/uangku/index.html?x=%23y#/dompet', 'import')).toBe('https://zayyan353.github.io/uangku/index.html?x=%23y#/impor');
    // Ringkasan has the plain address: the hash goes, the query stays.
    expect(addressForPage('http://127.0.0.1:4180/?a=1#/transaksi', 'overview')).toBe('http://127.0.0.1:4180/?a=1');
    // A path that starts with two slashes stays on this host. Joined from the path alone it read as "http://index.html/…".
    expect(addressForPage('http://127.0.0.1:4180//', 'wallets')).toBe('http://127.0.0.1:4180//#/dompet');
    expect(addressForPage('http://127.0.0.1:4180//index.html', 'transactions')).toBe('http://127.0.0.1:4180//index.html#/transaksi');
    expect(new URL(addressForPage('http://127.0.0.1:4180//index.html', 'transactions')).host).toBe('127.0.0.1:4180');
    expect(addressForPage('file:///C:/Uangku/index.html', 'import')).toBe('file:///C:/Uangku/index.html#/impor');
  });
});
