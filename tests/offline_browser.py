"""MW-114b: opening Uangku without the network, through the real service worker.

Two ways of losing the network, synthetic data only:

- ``preview``: the production preview with the browser's offline emulation (Chromium only; the
  other engines do not promise that the emulation reaches a service worker's own requests).
- ``server``: a private loopback server that serves this checkout's ``dist`` and can stop
  answering. Every engine sees a real failed connection. Because the test owns the page bytes,
  this run also publishes a second release and checks that a reload never shows the older one.

Both runs: no worker without ``?uangku-offline=uji``; load; go offline; reload; save a
transaction; reload; close the tab and open the app again; come back online.

CI runs these cases as part of ``tests/ux_browser.py`` (see ``offline_cases``); this file also
runs them alone: ``python tests/offline_browser.py --output <dir>``.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
from threading import Thread
import time
import traceback

from browser_support import (FIXED_TIME, PROJECT, assert_production_url, browser_name, install_playwright_path,
                             launch_browser, new_page, stored_document)
install_playwright_path()
from playwright.sync_api import sync_playwright, expect

KEY = 'uangku:v1'
CACHE = 'uangku-offline-v1'
TEST_QUERY = '?uangku-offline=uji'
CACHED_FILES = ['', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest']
RELEASE_MARK = b'<meta name="uangku-test-release" content="2">'
RELEASE_JS = "() => document.querySelector('meta[name=uangku-test-release]')?.content ?? '1'"
NOTE = 'Synthetic offline expense'
DIST = PROJECT / 'dist'
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
         '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'}


def fixture():
    return {'app': 'uangku', 'version': 1, 'demo': False, 'state': {'version': 1,
        'wallets': [{'id': 'bank', 'name': 'Synthetic bank', 'currency': 'IDR', 'kind': 'bank', 'openingBalance': 100_000}],
        'entries': [{'id': 'before', 'date': '2026-10-30', 'type': 'expense', 'walletId': 'bank', 'amount': 1_500,
                     'category': 'Belanja', 'note': 'Synthetic row saved online'}]}}


class DistServer:
    """Serves this checkout's dist on a private loopback port; `down` drops every connection unanswered."""

    def __init__(self):
        self.down = False
        self.page = (DIST / 'index.html').read_bytes()
        self.page_requests = 0
        owner = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                if owner.down:
                    return  # No status line: the browser sees a failed connection, as without a network.
                path = self.path.split('?', 1)[0]
                name = 'index.html' if path == '/' else path.lstrip('/')
                file = DIST / name
                if '/' in name or '\\' in name or not file.is_file():
                    self.send_response(404)
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                if name == 'index.html':
                    owner.page_requests += 1
                    body = owner.page
                else:
                    body = file.read_bytes()
                self.send_response(200)
                self.send_header('Content-Type', TYPES.get(file.suffix, 'application/octet-stream'))
                self.send_header('Cache-Control', 'no-cache')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.url = f'http://127.0.0.1:{self.server.server_port}/'
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def publish_second_release(self):
        assert self.page.count(b'<head>') == 1
        self.page = self.page.replace(b'<head>', b'<head>' + RELEASE_MARK)

    def close(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()


@contextmanager
def network(mode, args, context_holder):
    """Yields (app url, go_offline, go_online, server or None) for one way of losing the network."""
    if mode == 'preview':
        url = args.url.rstrip('/') + '/'
        yield (url, lambda: context_holder[0].set_offline(True), lambda: context_holder[0].set_offline(False), None)
        return
    server = DistServer()
    try:
        yield (server.url, lambda: setattr(server, 'down', True), lambda: setattr(server, 'down', False), server)
    finally:
        server.close()


def poll(read, accept, what, seconds=15):
    """Real-time polling: the page clock is fixed, and Cache Storage has no event to wait on."""
    deadline = time.monotonic() + seconds
    while True:
        value = read()
        if accept(value):
            return value
        assert time.monotonic() < deadline, f'{what}: last value {value!r}'
        time.sleep(.1)


def registrations(page):
    return page.evaluate('() => navigator.serviceWorker.getRegistrations().then(list => list.length)')


def cached_addresses(page):
    return page.evaluate('''name => caches.has(name).then(found => found
        ? caches.open(name).then(cache => cache.keys()).then(keys => keys.map(key => key.url).sort()) : [])''', CACHE)


def cached_release(page, url):
    return page.evaluate('''([name, url]) => caches.open(name).then(cache => cache.match(url))
        .then(copy => copy ? copy.text() : '').then(html => html.includes('uangku-test-release') ? '2' : html ? '1' : '')''',
                         [CACHE, url])


def storage_keys(page):
    return page.evaluate('() => Object.keys(localStorage).sort()')


def run_case(browser, args, output, mobile, mode):
    label = f"offline-{'mobile' if mobile else 'desktop'}-{mode}"
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    holder = []
    checks = []
    errors = []
    with network(mode, args, holder) as (url, go_offline, go_online, server):
        context = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000},
                                      is_mobile=mobile, has_touch=mobile, timezone_id='Europe/Istanbul')
        holder.append(context)
        context.add_init_script('if(localStorage.getItem(' + json.dumps(KEY) + ')===null)localStorage.setItem('
                                + json.dumps(KEY) + ',' + json.dumps(raw) + ');')

        def open_page(first=True):
            # The fixed clock belongs to the context. Installing it again for a second tab fails in WebKit
            # ("__pwClock" is not there yet on the blank page); the tab gets the clock when it navigates.
            page = new_page(context) if first else context.new_page()
            page.set_default_timeout(15_000)
            page.on('pageerror', lambda err: errors.append(str(err)))
            return page

        def footer(page, offline):
            version = page.get_by_test_id('build-version')
            expect(version).to_have_text(re.compile(r'^Offline · versi [a-f0-9]{7,40}$' if offline else r'^build [a-f0-9]{7,40}$'))
            if offline:
                expect(version).to_have_attribute('data-offline', 'true')
            else:
                expect(version).not_to_have_attribute('data-offline', 'true')
            return version.inner_text().split()[-1]

        def unchanged(page, step):
            assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw, f'{step} changed the stored ledger'

        def saved_note_shown(page):
            expect(page.get_by_text(NOTE, exact=True).first).to_be_visible()

        page = open_page()
        try:
            # The plain address never registers a worker: the other browser tests stay without one.
            response = page.goto(url + '#/transaksi', wait_until='networkidle')
            assert response and response.status == 200
            build = footer(page, offline=False)
            assert registrations(page) == 0 and cached_addresses(page) == []
            checks.append('plain address: no worker, no cache')

            # Load with the test query: the worker installs and copies the page, the manifest and the icons.
            page.goto(url + TEST_QUERY + '#/transaksi', wait_until='networkidle')
            assert page.evaluate('() => navigator.serviceWorker.ready.then(found => new URL(found.scope).href)') == url
            poll(lambda: page.evaluate('() => navigator.serviceWorker.ready.then(found => found.active?.state)'),
                 lambda state: state == 'activated', 'Worker did not activate')
            poll(lambda: cached_addresses(page), lambda found: found == [url + name for name in CACHED_FILES],
                 'Cache does not hold exactly the page, the manifest and the icons')
            keys = storage_keys(page)
            checks.append('load: worker active, five files copied')

            # Online the page still comes from the network and nothing in storage moves.
            page.reload(wait_until='networkidle')
            assert footer(page, offline=False) == build
            unchanged(page, 'Online reload under the worker')
            checks.append('online reload: network page')

            if server:
                # A new release: the very next load shows it, and the copy follows.
                served = server.page_requests
                server.publish_second_release()
                page.reload(wait_until='networkidle')
                assert server.page_requests > served, 'The reload did not ask the network for the page'
                assert page.evaluate(RELEASE_JS) == '2', 'A reload showed the older page after a release'
                footer(page, offline=False)
                poll(lambda: cached_release(page, url), lambda release: release == '2', 'The copy kept the older release')
                checks.append('new release: shown on the next load, copy replaced')

            # Offline reload: the last copy opens, says so, and the records are the same bytes.
            go_offline()
            page.reload(wait_until='domcontentloaded')
            assert footer(page, offline=True) == build
            expect(page.get_by_text('Synthetic row saved online', exact=True).first).to_be_visible()
            unchanged(page, 'Offline reload')
            assert storage_keys(page) == keys, 'Offline reload added or removed a storage key'
            if server:
                assert page.evaluate(RELEASE_JS) == '2', 'Offline reload opened the release before the last one'
            checks.append('offline reload: copy opens, records untouched')

            # Save while offline.
            page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
            dialog = page.get_by_role('dialog')
            dialog.get_by_label('Dompet', exact=True).select_option('bank')
            dialog.get_by_label('Nominal', exact=True).fill('7')
            dialog.get_by_label(re.compile('Keterangan')).fill(NOTE)
            dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
            expect(dialog).to_have_count(0)
            saved = stored_document(page, KEY)
            notes = [entry['note'] for entry in saved['state']['entries']]
            assert notes == ['Synthetic row saved online', NOTE], notes
            saved_raw = page.evaluate('(key) => localStorage.getItem(key)', KEY)
            checks.append('offline save: stored')

            # Reload offline: the saved row is still there.
            page.reload(wait_until='domcontentloaded')
            footer(page, offline=True)
            saved_note_shown(page)
            assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == saved_raw
            checks.append('offline reload after save: row kept')

            # Close the app and open it again, still offline, at its plain address.
            page.close()
            page = open_page(first=False)
            reopened = page.goto(url + '#/transaksi', wait_until='domcontentloaded')
            assert reopened and reopened.status == 200
            assert page.evaluate('() => new Date().toISOString().slice(0, 10)') == FIXED_TIME.date().isoformat()
            assert footer(page, offline=True) == build
            saved_note_shown(page)
            assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == saved_raw
            checks.append('reopened offline after closing: row kept')

            # Back online: the network page again, with the same records.
            go_online()
            page.reload(wait_until='networkidle')
            assert footer(page, offline=False) == build
            saved_note_shown(page)
            assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == saved_raw
            checks.append('online again: network page, row kept')

            assert not errors, errors
            return {'name': label, 'status': 'passed', 'checks': checks}
        except Exception:
            try:
                page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
            except Exception:
                pass
            raise
        finally:
            context.close()


