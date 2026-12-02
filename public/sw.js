/*
 * Service worker Uangku (MW-114a): membuka aplikasi tanpa internet.
 *
 * Yang disimpan hanya halaman aplikasi, manifest, dan ikon. Catatan keuangan
 * tidak pernah lewat sini: catatan tetap di penyimpanan browser dan ditulis
 * oleh aplikasi sendiri.
 *
 * - Halaman: jaringan dulu. Salinan terakhir hanya dipakai bila jaringan gagal,
 *   dan salinan itu diberi tanda supaya footer menulis "Offline · versi …".
 * - Manifest dan ikon: dari cache, lalu diperbarui di latar belakang.
 * - Permintaan lain (termasuk BUILD_INFO.json) tidak disentuh.
 */
const CACHE = 'uangku-offline-v1';
const ASSETS = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const SERVED_MARK = '<meta name="uangku-served" content="cache">';

function scopeUrl() {
  return new URL(self.registration.scope);
}

function isAppPage(url) {
  const scope = scopeUrl();
  return url.origin === scope.origin && (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
}

/** Kunci cache aset: alamat tanpa query dan hash. Null bila bukan manifest atau ikon aplikasi. */
function assetKey(url) {
  const scope = scopeUrl();
  if (url.origin !== scope.origin) return null;
  const name = ASSETS.find(asset => url.pathname === scope.pathname + asset);
  return name ? url.origin + url.pathname : null;
}

function isHtml(response) {
  return response.ok && response.type === 'basic' && (response.headers.get('content-type') || '').includes('text/html');
}

async function keep(key, response) {
  const cache = await caches.open(CACHE);
  await cache.put(key, response);
}

async function precache() {
  const scope = scopeUrl();
  const page = await fetch(scope.href, { cache: 'no-cache', credentials: 'same-origin' });
  if (!isHtml(page) || page.redirected) throw new Error('Halaman aplikasi tidak dapat disalin');
  await keep(scope.href, page);
  // Ikon yang gagal diambil tidak membatalkan pemasangan; halaman tetap bisa dibuka.
  await Promise.all(ASSETS.map(async asset => {
    try {
      const address = new URL(asset, scope).href;
      const response = await fetch(address, { cache: 'no-cache', credentials: 'same-origin' });
      if (response.ok && response.type === 'basic') await keep(address, response);
    } catch { /* dicoba lagi saat aset itu diminta */ }
  }));
}

async function markedCopy(cached) {
  const html = await cached.text();
  return new Response(html.replace('<head>', '<head>' + SERVED_MARK), {
    status: 200,
    headers: { 'Content-Type': cached.headers.get('content-type') || 'text/html; charset=utf-8' },
  });
}

async function page(event) {
  let response;
  try {
    response = await fetch(event.request);
  } catch (failure) {
    const cached = await (await caches.open(CACHE)).match(scopeUrl().href);
    if (!cached) throw failure;
    return markedCopy(cached);
  }
  if (isHtml(response) && !response.redirected) {
    event.waitUntil(keep(scopeUrl().href, response.clone()).catch(() => {}));
  }
  return response;
}

async function asset(event, key) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key);
  const fresh = fetch(event.request).then(async response => {
    if (response.ok && response.type === 'basic') await cache.put(key, response.clone());
    return response;
  });
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

self.addEventListener('install', event => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(
    names.filter(name => name.startsWith('uangku-offline-') && name !== CACHE).map(name => caches.delete(name)),
  )));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    if (isAppPage(url)) event.respondWith(page(event));
    return;
  }
  const key = assetKey(url);
  if (key) event.respondWith(asset(event, key));
});
