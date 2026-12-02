import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildLabel, offlineRegistration, servedFromCache } from './offlineMode';

describe('MW-114a offlineRegistration', () => {
  const published = { protocol: 'https:', hostname: 'zayyan353.github.io', search: '' };
  it('registers on the published https address (MW-114b), and not when the public switch is off', () => {
    expect(offlineRegistration(published)).toBe('public');
    expect(offlineRegistration({ ...published, search: '?uangku-offline=uji' })).toBe('public');
    expect(offlineRegistration(published, false)).toBeNull();
  });
  it('never registers on a published address that is not https, with or without the test query', () => {
    expect(offlineRegistration({ ...published, protocol: 'http:' }, true)).toBeNull();
    expect(offlineRegistration({ ...published, protocol: 'file:' }, true)).toBeNull();
    expect(offlineRegistration({ ...published, search: '?uangku-offline=uji' }, false)).toBeNull();
  });
  it('leaves preview and dev addresses without a worker, also when the public switch is on', () => {
    for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
      expect(offlineRegistration({ protocol: 'http:', hostname, search: '' }, true)).toBeNull();
      expect(offlineRegistration({ protocol: 'https:', hostname, search: '?private=synthetic' }, true)).toBeNull();
    }
  });
  it('registers on a loopback address only for the exact test query', () => {
    const preview = { protocol: 'http:', hostname: '127.0.0.1' };
    expect(offlineRegistration({ ...preview, search: '?uangku-offline=uji' })).toBe('test');
    expect(offlineRegistration({ ...preview, search: '?private=synthetic&uangku-offline=uji' })).toBe('test');
    expect(offlineRegistration({ ...preview, search: '?uangku-offline=1' })).toBeNull();
    expect(offlineRegistration({ ...preview, search: '?uangku-offline' })).toBeNull();
    expect(offlineRegistration({ protocol: 'file:', hostname: 'localhost', search: '?uangku-offline=uji' })).toBeNull();
  });
});

describe('MW-114a footer label', () => {
  it('reads the marker the worker adds to a page served from its copy', () => {
    const selectors: string[] = [];
    const marked = { querySelector: (selector: string) => { selectors.push(selector); return {}; } };
    expect(servedFromCache(marked)).toBe(true);
    expect(selectors).toEqual(['meta[name="uangku-served"][content="cache"]']);
    expect(servedFromCache({ querySelector: () => null })).toBe(false);
    expect(servedFromCache(undefined)).toBe(false);
    expect(servedFromCache({ querySelector: () => { throw new Error('detached'); } })).toBe(false);
  });
  it('says "Offline · versi <commit>" only for a page served from the copy', () => {
    expect(buildLabel('abc1234', true)).toBe('Offline · versi abc1234');
    expect(buildLabel('abc1234', false)).toBe('build abc1234');
  });
});

/** Runs `public/sw.js` against an in-memory Cache Storage and a scripted network. */
function worker(scope = 'https://example.test/uangku/') {
  const stores = new Map<string, Map<string, Response>>();
  const network = new Map<string, () => Response>();
  const requested: { url: string; cache?: string }[] = [];
  const listeners = new Map<string, (event: never) => void>();
  let skipped = false;
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        put: async (key: string, response: Response) => { store.set(key, response); },
        match: async (key: string) => store.get(key)?.clone(),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const fetch = async (input: string | { url: string }, init?: { cache?: string }) => {
    const url = typeof input === 'string' ? input : input.url;
    requested.push({ url, cache: init?.cache });
    const answer = network.get(url);
    if (!answer) throw new TypeError('Failed to fetch');
    return answer();
  };
  const self = {
    registration: { scope },
    addEventListener: (type: string, listener: (event: never) => void) => { listeners.set(type, listener); },
    skipWaiting: async () => { skipped = true; },
  };
  new Function('self', 'caches', 'fetch', readFileSync('public/sw.js', 'utf8'))(self, caches, fetch);

  /** A response as the page's own origin returns it; `type` is 'default' for a constructed one. */
  function served(body: string, type: string, status = 200, redirected = false) {
    const response = new Response(body, { status, headers: { 'Content-Type': type } });
    Object.defineProperty(response, 'type', { value: 'basic' });
    Object.defineProperty(response, 'redirected', { value: redirected });
    const clone = response.clone.bind(response);
    response.clone = () => {
      const copy = clone();
      Object.defineProperty(copy, 'type', { value: 'basic' });
      return copy;
    };
    return response;
  }
  async function lifecycle(type: 'install' | 'activate') {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)!({ waitUntil: (work: Promise<unknown>) => waits.push(work) } as never);
    await Promise.all(waits);
  }
  /** Null when the worker leaves the request to the browser. */
  async function request(url: string, mode = 'navigate', method = 'GET') {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | null = null;
    listeners.get('fetch')!({
      request: { url, mode, method },
      respondWith: (work: Promise<Response>) => { answer = work; },
      waitUntil: (work: Promise<unknown>) => waits.push(work),
    } as never);
    if (!answer) return null;
    const response = await (answer as Promise<Response>);
    await Promise.all(waits);
    return response;
  }
  return { stores, network, requested, served, lifecycle, request, skipped: () => skipped, scope };
}

