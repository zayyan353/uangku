"""T10 (docs/siap-jual.md): every page at iPad sizes, with touch, using synthetic data only.

iPad portrait 820x1180 (light) and landscape 1180x820 (dark), touch on. Each page and the
"Catat transaksi" form must fit the screen without sideways scrolling, and nothing may stick
out past the screen edge outside a scroll area. Touch targets under 24px are counted in the
report for the design pass; they are not a failure here. Screenshots go to the evidence folder.
This is an emulated screen size in a Playwright browser engine, not a real iPad.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import time
import traceback

from browser_support import assert_production_url, install_playwright_path, launch_browser, new_page
install_playwright_path()
from playwright.sync_api import sync_playwright, expect
from ux_browser import fixture

KEY = 'uangku:v1'
SIZES = [('ipad-portrait', 820, 1180, 'light'), ('ipad-landscape', 1180, 820, 'dark')]
PAGES = ['Ringkasan', 'Dompet', 'Transaksi', 'Impor mutasi', 'Panduan']

# Elements past the right or left edge that are not inside something that scrolls or clips sideways.
OVERFLOW_JS = r'''() => {
  const width = document.documentElement.clientWidth, out = [];
  const clipped = el => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const x = getComputedStyle(a).overflowX; if (x !== 'visible') return true; } return false; };
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.position === 'fixed' && r.bottom < 0) continue;
    if (el.closest('.screen-reader-only,[aria-hidden=true]')) continue;
    // Wholly off-screen elements (a skip link, a closed drawer) are hidden on purpose; only a part crossing the edge counts.
    if (r.right <= 0 || r.left >= width || cs.opacity === '0') continue;
    if ((r.right > width + 1 || r.left < -1) && !clipped(el))
      out.push({tag: el.tagName, class: String(el.className).slice(0, 80), left: Math.round(r.left), right: Math.round(r.right)});
  }
  return {scrollWidth: document.documentElement.scrollWidth, width, out: out.slice(0, 20), count: out.length};
}'''

SMALL_TARGETS_JS = r'''() => {
  const seen = [];
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role=button], summary')) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || el.closest('[aria-hidden=true]')) continue;
    const label = el.closest('label'), box = label ? label.getBoundingClientRect() : r;
    if (Math.max(r.width, box.width) < 24 || Math.max(r.height, box.height) < 24)
      seen.push({tag: el.tagName, type: el.type || '', name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 50),
                 width: Math.round(r.width), height: Math.round(r.height)});
  }
  return seen;
}'''


def settle(page):
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')


def check_fit(page, where):
    result = page.evaluate(OVERFLOW_JS)
    assert result['scrollWidth'] <= result['width'] + 1, f'{where}: sideways scroll {result}'
    assert result['count'] == 0, f'{where}: elements past the screen edge {result}'


def run_size(browser, output, label, width, height, theme):
    context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=True,
                                  color_scheme=theme, timezone_id='Europe/Istanbul')
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context.add_init_script('if(localStorage.getItem(' + json.dumps(KEY) + ')===null)localStorage.setItem('
                            + json.dumps(KEY) + ',' + json.dumps(raw) + ');')
    page = new_page(context)
    page.set_default_timeout(15_000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    small = {}
    try:
        page.goto(os.environ.get('UANGKU_TEST_URL', 'http://127.0.0.1:4180'), wait_until='networkidle')
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        # 820px wide is above the phone breakpoint, so both iPad sizes use the sidebar.
        nav = page.locator('.sidebar')
        expect(nav).to_be_visible()
        expect(page.locator('.mobile-nav')).to_be_hidden()
        shell = page.evaluate("() => ({ rail: document.querySelector('.sidebar').getBoundingClientRect().width,"
                              " main: document.querySelector('.main-content').getBoundingClientRect().width })")
        if width <= 1000:
            # MW-262: at iPad portrait the sidebar is a rail of icons, so pages keep their width; each button keeps
            # its name for screen readers, which the clicks below use.
            assert shell['rail'] <= 80 and shell['main'] >= 700, (label, shell)
            expect(nav.locator('.brand-copy')).to_be_hidden()
        else:
            assert shell['rail'] > 150, (label, shell)
        for name in PAGES:
            nav.get_by_role('button', name=re.compile('^' + re.escape(name))).first.click()
            expect(page.locator('h1.page-title')).to_be_visible()
            settle(page)
            check_fit(page, f'{label} {name}')
            small[name] = page.evaluate(SMALL_TARGETS_JS)
            page.screenshot(path=str(output / f'{label}-{name.lower().replace(" ", "-")}.png'), full_page=True)
        nav.get_by_role('button', name=re.compile('^Ringkasan')).first.click()
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog').first
        expect(dialog).to_be_visible()
        settle(page)
        box = dialog.bounding_box()
        assert box and box['x'] >= -1 and box['x'] + box['width'] <= width + 1, (label, box)
        check_fit(page, f'{label} Catat transaksi')
        small['Catat transaksi'] = page.evaluate(SMALL_TARGETS_JS)
        page.screenshot(path=str(output / f'{label}-catat-transaksi.png'))
        page.keyboard.press('Escape')
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw, 'Looking around changed the stored ledger'
        assert not errors, errors
        return {'name': label, 'status': 'passed', 'small_targets': {k: len(v) for k, v in small.items()},
                'small_target_samples': {k: v[:8] for k, v in small.items() if v}}
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--url', default=os.environ.get('UANGKU_TEST_URL', 'http://127.0.0.1:4180'))
    args = parser.parse_args()
    os.environ['UANGKU_TEST_URL'] = args.url
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    dist_sha = assert_production_url(args.url)
    results = []
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        version = browser.version
        try:
            for label, width, height, theme in SIZES:
                began = time.monotonic()
                try:
                    result = run_size(browser, output, label, width, height, theme)
                except Exception as err:
                    result = {'name': label, 'status': 'failed', 'error': str(err), 'traceback': traceback.format_exc()}
                result['seconds'] = round(time.monotonic() - began, 3)
                results.append(result)
                print(json.dumps(result, ensure_ascii=False), flush=True)
        finally:
            browser.close()
    report = {'scope': 'T10 iPad portrait and landscape with touch, every page and the transaction form; '
                       'emulated screen size, not a real iPad; synthetic data only',
              'synthetic_only': True, 'browser_version': version, 'dist_sha256': dist_sha,
              'results': results, 'passed': all(r['status'] == 'passed' for r in results)}
    (output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
