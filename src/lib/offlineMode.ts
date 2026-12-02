/**
 * Offline opening (MW-114a). `public/sw.js` keeps a copy of the page, the manifest and the icons;
 * it never sees the records, which stay in browser storage.
 */

/**
 * Public switch, on since MW-114b: `tests/offline_browser.py` exercises the worker in CI.
 * To withdraw offline opening, turn this off and unregister the worker; its cache holds static files only.
 */
const PUBLIC_OFFLINE_ENABLED: boolean = true;

/** `?uangku-offline=uji` on a loopback address registers the worker for a browser test. */
const TEST_PARAMETER = 'uangku-offline';
const TEST_VALUE = 'uji';

/** The marker `public/sw.js` adds to a page it serves from its copy. */
const SERVED_SELECTOR = 'meta[name="uangku-served"][content="cache"]';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether this address registers the worker: 'public' on a published https address, 'test' on a
 * loopback address that asks for it, otherwise null. Previews and other tests stay without one.
 */
export function offlineRegistration(
  address: { protocol: string; hostname: string; search: string },
  publicEnabled: boolean = PUBLIC_OFFLINE_ENABLED,
): 'public' | 'test' | null {
  if (LOOPBACK.has(address.hostname)) {
    const asked = ['http:', 'https:'].includes(address.protocol)
      && new URLSearchParams(address.search).get(TEST_PARAMETER) === TEST_VALUE;
    return asked ? 'test' : null;
  }
  return publicEnabled && address.protocol === 'https:' ? 'public' : null;
}

/** True when the service worker answered this page load from its copy because the network failed. */
export function servedFromCache(page: { querySelector(selector: string): unknown } | undefined): boolean {
  try { return Boolean(page?.querySelector(SERVED_SELECTOR)); }
  catch { return false; }
}

/** "Offline · versi abc1234" for a page served from the copy, otherwise "build abc1234". */
export function buildLabel(build: string, offline: boolean): string {
  return offline ? `Offline · versi ${build}` : `build ${build}`;
}

/** Registers `sw.js` next to the page where `offlineRegistration` allows it. Failure leaves the app as it was. */
export function registerOfflineWorker(): void {
  try {
    if (!('serviceWorker' in navigator) || !offlineRegistration(location)) return;
    const register = () => {
      navigator.serviceWorker.register(new URL('sw.js', location.href), { updateViaCache: 'none' }).catch(() => {});
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  } catch {
    // Blocked or unavailable service workers only mean the app needs the network to open.
  }
}