const HTML = 'text/html; charset=utf-8';
const page = (build: string) => `<!doctype html><html lang="id"><head><title>Uangku</title></head><body>${build}</body></html>`;
const MARK = '<meta name="uangku-served" content="cache">';

function online(sw: ReturnType<typeof worker>, build: string) {
  sw.network.set(sw.scope, () => sw.served(page(build), HTML));
  sw.network.set(sw.scope + 'manifest.webmanifest', () => sw.served(`{"name":"${build}"}`, 'application/manifest+json'));
  for (const icon of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) sw.network.set(sw.scope + icon, () => sw.served(`${icon} ${build}`, 'image/png'));
}

describe('MW-114a public/sw.js', () => {
  it('copies the page, the manifest and the icons on install, bypassing the HTTP cache', async () => {
    const sw = worker();
    online(sw, 'build-1');
    await sw.lifecycle('install');
    expect([...sw.stores.keys()]).toEqual(['uangku-offline-v1']);
    expect([...sw.stores.get('uangku-offline-v1')!.keys()].sort()).toEqual([
      sw.scope, sw.scope + 'apple-touch-icon.png', sw.scope + 'icon-192.png', sw.scope + 'icon-512.png', sw.scope + 'manifest.webmanifest',
    ]);
    expect(sw.requested.every(entry => entry.cache === 'no-cache')).toBe(true);
    expect(sw.skipped()).toBe(true);
  });
  it('installs without an icon that cannot be fetched, but not without the page', async () => {
    const sw = worker();
    online(sw, 'build-1');
    sw.network.delete(sw.scope + 'icon-512.png');
    await sw.lifecycle('install');
    expect(sw.stores.get('uangku-offline-v1')!.has(sw.scope + 'icon-512.png')).toBe(false);
    expect(sw.stores.get('uangku-offline-v1')!.has(sw.scope)).toBe(true);

    for (const broken of [() => sw.served('Not found', HTML, 404), () => sw.served('{}', 'application/json'), () => sw.served(page('x'), HTML, 200, true)]) {
      const failing = worker();
      online(failing, 'build-1');
      failing.network.set(failing.scope, broken);
      await expect(failing.lifecycle('install')).rejects.toThrow('Halaman aplikasi tidak dapat disalin');
      expect(failing.skipped()).toBe(false);
    }
    const offline = worker();
    await expect(offline.lifecycle('install')).rejects.toThrow('Failed to fetch');
  });
  it('answers a page load from the network while it works, and never from an older copy', async () => {
    const sw = worker();
    online(sw, 'build-1');
    await sw.lifecycle('install');
    online(sw, 'build-2');
    for (const address of [sw.scope, sw.scope + 'index.html', sw.scope + '?private=synthetic#/dompet']) {
      sw.network.set(address, sw.network.get(sw.scope)!);
      const response = await sw.request(address);
      const html = await response!.text();
      expect(html).toBe(page('build-2'));
      expect(html).not.toContain(MARK);
    }
    // The newest page replaces the copy, under the scope address only: a query is never a cache key.
    const store = sw.stores.get('uangku-offline-v1')!;
    expect(await store.get(sw.scope)!.clone().text()).toBe(page('build-2'));
    expect([...store.keys()].filter(key => key.includes('?') || key.endsWith('index.html'))).toEqual([]);
  });
  it('falls back to the last copy, marked for the footer, only when the network fails', async () => {
    const sw = worker();
    online(sw, 'build-1');
    await sw.lifecycle('install');
    sw.network.clear();
    for (const address of [sw.scope, sw.scope + 'index.html', sw.scope + '?uangku-offline=uji#/transaksi']) {
      const response = await sw.request(address);
      expect(response!.status).toBe(200);
      expect(response!.headers.get('content-type')).toBe(HTML);
      expect(await response!.text()).toBe(page('build-1').replace('<head>', '<head>' + MARK));
    }
    // The stored copy itself stays unmarked, so a later online load is not labelled offline.
    expect(await sw.stores.get('uangku-offline-v1')!.get(sw.scope)!.clone().text()).toBe(page('build-1'));
  });
  it('passes a failed load through when there is no copy, and an error page without storing it', async () => {
    const sw = worker();
    await expect(sw.request(sw.scope)).rejects.toThrow('Failed to fetch');
    online(sw, 'build-1');
    await sw.lifecycle('install');
    sw.network.set(sw.scope, () => sw.served('Server error', HTML, 503));
    expect((await sw.request(sw.scope))!.status).toBe(503);
    sw.network.set(sw.scope, () => sw.served(page('moved'), HTML, 200, true));
    expect(await (await sw.request(sw.scope))!.text()).toBe(page('moved'));
    expect(await sw.stores.get('uangku-offline-v1')!.get(sw.scope)!.clone().text()).toBe(page('build-1'));
  });
  it('serves the manifest and icons from the copy and refreshes them in the background', async () => {
    const sw = worker();
    online(sw, 'build-1');
    await sw.lifecycle('install');
    online(sw, 'build-2');
    const manifest = sw.scope + 'manifest.webmanifest';
    expect(await (await sw.request(manifest, 'cors'))!.text()).toBe('{"name":"build-1"}');
    expect(await (await sw.request(manifest, 'cors'))!.text()).toBe('{"name":"build-2"}');
    sw.network.clear();
    expect(await (await sw.request(sw.scope + 'icon-192.png', 'no-cors'))!.text()).toBe('icon-192.png build-1');
    expect(await (await sw.request(manifest + '?v=2', 'cors'))!.text()).toBe('{"name":"build-2"}');
  });
  it('fetches and keeps an asset that install could not copy', async () => {
    const sw = worker();
    online(sw, 'build-1');
    sw.network.delete(sw.scope + 'icon-512.png');
    await sw.lifecycle('install');
    await expect(sw.request(sw.scope + 'icon-512.png', 'no-cors')).rejects.toThrow('Failed to fetch');
    online(sw, 'build-1');
    expect(await (await sw.request(sw.scope + 'icon-512.png', 'no-cors'))!.text()).toBe('icon-512.png build-1');
    sw.network.clear();
    expect(await (await sw.request(sw.scope + 'icon-512.png', 'no-cors'))!.text()).toBe('icon-512.png build-1');
  });
  it('leaves every other request to the browser', async () => {
    const sw = worker();
    online(sw, 'build-1');
    await sw.lifecycle('install');
    const before = sw.requested.length;
    expect(await sw.request(sw.scope + 'BUILD_INFO.json', 'same-origin')).toBeNull();
    expect(await sw.request(sw.scope + 'BUILD_INFO.json')).toBeNull();
    expect(await sw.request(sw.scope + 'sw.js', 'same-origin')).toBeNull();
    expect(await sw.request(sw.scope, 'same-origin')).toBeNull();
    expect(await sw.request(sw.scope, 'navigate', 'POST')).toBeNull();
    expect(await sw.request('https://example.test/other/')).toBeNull();
    expect(await sw.request('https://example.test/uangku/sub/')).toBeNull();
    expect(await sw.request('https://elsewhere.test/uangku/')).toBeNull();
    expect(await sw.request('https://elsewhere.test/uangku/icon-192.png', 'no-cors')).toBeNull();
    expect(sw.requested.length).toBe(before);
  });
  it('removes only its own older caches on activate', async () => {
    const sw = worker();
    online(sw, 'build-1');
    await sw.lifecycle('install');
    sw.stores.set('uangku-offline-v0', new Map());
    sw.stores.set('milik-aplikasi-lain', new Map());
    await sw.lifecycle('activate');
    expect([...sw.stores.keys()].sort()).toEqual(['milik-aplikasi-lain', 'uangku-offline-v1']);
  });
  it('holds nothing but the page, the manifest and the icons', () => {
    const source = readFileSync('public/sw.js', 'utf8');
    for (const forbidden of ['localStorage', 'indexedDB', 'postMessage', 'clients.', 'importScripts', 'BUILD_INFO.json\'']) expect(source).not.toContain(forbidden);
  });
});
