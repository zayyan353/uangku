/**
 * The page a URL names. Routes live in the hash so the single-file build needs no server rules,
 * and the first page keeps the plain address: Ringkasan, or “Hari ini” in the new look (MW-364), where the old
 * Ringkasan cards are the “Rencana” page.
 */
export type RoutePage = 'today' | 'overview' | 'wallets' | 'transactions' | 'import' | 'guide';

const PLAN_HASH = '#/rencana';
const HASHES: Readonly<Record<RoutePage, string>> = { today: '', overview: '', wallets: '#/dompet', transactions: '#/transaksi', import: '#/impor', guide: '#/panduan' };

/** '' for the first page, otherwise '#/dompet', '#/transaksi', '#/impor', '#/panduan', or '#/rencana' in the new look. */
export function hashForPage(page: RoutePage, newLook = false): string {
  return newLook && page === 'overview' ? PLAN_HASH : HASHES[page];
}

/**
 * An empty, bare ('#', '#/') or unknown hash is the first page: a mistyped address still opens the app. The address
 * of “Rencana” opens the same cards in the old look, where they are Ringkasan.
 */
export function pageFromHash(hash: string, newLook = false): RoutePage {
  if (hash === PLAN_HASH) return 'overview';
  const found = (Object.keys(HASHES) as RoutePage[]).find(page => HASHES[page] !== '' && HASHES[page] === hash);
  return found ?? (newLook ? 'today' : 'overview');
}

/**
 * The current address with the hash of `page`. It is built from the whole address, not from the
 * path: a path that starts with two slashes would be read as another host and refused.
 */
export function addressForPage(href: string, page: RoutePage, newLook = false): string {
  const url = new URL(href);
  url.hash = hashForPage(page, newLook);
  return url.href;
}
