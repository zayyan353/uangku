"""Portable browser-test setup and an independent reader for persisted fixtures.

This reader is deliberately test-only. The application remains responsible for
validating every financial field and metadata reference before writing.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import hashlib
import os
from pathlib import Path
import sys
import urllib.request

PROJECT = Path(__file__).resolve().parents[1]
FIXED_TIME = datetime(2026, 10, 31, 12, tzinfo=timezone.utc)


def install_playwright_path():
    candidates = [os.environ.get('UANGKU_PLAYWRIGHT_PATH'),
                  PROJECT.parent / 'work' / 'recovery' / 'browser-deps',
                  PROJECT.parent / 'browser-deps']
    for value in candidates:
        if value and Path(value).is_dir():
            sys.path.insert(0, str(value))
            return


BROWSERS = ('chromium', 'firefox', 'webkit')


def browser_name():
    """Engine under test: UANGKU_BROWSER=chromium (default), firefox, or webkit (Safari's engine)."""
    name = os.environ.get('UANGKU_BROWSER', 'chromium').strip().lower() or 'chromium'
    if name not in BROWSERS:
        raise SystemExit(f'UANGKU_BROWSER must be one of {", ".join(BROWSERS)}, not {name!r}')
    return name


class _NoMobileFlag:
    """Firefox has no is_mobile emulation; keep the phone viewport and touch, drop only that flag."""

    def __init__(self, browser):
        self._browser = browser

    def new_context(self, **options):
        options.pop('is_mobile', None)
        return self._browser.new_context(**options)

    def __getattr__(self, name):
        return getattr(self._browser, name)


def launch_browser(playwright):
    name = browser_name()
    if name != 'chromium':
        browser = getattr(playwright, name).launch(headless=True)
        return _NoMobileFlag(browser) if name == 'firefox' else browser
    executable = os.environ.get('CHROMIUM_PATH')
    if not executable and os.name == 'nt':
        for candidate in [r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                          r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe']:
            if Path(candidate).is_file():
                executable = candidate
                break
    options = {'headless': True, 'args': ['--no-sandbox']}
    if executable:
        options['executable_path'] = executable
    return playwright.chromium.launch(**options)


def backup_action(page, name):
    """Backup, restore and privacy buttons; on phones they sit in the account menu."""
    # The demo banner offers its own restore button outside the navigation.
    scope = page.locator('.sidebar, .account-panel') if name == 'Pulihkan cadangan' else page
    button = scope.get_by_role('button', name=name, exact=True)
    if not button.count():
        page.get_by_role('button', name='Menu akun', exact=True).click()
    return button


# MW-107: every page reports Content-Security-Policy violations through the console, so a suite
# can assert that its flows ran without one. Works the same in Chromium, Firefox and WebKit.
CSP_VIOLATIONS = []
_CSP_MARK = 'CSP-VIOLATION '
_CSP_LISTENER = ("document.addEventListener('securitypolicyviolation', (e) => console.error("
                 "'CSP-VIOLATION ' + e.effectiveDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sample || '')"
                 " + ' @' + (e.sourceFile || '') + ':' + e.lineNumber), true);")


def _record_csp(message):
    if message.text.startswith(_CSP_MARK):
        CSP_VIOLATIONS.append(message.text[len(_CSP_MARK):])


# MW-383: the last presses and card moves of the page, printed when a scenario fails. A click that has no effect leaves
# no other trace: Playwright reports it as done even when the page never received it.
_EVENT_RECORDER = """(() => {
  const log = window.__uangkuEvents = [], keep = row => { log.push([Math.round(document.timeline.currentTime || 0), ...row]); if (log.length > 60) log.shift(); };
  const name = node => { const part = node.closest?.('button, label, input, select, a') ?? node; return (part.getAttribute?.('aria-label') || part.textContent || part.tagName || '').trim().slice(0, 32); };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'pointercancel', 'click'])
    addEventListener(type, event => keep([type, name(event.target), Math.round(event.clientX), Math.round(event.clientY), 'scroll ' + Math.round(scrollY)]), true);
  addEventListener('scroll', () => keep(['scroll', Math.round(scrollY)]), true);
  new MutationObserver(changes => {
    const moved = changes.filter(change => change.target.parentElement?.classList.contains('is-masonry')).length;
    if (moved) keep(['cards laid out', moved]);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
})()"""


def recent_events(page):
    """What the page received last, for a failure report; empty when the page is gone."""
    try:
        return page.evaluate('() => window.__uangkuEvents ?? []')
    except Exception:
        return []


def new_page(context):
    page = context.new_page()
    page.add_init_script(_CSP_LISTENER)
    page.add_init_script(_EVENT_RECORDER)
    page.on('console', _record_csp)
    page.clock.install(time=FIXED_TIME)
    return page


# Field kinds are an independent description of the documented tuple format.
_SCHEMAS = {
    'wallets': 'id:s name:s currency:s kind:s openingBalance:n',
    'entries': 'id:s date:s type:s walletId:wallets amount:n category:s note:s toWalletId:wallets toAmount:n rate:n fee:n sourceKey:s toSourceKey:s importBatch:s',
    'facts': 'id:s walletId:wallets currency:s postedOn:s signedAmount:n balanceAfter:n description:s reference:s fingerprintVersion:s fingerprint:s',
    'links': 'entryId:entries source:facts destination:facts postingDates:o pairing:o',
    'statements': 'id:s walletId:wallets currency:s periodStart:s periodEnd:s openingBalance:n closingBalance:n rowIds:afacts',
    'annotations': 'sourceId:facts category:s note:s confirmedType:s importBatch:s',
    'overrides': 'entryId:entries reason:s at:s',
    'dispositions': 'sourceId:facts kind:s reason:s at:s',
    'baselines': 'id:s walletId:wallets boundary:o origin:s status:s',
    'completions': 'statementId:statements baselineId:baselines sourceIds:afacts at:s',
    'creationOrigins': 'entryId:entries origin:s',
    'transfers': 'entryId:entries sourceDate:s destinationDate:s pairing:o decision:o',
    'unpairings': 'id:s sourceEntryId:s destinationEntryId:s sourceWalletId:wallets destinationWalletId:wallets sourceDate:s destinationDate:s principal:n toAmount:n rate:n fee:n reason:s at:s groupNote:s pairing:o source:facts destination:facts groupOrigin:s groupDecision:o',
    'deletedTransfers': 'entry:o context:o link:o override:o origin:s reason:s at:s',
    'baselineDecisions': 'baselineId:baselines reason:s at:s',
    'walletArchives': 'walletId:wallets at:s',
    'currencies': 'code:s',
}
SCHEMAS = {table: dict(field.split(':') for field in fields.split())
           for table, fields in _SCHEMAS.items()}


def semantic_document(value):
    if value is None or value.get('version') == 1:
        return value
    if value.get('version') == 3:
        assert value['app'] == 'uangku' and value['state']['version'] == 1
        # The wire version gates signed bank movements; the logical document
        # keeps version1 just as the application's in-memory source model does.
        return {**value, 'version': 1}
    assert value['app'] == 'uangku' and value['version'] == 2
    assert value['codec'] in ['table-tuples-v1', 'table-tuples-v2', 'table-tuples-v3', 'table-tuples-v4', 'table-tuples-v5', 'table-tuples-v6']
    assert value['codec'] in ['table-tuples-v5','table-tuples-v6'] or 'walletArchives' not in value['t'], 'Archive table requires codec v5'
    assert value['codec'] == 'table-tuples-v6' or 'currencies' not in value['t'], 'Currency settings require codec v6'
    dictionary = value['d']
    arrays = {}
    for name, table in value['t'].items():
        assert name in SCHEMAS, f'Unknown source table {name}'
        fields = table['k']
        assert len(fields) == len(set(fields)) and set(fields) <= set(SCHEMAS[name])
        rows = []
        for packed in table['r']:
            mask, *cells = packed
            assert isinstance(mask, int) and 0 <= mask < 2 ** len(fields)
            row = dict(table['d'])
            position = 0
            for bit, field in enumerate(fields):
                if mask & (1 << bit):
                    row[field] = cells[position]
                    position += 1
            assert position == len(cells)
            for field, cell in list(row.items()):
                if SCHEMAS[name][field] == 's' and type(cell) is int:
                    row[field] = dictionary[cell]
            rows.append(row)
        arrays[name] = rows
    for name, rows in arrays.items():
        for row in rows:
            for field, cell in list(row.items()):
                kind = SCHEMAS[name][field]
                if kind in ['wallets', 'entries', 'facts', 'statements', 'baselines']:
                    row[field] = arrays[kind][cell]['id']
                elif kind == 'afacts':
                    row[field] = [arrays['facts'][index]['id'] for index in cell]
    metadata = {'policy': value['policy'], **{name: rows for name, rows in arrays.items()
                                            if name not in ['wallets', 'entries']}}
    return {'app': 'uangku', 'version': 1, 'demo': value['demo'],
            'state': {'version': 1, 'wallets': arrays['wallets'], 'entries': arrays['entries']},
            'metadata': metadata}


def wait_not_saving(page):
    page.wait_for_function("""() => !document.querySelector('[data-testid=save-status]')
        ?.textContent.includes('Sedang menyimpan')""", timeout=60_000)


def stored_document(page, key='uangku:v1'):
    wait_not_saving(page)
    return semantic_document(page.evaluate('(key) => JSON.parse(localStorage.getItem(key))', key))


def read_document(path):
    return semantic_document(json.loads(Path(path).read_text(encoding='utf-8')))


def assert_production_url(url):
    """Fail closed if a stale preview or Vite development server was selected."""
    expected = hashlib.sha256((PROJECT / 'dist' / 'index.html').read_bytes()).hexdigest()
    with urllib.request.urlopen(url, timeout=10) as response:
        actual = hashlib.sha256(response.read()).hexdigest()
    assert actual == expected, 'Test URL must serve this checkout\'s current dist/index.html'
    return expected