def preview_case(browser, args, output, mobile):
    return run_case(browser, args, output, mobile, 'preview')


def server_case(browser, args, output, mobile):
    return run_case(browser, args, output, mobile, 'server')


def offline_cases():
    """(name, case, mobile) rows; `tests/ux_browser.py` runs them in CI and `main` below runs them alone."""
    # The browser's offline emulation is only relied on in Chromium; the dropped-connection run covers every engine.
    modes = [('preview', preview_case), ('server', server_case)] if browser_name() == 'chromium' else [('server', server_case)]
    return [(f"offline-{'mobile' if mobile else 'desktop'}-{mode}", case, mobile)
            for mobile in [False, True] for mode, case in modes]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--url', default=os.environ.get('UANGKU_TEST_URL', 'http://127.0.0.1:4180'))
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    dist_sha = assert_production_url(args.url)
    results = []
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        version = browser.version
        try:
            for name, case, mobile in offline_cases():
                began = time.monotonic()
                try:
                    result = case(browser, args, output, mobile)
                except Exception as err:
                    result = {'name': name, 'status': 'failed', 'error': str(err), 'traceback': traceback.format_exc()}
                result['seconds'] = round(time.monotonic() - began, 3)
                results.append(result)
                print(json.dumps(result, ensure_ascii=False), flush=True)
        finally:
            browser.close()
    report = {'scope': 'MW-114b offline opening through public/sw.js: load, offline, reload, save, reopen after closing; '
                       'desktop and phone emulation, synthetic data only',
              'synthetic_only': True, 'browser': browser_name(), 'browser_version': version, 'dist_sha256': dist_sha,
              'results': results, 'passed': all(r['status'] == 'passed' for r in results)}
    (output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
