"""Browser coverage for docs/archive/KERANGKA_HALAMAN.md items that only had manual checks.

Covered, on desktop 1440px and phone 390px with synthetic data:
1.1.1 nickname, 1.6.2 wallet rows and "+N dompet lainnya", 1.7.2 category name
opens its history, 1.7.3 "+N kategori lainnya", 1.10.2 start guide, 2.3.3
"Riwayat" on a wallet card, 3.4.7 page turn scrolls to the list, 3.6.3 inline
category in the review queue and "Semua sudah rapi", and MW-230 Panduan with
its short intro on sample data.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import time
import traceback

from browser_support import (assert_production_url, install_playwright_path, launch_browser,
                             new_page, stored_document)
install_playwright_path()
from playwright.sync_api import sync_playwright, expect

from bank_auto_browser import write_statement
from theme_browser import CONTROL_CONTRAST_JS, TEXT_CONTRAST_JS

KEY = 'uangku:v1'
# A control is at least 44 px. A box that starts on a fraction of a pixel can measure 43.9999 in Firefox.
TAP = 43.9
NICKNAME_KEY = 'uangku:nickname:v1'
WALLETS = [('bank-a', 'Bank A'), ('bank-b', 'Bank B'), ('bank-c', 'Bank C'),
           ('bank-d', 'Bank D'), ('bank-e', 'Bank E'), ('bank-f', 'Bank F')]
WALLET_IDS = {name: id_ for id_, name in WALLETS}
# Confirmed October expenses by category, largest first: four rows show, two hide behind "+2 kategori lainnya".
CATEGORY_ROWS = [('Makan & minum', [300_000, 200_000]), ('Transportasi', [300_000]), ('Langganan', [120_000, 80_000]),
                 ('Bahan makanan', [50_000]), ('Pakaian', [20_000])]
PAGING_ROWS = 110  # Belanja, 1.000 each: with the rows above October has 117 rows, so page 2 is full.
PENDING_NOTE = 'Synthetic pending row'


def ledger(entries, wallets=WALLETS):
    return {'app': 'uangku', 'version': 1, 'demo': False, 'state': {'version': 1,
        'wallets': [{'id': id_, 'name': name, 'currency': 'IDR', 'kind': 'bank', 'openingBalance': 1_000_000}
                    for id_, name in wallets],
        'entries': entries}}


def main_fixture():
    entries = []
    for category, amounts in CATEGORY_ROWS:
        for index, amount in enumerate(amounts):
            entries.append({'id': f'{category}-{index}', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'bank-a',
                            'amount': amount, 'category': category, 'note': f'Synthetic {category} {index}'})
    entries += [{'id': f'page-{i:03d}', 'date': '2026-10-10', 'type': 'expense', 'walletId': 'bank-b',
                 'amount': 1_000, 'category': 'Belanja', 'note': f'Synthetic paging row {i:03d}'}
                for i in range(PAGING_ROWS)]
    # September keeps the uncategorised row out of October's category totals; the queue spans every period.
    entries.append({'id': 'pending', 'date': '2026-09-15', 'type': 'expense', 'walletId': 'bank-c',
                    'amount': 15_000, 'category': '', 'note': PENDING_NOTE})
    return ledger(entries)


def empty_fixture():
    return ledger([], WALLETS[:2])


def open_context(browser, mobile, fixture):
    context = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000},
                                  is_mobile=mobile, has_touch=mobile, timezone_id='Europe/Istanbul')
    raw = json.dumps(fixture, ensure_ascii=False, separators=(',', ':'))
    context.add_init_script('if(localStorage.getItem(' + json.dumps(KEY) + ')===null)localStorage.setItem('
                            + json.dumps(KEY) + ',' + json.dumps(raw) + ');')
    page = new_page(context)
    page.set_default_timeout(15_000)
    return context, page, raw


def title(page):
    return page.locator('h1.page-title')


def settle(page):
    """Page turns and history jumps scroll on the next animation frame."""
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')


def run_currency_search(browser, args, output, mobile):
    fixture = ledger([], [('idr', 'Bank IDR'), ('lira', 'Bank Lira'), ('usd', 'Bank USD')])
    fixture['state']['wallets'][1]['currency'] = 'TRY'
    fixture['state']['wallets'][2]['currency'] = 'USD'
    for idx, (wallet, kind) in enumerate([('lira', 'expense'), ('usd', 'expense'),
                                          ('lira', 'income'), ('lira', 'expense')]):
        fixture['state']['entries'].append({
            'id': f'row-{idx}', 'date': '2026-08-01', 'type': kind, 'walletId': wallet,
            'amount': 100, 'category': 'Belanja', 'note': f'Synthetic match {idx}',
        })
    context, page, raw = open_context(browser, mobile, fixture)
    try:
        page.goto(args.url + '#/transaksi', wait_until='networkidle')
        search = page.get_by_label('Cari transaksi', exact=True)
        page.get_by_label('Dompet riwayat', exact=True).select_option('idr')
        page.get_by_label('Filter jenis transaksi', exact=True).select_option('expense')
        search.fill('synthetic match')
        expect(page.get_by_role('button', name='1 hasil di USD', exact=True)).to_be_visible()
        page.get_by_role('button', name='2 hasil di TL', exact=True).click()
        expect(search).to_have_value('synthetic match')
        expect(page.get_by_label('Periode transaksi', exact=True)).to_have_value('all')
        expect(page.get_by_label('Dompet riwayat', exact=True)).to_have_value('all')
        expect(page.get_by_label('Filter jenis transaksi', exact=True)).to_have_value('expense')
        expect(page.get_by_role('button', name='TL Lira Turki', exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('.transactions-table tbody tr')).to_have_count(2)
        expect(page.get_by_role('button', name='1 hasil di USD', exact=True)).to_have_count(0)
        search.fill('unmatched')
        expect(page.get_by_test_id('history-empty-filtered')).to_be_visible()
        expect(page.get_by_role('button', name=re.compile(r'^\d+ hasil di '))).to_have_count(0)
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw
        label = 'mobile' if mobile else 'desktop'
        return {'name': f'{label}-currency-search', 'status': 'passed'}
    finally:
        context.close()


def run_main(browser, args, output, mobile):
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    checks = []
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')

    def go(name):
        nav.get_by_role('button', name=re.compile('^' + name)).first.click()

    def unchanged(step):
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw, f'{step} changed the stored ledger'

    def in_history(wallet, period, step):
        expect(title(page)).to_have_text('Catatan kecil, lebih tenang.')
        expect(page.get_by_label('Dompet riwayat', exact=True)).to_have_value(wallet)
        expect(page.get_by_label('Periode transaksi', exact=True)).to_have_value(period)
        checks.append(step)

    try:
        page.goto(args.url, wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()

        # 1.1.1: no stored name gives a neutral greeting and "U"; the name lives outside the ledger.
        account = page.get_by_role('button', name='Menu akun', exact=True)
        expect(title(page)).to_have_text(re.compile(r'^Halo\.'))
        expect(account).to_have_text('U')
        account.click()
        nickname = page.get_by_label('Nama panggilan', exact=True)
        expect(nickname).to_have_value('')
        nickname.fill('Sari Dewi')
        expect(title(page)).to_have_text(re.compile(r'^Halo, Sari Dewi\.'))
        expect(account).to_have_text('S')
        if not mobile:
            expect(page.locator('.sidebar .avatar')).to_have_text('S')
        assert page.evaluate('(key) => localStorage.getItem(key)', NICKNAME_KEY) == 'Sari Dewi'
        unchanged('Nickname')
        page.keyboard.press('Escape')
        expect(nickname).to_be_hidden()
        expect(account).to_be_focused()
        page.reload(wait_until='networkidle')
        expect(title(page)).to_have_text(re.compile(r'^Halo, Sari Dewi\.'))
        account.click()
        expect(nickname).to_have_value('Sari Dewi')
        nickname.fill('')
        expect(title(page)).to_have_text(re.compile(r'^Halo\.'))
        expect(account).to_have_text('U')
        assert page.evaluate('(key) => localStorage.getItem(key)', NICKNAME_KEY) is None
        page.keyboard.press('Escape')
        unchanged('Clearing the nickname')
        checks.append('1.1.1 nickname')

        # 1.6.2: four wallets show, the rest behind a link to Dompet; a row opens that wallet's history.
        rows = page.locator('.wallet-panel .wallet-row')
        expect(rows).to_have_count(4)
        more = page.get_by_test_id('overview-more-wallets')
        expect(more).to_have_text(re.compile(r'^\+2 dompet lainnya'))
        more.click()
        expect(title(page)).to_have_text('Semua dompetmu.')
        checks.append('1.6.2 more wallets')

        # 2.3.3: an active wallet card opens its history for every period.
        page.get_by_role('button', name='Riwayat Bank C', exact=True).click()
        in_history(WALLET_IDS['Bank C'], 'all', '2.3.3 wallet card history')
        expect(page.get_by_text(PENDING_NOTE, exact=True)).to_be_visible()
        page.get_by_role('button', name='Reset filter', exact=True).click()

        go('Ringkasan')
        second = rows.nth(1).locator('.wallet-name').inner_text()
        row = page.get_by_role('button', name=re.compile('^Riwayat ' + re.escape(second) + ', saldo '))
        expect(row).to_have_count(1)
        row.focus()
        page.keyboard.press('Enter')
        in_history(WALLET_IDS[second], 'all', '1.6.2 wallet row history')
        page.get_by_role('button', name='Reset filter', exact=True).click()
        unchanged('Wallet navigation')

        # 1.7.3: "+2 kategori lainnya" shows every category and stays open while the app is open.
        go('Ringkasan')
        categories = page.locator('.category-panel .category-row')
        expect(categories).to_have_count(4)
        toggle = page.get_by_test_id('category-more')
        expect(toggle).to_have_text('+2 kategori lainnya')
        expect(toggle).to_have_attribute('aria-expanded', 'false')
        toggle.click()
        expect(categories).to_have_count(6)
        expect(toggle).to_have_text('Tampilkan lebih sedikit')
        expect(toggle).to_have_attribute('aria-expanded', 'true')
        expect(page.locator('.category-panel .category-open', has_text='Pakaian')).to_be_visible()
        go('Dompet')
        go('Ringkasan')
        expect(categories).to_have_count(6)
        toggle.click()
        expect(categories).to_have_count(4)
        expect(toggle).to_have_text('+2 kategori lainnya')
        checks.append('1.7.3 more categories')

        # 1.7.2: a category name opens Transaksi for the same wallet and period, filtered to it.
        page.locator('.category-panel .category-open', has_text='Langganan').click()
        in_history('all', '2026-10', '1.7.2 category history')
        expect(page.get_by_label('Filter kategori', exact=True)).to_have_value('Langganan')
        expect(page.locator('.transactions-table tbody tr')).to_have_count(2)
        page.get_by_role('button', name='Reset filter', exact=True).click()
        unchanged('Category navigation')

        # 3.4.7: turning the page brings the top of the list back into view.
        table_rows = page.locator('.transactions-table tbody tr')
        expect(table_rows).to_have_count(50)
        page.evaluate('() => window.scrollTo(0, document.documentElement.scrollHeight)')
        bottom = page.evaluate('window.scrollY')
        page.get_by_role('button', name='Halaman berikutnya', exact=True).click()
        expect(page.get_by_text(re.compile(r'Halaman 2 dari 3'))).to_be_visible()
        expect(table_rows).to_have_count(50)
        settle(page)
        top = page.evaluate("() => document.querySelector('.history-scope').getBoundingClientRect().top")
        scrolled = page.evaluate('window.scrollY')
        assert scrolled < bottom, f'Page turn did not scroll up: {scrolled} >= {bottom}'
        # .history-scope has scroll-margin-top: 84px and page 2 is long enough to scroll it all the way.
        assert abs(top - 84) <= 2, f'List top at {top}px after the page turn, expected 84px'
        unchanged('Page turn')
        checks.append('3.4.7 page turn scroll')

        # 3.6.3: an uncategorised row gets its own category select; the empty queue says so.
        go('Ringkasan')
        page.locator('.pending-banner').click()
        expect(page.get_by_test_id('review-total')).to_have_attribute('data-count', '1')
        quick = page.get_by_label(f'Kategori untuk {PENDING_NOTE}', exact=True)
        expect(quick).to_be_visible()
        quick.select_option('Makan & minum')
        expect(page.get_by_test_id('review-empty')).to_be_visible()
        expect(page.get_by_role('heading', name='Semua sudah rapi', exact=True)).to_be_visible()
        stored = {entry['id']: entry for entry in stored_document(page)['state']['entries']}
        assert stored['pending']['category'] == 'Makan & minum', stored['pending']
        assert stored['pending']['type'] == 'expense' and stored['pending']['amount'] == 15_000, stored['pending']
        assert len(stored) == len(main_fixture()['state']['entries'])
        page.get_by_role('button', name=re.compile(r'^Kembali ke semua transaksi')).click()
        expect(page.get_by_test_id('review-empty')).to_have_count(0)
        expect(table_rows).to_have_count(50)
        checks.append('3.6.3 quick category and empty queue')

        assert not errors, errors
        page.screenshot(path=str(output / f'{label}.png'), full_page=True)
        return {'name': f'{label}-main', 'status': 'passed', 'checks': checks}
    except Exception:
        page.screenshot(path=str(output / f'{label}-main-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def run_start_guide(browser, args, output, mobile):
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, empty_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    guide = page.get_by_test_id('start-guide')
    try:
        page.goto(args.url, wait_until='networkidle')
        # 1.10.2: no entries yet, so the guide replaces the panels that would only show Rp 0.
        expect(guide).to_be_visible()
        expect(page.get_by_test_id('purpose-summary')).to_have_count(0)
        expect(guide.get_by_role('heading', name='Mulai dari sini', exact=True)).to_be_visible()
        expect(page.locator('.balance-card')).to_be_visible()
        expect(page.locator('.wallet-panel')).to_be_visible()
        expect(page.locator('.category-panel')).to_be_visible()
        for gone in ['Perhitungan saldo periode', 'Rincian arus rekening', 'Transaksi terbaru']:
            expect(page.get_by_role('heading', name=gone, exact=True)).to_have_count(0)
        steps = guide.locator('.start-steps > li')
        expect(steps).to_have_count(3)

        open_wallets = guide.get_by_role('button', name='Buka Dompet', exact=True)
        open_wallets.focus()
        page.keyboard.press('Enter')
        expect(title(page)).to_have_text('Semua dompetmu.')
        nav.get_by_role('button', name=re.compile('^Ringkasan')).click()

        guide.get_by_role('button', name='Catat sekarang', exact=True).click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_be_visible()
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)

        guide.get_by_role('button', name='Buka Impor mutasi', exact=True).click()
        expect(title(page)).to_have_text('Biar file yang bantu.')
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw, 'Start guide changed the stored ledger'
        assert not errors, errors
        return {'name': f'{label}-start-guide', 'status': 'passed', 'checks': ['1.10.2 start guide']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-start-guide-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def run_guide(browser, args, output, mobile):
    """MW-230: the Panduan page, its search and links, and the short intro on sample data."""
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, empty_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        page.goto(args.url, wait_until='networkidle')
        # From the start guide, the way a new person meets it first.
        page.get_by_test_id('start-guide').get_by_role('button', name='Baca panduan', exact=True).click()
        guide = page.get_by_test_id('guide-page')
        expect(guide).to_be_visible()
        expect(title(page)).to_have_text('Cara pakai Uangku.')
        assert page.evaluate('location.hash') == '#/panduan'
        expect(guide.locator('.guide-quick-steps > li')).to_have_count(4)
        sections = guide.locator('.guide-section')
        total = sections.count()
        assert total >= 15, total
        # A long word, such as an example address, wraps instead of widening the page on a phone.
        overflow = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        assert overflow <= 0, f'Panduan is {overflow}px wider than the screen'
        # No month or currency controls on a page of text.
        expect(page.locator('.currency-toolbar')).to_have_count(0)

        search = guide.get_by_label('Cari di panduan', exact=True)
        search.fill('frasa sandi')
        expect(sections).to_have_count(1)
        expect(sections.first.get_by_role('heading')).to_have_text(re.compile('Cadangan dan pindah perangkat'))
        search.fill('tidak-ada-kata-ini')
        expect(sections).to_have_count(0)
        expect(guide.get_by_role('status')).to_have_text('Tidak ada topik yang cocok. Coba kata lain.')
        search.fill('')
        expect(sections).to_have_count(total)

        # Index links scroll inside the page; the address stays on Panduan.
        guide.locator('.guide-toc').get_by_role('button', name='Utang dan cicilan', exact=True).click()
        expect(guide.get_by_role('heading', name='Utang dan cicilan', exact=True)).to_be_focused()
        assert page.evaluate('location.hash') == '#/panduan'

        page.reload(wait_until='networkidle')
        expect(title(page)).to_have_text('Cara pakai Uangku.')
        guide.locator('[data-guide="dompet"]').get_by_role('button', name='Buka Dompet', exact=True).click()
        expect(title(page)).to_have_text('Semua dompetmu.')
        page.go_back()
        expect(title(page)).to_have_text('Cara pakai Uangku.')

        # Desktop: the sidebar entry. Phone: the account menu, so the bottom tabs stay as they are.
        if mobile:
            expect(page.locator('.mobile-nav').get_by_role('button', name='Panduan')).to_have_count(0)
            page.locator('.mobile-nav').get_by_role('button', name='Ringkasan', exact=True).click()
            page.get_by_role('button', name='Menu akun', exact=True).click()
            page.locator('.account-panel').get_by_role('button', name='Panduan', exact=True).click()
        else:
            entry = page.locator('.sidebar').get_by_role('button', name='Panduan', exact=True)
            expect(entry).to_have_attribute('aria-current', 'page')
            page.locator('.sidebar').get_by_role('button', name='Ringkasan', exact=True).click()
            expect(entry).not_to_have_attribute('aria-current', 'page')
            entry.click()
        expect(title(page)).to_have_text('Cara pakai Uangku.')
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw, 'Panduan changed the stored ledger'

        # Sample data, the state of every first visit: the intro sits in the sample banner.
        sample = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000},
                                     is_mobile=mobile, has_touch=mobile, timezone_id='Europe/Istanbul')
        try:
            first = new_page(sample)
            first.goto(args.url, wait_until='networkidle')
            intro = first.get_by_test_id('guide-intro')
            expect(intro).to_be_visible()
            before = first.evaluate('(key) => localStorage.getItem(key)', KEY)
            steps = intro.locator('.start-steps > li')
            expect(steps.first).to_be_hidden()
            intro.get_by_text('Baru di sini? Lihat 4 langkah awal', exact=True).click()
            expect(steps).to_have_count(4)
            expect(steps.first).to_be_visible()
            intro.get_by_role('button', name='Baca panduan lengkap', exact=True).click()
            expect(title(first)).to_have_text('Cara pakai Uangku.')
            expect(first.get_by_test_id('guide-intro')).to_have_count(0)
            assert first.evaluate('(key) => localStorage.getItem(key)', KEY) == before, 'The intro changed the stored ledger'
        finally:
            sample.close()
        assert not errors, errors
        return {'name': f'{label}-guide', 'status': 'passed', 'checks': ['MW-230 Panduan', 'MW-230 intro on sample data']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-guide-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def run_about(browser, args, output, mobile):
    """MW-321 (idea 64): the static about page, reached from the app footer, at phone, tablet and desktop widths."""
    label = 'mobile' if mobile else 'desktop'
    context, page, _raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    try:
        page.goto(args.url, wait_until='networkidle')
        link = page.locator('.bottom-note').get_by_role('link', name='Tentang Uangku', exact=True)
        link.scroll_into_view_if_needed()
        link.click()
        page.wait_for_url('**/tentang.html')
        expect(page.get_by_role('heading', level=1)).to_have_text('Catat uangmu tanpa bikin akun.')
        checks = []
        for width in ([360, 390] if mobile else [820, 1440]):
            page.set_viewport_size({'width': width, 'height': 844 if mobile else 1000})
            overflow = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert overflow <= 0, f'About page is {overflow}px wider than a {width}px screen'
            # The stylesheet loaded under the page's own CSP: the main button is a 48px target.
            height = page.locator('.hero .button.primary').evaluate('el => el.getBoundingClientRect().height')
            assert height >= 44, f'Main button is {height}px tall at {width}px'
            page.screenshot(path=str(output / f'{label}-about-{width}.png'), full_page=True)
            checks.append(f'{width}px')
        page.get_by_role('link', name='Cara mulai', exact=True).click()
        assert page.evaluate('location.hash') == '#cara-mulai'
        page.locator('.closing').get_by_role('link', name='Buka Uangku', exact=True).click()
        expect(title(page)).to_be_visible()
        # WebKit reports the <style> Playwright itself inserts for clicks and screenshots; it has no source
        # file (same rule as check_csp in browser_smoke.py). The page has no inline style: aboutPage.test.ts.
        playwright_style = re.compile(r"CSP-VIOLATION style-src-elem inline\s+@:\d+|Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive")
        errors = [e for e in errors if not playwright_style.match(e)]
        assert not errors, errors
        return {'name': f'{label}-about', 'status': 'passed', 'checks': ['MW-321 about page', *checks]}
    except Exception:
        page.screenshot(path=str(output / f'{label}-about-failure.png'), full_page=True)
        raise
    finally:
        context.close()



def run_press_hold(browser, args, output, mobile):
    """MW-383: on two columns a card that grows during a press waits with moving the others, so the click still counts."""
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        page.goto(args.url, wait_until='networkidle')
        card = page.get_by_test_id('no-spend')
        card.get_by_role('button', name='Pilih yang dihitung jajan', exact=True).click()
        box = card.get_by_label('Belanja', exact=True)
        box.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        rect = box.bounding_box()
        page.mouse.move(rect['x'] + rect['width'] / 2, rect['y'] + rect['height'] / 2)
        page.mouse.down()
        # The nearest card above it in the same column grows while the button is down.
        page.evaluate("""() => {
          const mine = document.querySelector('[data-testid=no-spend]'), column = getComputedStyle(mine).gridColumnStart;
          const cards = [...mine.parentElement.children].filter(card => card.offsetParent);
          const above = cards.slice(0, cards.indexOf(mine)).reverse().find(card => getComputedStyle(card).gridColumnStart === column);
          const block = document.createElement('div');
          block.style.height = '260px';
          above.append(block);
        }""")
        page.wait_for_timeout(150)
        assert abs(box.bounding_box()['y'] - rect['y']) <= 1, 'The card moved during the press'
        page.mouse.up()
        expect(box).to_be_checked()
        # Afterwards the cards make room as usual.
        for _ in range(20):
            if abs(box.bounding_box()['y'] - rect['y']) > 50:
                break
            page.wait_for_timeout(50)
        assert abs(box.bounding_box()['y'] - rect['y']) > 50, 'The cards never made room after the press'
        assert not errors, errors
        return {'name': 'desktop-press-hold', 'status': 'passed', 'checks': ['MW-383 a click survives a card that grows during the press']}
    except Exception:
        page.screenshot(path=str(output / 'desktop-press-hold-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_press_target(browser, args, output, mobile):
    """MW-386: right after the cards are laid out again, a press reaches the button that is drawn under the pointer.
    WebKit 27.2 sent about half of these presses to the box behind the button while it was anchoring the scroll."""
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        page.goto(args.url, wait_until='networkidle')
        card = page.get_by_test_id('no-spend')
        opener = card.get_by_role('button', name='Pilih yang dihitung jajan', exact=True)
        opener.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        rect = opener.bounding_box()
        x, y = rect['x'] + rect['width'] / 2, rect['y'] + rect['height'] / 2
        # Presses are only watched, so the card stays as this test puts it.
        page.evaluate("""() => {
          const log = window.__presses = { all: 0, wrong: [] };
          const button = name => [...document.querySelectorAll('[data-testid=no-spend] button')].find(item => item.textContent.trim() === name);
          window.__toggle = name => button(name).click();
          const name = node => node ? node.tagName + '.' + String(node.className) : 'none';
          for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) addEventListener(type, event => {
            if (!event.isTrusted) return;
            if (type === 'pointerdown') {
              const drawn = document.elementFromPoint(event.clientX, event.clientY);
              log.all += 1;
              if (drawn !== event.target) log.wrong.push(name(event.target) + ' instead of ' + name(drawn));
            }
            event.stopImmediatePropagation(); event.preventDefault();
          }, true);
        }""")
        for _ in range(12):
            opener.wait_for()
            page.evaluate("() => window.__toggle('Pilih yang dihitung jajan')")
            card.get_by_role('button', name='Simpan pilihan jajan', exact=True).wait_for()
            page.wait_for_timeout(80)
            page.mouse.move(x + 30, y + 200)
            page.evaluate("() => window.__toggle('Simpan pilihan jajan')")
            for _ in range(5):
                page.wait_for_timeout(40)
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.up()
                page.mouse.move(x + 30, y + 200)
        presses = page.evaluate('() => window.__presses')
        assert presses['all'] >= 50, presses
        assert not presses['wrong'], (len(presses['wrong']), presses['all'], presses['wrong'][:3])
        assert not errors, errors
        return {'name': 'desktop-press-target', 'status': 'passed', 'presses': presses['all'],
                'checks': ['MW-386 presses right after a new card layout reach the button under the pointer']}
    except Exception:
        page.screenshot(path=str(output / 'desktop-press-target-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_new_look(browser, args, output, mobile):
    """MW-364: the account menu switches this device to the new look and back; the ledger never changes."""
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    stored = lambda: page.evaluate('() => [localStorage.getItem("uangku:new-look:v1"), localStorage.getItem("uangku:v1")]')
    menu = page.get_by_role('button', name='Menu akun', exact=True)
    nav = page.locator('.mobile-nav' if mobile else '.sidebar nav')

    def choose(look):
        menu.click()
        if look == 'lama':
            page.get_by_test_id('account-sheet').get_by_text('Tampilan dan bahasa').click()
        page.get_by_test_id(f'look-{look}').click()
        # The menu closes, so the chosen look is what is on screen.
        expect(page.get_by_test_id(f'look-{look}')).to_have_count(0)

    try:
        page.goto(args.url, wait_until='networkidle')
        expect(nav.get_by_role('button', name='Ringkasan', exact=True)).to_be_visible()
        assert stored() == [None, raw]
        choose('baru')
        # MW-365: the day is the title, and one figure comes first.
        expect(title(page)).to_have_text(re.compile(r'^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu), \d{1,2} \w+$'))
        assert stored() == ['on', raw]
        hero = page.get_by_test_id('today-hero')
        expect(hero.get_by_test_id('today-figure')).to_be_visible()
        assert hero.bounding_box()['y'] < 400, 'The figure is not on the first screen'
        for name in ['Hari ini', 'Dompet', 'Transaksi', 'Rencana']:
            expect(nav.get_by_role('button', name=re.compile(f'^{name}'))).to_be_visible()
        expect(nav.get_by_role('button', name='Ringkasan', exact=True)).to_have_count(0)
        page.screenshot(path=str(output / f'{label}-new-look.png'), full_page=False)
        # Every old card is under Rencana, which has an address of its own and survives a reload.
        nav.get_by_role('button', name='Rencana', exact=True).click()
        expect(title(page)).to_have_text('Rencana')
        assert page.evaluate('location.hash') == '#/rencana'
        rows = page.get_by_test_id('plan-row')
        count = rows.count()
        others = int(re.search(r'\d+', page.get_by_test_id('plan-more').inner_text()).group())
        assert count + others == 42, (count, others)
        page.reload(wait_until='networkidle')
        expect(title(page)).to_have_text('Rencana')
        expect(rows).to_have_count(count)
        # Importing has no tab here: the account menu on every screen, and the sidebar on a wide one.
        menu.click()
        page.get_by_test_id('account-sheet').get_by_role('button', name='Impor mutasi', exact=True).click()
        expect(title(page)).to_have_text('Impor mutasi')
        page.go_back()
        expect(title(page)).to_have_text('Rencana')
        nav.get_by_role('button', name='Hari ini', exact=True).click()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
        choose('lama')
        # The first page of the new look has no place in the old one: its first page opens instead.
        expect(nav.get_by_role('button', name='Ringkasan', exact=True)).to_have_attribute('aria-current', 'page')
        assert page.get_by_test_id('overview-cards').locator(':scope > *').count() > 40
        assert stored() == [None, raw]
        assert not errors, errors
        return {'name': f'{label}-new-look', 'status': 'passed', 'checks': ['MW-364 switch', 'four places', f'{count} rows and {others} more under Rencana', 'import from the account menu', 'back to the old look']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-new-look-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_today_calendar(browser, args, output, mobile):
    """MW-366: finished days within a day's share are highlighted and joined, a tapped day says what went out, and
    hidden amounts stay hidden. Reading never changes the ledger."""
    label = 'mobile' if mobile else 'desktop'
    wallet = WALLETS[0]
    spent = lambda number, date, amount: {'id': f'cal-{number}', 'date': date, 'type': 'expense', 'walletId': wallet[0], 'amount': amount,
                                          'category': 'Makan & minum', 'note': 'Synthetic lunch'}
    context, page, raw = open_context(browser, mobile, ledger(
        [spent(1, '2026-12-01', 5_000), spent(2, '2026-12-03', 25_000), spent(3, '2026-12-08', 10_000), spent(4, '2026-12-10', 90_000)], [wallet]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        # Thursday; a limit of 3.100,00 over 31 days is 100,00 a day.
        page.clock.set_fixed_time('2026-12-10T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        currency = json.loads(raw)['state']['wallets'][0]['currency']
        page.evaluate('([key, value]) => { localStorage.setItem("uangku:new-look:v1", "on"); localStorage.setItem(key, value); }',
                      ['uangku:budget-total:v1', json.dumps({currency: 310_000}, separators=(',', ':'))])
        page.reload(wait_until='networkidle')
        calendar = page.get_by_test_id('today-calendar')
        caption = calendar.get_by_test_id('today-caption')
        expect(calendar).to_have_attribute('data-ready', 'true')
        expect(calendar).to_have_attribute('data-source', 'total')
        days = calendar.locator('.today-day')
        states = days.evaluate_all('items => items.slice(0, 11).map(item => item.dataset.state)')
        assert states == ['within', 'within', 'over', 'within', 'within', 'within', 'within', 'within', 'within', 'today', 'ahead'], states
        joined = days.evaluate_all("items => items.slice(0, 9).map(item => (item.classList.contains('joins-before') ? '<' : '|') + (item.classList.contains('joins-after') ? '>' : '|'))")
        # Tuesday 1 starts the month; Sunday 6 ends a row, so Monday 7 starts a new stroke.
        assert joined == ['|>', '<|', '||', '|>', '<>', '<|', '|>', '<>', '<|'], joined
        expect(caption).to_contain_text('8 dari 9 hari di bawah jatah')
        for cell in [days.nth(0), days.nth(9)]:
            area = cell.get_by_role('button').bounding_box()
            assert area['width'] >= 40 and area['height'] >= TAP, area
        before = calendar.bounding_box()['height']
        over = calendar.get_by_role('button', name=re.compile('^3 Des 2026: lewat jatah'))
        over.click()
        expect(over).to_have_attribute('aria-pressed', 'true')
        expect(caption).to_contain_text('Kamis, 3 Desember')
        expect(caption.locator('[data-spent]')).to_have_attribute('data-spent', '25000')
        assert abs(calendar.bounding_box()['height'] - before) <= 1, 'The page moved when a day was tapped'
        page.screenshot(path=str(output / f'{label}-today-calendar.png'), full_page=False)
        over.click()
        expect(caption).to_contain_text('8 dari 9 hari di bawah jatah')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
        # Hidden amounts, and a week that starts on Sunday.
        page.evaluate("""() => { localStorage.setItem('uangku:privacy:v1', 'on'); localStorage.setItem('uangku:week-start:v1', '{"first":"minggu"}'); }""")
        page.reload(wait_until='networkidle')
        expect(calendar).to_have_attribute('data-ready', 'true')
        expect(calendar.locator('.today-weekdays > span').first).to_have_text('Min')
        calendar.get_by_role('button', name=re.compile('^3 Des 2026')).click()
        expect(caption).to_contain_text('Kamis, 3 Desember')
        expect(caption.locator('[data-spent]')).to_have_count(0)
        assert '250' not in caption.inner_text(), caption.inner_text()
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-today-calendar', 'status': 'passed', 'checks': ['MW-366 strokes', 'one line per tapped day', 'hidden amounts', 'week start']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-today-calendar-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_today_lists(browser, args, output, mobile):
    """MW-367: the box of a monthly bill opens the filled form and is ticked once that record is saved; the box of an
    installment only counts it, with Urungkan; the records of the day open from their row."""
    label = 'mobile' if mobile else 'desktop'
    wallet = WALLETS[0]
    entry = {'type': 'expense', 'walletId': wallet[0], 'category': 'Makan & minum'}
    context, page, raw = open_context(browser, mobile, ledger(
        [{**entry, 'id': 'old', 'date': '2026-12-08', 'amount': 4_000, 'note': 'Synthetic older'},
         {**entry, 'id': 'last', 'date': '2026-12-09', 'amount': 7_500, 'note': 'Synthetic yesterday'}], [wallet]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    bill = {'type': 'expense', 'walletId': wallet[0], 'currency': 'IDR', 'category': 'Tagihan', 'note': ''}
    templates = [{**bill, 'id': 't1', 'name': 'Synthetic internet', 'amount': 33_000, 'dueDay': 12}, {**bill, 'id': 't2', 'name': 'Synthetic rent', 'dueDay': 3}]
    debts = [{'id': 'd1', 'name': 'Synthetic paylater', 'currency': 'IDR', 'installment': 50_000, 'total': 6, 'paid': 2, 'dueDay': 11, 'firstMonth': '2026-10'}]
    paid = lambda: json.loads(page.evaluate('() => localStorage.getItem("uangku:debts:v1")'))[0]['paid']
    try:
        page.clock.set_fixed_time('2026-12-10T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("""([templates, debts]) => { localStorage.setItem('uangku:new-look:v1', 'on');
          localStorage.setItem('uangku:templates:v1', templates); localStorage.setItem('uangku:debts:v1', debts); }""",
                      [json.dumps(templates, separators=(',', ':')), json.dumps(debts, separators=(',', ':'))])
        page.reload(wait_until='networkidle')
        bills = page.get_by_test_id('today-bills')
        rows = bills.get_by_test_id('today-bill')
        assert rows.evaluate_all('items => items.map(item => item.dataset.due)') == ['2026-12-03', '2026-12-11', '2026-12-12']
        expect(rows.nth(0)).to_contain_text('Terlambat · 7 hari lalu')
        expect(rows.nth(0)).to_contain_text('Nominal berubah')
        # Nothing was recorded today, so the last day with records is shown under its own name.
        entries = page.get_by_test_id('today-entries')
        expect(entries.get_by_role('heading')).to_have_text('Kemarin')
        expect(entries.locator('.today-row')).to_have_count(1)
        for box in [rows.nth(2).get_by_role('button'), entries.locator('.today-row').first]:
            area = box.bounding_box()
            assert area['width'] >= TAP and area['height'] >= TAP, area
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
        # An installment is counted in the debt list and can be taken back; the ledger stays as it is.
        bills.get_by_role('button', name='Sudah bayar Synthetic paylater · cicilan ke-3', exact=True).click()
        expect(bills.get_by_test_id('today-bills-message')).to_contain_text('ditandai sudah dibayar')
        assert paid() == 3
        bills.get_by_role('button', name='Urungkan', exact=True).click()
        expect(bills.get_by_test_id('today-bills-message')).to_have_count(0)
        assert paid() == 2
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        # The box of a bill opens the form; only the saved record ticks it.
        tick = bills.get_by_role('button', name='Catat Synthetic internet', exact=True)
        tick.click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('330')
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialog).to_have_count(0)
        expect(bills.get_by_test_id('today-bill-done')).to_contain_text('Synthetic internet')
        expect(tick).to_have_count(0)
        saved = json.loads(page.evaluate('() => localStorage.getItem("uangku:v1")'))['state']['entries']
        assert len(saved) == 3 and sum(item['amount'] for item in saved) == 44_500, saved
        expect(entries.get_by_role('heading')).to_have_text('Hari ini')
        expect(entries.locator('.today-row')).to_have_count(1)
        bills.scroll_into_view_if_needed()
        page.screenshot(path=str(output / f'{label}-today-lists.png'), full_page=False)
        entries.locator('.today-row').first.click()
        expect(page.get_by_role('dialog')).to_contain_text('330')
        page.keyboard.press('Escape')
        # Hidden amounts hide the names as well.
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        page.reload(wait_until='networkidle')
        for part in [bills, entries]:
            assert 'Synthetic' not in part.inner_text() and '330' not in part.inner_text(), part.inner_text()
        assert not errors, errors
        return {'name': f'{label}-today-lists', 'status': 'passed', 'checks': ['MW-367 bill form and tick', 'installment and Urungkan', 'records of the day', 'hidden names']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-today-lists-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_week_story(browser, args, output, mobile):
    """MW-368: last week opens as a story of one figure per page, by button, arrow keys or a swipe; later in the week the
    way in is one line, and without spending last week there is none. Hidden amounts stay hidden."""
    label = 'mobile' if mobile else 'desktop'
    wallet = WALLETS[0]
    spent = lambda number, date, amount, note: {'id': f'week-{number}', 'date': date, 'type': 'expense', 'walletId': wallet[0], 'amount': amount,
                                               'category': 'Makan & minum', 'note': note}
    context, page, raw = open_context(browser, mobile, ledger(
        [spent(1, '2026-12-02', 50_000, 'Synthetic shop'), spent(2, '2026-12-07', 6_000, 'Synthetic cafe'), spent(3, '2026-12-09', 8_000, 'Synthetic cafe'),
         spent(4, '2026-12-13', 26_000, 'Synthetic market')], [wallet]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    opener, story = page.get_by_test_id('week-story-open'), page.get_by_test_id('week-story')
    big = page.get_by_test_id('week-story-big')
    try:
        # Tuesday 15 December; last week is Monday 7 to Sunday 13, and 3.100,00 over 31 days is 100,00 a day.
        page.clock.set_fixed_time('2026-12-15T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("""() => { localStorage.setItem('uangku:new-look:v1', 'on'); localStorage.setItem('uangku:budget-total:v1', '{"IDR":310000}'); }""")
        page.reload(wait_until='networkidle')
        expect(opener).to_have_text('Minggu lalu sudah bisa dibukaBuka')
        opener.click()
        expect(page.get_by_role('dialog', name='Rekap minggu lalu')).to_contain_text('7–13 Des 2026')
        expect(story).to_have_attribute('data-pages', '3')
        expect(big).to_contain_text('400')
        expect(page.get_by_test_id('week-story-end')).to_contain_text('Lebih hemat dari minggu sebelumnya:')
        page.screenshot(path=str(output / f'{label}-week-story.png'), full_page=False)
        if mobile:
            area = page.get_by_role('dialog').bounding_box()
            assert area['height'] >= 843 and area['width'] >= 389, area
        page.keyboard.press('Enter')
        expect(big).to_have_text('Synthetic cafe')
        expect(page.get_by_test_id('week-story-end')).to_contain_text('2 kali, rata-rata')
        page.keyboard.press('ArrowRight')
        expect(big).to_have_text('6 hari')
        expect(page.get_by_test_id('week-story-end')).to_have_text('Dari 7 hari minggu lalu.')
        # A swipe to the right goes back a page.
        area = story.bounding_box()
        page.mouse.move(area['x'] + 60, area['y'] + 120)
        page.mouse.down()
        page.mouse.move(area['x'] + 200, area['y'] + 124, steps=4)
        page.mouse.up()
        expect(big).to_have_text('Synthetic cafe')
        story.get_by_role('button', name='Lanjut', exact=True).click()
        story.get_by_role('button', name='Selesai', exact=True).click()
        expect(story).to_have_count(0)
        expect(opener).to_be_focused()
        # From Thursday on it is one line, and names are hidden with the amounts.
        page.clock.set_fixed_time('2026-12-17T09:00:00Z')
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        page.reload(wait_until='networkidle')
        expect(opener).to_have_text('Lihat rekap minggu lalu')
        opener.click()
        assert '400' not in story.inner_text(), story.inner_text()
        page.keyboard.press('Enter')
        expect(big).to_have_text('Satu tempat')
        page.keyboard.press('Escape')
        expect(story).to_have_count(0)
        # A week without spending has no story.
        page.clock.set_fixed_time('2026-12-22T09:00:00Z')
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('today-calendar')).to_have_attribute('data-ready', 'true')
        expect(opener).to_have_count(0)
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-week-story', 'status': 'passed', 'checks': ['MW-368 three pages', 'button, keys and swipe', 'one line later in the week', 'hidden amounts']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-week-story-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_today_alerts(browser, args, output, mobile):
    """MW-369: nothing shows while all is well; a wallet near its minimum, the budget and an unusual expense get one row
    each, which opens the place to act on it. An unusual expense leaves after three days."""
    label = 'mobile' if mobile else 'desktop'
    wallet = WALLETS[0]
    spent = lambda number, date, amount, category: {'id': f'alert-{number}', 'date': date, 'type': 'expense', 'walletId': wallet[0], 'amount': amount,
                                                   'category': category, 'note': f'Synthetic {number}'}
    # Six ordinary taxi rides, then one of ten times that on 9 December: 2.900,00 is left of the 10.000,00 at the start.
    entries = [spent(number, f'2026-1{number % 2}-{10 + number}', 10_000, 'Transportasi') for number in range(6)]
    entries += [spent(7, '2026-12-09', 100_000, 'Transportasi'), spent(8, '2026-12-02', 550_000, 'Makan & minum')]
    context, page, raw = open_context(browser, mobile, ledger(entries, [wallet]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    alerts = page.get_by_test_id('today-alerts')
    rows = alerts.get_by_test_id('today-alert')

    def settings(minimum, food):
        page.evaluate("""([minimum, budgets]) => { localStorage.setItem('uangku:new-look:v1', 'on');
          localStorage.setItem('uangku:wallet-minimum:v1', minimum); localStorage.setItem('uangku:budgets:v1', budgets); }""",
                      [json.dumps([{'walletId': wallet[0], 'minimum': minimum}], separators=(',', ':')), json.dumps({'IDR': {'Makan & minum': food}}, separators=(',', ':'))])
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('today-calendar')).to_have_attribute('data-ready', 'true')

    try:
        page.clock.set_fixed_time('2026-12-10T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        settings(280_000, 600_000)
        assert rows.evaluate_all('items => items.map(item => [item.dataset.kind, item.dataset.amount])') == [
            ['wallet', '10000'], ['budget', '50000'], ['unusual', '100000']]
        expect(rows.nth(0)).to_contain_text('Sisa di atas saldo minimum')
        expect(rows.nth(1)).to_contain_text('Anggaran Makan & minum')
        expect(rows.nth(1)).to_contain_text('Sisa anggaran')
        expect(rows.nth(2)).to_contain_text('Sekitar 10× biasanya')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
        page.screenshot(path=str(output / f'{label}-today-alerts.png'), full_page=False)
        rows.nth(2).click()
        expect(page.get_by_role('dialog')).to_contain_text('Synthetic 7')
        page.keyboard.press('Escape')
        # The budget row opens the budgets themselves (MW-372), not the list they are in.
        rows.nth(1).click()
        expect(title(page)).to_have_text('Anggaran')
        assert page.evaluate('location.hash') == '#/rencana/anggaran'
        page.go_back()
        rows.nth(0).click()
        expect(title(page)).not_to_have_text('Rencana')
        page.go_back()
        # Under the minimum and over the budget, with the amounts hidden.
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        settings(300_000, 500_000)
        expect(rows.nth(0)).to_contain_text('Kurang dari saldo minimum')
        expect(rows.nth(1)).to_contain_text('Lewat dari anggaran')
        assert 'Synthetic' not in alerts.inner_text() and '1.000' not in alerts.inner_text(), alerts.inner_text()
        assert rows.evaluate_all('items => items.map(item => item.dataset.amount)') == [None, None, None]
        # All is well again, and the expense of the 9th is no longer news on the 12th.
        page.clock.set_fixed_time('2026-12-12T09:00:00Z')
        settings(100_000, 5_000_000)
        expect(alerts).to_have_count(0)
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-today-alerts', 'status': 'passed', 'checks': ['MW-369 one row each', 'rows open their place', 'hidden amounts', 'nothing when all is well']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-today-alerts-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_quick_sheet(browser, args, output, mobile):
    """MW-370 (phones): + opens the amount keys; one record of today is stored with the picked category and wallet, the
    figure answers for it, and Urungkan takes back only that record. A refused save keeps what was typed, and
    "Lengkapi" carries it into the full form."""
    label = 'mobile'
    wallets = [WALLETS[0], ('lira', 'Bank Lira')]
    fixture = ledger([{'id': f'usual-{number}', 'date': '2026-12-0' + str(number + 1), 'type': 'expense', 'walletId': 'bank-a', 'amount': 1_000_00,
                       'category': ['Transportasi', 'Transportasi', 'Belanja'][number], 'note': f'Synthetic {number}'} for number in range(3)], wallets)
    fixture['state']['wallets'][1]['currency'] = 'TRY'
    fixture['state']['wallets'][0]['openingBalance'] = 100_000_000
    context, page, raw = open_context(browser, mobile, fixture)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    stored = lambda: page.evaluate('() => localStorage.getItem("uangku:v1")')
    entries = lambda: json.loads(stored())['state']['entries']
    plus = page.get_by_role('button', name='Catat cepat', exact=True)
    sheet, typed = page.get_by_test_id('quick-sheet'), page.get_by_test_id('quick-amount')
    press = lambda *keys: [sheet.get_by_role('button', name=key, exact=True).click() for key in keys]
    figure = page.get_by_test_id('today-figure')
    try:
        page.clock.set_fixed_time('2026-12-10T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        page.reload(wait_until='networkidle')
        before = int(figure.get_attribute('data-amount'))
        # From another page; the most used category is already picked.
        page.locator('.mobile-nav').get_by_role('button', name='Dompet', exact=True).click()
        plus.click()
        expect(sheet.get_by_role('group', name='Kategori').locator('[aria-pressed="true"]')).to_have_text('Transportasi')
        save = sheet.get_by_role('button', name='Simpan', exact=True)
        expect(save).to_be_disabled()
        press('2', '5', '000')
        expect(typed).to_have_attribute('data-amount', '2500000')
        for control in sheet.get_by_role('button').all():
            area = control.bounding_box()
            assert area['height'] >= TAP and area['y'] + area['height'] <= 844, area
        press('Belanja')
        page.screenshot(path=str(output / f'{label}-quick-sheet.png'), full_page=False)
        # Storage refuses once: nothing is recorded and the sheet keeps the amount.
        page.evaluate("""() => { const real = Storage.prototype.setItem; window.__restore = () => { Storage.prototype.setItem = real; };
          Storage.prototype.setItem = function (key, value) { if (key.startsWith('uangku:v1')) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, key, value); }; }""")
        save.click()
        expect(page.locator('.toast.error')).to_be_visible()
        expect(typed).to_have_attribute('data-amount', '2500000')
        assert stored() == raw
        expect(sheet.get_by_role('alert')).to_contain_text('masih dijaga')
        again = sheet.get_by_role('button', name='Coba simpan lagi', exact=True)
        refusal = page.locator('.toast.error')
        refusal.get_by_role('button').last.click()
        expect(refusal).to_have_count(0)
        again.click()
        expect(refusal).to_be_visible()
        assert stored() == raw
        page.evaluate('() => window.__restore()')
        # The same record is tried again, so there is one, not two.
        again.click()
        expect(sheet).to_have_count(0)
        # The figure on Hari ini answers.
        receipt = page.get_by_test_id('today-receipt')
        expect(receipt).to_contain_text('25.000')
        added = [entry for entry in entries() if not entry['id'].startswith('usual-')]
        assert [(entry['type'], entry['walletId'], entry['amount'], entry['date'], entry['category'], entry['note']) for entry in added] == [
            ('expense', 'bank-a', 2_500_000, '2026-12-10', 'Belanja', '')], added
        expect(figure).to_have_attribute('data-amount', str(before - 2_500_000))
        expect(page.get_by_test_id('today-entries').locator('.today-row').first).to_contain_text('Belanja')
        page.screenshot(path=str(output / f'{label}-quick-receipt.png'), full_page=False)
        receipt.get_by_role('button', name='Urungkan', exact=True).click()
        expect(receipt).to_have_count(0)
        expect(figure).to_have_attribute('data-amount', str(before))
        # The screen follows at once; the message comes when the removal is stored.
        expect(page.locator('.toast')).to_contain_text('Catatan dibatalkan.')
        assert entries() == json.loads(raw)['state']['entries']
        # Lira has a comma, a keyboard works too, and the full form takes over what was typed.
        plus.click()
        sheet.get_by_label('Dari dompet').select_option('lira')
        typed.focus()
        page.keyboard.type('85.5')
        expect(typed).to_have_attribute('data-amount', '8550')
        expect(typed).to_contain_text('85,5')
        press('Lengkapi')
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('85,50')
        expect(dialog.get_by_label('Dompet', exact=True)).to_have_value('lira')
        # MW-371: moving money, a template and importing start from the same button.
        template = {'id': 't1', 'name': 'Synthetic coffee', 'type': 'expense', 'walletId': 'bank-a', 'currency': 'IDR', 'category': 'Makan & minum', 'amount': 20_000_00, 'note': 'Synthetic coffee'}
        page.evaluate("template => localStorage.setItem('uangku:templates:v1', template)", json.dumps([template], separators=(',', ':')))
        page.reload(wait_until='networkidle')
        plus.click()
        more = sheet.get_by_role('group', name='Lainnya')
        assert more.get_by_role('button').all_inner_texts() == ['Pindah uang', 'Impor mutasi', 'Synthetic coffee']
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
        more.get_by_role('button', name='Isi dari template Synthetic coffee', exact=True).click()
        expect(sheet).to_have_count(0)
        expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('20000')
        page.reload(wait_until='networkidle')
        plus.click()
        more.get_by_role('button', name='Pindah uang', exact=True).click()
        expect(page.get_by_role('dialog', name='Pindah uang')).to_be_visible()
        page.reload(wait_until='networkidle')
        plus.click()
        more.get_by_role('button', name='Impor mutasi', exact=True).click()
        expect(title(page)).to_have_text('Impor mutasi')
        assert entries() == json.loads(raw)['state']['entries']
        assert not errors, errors
        return {'name': f'{label}-quick-sheet', 'status': 'passed', 'checks': ['MW-370 three presses', 'a refused save keeps the amount', 'the figure answers', 'Urungkan', 'Lengkapi', 'MW-371 transfer, template and import']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-quick-sheet-failure.png'), full_page=False)
        raise
    finally:
        context.close()


SMALL_TEXT_JS = """root => [...root.querySelectorAll('*')].filter(item => item.offsetParent && !item.closest('svg, option')
  && [...item.childNodes].some(node => node.nodeType === 3 && node.data.trim()) && parseFloat(getComputedStyle(item).fontSize) < 13)
  .map(item => `${item.innerText.trim().slice(0, 40)} ${getComputedStyle(item).fontSize} ${item.className}`)"""


LONG_TEXT_JS = """root => [...root.querySelectorAll('p')].filter(item => item.offsetParent && !item.closest('form, .how-counted'))
  .map(item => item.innerText.trim().replace(/\\s+/g, ' ')).filter(text => text.length > 160)"""


EVERY_CURRENCY = {'kartu-kredit', 'jatuh-tempo', 'tabungan', 'utang', 'patungan', 'semester', 'acara', 'aturan-nabung', 'tantangan-52',
                  'tempat-sering', 'harga-per-pakai', 'jam-kerja', 'pantau-tempat'}


def run_plan(browser, args, output, mobile):
    """MW-372: every row of Rencana opens its card on a page of its own, with an address that survives a reload; Back and
    the link above return to the same place in the list."""
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    listing, detail = page.get_by_test_id('plan-list'), page.get_by_test_id('plan-detail')

    def open_address(address):
        # Not `goto`: when only the hash changes, Playwright sometimes misses in Firefox that the navigation has ended.
        page.evaluate('address => { location.hash = address; }', address)
        page.reload(wait_until='networkidle')

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        open_address('#/rencana')
        expect(title(page)).to_have_text('Rencana')
        # MW-376: nothing is set up in this fixture, so only what works by itself has a row; the rest is behind the last one.
        more = page.get_by_test_id('plan-more')
        assert page.get_by_test_id('plan-group').evaluate_all('items => items.map(item => item.dataset.group)') == ['bulan', 'laporan']
        expect(page.get_by_test_id('plan-row')).to_have_count(12)
        expect(more).to_contain_text('30 lagi')
        page.screenshot(path=str(output / f'{label}-plan-list.png'), full_page=False)
        page.evaluate("() => addEventListener('pointerdown', event => { if (event.target.closest('[data-plan]')) window.__pressedAt = scrollY; }, true)")
        rows = page.get_by_test_id('plan-row')
        names = lambda items: items.evaluate_all('items => items.map(item => [item.dataset.plan, item.querySelector("strong").innerText.trim()])')
        shown = names(rows)
        # MW-390: the rest has a page of its own, by what each part is good for, in the rows of Hari ini.
        needs = page.get_by_test_id('plan-needs')
        more.click()
        expect(title(page)).to_have_text('Fitur lain')
        assert page.evaluate('() => [location.hash, scrollY]') == ['#/rencana/lain', 0]
        expect(needs).to_have_attribute('data-ready', 'true')
        assert page.get_by_test_id('plan-need').evaluate_all('items => items.map(item => item.getAttribute("aria-label"))') == \
            ['Biar gak boros', 'Buat nabung', 'Tagihan, gaji, dan utang', 'Kuliah dan jalan-jalan', 'Lihat lebih dalam']
        assert needs.locator('.today-row-name > span').evaluate_all('items => items.every(item => item.innerText.trim().length > 1)')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow on Fitur lain'
        page.screenshot(path=str(output / f'{label}-plan-more.png'), full_page=True)
        rest = names(page.get_by_test_id('plan-other'))
        expect(page.get_by_test_id('plan-back')).to_have_text('Rencana')
        page.get_by_test_id('plan-back').click()
        plans = [*((plan, name, listing) for plan, name in shown), *((plan, name, needs) for plan, name in rest)]
        assert (len(shown), len(rest)) == (12, 30), (shown, rest)
        starts = {}
        for plan, name, home in plans:
            if home is needs and not needs.is_visible():
                more.click()
                expect(needs).to_have_attribute('data-ready', 'true')
            row = home.locator(f'[data-plan="{plan}"]')
            row.click()
            expect(title(page)).to_have_text(name)
            expect(detail).to_have_attribute('data-plan', plan)
            assert page.evaluate('() => [location.hash, scrollY]') == [f'#/rencana/{plan}', 0], plan
            text = detail.inner_text().strip()
            assert len(text) > 20, (plan, text)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Horizontal page overflow on {plan}'
            assert detail.locator('.fold-toggle[aria-expanded="false"]').count() == 0, f'{plan} is still folded'
            # MW-391: no box inside the page, the title once, and nothing smaller than 13px.
            card = detail.locator(':scope > :first-child')
            assert card.evaluate('item => parseFloat(getComputedStyle(item).borderTopWidth) + parseFloat(getComputedStyle(item).paddingTop)') == 0, f'{plan} is still in a box'
            assert name not in detail.locator('h2, h3').evaluate_all('items => items.filter(item => item.offsetParent).map(item => item.innerText.trim())'), f'{plan} says its title twice'
            tiny = detail.evaluate(SMALL_TEXT_JS)
            assert not tiny, (plan, tiny[:5])
            # MW-394: the currencies are in the header, on the line of the link back, and only where the page follows them.
            tabs = page.locator('.page-header .currency-tabs')
            assert page.locator('.currency-toolbar .currency-tabs').count() == 0 and tabs.count() == (plan not in EVERY_CURRENCY), plan
            if mobile and tabs.count():
                edges = page.locator('.page-header :is(.plan-back, .currency-tabs)').evaluate_all('items => items.map(item => { const box = item.getBoundingClientRect(); return [box.top, box.bottom, box.left, box.right]; })')
                assert edges[0][0] < edges[1][1] and edges[1][0] < edges[0][1] and edges[0][3] <= edges[1][2] and edges[1][3] <= 391, (plan, edges)
            # MW-393: what is on the page is short; how it is counted is folded under one line.
            assert detail.locator('.how-counted[open]').count() == 0, plan
            long = detail.evaluate(LONG_TEXT_JS)
            assert not long or plan == 'kebutuhan' and 'Belum ada pemasukan' in long[0], (plan, long)
            # MW-392: with nothing in it yet, one sentence and one button as wide as the page.
            if detail.get_by_test_id('part-start').count():
                wide = detail.locator('.part-start ~ .button, .part-start ~ .fi-investment-actions > .button')
                starts[plan] = wide.count()
                if starts[plan]:
                    size = wide.first.evaluate('item => [item.offsetHeight, item.offsetWidth]')
                    assert size[0] >= 56 and size[1] >= min(420, detail.evaluate('item => item.clientWidth')), (plan, size)
            # A part that is not in use yet leads back to the page it came from.
            expect(page.get_by_test_id('plan-back')).to_have_text('Rencana' if home is listing else 'Fitur lain')
            page.get_by_test_id('plan-back').click()
            expect(home).to_be_visible()
            settle(page)
            # Where the row was pressed, which Playwright may first have scrolled out from under the bottom menu.
            assert page.evaluate('() => Math.abs(scrollY - window.__pressedAt)') <= 2, plan
        # Without spending in the months before there is nothing to save on yet, and places come from recorded locations.
        assert len(starts) == 17 and [plan for plan, buttons in starts.items() if not buttons] == ['target-hemat', 'tempat-sering'], starts
        open_address('#/rencana/aman')
        how = detail.get_by_test_id('how-counted')
        expect(how.locator('p').first).to_be_hidden()
        how.locator('summary').click()
        expect(how.locator('p').first).to_be_visible()
        # A part that needs another one first leads there.
        open_address('#/rencana/aturan-nabung')
        detail.get_by_role('link', name='Buat target tabungan').click()
        expect(title(page)).to_have_text('Target tabungan')
        page.go_back()
        expect(title(page)).to_have_text('Aturan nabung')
        page.get_by_test_id('plan-back').click()
        expect(needs).to_be_visible()
        # From Fitur lain the way back is still where the list was left.
        page.get_by_test_id('plan-back').click()
        expect(listing).to_be_visible()
        # An address of its own, and the browser's Back.
        open_address('#/rencana/anggaran')
        expect(title(page)).to_have_text('Anggaran')
        expect(detail.get_by_test_id('budget-page')).to_be_visible()
        # Only a page that reads a month has the month control.
        expect(page.locator('.month-stepper')).to_have_count(1)
        page.screenshot(path=str(output / f'{label}-plan-detail.png'), full_page=False)
        page.locator('.mobile-nav' if mobile else '.sidebar nav').get_by_role('button', name='Rencana', exact=True).click()
        expect(listing).to_be_visible()
        expect(page.locator('.month-stepper')).to_have_count(0)
        rows.nth(3).click()
        expect(detail).to_be_visible()
        page.go_back()
        expect(listing).to_be_visible()
        page.go_back()
        expect(title(page)).to_have_text('Anggaran')
        page.go_forward()
        expect(listing).to_be_visible()
        # MW-373: a row says its figure, with a bar against a limit. October has 5.000,00 of food in this fixture.
        figure = lambda plan: page.locator(f'[data-plan="{plan}"] [data-testid="plan-figure"]')
        expect(figure('anggaran')).to_have_attribute('data-amount', '1180000')
        expect(page.locator('.plan-bar')).to_have_count(0)
        page.evaluate("""() => { localStorage.setItem('uangku:budgets:v1', '{"IDR":{"Makan & minum":800000}}'); localStorage.setItem('uangku:weekly-budget:v1', '{"IDR":100}'); }""")
        page.reload(wait_until='networkidle')
        expect(listing).to_have_attribute('data-ready', 'true')
        expect(figure('anggaran')).to_have_attribute('data-amount', '300000')
        expect(figure('anggaran')).to_contain_text('Sisa')
        assert abs(page.locator('[data-plan="anggaran"] .plan-bar').evaluate('bar => bar.value') - 0.625) < 0.001
        expect(figure('anggaran-mingguan')).to_contain_text('Lewat')
        # Set up now, so it left Fitur lain and joined its group.
        expect(more).to_contain_text('29 lagi')
        expect(page.locator('[data-group="bulan"] [data-plan="anggaran-mingguan"]')).to_have_count(1)
        expect(page.locator('[data-plan="anggaran-mingguan"] .plan-bar')).to_have_class('plan-bar is-over')
        page.screenshot(path=str(output / f'{label}-plan-figures.png'), full_page=False)
        # MW-374: goals, debts and the rest under "Jangka panjang", each from its own store.
        page.evaluate("""stores => { for (const [key, value] of Object.entries(stores)) localStorage.setItem(key, JSON.stringify(value)); }""", {
            'uangku:savings-goals:v1': [{'id': 'g1', 'name': 'Synthetic ticket', 'currency': 'IDR', 'target': 200_000, 'saved': 136_000, 'startMonth': '2026-08', 'dueOn': '2027-06-01'}],
            'uangku:debts:v1': [{'id': 'd1', 'name': 'Synthetic laptop', 'currency': 'IDR', 'installment': 50_000, 'total': 12, 'paid': 9, 'dueDay': 20, 'firstMonth': '2026-02'}],
            'uangku:challenge-52:v1': {'currency': 'IDR', 'unit': 1_000, 'start': '2026-10-05', 'done': 2},
            'uangku:friend-splits:v1': [{'id': 's1', 'title': 'Synthetic dinner', 'date': '2026-10-02', 'currency': 'IDR', 'total': 90_000, 'payer': '',
                                         'shares': [{'name': '', 'amount': 45_000, 'settled': False}, {'name': 'Synthetic friend', 'amount': 45_000, 'settled': False}]}],
            'uangku:events:v1': [{'id': 'e1', 'name': 'Synthetic trip', 'from': '2026-10-24', 'to': '2026-10-27', 'excluded': []}]})
        page.reload(wait_until='networkidle')
        expect(listing).to_have_attribute('data-ready', 'true')
        for plan, text, bar in [('tabungan', '68%', 0.68), ('utang', 'Sisa', 0.75), ('patungan', 'Akan diterima', None), ('acara', 'Sedang berlangsung', None), ('tantangan-52', '2 dari 52 minggu', 2 / 52)]:
            expect(figure(plan)).to_contain_text(text)
            shown = page.locator(f'[data-plan="{plan}"] .plan-bar')
            assert shown.count() == (bar is not None), plan
            assert bar is None or abs(shown.evaluate('bar => bar.value') - bar) < 0.001, plan
        expect(figure('utang')).to_have_attribute('data-amount', '150000')
        expect(figure('patungan')).to_have_attribute('data-amount', '45000')
        # MW-375: the amount in the row is the one its own page shows.
        for plan in ['aman', 'utang', 'arus', 'rekap-mingguan', 'perkiraan-saldo', 'biaya-harian']:
            amount = figure(plan).inner_text().split('Rp')[-1].strip()
            page.locator(f'[data-plan="{plan}"]').click()
            expect(detail).to_contain_text(amount)
            page.get_by_test_id('plan-back').click()
            expect(listing).to_have_attribute('data-ready', 'true')
        # MW-382: the bars of the weeks stand on one line, also under a week with the name of its month, and the amounts of
        # the month end at the same edge.
        listing.locator('[data-plan="rekap-mingguan"]').click()
        feet = page.locator('.recap-week .recap-bar').evaluate_all('bars => bars.map(bar => Math.round(bar.getBoundingClientRect().bottom))')
        assert len(feet) == 12 and len(set(feet)) == 1 and page.locator('.recap-week small').count() > 1, feet
        page.screenshot(path=str(output / f'{label}-plan-week.png'), full_page=False)
        page.get_by_test_id('plan-back').click()
        listing.locator('[data-plan="rekap-bulanan"]').click()
        edges = page.locator('.monthly-recap dd > .privacy-amount, .monthly-recap dd .stat-foot, .monthly-recap .recap-line > :last-child').evaluate_all(
            'items => items.map(item => Math.round(item.getBoundingClientRect().right))')
        assert len(edges) > 3 and max(edges) - min(edges) <= 1, edges
        page.screenshot(path=str(output / f'{label}-plan-month.png'), full_page=False)
        page.get_by_test_id('plan-back').click()
        expect(listing).to_have_attribute('data-ready', 'true')
        page.locator('[data-plan="tabungan"]').scroll_into_view_if_needed()
        page.screenshot(path=str(output / f'{label}-plan-long.png'), full_page=False)
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        page.reload(wait_until='networkidle')
        expect(figure('anggaran')).to_contain_text('Sisa')
        assert '3.000' not in listing.inner_text(), listing.inner_text()
        expect(page.locator('.plan-bar')).to_have_count(0)
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-plan', 'status': 'passed', 'checks': [f'MW-372 {len(plans)} rows open their card', 'address and Back', 'same place in the list', 'MW-373 to MW-375 figures and bars', 'the same amount in the row and on its page', 'MW-390 other features by need', 'MW-382 straight bars and amounts']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-plan-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_budget(browser, args, output, mobile):
    """MW-395: Anggaran says what is left as one figure, the same as its row on Rencana, then the categories with a limit
    by themselves. A row opens to its pace and the way to its transactions."""
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    figure, rows = page.get_by_test_id('budget-figure'), page.get_by_test_id('budget-row')

    def show(address):
        page.evaluate('address => { location.hash = address; }', address)
        page.reload(wait_until='networkidle')

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        show('#/rencana/anggaran')
        # Without a limit it says what went out, and the first thing to press is setting one.
        expect(figure).to_have_attribute('data-amount', '1180000')
        expect(page.locator('.plan-hero-label')).to_have_text('Keluar')
        expect(page.locator('.plan-hero progress')).to_have_count(0)
        assert rows.evaluate_all('items => items.every(item => item.dataset.state === "open")')
        page.get_by_role('button', name='Pasang batas', exact=True).first.click()
        expect(page.get_by_role('dialog')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_role('dialog')).to_have_count(0)
        names = rows.evaluate_all('items => items.map(item => item.dataset.category)')
        spent = rows.evaluate_all('items => items.map(item => Number(item.querySelector("[data-testid=budget-left]").dataset.amount))')
        # One category well within its limit, one nearly through it, one past it.
        limits = {names[0]: spent[0] * 2, names[1]: spent[1] * 10 // 9, names[2]: spent[2] // 2}
        page.evaluate("limits => localStorage.setItem('uangku:budgets:v1', JSON.stringify({ IDR: limits }))", limits)
        show('#/rencana')
        shown = page.locator('[data-plan="anggaran"] [data-testid="plan-figure"]').get_attribute('data-amount')
        page.locator('[data-testid="plan-row"][data-plan="anggaran"]').click()
        expect(figure).to_have_attribute('data-amount', shown)
        assert abs(sum(limits.values()) - sum(spent[:3])) == int(shown), (limits, spent, shown)
        assert rows.evaluate_all('items => items.slice(0, 3).map(item => item.dataset.state)') == ['within', 'near', 'over']
        expect(rows.nth(1)).to_contain_text('hampir habis')
        expect(rows.nth(2).get_by_test_id('budget-left')).to_contain_text('Lewat')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow on Anggaran'
        page.screenshot(path=str(output / f'{label}-budget.png'), full_page=True)
        # The bar runs under its row, not over the words.
        assert rows.first.evaluate("""item => item.querySelector('.plan-bar').getBoundingClientRect().top >= item.querySelector('.today-row-name').getBoundingClientRect().bottom""")
        rows.first.locator('summary').click()
        expect(rows.first.get_by_test_id('category-pace')).to_be_visible()
        rows.first.get_by_role('button', name='Lihat transaksi').click()
        expect(title(page)).to_have_text('Transaksi')
        page.go_back()
        expect(title(page)).to_have_text('Anggaran')
        # Hidden amounts hide the bars too, which would say the share.
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        page.reload(wait_until='networkidle')
        expect(figure).to_be_visible()
        expect(page.locator('.budget-page .plan-bar')).to_have_count(0)
        assert figure.get_attribute('data-amount') is None
        seen = page.get_by_test_id('budget-page').inner_text()
        assert not re.search(r'\d{3}', seen), seen
        assert not errors, errors
        return {'name': f'{label}-budget', 'status': 'passed', 'checks': ['MW-395 budget page']}
    finally:
        context.close()


def run_bills(browser, args, output, mobile):
    """MW-396: safe to spend, recurring bills and the balance forecast each open with their one figure. A line with nothing
    in it is left out, and a bill opens to the rest, where it can be marked as a subscription."""
    label = 'mobile' if mobile else 'desktop'
    wallet = WALLETS[0]
    base = {'type': 'expense', 'walletId': wallet[0]}
    rows = [{**base, 'id': f'net-{month}', 'date': f'2026-{month:02d}-12', 'amount': 33_000, 'category': 'Internet & pulsa', 'note': 'Synthetic internet'} for month in range(7, 12)]
    rows += [{**base, 'id': f'pay-{month}', 'type': 'income', 'date': f'2026-{month:02d}-03', 'amount': 900_000, 'category': 'Gaji', 'note': 'Synthetic salary'} for month in range(7, 13)]
    context, page, raw = open_context(browser, mobile, ledger(rows, [wallet]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    amount = lambda name: page.get_by_test_id(name).get_attribute('data-amount')

    def show(plan):
        page.evaluate('plan => { location.hash = `#/rencana/${plan}`; }', plan)
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('plan-detail')).to_have_attribute('data-plan', plan)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Horizontal page overflow on {plan}'

    try:
        page.clock.set_fixed_time('2026-12-10T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        show('aman')
        lines = page.locator('.safe-spend .forecast-steps > div')
        expect(lines).to_have_count(2)
        free = int(amount('safe-free'))
        assert int(amount('safe-balance')) == free and int(amount('safe-per-day')) <= free // 22, free
        page.evaluate("template => localStorage.setItem('uangku:templates:v1', template)",
                      json.dumps([{'id': 't1', 'name': 'Synthetic rent', 'type': 'expense', 'walletId': wallet[0], 'currency': 'IDR', 'category': 'Tagihan', 'note': '', 'amount': 50_000, 'dueDay': 20}], separators=(',', ':')))
        show('aman')
        expect(lines).to_have_count(3)
        assert int(amount('safe-free')) == free - 50_000
        page.screenshot(path=str(output / f'{label}-safe.png'), full_page=True)
        show('rutin')
        # The owner's own routines first, then what the history shows.
        expect(page.get_by_test_id('monthly-routines')).to_contain_text('Synthetic rent')
        assert amount('recurring-yearly-total') == str(33_000 * 12)
        bills = page.get_by_test_id('recurring-open')
        assert bills.evaluate_all('items => items.map(item => item.dataset.type)') == ['expense', 'income']
        expect(bills.first.locator('.recurring-mark')).to_be_hidden()
        bills.first.locator('summary').click()
        # Ticked only once it is saved, so not `check`, which wants to see it at once.
        bills.first.get_by_label('Ini langganan').click()
        expect(bills.first.get_by_label('Ini langganan')).to_be_checked()
        expect(page.get_by_test_id('recurring-subscriptions')).to_have_attribute('data-amount', str(33_000 * 12))
        page.screenshot(path=str(output / f'{label}-bills.png'), full_page=True)
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('recurring-subscriptions')).to_be_visible()
        show('perkiraan-saldo')
        # The rent and the internet bill are still to come this month.
        assert int(amount('forecast-total')) == int(amount('forecast-balance')) - int(amount('forecast-expense')), 'forecast'
        assert int(amount('forecast-expense')) == 83_000 and page.get_by_test_id('forecast-income').count() == 0
        page.screenshot(path=str(output / f'{label}-forecast.png'), full_page=True)
        # MW-398a: the short reports lead with their figure too.
        for plan, figure, value in [('rasio-tabungan', 'savings-rate-average', 96), ('tempat-teratas', 'top-merchants-total', 33_000 * 5), ('biaya-harian', 'daily-cost-now', 0), ('perkiraan-pemasukan', 'income-forecast-total', 900_000)]:
            show(plan)
            lead = page.locator('.plan-detail .plan-hero-figure').first
            expect(lead).to_have_attribute('data-testid', figure)
            assert int(lead.get_attribute('data-amount')) == value, (plan, lead.get_attribute('data-amount'))
        # MW-398b: a report with a chart says its figure above it, and a picked day opens right under the calendar.
        show('kalender')
        assert amount('spending-calendar-summary') == str(33_000 * 5)
        page.locator('.spending-day[aria-label*="12 Nov 2026"]').click()
        expect(page.locator('.spending-details')).to_contain_text('Synthetic internet')
        order = page.locator('.spending-details, [data-testid="spending-pattern"]').evaluate_all('items => items.map(item => item.className)')
        assert order[0] == 'spending-details' and len(order) == 2, order
        show('rekap-mingguan')
        assert page.locator('.plan-hero-figure').get_attribute('data-testid') == 'recap-total' and amount('recap-total') == '0'
        page.locator('.recap-week[data-total="33000"]').last.click()
        expect(page.get_by_test_id('recap-total')).to_have_attribute('data-amount', '33000')
        show('rekap-bulanan')
        assert amount('monthly-recap-expense') == '33000'
        # MW-399: what is left leads, in and out are its two bars, and the balance adds up below.
        page.evaluate("() => { location.hash = '#/rencana'; }")
        left = page.locator('[data-plan="arus"] [data-testid="plan-figure"]')
        expect(left).to_have_attribute('data-amount', '900000')
        show('arus')
        assert amount('cashflow-purpose-net') == '900000' and page.locator('.plan-hero-label').inner_text() == 'Sisa'
        assert page.locator('.flow-bars .plan-bar').evaluate_all('bars => bars.map(bar => bar.value)') == [1, 0]
        assert int(amount('cashflow-opening')) + int(amount('cashflow-inflow')) - int(amount('cashflow-outflow')) == int(amount('cashflow-closing'))
        page.get_by_role('button', name='Bulan sebelumnya').click()
        expect(page.get_by_test_id('cashflow-expense-total')).to_have_attribute('data-amount', '33000')
        assert abs(page.locator('.flow-bars .plan-bar').last.evaluate('bar => bar.value') - 33_000 / 900_000) < 0.001
        expect(page.get_by_test_id('purpose-previous')).to_have_attribute('data-income', '900000')
        page.screenshot(path=str(output / f'{label}-cashflow.png'), full_page=True)
        show('tren')
        fields = page.locator('.monthly-trend .field').evaluate_all('items => items.map(item => Math.round(item.getBoundingClientRect().top))')
        assert len(fields) == 2 and fields[0] == fields[1], fields
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        for plan, figure in [('aman', 'safe-per-day'), ('rutin', 'recurring-yearly-total'), ('perkiraan-saldo', 'forecast-total'), ('arus', 'cashflow-purpose-net')]:
            show(plan)
            expect(page.locator('.plan-detail progress')).to_have_count(0)
            expect(page.get_by_test_id(figure)).to_be_visible()
            assert amount(figure) is None and not re.search(r'\d', page.get_by_test_id(figure).inner_text()), plan
        assert not errors, errors
        return {'name': f'{label}-bills', 'status': 'passed', 'checks': ['MW-396 safe to spend, bills, forecast']}
    finally:
        context.close()


FILLED = {
    'uangku:savings-goals:v1': [{'id': 'g1', 'name': 'Synthetic ticket', 'currency': 'IDR', 'target': 2_500_000, 'saved': 900_000, 'startMonth': '2026-09', 'dueOn': '2027-06-01'},
                                {'id': 'g2', 'name': 'Synthetic laptop', 'currency': 'IDR', 'target': 300_000, 'saved': 300_000, 'startMonth': '2026-05', 'dueOn': '2026-10-01'}],
    'uangku:debts:v1': [{'id': 'd1', 'name': 'Synthetic paylater', 'currency': 'IDR', 'installment': 150_000, 'total': 12, 'paid': 2, 'dueDay': 28, 'firstMonth': '2026-08'}],
    'uangku:challenge-52:v1': {'currency': 'IDR', 'unit': 1_000, 'start': '2026-08-03', 'done': 9},
    'uangku:friend-splits:v1': [{'id': 's1', 'title': 'Synthetic dinner', 'date': '2026-10-02', 'currency': 'IDR', 'total': 90_000, 'payer': '',
                                 'shares': [{'name': '', 'amount': 30_000, 'settled': False}, {'name': 'Synthetic one', 'amount': 30_000, 'settled': False}, {'name': 'Synthetic two', 'amount': 30_000, 'settled': True}]}],
    'uangku:events:v1': [{'id': 'e1', 'name': 'Synthetic trip', 'from': '2026-10-01', 'to': '2026-10-20', 'excluded': []}],
    'uangku:emergency-fund:v1': {'IDR': {'months': 6, 'wallets': ['bank-a']}},
    'uangku:credit-cards:v1': [{'walletId': 'bank-a', 'statementDay': 15, 'dueDay': 5}],
    'uangku:semester-costs:v1': [{'id': 'c1', 'name': 'Synthetic tuition', 'currency': 'IDR', 'amount': 1_200_000, 'dueOn': '2027-02-10', 'lastDueOn': '2026-09-10', 'category': 'Makan & minum'}],
    'uangku:save-rules:v1': [{'id': 'r1', 'kind': 'habit', 'goalId': 'g1', 'match': 'category', 'value': 'Makan & minum', 'amount': 1_000, 'markedThrough': '2026-10-01'}],
    'uangku:saving-targets:v1': [{'currency': 'IDR', 'category': 'Makan & minum', 'percent': 20}],
    'uangku:merchant-watch:v1': [{'id': 'm1', 'name': 'Synthetic cafe', 'keyword': 'synthetic', 'currency': 'IDR', 'limit': 150_000}],
    'uangku:pay-period:v1': {'startDay': 3}, 'uangku:weekly-budget:v1': {'IDR': 200_000},
    'uangku:scope-budgets:v1': [{'id': 'b1', 'kind': 'wallet', 'target': 'bank-a', 'currency': 'IDR', 'limit': 2_200_000}],
    'uangku:portfolio:v1': [{'id': 'p1', 'name': 'Synthetic coin', 'currency': 'IDR', 'price': 15_000, 'priceAsOf': '2026-10-10',
                             'trades': [{'id': 't1', 'date': '2026-09-01', 'side': 'buy', 'units': 10_000_000_000, 'amount': 1_200_000}]}],
    'uangku:wallet-interest:v1': [{'walletId': 'bank-a', 'rate': 350, 'tax': 2_000}], 'uangku:wallet-minimum:v1': [{'walletId': 'bank-a', 'minimum': 5_000}],
    'uangku:cost-per-use:v1': [{'id': 'u1', 'name': 'Synthetic shoes', 'currency': 'IDR', 'price': 300_000, 'bought': '2026-06-01', 'uses': 12}],
    'uangku:work-hours:v1': {'currency': 'IDR', 'wage': 18_000, 'months': [{'month': '2026-10', 'minutes': 5_190}]},
}
FILLED_PLANS = ['tabungan', 'utang', 'patungan', 'acara', 'dana-darurat', 'kartu-kredit', 'semester', 'aturan-nabung', 'tantangan-52', 'target-hemat', 'pantau-tempat', 'gajian',
                'anggaran-mingguan', 'anggaran-tag', 'portofolio', 'bunga', 'saldo-minimum', 'harga-per-pakai', 'jam-kerja', 'jatuh-tempo']


FILLED_FIGURES = {'tabungan': ('goals-total', 1_200_000), 'utang': ('debts-left', 1_500_000), 'dana-darurat': ('emergency-saved', None), 'anggaran-mingguan': ('weekly-budget-left', 200_000 - 20_019),
                  'gajian': ('pay-period-days', 9), 'tantangan-52': ('challenge-saved', 45_000), 'jam-kerja': ('work-spending', None)}


def run_filled(browser, args, output, mobile):
    """MW-397: every feature with something in it reads as one app: no bullets or boxes, nothing tiny, no long text, bars of
    one height, and buttons that fit their words."""
    label = 'mobile' if mobile else 'desktop'
    spent = [{'id': f'f-{month}-{day}', 'date': f'2026-{month:02d}-{day:02d}', 'type': 'expense', 'walletId': 'bank-a', 'amount': 20_000 + day, 'category': 'Makan & minum', 'note': 'Synthetic cafe'}
             for month in range(4, 11) for day in (4, 12, 19)]
    context, page, raw = open_context(browser, mobile, ledger(spent, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    detail = page.get_by_test_id('plan-detail')
    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("""stores => { localStorage.setItem('uangku:new-look:v1', 'on'); for (const [key, value] of Object.entries(stores)) localStorage.setItem(key, JSON.stringify(value)); }""", FILLED)
        page.evaluate("() => { location.hash = '#/rencana'; }")
        page.reload(wait_until='networkidle')
        for plan in FILLED_PLANS:
            page.evaluate('plan => { location.hash = `#/rencana/${plan}`; }', plan)
            expect(detail).to_have_attribute('data-plan', plan)
            assert detail.get_by_test_id('part-start').count() == 0, f'{plan} is still empty'
            assert detail.get_by_role('alert').count() == 0, (plan, detail.get_by_role('alert').all_inner_texts())
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Horizontal page overflow on {plan}'
            odd = detail.evaluate("""root => [...root.querySelectorAll('li')].filter(item => item.offsetParent && getComputedStyle(item).display === 'list-item' && getComputedStyle(item).listStyleType !== 'none').length""")
            assert not odd, f'{plan} has {odd} bullets'
            tiny, long = detail.evaluate(SMALL_TEXT_JS), detail.evaluate(LONG_TEXT_JS)
            assert not tiny and not long, (plan, tiny[:3], long[:2])
            # MW-397b: where one figure sums the page up, it leads.
            if plan in FILLED_FIGURES:
                figure, value = FILLED_FIGURES[plan]
                lead = detail.locator('.plan-hero-figure').first
                expect(lead).to_have_attribute('data-testid', figure)
                assert value is None or lead.get_attribute('data-amount') == str(value), (plan, lead.get_attribute('data-amount'))
            bars = detail.evaluate("root => [...root.querySelectorAll('progress, meter, .weekly-budget-bar, .merchant-track')].filter(item => item.offsetParent).map(item => item.offsetHeight)")
            assert all(height in (8, 12) for height in bars), (plan, bars)
            cut = detail.evaluate("root => [...root.querySelectorAll('.button')].filter(item => item.offsetParent && item.scrollWidth > item.clientWidth + 1).map(item => item.innerText)")
            assert not cut, (plan, cut)
        # MW-400: a long amount gets smaller letters instead of breaking in the middle, also on the smallest phone.
        page.evaluate("() => { const goals = JSON.parse(localStorage.getItem('uangku:savings-goals:v1')); goals[0].target = 296494225001; goals[0].saved = 196494225001; localStorage.setItem('uangku:savings-goals:v1', JSON.stringify(goals)); }")
        page.set_viewport_size({'width': 320, 'height': 640})
        page.reload(wait_until='networkidle')
        for plan in ['tabungan', 'dana-darurat', 'utang', 'jam-kerja', 'kekayaan']:
            page.evaluate('plan => { location.hash = `#/rencana/${plan}`; }', plan)
            expect(detail).to_have_attribute('data-plan', plan)
            lead = page.locator('.plan-hero-figure').first.evaluate('item => [item.innerText.trim(), Math.round(item.offsetHeight / parseFloat(getComputedStyle(item).lineHeight)), item.scrollWidth <= item.clientWidth + 1]')
            assert lead[1] == 1 and lead[2], (plan, lead)
            assert plan != 'tabungan' or len(lead[0]) >= 18, lead
        page.screenshot(path=str(output / f'{label}-filled-last.png'), full_page=True)
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-filled', 'status': 'passed', 'checks': [f'MW-397 {len(FILLED_PLANS)} filled features']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-filled-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def run_entry_form(browser, args, output, mobile):
    """MW-402: the full form in the new look asks for the amount first, offers the usual categories as buttons, and keeps
    what is seldom needed under Lainnya. What it saves is what the old form saves."""
    label = 'mobile' if mobile else 'desktop'
    spent = [{'id': f'f-{day}', 'date': f'2026-10-{day:02d}', 'type': 'expense', 'walletId': 'bank-a', 'amount': 20_000, 'category': category, 'note': 'Synthetic row'}
             for day, category in ((3, 'Makan & minum'), (5, 'Makan & minum'), (9, 'Transportasi'))]
    context, page, raw = open_context(browser, mobile, ledger(spent, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    dialog = page.get_by_role('dialog')
    amount = dialog.locator('.amount-input')
    kinds = dialog.get_by_role('group', name='Jenis transaksi')
    entries = lambda: page.evaluate('() => JSON.parse(localStorage.getItem("uangku:v1")).state.entries')

    def full_form():
        if mobile:
            page.locator('.mobile-nav button').nth(2).click()
            dialog.get_by_role('button', name='Lengkapi').click()
        else:
            page.get_by_role('button', name='Catat transaksi').first.click()
            if dialog.get_by_role('button', name='Lengkapi').count():
                dialog.get_by_role('button', name='Lengkapi').click()
        expect(amount).to_be_visible()

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/hari-ini'; }")
        page.reload(wait_until='networkidle')
        full_form()
        assert kinds.locator('button').all_inner_texts() == ['Keluar', 'Masuk', 'Pindah']
        # The amount is above everything else to fill in, on screen and for the keyboard.
        order = dialog.locator('form').evaluate("""form => { const top = selector => form.querySelector(selector).getBoundingClientRect().top;
          const fields = [...form.querySelectorAll('.form-grid :is(input, select, button)')]; return [top('.amount-input') < top('.quick-categories'), top('.quick-categories') < top('[aria-label="Kategori"]'),
          top('[aria-label="Kategori"]') < top('[aria-labelledby="transaction-wallet-label"]'), fields[0].classList.contains('amount-input'), fields[1].closest('.quick-categories') !== null]; }""")
        assert all(order), order
        expect(dialog.get_by_text('Simpan lokasi sekarang')).to_be_hidden()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow in the entry form'
        small = dialog.locator('form').evaluate("form => [...form.querySelectorAll('input, select')].filter(item => item.offsetParent && parseFloat(getComputedStyle(item).fontSize) < 16 && item.type !== 'checkbox').length")
        assert not small, f'{small} fields would make an iPhone zoom in'
        # Nothing is saved without an amount.
        dialog.get_by_role('button', name='Simpan transaksi').click()
        expect(dialog.get_by_role('alert')).to_be_visible()
        assert len(entries()) == 3
        amount.fill('12500')
        dialog.locator('.quick-categories').get_by_role('button', name='Transportasi').click()
        expect(dialog.get_by_label('Kategori', exact=True).last).to_have_value('Transportasi')
        dialog.get_by_label('Keterangan').fill('Synthetic bus')
        page.screenshot(path=str(output / f'{label}-entry-form.png'), full_page=False)
        dialog.get_by_role('button', name='Simpan transaksi').click()
        expect(dialog).to_have_count(0)
        saved = [entry for entry in entries() if entry['note'] == 'Synthetic bus']
        assert len(saved) == 1 and {key: saved[0][key] for key in ('type', 'walletId', 'amount', 'category', 'date')} == \
            {'type': 'expense', 'walletId': 'bank-a', 'amount': 1_250_000, 'category': 'Transportasi', 'date': '2026-10-25'}, saved
        # A transfer, and what is under Lainnya.
        full_form()
        kinds.get_by_role('button', name='Pindah').click()
        expect(dialog.get_by_role('heading', name='Pindah uang')).to_be_visible()
        expect(dialog.get_by_label('Ke dompet')).to_be_visible()
        dialog.locator('.tx-more summary').click()
        dialog.get_by_role('group', name='Jenis lain').get_by_role('button', name='Cek saldo').click()
        expect(dialog.get_by_role('heading', name='Cek saldo')).to_be_visible()
        assert kinds.locator('button').all_inner_texts() == ['Keluar', 'Masuk', 'Pindah', 'Cek saldo']
        page.keyboard.press('Escape')
        # Something was chosen, so leaving asks first.
        dialog.get_by_role('button', name='Buang isian').click()
        expect(dialog).to_have_count(0)
        assert len(entries()) == 4 and not errors, errors
        return {'name': f'{label}-entry-form', 'status': 'passed', 'checks': ['MW-402 full entry form']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-entry-form-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_entry_sheets(browser, args, output, mobile):
    """MW-403: the details of one transaction, its receipt split and the settings of a wallet in the new look. Each one
    leads with its figure or first field, and each saves what the old one saves."""
    label = 'mobile' if mobile else 'desktop'
    rows = [{'id': 'pasar', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'bank-a', 'amount': 1_148_233_401, 'category': 'Bahan makanan', 'note': 'Synthetic market'},
            {'id': 'pindah', 'date': '2026-10-19', 'type': 'transfer', 'walletId': 'bank-a', 'toWalletId': 'bank-b', 'amount': 50_000, 'toAmount': 50_000, 'rate': 1, 'fee': 2_500, 'category': '', 'note': 'Synthetic move'}]
    context, page, raw = open_context(browser, mobile, ledger(rows, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    dialog, sheet = page.get_by_role('dialog'), page.get_by_test_id('entry-sheet')
    ledger_now = lambda: page.evaluate('() => JSON.parse(localStorage.getItem("uangku:v1")).state')
    facts = lambda: dict(sheet.locator('.entry-facts').first.locator(':scope > div').evaluate_all('rows => rows.map(row => [row.children[0].textContent, row.children[1].textContent])'))
    show = lambda entry: page.locator(f'.today-row[data-entry-id="{entry}"]').click()

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/transaksi'; }")
        page.reload(wait_until='networkidle')
        before = ledger_now()
        show('pindah')
        expect(sheet.get_by_role('heading', name='Synthetic move')).to_be_visible()
        assert set(facts()) == {'Nominal diterima', 'Biaya tambahan', 'Total debit dompet asal'}, facts()
        expect(sheet.get_by_test_id('receipt-split-open')).to_have_count(0)
        page.keyboard.press('Escape')
        show('pasar')
        figure = sheet.get_by_test_id('entry-amount')
        expect(figure).to_have_attribute('data-amount', '1148233401')
        # A long amount stays on one line, also on a small phone.
        page.set_viewport_size({'width': 320, 'height': 700})
        assert figure.evaluate('item => item.getBoundingClientRect().height < parseFloat(getComputedStyle(item).fontSize) * 1.6'), 'The amount breaks'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow in the details'
        page.set_viewport_size({'width': 390, 'height': 844} if mobile else {'width': 1280, 'height': 800})
        assert facts() == {'Kategori': 'Bahan makanan'}, facts()
        expect(sheet.get_by_text('Catatan manual. Tidak ada data bank untuk transaksi ini.')).to_be_hidden()
        sheet.locator('.tx-more summary').click()
        expect(sheet.get_by_text('Catatan manual. Tidak ada data bank untuk transaksi ini.')).to_be_visible()
        page.screenshot(path=str(output / f'{label}-entry-sheet.png'), full_page=False)
        # Left out of the report and counted again, without leaving the sheet.
        sheet.get_by_test_id('report-exclude-toggle').click()
        expect(sheet.get_by_test_id('report-excluded')).to_be_visible()
        sheet.get_by_test_id('report-exclude-toggle').click()
        expect(sheet.get_by_test_id('report-excluded')).to_have_count(0)
        # The split: what is left leads until it is all shared out.
        sheet.get_by_test_id('receipt-split-open').click()
        hero, save = page.get_by_test_id('receipt-hero'), dialog.get_by_role('button', name='Simpan pecahan')
        dialog.get_by_label('Nominal baris 1', exact=True).fill('10000000')
        expect(hero).to_have_attribute('data-amount', '148233401')
        expect(save).to_be_disabled()
        dialog.get_by_role('combobox', name='Kategori baris 2', exact=True).select_option('Belanja')
        dialog.get_by_label('Nominal baris 2', exact=True).fill('1482334,01')
        expect(hero).to_have_attribute('data-amount', '0')
        page.screenshot(path=str(output / f'{label}-entry-split.png'), full_page=False)
        save.click()
        expect(dialog).to_have_count(0)
        assert ledger_now() == before, 'The split changed the transaction'
        show('pasar')
        assert sheet.get_by_test_id('receipt-split-list').locator('li > span:first-child').all_inner_texts() == ['Bahan makanan', 'Belanja']
        sheet.locator('xpath=..').get_by_role('button', name='Ubah', exact=True).click()
        expect(dialog.get_by_role('heading', name='Ubah transaksi')).to_be_visible()
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        # The wallet: name and kind at hand, what is locked under Lainnya.
        page.evaluate("() => { location.hash = '#/dompet'; }")
        page.locator('[data-testid="money-row"][data-wallet-id="bank-a"]').click()
        page.get_by_test_id('money-sheet').get_by_role('button', name='Atur dompet', exact=True).click()
        expect(dialog.get_by_label('Mata uang')).to_be_hidden()
        dialog.get_by_label('Nama dompet').fill('Synthetic renamed')
        dialog.get_by_role('button', name='E-wallet', exact=True).click()
        dialog.locator('.tx-more summary').click()
        expect(dialog.get_by_label('Mata uang')).to_be_disabled()
        expect(dialog.get_by_role('button', name='Arsipkan dompet')).to_be_disabled()
        page.screenshot(path=str(output / f'{label}-wallet-editor.png'), full_page=False)
        dialog.get_by_role('button', name='Simpan dompet').click()
        expect(dialog).to_have_count(0)
        after = ledger_now()
        changed = next(wallet for wallet in after['wallets'] if wallet['id'] == 'bank-a')
        old = next(wallet for wallet in before['wallets'] if wallet['id'] == 'bank-a')
        assert changed == {**old, 'name': 'Synthetic renamed', 'kind': 'ewallet'} and after['entries'] == before['entries'], changed
        assert not errors, errors
        return {'name': f'{label}-entry-sheets', 'status': 'passed', 'checks': ['MW-403 details, split and wallet settings']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-entry-sheets-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_category_manager(browser, args, output, mobile):
    """MW-404a: Kelola kategori in the new look shows its lists first. The explanations, the ready-made packs and the form
    for a new rule are folded, and what is saved is what the old one saves."""
    label = 'mobile' if mobile else 'desktop'
    rows = [{'id': 'pasar', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'bank-a', 'amount': 20_000, 'category': 'Belanja', 'note': 'Synthetic market'}]
    context, page, raw = open_context(browser, mobile, ledger(rows, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    dialog = page.get_by_role('dialog', name='Kelola kategori')
    stored = lambda key: page.evaluate('key => JSON.parse(localStorage.getItem(key))', key)
    tab = lambda name: dialog.get_by_role('tab', name=name, exact=True).click()

    def open_manager():
        page.get_by_role('button', name='Lainnya', exact=True).first.click()
        page.get_by_test_id('history-more').get_by_role('button', name='Kelola kategori').click()
        expect(dialog).to_be_visible()

    def words():
        """The longest sentence outside what is folded, and whether anything sticks out."""
        page.evaluate("() => Promise.all(document.getAnimations().map(item => item.finished.catch(() => {})))")
        return page.evaluate("""() => { const modal = document.querySelector('.category-manager');
          const shown = [...modal.querySelectorAll('p, .field-help')].filter(item => item.checkVisibility());
          return [Math.max(0, ...shown.map(item => item.innerText.length)), modal.querySelector('.modal-body').scrollWidth <= modal.querySelector('.modal-body').clientWidth + 1]; }""")

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/transaksi'; }")
        page.reload(wait_until='networkidle')
        before = stored('uangku:v1')['state']
        open_manager()
        # The tab has the focus, not the field, so no keyboard covers the list on a phone.
        assert page.evaluate("() => document.activeElement.getAttribute('role')") == 'tab'
        expect(dialog.get_by_label('Paket kategori siap pakai')).to_be_hidden()
        for name in ('Kategori', 'Anggaran', 'Aturan', 'Berkas'):
            tab(name)
            longest, fits = words()
            assert longest <= 160 and fits, (name, longest, fits)
            page.screenshot(path=str(output / f'{label}-categories-{name.lower()}.png'), full_page=False)
        tab('Kategori')
        dialog.get_by_label('Nama kategori baru').fill('Synthetic hobby')
        dialog.get_by_role('button', name='Tambah kategori', exact=True).click()
        dialog.get_by_role('button', name='Ganti nama kategori Belanja', exact=True).click()
        dialog.get_by_label('Nama baru untuk kategori Belanja', exact=True).fill('Synthetic shop')
        dialog.get_by_role('button', name='Terapkan nama').click()
        tab('Anggaran')
        dialog.get_by_label('Tambah anggaran untuk kategori').select_option('Makan & minum')
        dialog.get_by_label('Anggaran Makan & minum (IDR)').fill('1500000')
        tab('Aturan')
        rules = dialog.locator('.rule-row')
        count = rules.count()
        assert count and not rules.first.locator('input').is_visible()
        dialog.locator('.tx-more', has_text='Tambah aturan').locator('summary').click()
        dialog.get_by_label('Kata kunci aturan baru').fill('synthetic toko')
        dialog.get_by_role('button', name='Tambah aturan', exact=True).click()
        expect(rules).to_have_count(count + 1)
        dialog.get_by_label('Cari aturan').fill('synthetic toko')
        expect(rules).to_have_count(1)
        rules.first.locator('summary').click()
        expect(rules.first.locator('input')).to_have_value('synthetic toko')
        dialog.get_by_role('button', name='Simpan pengaturan').click()
        expect(dialog).to_have_count(0)
        saved = json.dumps(stored('uangku:categories:v1'), ensure_ascii=False)
        assert all(text in saved for text in ('Synthetic hobby', 'Synthetic shop', 'synthetic toko')), 'The settings were not saved'
        assert '150000000' in json.dumps(stored('uangku:budgets:v1'), ensure_ascii=False), stored('uangku:budgets:v1')
        entry = stored('uangku:v1')['state']['entries'][0]
        assert entry == {**before['entries'][0], 'category': 'Synthetic shop'}, entry
        assert not errors, errors
        return {'name': f'{label}-category-manager', 'status': 'passed', 'checks': ['MW-404a Kelola kategori']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-category-manager-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_dialogs(browser, args, output, mobile):
    """MW-404b: every dialog of the new look has the same base, and the currency list and the automatic categories save
    what the old ones save."""
    label = 'mobile' if mobile else 'desktop'
    rows = [{'id': 'pasar', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'bank-a', 'amount': 20_000, 'category': 'Belum dikategorikan', 'note': 'MIGROS SYNTHETIC'}]
    context, page, raw = open_context(browser, mobile, ledger(rows, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    dialog = page.get_by_role('dialog')
    entry = lambda: page.evaluate('() => JSON.parse(localStorage.getItem("uangku:v1")).state.entries[0]')

    def same_base(name):
        """No line under the title, the main button as wide as the dialog, and nothing that sticks out."""
        page.evaluate("() => Promise.all(document.getAnimations().map(item => item.finished.catch(() => {})))")
        found = page.evaluate("""() => { const modal = document.querySelector('.modal'), foot = modal.querySelector('.modal-footer'), main = foot?.querySelector('.button.primary');
          const inner = foot && foot.clientWidth - parseFloat(getComputedStyle(foot).paddingLeft) - parseFloat(getComputedStyle(foot).paddingRight);
          return { line: parseFloat(getComputedStyle(modal.querySelector('.modal-header')).borderBottomWidth), wide: !main || Math.abs(main.getBoundingClientRect().width - inner) < 2,
            low: foot ? [...foot.querySelectorAll('button')].filter(item => item.getBoundingClientRect().height < 47.5).length : 0, fits: modal.scrollWidth <= modal.clientWidth + 1 }; }""")
        assert found == {'line': 0, 'wide': True, 'low': 0, 'fits': True}, (name, found)
        page.screenshot(path=str(output / f'{label}-dialog-{name}.png'), full_page=False)

    def tools(name):
        page.get_by_role('button', name='Lainnya', exact=True).first.click()
        page.get_by_test_id('history-more').get_by_role('button', name=name).click()

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/transaksi'; }")
        page.reload(wait_until='networkidle')
        tools('Isi kategori otomatis')
        same_base('automation')
        dialog.get_by_label('Kategori otomatis 1', exact=True).select_option('Bahan makanan')
        dialog.get_by_role('button', name='Terapkan 1 kategori').click()
        expect(dialog).to_have_count(0)
        assert entry() == {**rows[0], 'category': 'Bahan makanan'}, entry()
        # Asking before something is deleted, and going back from it.
        page.locator('.today-row[data-entry-id="pasar"]').click()
        dialog.get_by_role('button', name='Ubah', exact=True).click()
        dialog.get_by_role('button', name='Hapus', exact=True).click()
        same_base('confirm')
        dialog.get_by_role('button', name='Batal', exact=True).click()
        assert entry()['id'] == 'pasar'
        page.keyboard.press('Escape')
        # The currencies: found by name, moved and hidden with one button each.
        page.evaluate("() => { location.hash = '#/dompet'; }")
        page.get_by_role('button', name='Kelola mata uang').first.click()
        same_base('currencies')
        assert max(dialog.locator('p').evaluate_all('items => items.filter(item => item.checkVisibility()).map(item => item.innerText.length)'), default=0) <= 160
        dialog.get_by_label('Cari mata uang').fill('EUR')
        dialog.get_by_role('button', name='Tambah EUR').click()
        dialog.get_by_role('button', name='Naikkan EUR').click()
        dialog.get_by_role('button', name='Sembunyikan USD').click()
        order = dialog.locator('.currency-manager-list').first.locator('strong').evaluate_all('items => items.map(item => item.textContent.slice(0, 3))')
        dialog.get_by_role('button', name='Simpan mata uang').click()
        expect(dialog).to_have_count(0)
        page.get_by_role('button', name='Kelola mata uang').first.click()
        assert dialog.locator('.currency-manager-list').first.locator('strong').evaluate_all('items => items.map(item => item.textContent.slice(0, 3))') == order and 'EUR' in order and 'USD' not in order, order
        assert not errors, errors
        return {'name': f'{label}-dialogs', 'status': 'passed', 'checks': ['MW-404b dialogs']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-dialogs-failure.png'), full_page=False)
        raise
    finally:
        context.close()


STATEMENT = [  # id, bank wording, amount, balance after it, and the two columns the bank suite adds
    ('food', 'SANAL POS ALIŞVERİŞ İŞYERİ TRENDYOL YEMEK V4-K01', -18_550, 481_450, 'expense', 'Makan & minum'),
    ('bonus', 'PREPAID BONUS V4-K02', 1_250, 482_700, 'income', 'Cashback'),
    ('unknown', 'SYNTHETIC UNKNOWN CREDIT V4-K03', 70_000, 552_700, 'unreviewed', 'Belum dikategorikan')]


def run_import(browser, args, output, mobile):
    """MW-405a: Impor mutasi in the new look is the bank, the wallet and the file, all on one screen. MW-405b: what was
    read is a row per line, and a row that needs a decision is open. What it writes is what the old page writes."""
    label = 'mobile' if mobile else 'desktop'
    dinner = {'id': 'dinner', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'ziraat', 'amount': 18_550, 'category': 'Makan & minum', 'note': 'Synthetic dinner'}
    fixture = ledger([dinner], [('bank-a', 'Bank A'), ('ziraat', 'Synthetic Ziraat')])
    fixture['state']['wallets'][1].update(currency='TRY', openingBalance=500_000)
    context, page, raw = open_context(browser, mobile, fixture)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    entries = lambda: stored_document(page)['state']['entries']
    kinds = page.get_by_role('group', name='Format impor')
    statement = output / f'{label}-synthetic-statement.xlsx'

    try:
        write_statement(statement, STATEMENT, date='20.10.2026')
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/impor'; }")
        page.reload(wait_until='networkidle')
        expect(title(page)).to_have_text('Impor mutasi')
        assert kinds.locator('button').all_inner_texts() == ['Ziraat', 'Bank Jago', 'CSV / Excel']
        expect(page.locator('.page-actions button')).to_have_count(0)
        for name in ('Bank Jago', 'CSV / Excel', 'Ziraat'):
            kinds.get_by_role('button', name=name, exact=True).click()
            expect(kinds.get_by_role('button', name=name, exact=True)).to_have_attribute('aria-pressed', 'true')
            longest = page.locator('.import-new').evaluate("root => Math.max(0, ...[...root.querySelectorAll('p')].filter(item => item.checkVisibility()).map(item => item.innerText.length))")
            assert longest <= 160, (name, longest)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow on the import page'
        pick = page.get_by_role('button', name='Pilih file .xlsx')
        assert pick.evaluate("(item, bar) => item.getBoundingClientRect().bottom < innerHeight - bar", 80 if mobile else 0), 'The file button is below the fold'
        assert pick.bounding_box()['height'] >= 47.9
        page.screenshot(path=str(output / f'{label}-import.png'), full_page=False)
        page.get_by_label('Dompet impor', exact=True).select_option('ziraat')
        page.get_by_label('File mutasi Ziraat', exact=True).set_input_files(statement)
        expect(page.get_by_role('heading', name='Periksa sebelum disimpan', exact=True)).to_be_visible()
        rows = page.locator('.import-row')
        assert rows.evaluate_all('items => items.map(item => [item.dataset.state, item.querySelector("details").open])') == [['pending', True], ['ready', False], ['pending', False]]
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow in what was read'
        expect(page.get_by_role('button', name='Pilih file .xlsx')).to_be_hidden()
        longest = page.locator('.import-preview').evaluate("root => Math.max(0, ...[...root.querySelectorAll('p')].filter(item => item.checkVisibility()).map(item => item.innerText.length))")
        assert longest <= 160, longest
        page.screenshot(path=str(output / f'{label}-import-read.png'), full_page=True)
        # Already written down by hand: skip it. The other one gets its kind and its category in its own row.
        rows.nth(0).get_by_role('button', name='Lewati', exact=True).click()
        expect(rows.nth(0).locator(':scope > details')).not_to_have_attribute('open', '')
        page.get_by_role('group', name='Tampilkan mutasi').get_by_role('button', name=re.compile('^Perlu dirapikan')).click()
        expect(rows).to_have_count(1)
        rows.first.locator('summary').first.click()
        rows.first.get_by_role('combobox', name=re.compile('^Jenis transaksi')).select_option('income')
        page.get_by_role('group', name='Tampilkan mutasi').get_by_role('button', name=re.compile('^Semua')).click()
        rows.nth(2).get_by_role('combobox', name=re.compile('^Kategori mutasi')).select_option('Hadiah & donasi')
        assert [entry['id'] for entry in entries()] == ['dinner'], 'Reading a file recorded something'
        save = page.locator('.import-save-buttons .button.primary')
        expect(save).to_have_text(re.compile('Simpan 2 transaksi'))
        expect(page.get_by_test_id('import-selected')).to_have_text('2 transaksi')
        save.click()
        expect(page.get_by_test_id('import-result')).to_be_visible()
        assert [(entry['type'], abs(entry['amount']), entry['category']) for entry in sorted(entries(), key=lambda entry: abs(entry['amount']))] == \
            [('income', 1_250, 'Cashback'), ('expense', 18_550, 'Makan & minum'), ('income', 70_000, 'Hadiah & donasi')], entries()
        assert not errors, errors
        return {'name': f'{label}-import', 'status': 'passed', 'checks': ['MW-405a import page', 'MW-405b what was read']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-import-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_review(browser, args, output, mobile):
    """MW-405c: Perlu dirapikan in the new look is how many are left and a row for each with what it still needs."""
    label = 'mobile' if mobile else 'desktop'
    row = lambda number, kind, amount, category, note: {'id': f'review-{number}', 'date': f'2026-10-{number:02d}', 'type': kind, 'walletId': 'bank-a', 'amount': amount, 'category': category, 'note': note}
    rows = [row(1, 'expense', 20_000, 'Makan & minum', 'Synthetic lunch'), row(2, 'expense', 30_000, 'Belum dikategorikan', 'Synthetic parking'),
            {**row(3, 'unreviewed', 70_000, 'Belum dikategorikan', 'Synthetic credit'), 'sourceKey': 'synthetic-key'}]
    context, page, raw = open_context(browser, mobile, ledger(rows, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    entries = lambda: {entry['id']: entry for entry in stored_document(page)['state']['entries']}
    total, queue, dialog = page.get_by_test_id('review-total'), page.get_by_test_id('review-list'), page.get_by_role('dialog')

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/transaksi'; }")
        page.reload(wait_until='networkidle')
        page.get_by_test_id('history-review').click()
        expect(title(page)).to_have_text('Perlu dirapikan')
        expect(total).to_have_text('2 catatan')
        assert queue.locator('.today-row').evaluate_all('items => items.map(item => item.dataset.entryId)') == ['review-3', 'review-2']
        assert queue.locator('.review-needs').evaluate_all('items => items.map(item => [item.querySelectorAll("button").length, item.querySelectorAll("select").length])') == [[1, 1], [0, 1]]
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow in the review queue'
        low = queue.locator('.review-needs').evaluate_all('items => items.flatMap(item => [...item.children]).filter(item => item.getBoundingClientRect().height < 43.9).length')
        assert low == 0, f'{low} controls are too low to press'
        page.screenshot(path=str(output / f'{label}-review.png'), full_page=False)
        # The search stays inside the queue, and taking it off brings the rest back.
        queue.get_by_label('Cari transaksi').fill('parking')
        expect(queue.locator('.today-row')).to_have_count(1)
        queue.get_by_role('button', name='Reset filter').click()
        expect(queue.locator('.today-row')).to_have_count(2)
        # A category from the row itself; the record leaves the queue.
        queue.get_by_label('Kategori untuk Synthetic parking').select_option('Transportasi')
        expect(total).to_have_text('1 catatan')
        assert entries()['review-2'] == {**rows[1], 'category': 'Transportasi'}, entries()['review-2']
        # The kind is decided in the form.
        queue.get_by_role('button', name='Cek jenis Synthetic credit').click()
        expect(dialog.get_by_role('heading', name='Cek transaksi ini')).to_be_visible()
        dialog.get_by_role('group', name='Jenis transaksi').get_by_role('button', name='Masuk', exact=True).click()
        dialog.get_by_role('combobox', name='Kategori', exact=True).select_option('Hadiah & donasi')
        dialog.get_by_role('button', name='Simpan hasil cek').click()
        expect(page.get_by_test_id('review-empty')).to_be_visible()
        after = entries()['review-3']
        assert (after['type'], after['amount'], after['category']) == ('income', 70_000, 'Hadiah & donasi'), after
        page.get_by_test_id('plan-back').click()
        expect(title(page)).to_have_text('Transaksi')
        assert not errors, errors
        return {'name': f'{label}-review', 'status': 'passed', 'checks': ['MW-405c review queue']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-review-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_account(browser, args, output, mobile):
    """MW-406: the account in the new look. A backup leads, the rest are rows, and what is set once is folded."""
    label = 'mobile' if mobile else 'desktop'
    rows = [{'id': 'pasar', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'bank-a', 'amount': 20_000, 'category': 'Belanja', 'note': 'Synthetic market'}]
    context, page, raw = open_context(browser, mobile, ledger(rows, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    sheet, dialog = page.get_by_test_id('account-sheet'), page.get_by_role('dialog')
    menu = page.get_by_role('button', name='Menu akun', exact=True)

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/transaksi'; }")
        page.reload(wait_until='networkidle')
        # The reminder is short, and its two buttons stand next to each other.
        reminder = page.get_by_test_id('backup-reminder')
        tops = reminder.get_by_role('button').evaluate_all('items => items.map(item => Math.round(item.getBoundingClientRect().top))')
        assert len(tops) == 2 and tops[0] == tops[1], tops
        assert reminder.bounding_box()['height'] < 160, reminder.bounding_box()
        menu.click()
        expect(sheet).to_be_visible()
        expect(dialog.get_by_role('button', name='Tutup', exact=True)).to_be_visible()
        # No field has the focus, so no keyboard covers the sheet on a phone.
        assert page.evaluate("() => document.activeElement.textContent.trim()") == 'Cadangkan semuanya'
        page.evaluate("() => Promise.all(document.getAnimations().map(item => item.finished.catch(() => {})))")
        page.screenshot(path=str(output / f'{label}-account.png'), full_page=False)
        for hidden in ('Uji file cadangan', 'Cadangkan transaksi saja'):
            expect(sheet.get_by_text(hidden, exact=True)).to_be_hidden()
        expect(page.get_by_test_id('readability')).to_be_hidden()
        with page.expect_download() as saved:
            sheet.get_by_role('button', name='Cadangkan semuanya', exact=True).click()
        assert saved.value.suggested_filename.endswith('.json'), saved.value.suggested_filename
        expect(sheet).to_have_count(0)
        expect(reminder).to_have_count(0)
        menu.click()
        expect(page.get_by_test_id('last-backup-menu')).not_to_have_text(re.compile('belum ada'))
        page.get_by_label('Nama panggilan', exact=True).fill('Contoh')
        for fold in ('Cadangan lain', 'Tampilan dan bahasa'):
            sheet.get_by_text(fold, exact=True).click()
        expect(sheet.get_by_role('button', name=re.compile('^Uji file cadangan'))).to_be_visible()
        page.get_by_label('Ukuran huruf', exact=True).select_option(index=1)
        assert page.evaluate("() => { const body = document.querySelector('.account-sheet'); return body.scrollWidth <= body.clientWidth + 1; }"), 'The sheet scrolls sideways'
        page.get_by_label('Ukuran huruf', exact=True).select_option(index=0)
        sheet.get_by_role('button', name='Privasi', exact=True).click()
        notice = page.locator('.privacy-notice')
        expect(page.get_by_test_id('storage-persistence')).to_be_visible()
        expect(page.get_by_test_id('home-screen-help')).to_be_hidden()
        notice.get_by_text('Tambah ke Layar Utama', exact=True).click()
        expect(page.get_by_test_id('home-screen-help')).to_be_visible()
        page.keyboard.press('Escape')
        expect(menu).to_have_text('C')
        menu.click()
        sheet.get_by_role('button', name='Panduan', exact=True).click()
        expect(title(page)).to_have_text('Panduan')
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw, 'The records changed'
        assert not errors, errors
        return {'name': f'{label}-account', 'status': 'passed', 'checks': ['MW-406 account']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-account-failure.png'), full_page=False)
        raise
    finally:
        context.close()


FORMS = [('tabungan', 'Tambah target'), ('utang', 'Tambah utang'), ('patungan', 'Tambah patungan'), ('acara', 'Tambah acara'), ('dana-darurat', 'Atur dana darurat'), ('kartu-kredit', 'Tambah kartu kredit'),
         ('semester', 'Tambah biaya semester'), ('target-hemat', 'Tambah target hemat'), ('pantau-tempat', 'Tambah pantauan'), ('gajian', 'Atur tanggal gajian'), ('anggaran-mingguan', 'Atur batas mingguan'),
         ('tantangan-52', 'Mulai tantangan'), ('harga-per-pakai', 'Tambah barang'), ('jam-kerja', 'Isi upah per jam'), ('portofolio', 'Tambah aset portofolio'), ('bunga', 'Tambah bunga dompet'),
         ('saldo-minimum', 'Tambah saldo minimum'), ('kekayaan', 'Tambah aset lain')]


def run_forms(browser, args, output, mobile):
    """MW-401: the form of a feature is short to read and ends in one wide button; cancelling leaves nothing behind."""
    label = 'mobile' if mobile else 'desktop'
    spent = [{'id': f'f-{month}', 'date': f'2026-{month:02d}-12', 'type': 'expense', 'walletId': 'bank-a', 'amount': 20_000, 'category': 'Makan & minum', 'note': 'Synthetic cafe'} for month in range(6, 11)]
    context, page, raw = open_context(browser, mobile, ledger(spent, WALLETS[:3]))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    detail = page.get_by_test_id('plan-detail')
    form = detail.locator('form').first
    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => { localStorage.setItem('uangku:new-look:v1', 'on'); location.hash = '#/rencana'; }")
        page.reload(wait_until='networkidle')
        before = page.evaluate('() => JSON.stringify(Object.entries(localStorage).sort())')
        for plan, button in FORMS:
            page.evaluate('plan => { location.hash = `#/rencana/${plan}`; }', plan)
            expect(detail).to_have_attribute('data-plan', plan)
            detail.get_by_role('button', name=button, exact=True).click()
            expect(form).to_be_visible()
            save = form.locator('button[type="submit"]')
            size = save.evaluate('item => [item.offsetHeight, item.offsetWidth, item.closest("form").clientWidth]')
            assert size[0] >= 56 and size[1] >= size[2] - 1, (plan, size)
            long = form.evaluate("""root => [...root.querySelectorAll('p')].filter(item => item.offsetParent && !item.closest('.how-counted')).map(item => item.innerText.trim()).filter(text => text.length > 90)""")
            assert not long and form.locator('.how-counted[open]').count() == 0, (plan, long)
            tiny = form.evaluate(SMALL_TEXT_JS)
            assert not tiny, (plan, tiny[:3])
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Horizontal page overflow in the form of {plan}'
            if plan == 'utang':
                form.locator('.how-counted summary').click()
                expect(form.locator('.how-counted p')).to_be_visible()
                page.screenshot(path=str(output / f'{label}-form.png'), full_page=True)
            form.get_by_role('button', name='Batal', exact=True).click()
            expect(detail.locator('form')).to_have_count(0)
        assert page.evaluate('() => JSON.stringify(Object.entries(localStorage).sort())') == before, 'A cancelled form stored something'
        assert not errors, errors
        return {'name': f'{label}-forms', 'status': 'passed', 'checks': [f'MW-401 {len(FORMS)} forms']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-forms-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def run_money(browser, args, output, mobile):
    """MW-377: Dompet in the new look has every currency at once: one total with its line, then a row per wallet whose
    sheet leads to its history, a new record, the balance check and its settings. Net worth and the rest are rows below."""
    label = 'mobile' if mobile else 'desktop'
    wallets = [*WALLETS[:3], ('lira', 'Synthetic lira')]
    spent = lambda number, date, wallet, amount: {'id': f'money-{number}', 'date': date, 'type': 'expense', 'walletId': wallet, 'amount': amount,
                                                  'category': 'Makan & minum', 'note': 'Synthetic row'}
    fixture = ledger([spent(1, '2026-08-10', 'bank-a', 100_000), spent(2, '2026-10-03', 'bank-b', 50_000), spent(3, '2026-10-20', 'lira', 25_000)], wallets)
    fixture['state']['wallets'][3]['currency'] = 'TRY'
    context, page, raw = open_context(browser, mobile, fixture)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    money, sheet = page.get_by_test_id('money-page'), page.get_by_test_id('money-sheet')
    nav = page.locator('.mobile-nav' if mobile else '.sidebar nav')
    row = lambda wallet: page.locator(f'[data-testid="money-row"][data-wallet-id="{wallet}"]')
    total = lambda currency: page.locator(f'[data-testid="money-block"][data-currency="{currency}"] [data-testid="money-total"]')

    def reopen():
        # The hash alone: see `open_address` in run_plan.
        page.evaluate("() => { location.hash = '#/dompet'; }")
        page.reload(wait_until='networkidle')
        expect(money).to_be_visible()

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        reopen()
        expect(title(page)).to_have_text('Dompet')
        # Each currency has its own total, never one sum over both.
        assert page.get_by_test_id('money-block').evaluate_all('items => items.map(item => item.dataset.currency)') == ['IDR', 'TRY']
        expect(total('IDR')).to_have_attribute('data-amount', '2850000')
        expect(total('TRY')).to_have_attribute('data-amount', '975000')
        expect(page.get_by_test_id('money-row')).to_have_count(4)
        expect(row('bank-b')).to_contain_text('9.500')
        # Five month ends and today. IDR went down in August and in October, so the line has three levels.
        points = page.locator('[data-currency="IDR"] [data-testid="money-line"] polyline').evaluate('line => line.getAttribute("points").split(" ").map(point => Number(point.split(",")[1]))')
        assert len(points) == 6 and len(set(points)) == 3 and points == sorted(points), points
        expect(page.locator('.currency-toolbar, .month-stepper')).to_have_count(0)
        expect(page.get_by_role('button', name='Tambah dompet')).to_have_count(1)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow on Dompet'
        page.screenshot(path=str(output / f'{label}-money.png'), full_page=False)
        # A row opens the sheet of that wallet, and each action on it reaches that wallet.
        row('lira').click()
        expect(sheet).to_contain_text('9.750')
        expect(sheet).to_contain_text('Catatan terakhir 20 Okt')
        page.screenshot(path=str(output / f'{label}-money-sheet.png'), full_page=False)
        sheet.get_by_role('button', name='Riwayat', exact=True).click()
        # MW-378: the wallet shows as a filter in use.
        expect(page.get_by_test_id('history-chip')).to_have_text('Synthetic lira')
        nav.get_by_role('button', name='Dompet', exact=True).click()
        for action, heading in [('Catat di dompet ini', 'Catat transaksi'), ('Cek saldo', None), ('Atur dompet', None)]:
            row('bank-b').click()
            sheet.get_by_role('button', name=action, exact=True).click()
            expect(sheet).to_have_count(0)
            dialog = page.get_by_role('dialog')
            expect(dialog).to_have_count(1)
            if action == 'Atur dompet':
                expect(dialog.locator('input').first).to_have_value('Bank B')
            else:
                assert 'bank-b' in dialog.locator('select').evaluate_all('items => items.map(item => item.value)'), action
            page.keyboard.press('Escape')
            expect(dialog).to_have_count(0)
        # The rows below open their page; the menu stays on Dompet and the link above leads back to the same place.
        listed = page.get_by_test_id('plan-list')
        names = lambda items: items.evaluate_all('items => items.map(item => [item.dataset.plan, item.querySelector("strong").innerText.trim()])')
        plans = names(listed.get_by_test_id('plan-row'))
        assert [plan for plan, _ in plans] == ['semua-mata-uang', 'kekayaan', 'grafik-saldo'], plans
        # MW-390: what is not in use yet has the same kind of page here, with the way back to Dompet.
        page.get_by_test_id('plan-more').click()
        expect(title(page)).to_have_text('Fitur lain')
        assert page.evaluate('location.hash') == '#/rencana/lain-dompet'
        rest = names(page.get_by_test_id('plan-other'))
        assert [plan for plan, _ in rest] == ['portofolio', 'bunga', 'saldo-minimum', 'kunci-bulan'], rest
        # MW-392: three of them have nothing in them yet, so they start with one button; a month can be locked right away.
        for plan, name in rest:
            page.locator(f'[data-testid="plan-other"][data-plan="{plan}"]').click()
            expect(title(page)).to_have_text(name)
            expect(page.locator('[data-testid="part-start"] ~ .button')).to_have_count(0 if plan == 'kunci-bulan' else 1)
            page.get_by_test_id('plan-back').click()
            expect(title(page)).to_have_text('Fitur lain')
        expect(page.get_by_test_id('plan-back')).to_have_text('Dompet')
        page.get_by_test_id('plan-back').click()
        expect(money).to_be_visible()
        page.evaluate("() => addEventListener('pointerdown', event => { if (event.target.closest('[data-plan]')) window.__pressedAt = scrollY; }, true)")
        for plan, name in plans:
            listed.locator(f'[data-plan="{plan}"]').click()
            expect(title(page)).to_have_text(name)
            assert page.evaluate('() => [location.hash, scrollY]') == [f'#/rencana/{plan}', 0], plan
            assert len(page.get_by_test_id('plan-detail').inner_text().strip()) > 20, plan
            expect(nav.locator('[aria-current="page"]')).to_have_text('Dompet')
            back = page.get_by_test_id('plan-back')
            expect(back).to_have_text('Dompet')
            back.click()
            expect(money).to_be_visible()
            settle(page)
            assert page.evaluate('() => Math.abs(scrollY - window.__pressedAt)') <= 2, plan
        nav.get_by_role('button', name='Rencana', exact=True).click()
        expect(page.locator('[data-plan="kekayaan"], [data-plan="grafik-saldo"]')).to_have_count(0)
        nav.get_by_role('button', name='Dompet', exact=True).click()
        # An archived wallet leaves the list and the total, and waits behind one link; the menu leads back.
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        row('bank-c').click()
        sheet.get_by_role('button', name='Atur dompet', exact=True).click()
        page.get_by_role('dialog').locator('.tx-more summary').click()
        page.get_by_role('dialog').get_by_role('button', name=re.compile('^Arsipkan')).click()
        confirm = page.get_by_role('dialog').last
        confirm.get_by_role('button', name=re.compile('^Arsipkan')).last.click()
        expect(row('bank-c')).to_have_count(0)
        expect(total('IDR')).to_have_attribute('data-amount', '1850000')
        archive = page.get_by_test_id('money-archive')
        expect(archive).to_have_text('Dompet arsip (1)')
        # `lira` was the last wallet looked at: the archive opens on the currency that has something in it.
        for leave in [page.get_by_test_id('plan-back'), nav.get_by_role('button', name='Dompet', exact=True)]:
            archive.click()
            expect(page.locator('.wallet-card[data-wallet-id="bank-c"]')).to_be_visible()
            leave.click()
            expect(money).to_be_visible()
        # The estimate over all currencies has its own row, in the currency of the owner's rates.
        page.evaluate("""() => localStorage.setItem('uangku:reference-rates:v1', '{"base":"TRY","rates":{"IDR":"0.0025"}}')""")
        reopen()
        every = page.locator('[data-plan="semua-mata-uang"]')
        expect(every.get_by_test_id('plan-figure')).to_have_attribute('data-amount', re.compile(r'^\d+$'))
        shown = every.get_by_test_id('plan-figure').inner_text()
        assert shown.startswith('≈ ₺'), shown
        every.click()
        expect(page.get_by_test_id('reference-estimate')).to_contain_text(shown.split('₺')[1])
        page.get_by_test_id('plan-back').click()
        # Privacy mode: no amount and no line, which would show how it moved.
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        reopen()
        assert not re.search(r'\d[.,]\d', money.inner_text()), money.inner_text()
        expect(page.get_by_test_id('money-line')).to_have_count(0)
        assert not errors, errors
        return {'name': f'{label}-money', 'status': 'passed', 'checks': ['MW-377 totals and lines per currency', 'wallet sheet', f'{len(plans)} rows below', 'archive', 'privacy']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-money-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_history(browser, args, output, mobile):
    """MW-378: Transaksi in the new look: a search box, three kinds and the records under their day. Other filters and the
    tools are on two sheets, a filter in use is a chip, and the review queue and picking several keep the table."""
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    listing, chips, days = page.get_by_test_id('history-list'), page.get_by_test_id('history-chip'), page.get_by_test_id('history-day')
    rows, scope = listing.locator('[data-entry-id]'), page.get_by_test_id('history-scope')
    search = page.get_by_label('Cari transaksi', exact=True)
    kind = lambda name: page.get_by_role('group', name='Filter jenis transaksi').get_by_role('button', name=name, exact=True)
    tool = lambda name: (listing.get_by_role('button', name='Lainnya', exact=True).click(), page.get_by_test_id('history-more').get_by_role('button', name=name, exact=True).click())

    def reopen():
        # The hash alone: see `open_address` in run_plan.
        page.evaluate("() => { location.hash = '#/transaksi'; }")
        page.reload(wait_until='networkidle')
        expect(listing).to_be_visible()

    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        reopen()
        # October has seven records of 20 October and 110 of the 10th: a page ends inside a day, whose sum is still the whole day's.
        expect(scope).to_contain_text('117 transaksi')
        assert days.evaluate_all('items => items.map(item => item.dataset.day)') == ['2026-10-20', '2026-10-10']
        assert page.get_by_test_id('history-day-spent').evaluate_all('items => items.map(item => item.dataset.amount)') == ['1070000', '110000']
        expect(page.get_by_test_id('history-outflow')).to_have_attribute('data-amount', '1180000')
        expect(page.get_by_test_id('history-inflow')).to_have_count(0)
        expect(rows).to_have_count(50)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow on Transaksi'
        page.screenshot(path=str(output / f'{label}-history.png'), full_page=False)
        page.get_by_role('button', name='Halaman berikutnya', exact=True).click()
        expect(days).to_have_count(1)
        expect(page.get_by_test_id('history-day-spent')).to_have_attribute('data-amount', '110000')
        settle(page)
        assert abs(scope.evaluate('item => item.getBoundingClientRect().top') - 84) <= 3
        # A kind, then a filter from the sheet, which shows as a chip that takes it away.
        kind('Masuk').click()
        expect(rows).to_have_count(0)
        expect(page.get_by_test_id('history-empty-filtered')).to_be_visible()
        kind('Semua').click()
        expect(kind('Semua')).to_have_attribute('aria-pressed', 'true')
        # MW-379: next to the list on a wide screen, on a sheet on a phone.
        if mobile:
            listing.get_by_role('button', name='Saring', exact=True).click()
        sheet = page.get_by_test_id('history-filters')
        sheet.get_by_label('Filter kategori', exact=True).select_option('Transportasi')
        sheet.get_by_label('Urutan transaksi', exact=True).select_option('largest')
        page.screenshot(path=str(output / f'{label}-history-filters.png'), full_page=False)
        if mobile:
            sheet.get_by_role('button', name='Lihat 1 transaksi', exact=True).click()
            expect(sheet).to_have_count(0)
        expect(chips).to_have_text(['Transportasi', 'Nominal terbesar'])
        expect(rows).to_have_count(1)
        # Without days to stand under, a row says its own date.
        expect(rows.first).to_contain_text('20 Okt 2026')
        chips.first.click()
        expect(chips).to_have_text(['Nominal terbesar'])
        expect(rows).to_have_count(50)
        chips.first.click()
        expect(chips).to_have_count(0)
        # Search widens to every period and gives the month back when it is emptied.
        search.fill(PENDING_NOTE)
        expect(rows).to_have_count(1)
        expect(rows.first).to_contain_text('Perlu dicek')
        search.fill('')
        expect(scope).to_contain_text('117 transaksi')
        # A row opens its record.
        rows.first.click()
        expect(page.get_by_role('dialog')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_role('dialog')).to_have_count(0)
        # The review queue is the page it was, and leads back.
        page.get_by_test_id('history-review').click()
        expect(page.get_by_test_id('review-total')).to_have_attribute('data-amount', '1')
        page.get_by_test_id('plan-back').click()
        expect(listing).to_be_visible()
        # The tools: picking several, the CSV, the categories and their icons.
        tool('Pilih beberapa')
        page.locator('.transactions-table tbody .selection-checkbox').first.check()
        expect(page.get_by_role('button', name='Selesai', exact=True)).to_be_visible()
        page.screenshot(path=str(output / f'{label}-history-pick.png'), full_page=False)
        page.get_by_role('button', name='Selesai', exact=True).click()
        expect(listing).to_be_visible()
        with page.expect_download() as download:
            tool('Unduh CSV')
        assert download.value.suggested_filename.startswith('uangku-riwayat-IDR-oktober-2026'), download.value.suggested_filename
        tool('Kelola kategori')
        expect(page.get_by_role('dialog')).to_have_count(1)
        page.keyboard.press('Escape')
        expect(page.get_by_role('dialog')).to_have_count(0)
        tool('Ikon kategori')
        expect(title(page)).to_have_text('Ikon kategori')
        expect(page.locator('.mobile-nav' if mobile else '.sidebar nav').locator('[aria-current="page"]')).to_contain_text('Transaksi')
        page.get_by_test_id('plan-back').click()
        expect(listing).to_be_visible()
        listing.get_by_role('button', name='Lainnya', exact=True).click()
        expect(page.get_by_test_id('tidy-check')).to_be_visible()
        page.keyboard.press('Escape')
        # Privacy mode: no amount and no note.
        page.evaluate("() => localStorage.setItem('uangku:privacy:v1', 'on')")
        reopen()
        text = listing.inner_text()
        assert 'Synthetic' not in text and not re.search(r'\d[.,]\d{3}', text), text[:400]
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-history', 'status': 'passed', 'checks': ['MW-378 days and their sums', 'kinds, filters and chips', 'search', 'review queue', 'tools', 'privacy']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-history-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_wide(browser, args, output, mobile):
    """MW-379: the four screens at the widths of an iPad and a laptop: two columns from 1001px, one below it, the header of
    Hari ini on one line, and nothing outside its column."""
    context, page, _raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    columns = {'': '.today-page > div', 'dompet': '.money-page > div', 'transaksi': '.history-page > *', 'rencana': '[data-group="bulan"], [data-group="laporan"]'}
    try:
        page.clock.set_fixed_time('2026-10-25T09:00:00Z')
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        for width, height in [(820, 1180), (1024, 1366), (1180, 820), (1440, 900)]:
            page.set_viewport_size({'width': width, 'height': height})
            for address, parts in columns.items():
                # The hash alone: see `open_address` in run_plan.
                page.evaluate("address => { location.hash = address && `#/${address}`; }", address)
                page.reload(wait_until='networkidle')
                expect(page.locator(parts).first).to_be_visible()
                where = f'{width}px #/{address}'
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Horizontal page overflow at {where}'
                boxes = page.locator(parts).evaluate_all('items => items.map(item => { const box = item.getBoundingClientRect(); return [box.left, box.right, box.top]; })')
                if width > 1000:
                    assert len(boxes) == 2 and boxes[0][1] <= boxes[1][0] and abs(boxes[0][2] - boxes[1][2]) < 2, (where, boxes)
                else:
                    assert len({round(box[0]) for box in boxes}) == 1, (where, boxes)
                outside = page.locator(parts).evaluate_all("""items => items.flatMap(item => { const edge = item.getBoundingClientRect();
                    return [...item.querySelectorAll('*')].filter(child => { const box = child.getBoundingClientRect(); return box.width && !child.closest('svg') && (box.right > edge.right + 1.5 || box.left < edge.left - 6); })
                        .map(child => child.className || child.tagName); })""")
                assert not outside, (where, outside[:5])
                if not address:
                    assert title(page).evaluate('item => item.getBoundingClientRect().height') < 40, f'The date wraps at {where}'
                    tops = page.locator('.today-header :is(.currency-tab, .button)').evaluate_all('items => items.map(item => { const box = item.getBoundingClientRect(); return (box.top + box.bottom) / 2; })')
                    assert max(tops) - min(tops) < 3, (where, tops)
                page.screenshot(path=str(output / f'wide-{width}-{address or "hari-ini"}.png'), full_page=False)
        assert not errors, errors
        return {'name': 'wide-new-look', 'status': 'passed', 'checks': ['MW-379 two columns from 1001px', 'one column at 820px', 'nothing outside its column']}
    except Exception:
        page.screenshot(path=str(output / 'wide-failure.png'), full_page=False)
        raise
    finally:
        context.close()


def run_guide_topics(browser, args, output, mobile):
    """MW-381: Panduan in the new look is a list of closed topics; one opens in place, search opens what it finds, and the
    button of a topic leads to the page it is about."""
    label = 'mobile' if mobile else 'desktop'
    context, page, raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    guide = page.get_by_test_id('guide-page')
    topic = lambda name: guide.locator(f'[data-guide="{name}"]')

    def reopen():
        # The hash alone: see `open_address` in run_plan.
        page.evaluate("() => { location.hash = '#/panduan'; }")
        page.reload(wait_until='networkidle')
        expect(guide).to_be_visible()

    try:
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("() => localStorage.setItem('uangku:new-look:v1', 'on')")
        reopen()
        expect(title(page)).to_have_text('Panduan')
        topics = guide.locator('.guide-topic')
        total = topics.count()
        assert total > 60 and guide.locator('.guide-topic[open]').count() == 0, total
        assert guide.get_by_test_id('guide-group').evaluate_all('items => items.map(item => item.getAttribute("aria-label"))') == \
            ['Mulai dari sini', 'Transaksi', 'Dompet', 'Bulan ini', 'Jangka panjang', 'Laporan', 'Data dan tampilan']
        screens = page.evaluate('document.documentElement.scrollHeight / innerHeight')
        assert screens < 8, screens
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Horizontal page overflow on Panduan'
        page.screenshot(path=str(output / f'{label}-guide-topics.png'), full_page=False)
        # A topic opens in place and leads to its own page; Back returns to the guide.
        topic('utang').locator('summary').click()
        expect(topic('utang').locator('.guide-steps')).to_be_visible()
        topic('utang').get_by_role('button', name='Buka Utang dan cicilan', exact=True).click()
        expect(title(page)).to_have_text('Utang dan cicilan')
        assert page.evaluate('location.hash') == '#/rencana/utang'
        page.go_back()
        expect(guide).to_be_visible()
        # Search leaves what matches, already open when it is only one or two, and closes it again afterwards.
        search = guide.get_by_label('Cari di panduan', exact=True)
        search.fill('frasa sandi')
        expect(topics).to_have_count(1)
        expect(topic('cadangan').locator('.guide-steps')).to_be_visible()
        search.fill('tidak-ada-kata-ini')
        expect(topics).to_have_count(0)
        expect(guide.get_by_role('status')).to_have_text('Tidak ada topik yang cocok. Coba kata lain.')
        search.fill('')
        expect(topics).to_have_count(total)
        expect(guide.locator('.guide-topic[open]')).to_have_count(0)
        # A topic about the first page opens Hari ini, and a pick in the search of another page opens its topic here.
        topic('hari-ini').locator('summary').click()
        topic('hari-ini').get_by_role('button', name='Buka Hari ini', exact=True).click()
        expect(page.get_by_test_id('today-hero')).to_be_visible()
        page.get_by_test_id('guide-search-open').click()
        page.get_by_label('Kata yang dicari', exact=True).fill('patungan')
        page.locator('[data-testid="guide-search-result"][data-guide="patungan"]').click()
        expect(topic('patungan').locator('.guide-steps')).to_be_visible()
        expect(topic('patungan').locator('summary')).to_be_focused()
        assert page.evaluate('() => localStorage.getItem("uangku:v1")') == raw
        assert not errors, errors
        return {'name': f'{label}-guide-topics', 'status': 'passed', 'checks': [f'MW-381 {total} closed topics', 'topic to its page', 'search', 'pick from another page']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-guide-topics-failure.png'), full_page=False)
        raise
    finally:
        context.close()


# A name on one of these is ours and has to stay whole; a word that needs a second line was cut in the middle.
CUT_WORDS_JS = """() => [...document.querySelectorAll('.quick-categories button span, .plan-row strong, .plan-needs strong, .today-section h2, .mobile-nav button span')].flatMap(item => {
  const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT), cut = [];
  for (let node; (node = walker.nextNode());) for (const word of node.data.matchAll(/\\S+/g)) {
    const range = document.createRange(); range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
    if (new Set([...range.getClientRects()].map(box => Math.round(box.top))).size > 1) cut.push(word[0]);
  }
  return cut;
})"""


def run_readable(browser, args, output, mobile):
    """MW-380: the new look on a dark screen, with large text, on 320px and 375px, with more contrast and with the colours
    of the system: readable text, whole words, nothing outside the screen, and the marked days still told apart."""
    large = lambda size, contrast=False: {'uangku:readability:v1': json.dumps({'textSize': size, 'highContrast': contrast})}
    modes = [('dark', 390, {'uangku:theme:v1': 'dark'}, {}), ('375', 375, {}, {}), ('375-large', 375, large('large'), {}), ('320-larger', 320, large('larger'), {}),
             ('dark-larger-contrast', 390, {'uangku:theme:v1': 'dark', **large('larger', True)}, {}), ('system-colours', 390, {}, {'forced_colors': 'active'})]
    checks = []
    for mode, width, stored, media in modes:
        context, page, _raw = open_context(browser, mobile, main_fixture())
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        try:
            page.set_viewport_size({'width': width, 'height': 700})
            page.clock.set_fixed_time('2026-10-25T09:00:00Z')
            if media:
                page.emulate_media(**media)
            page.goto(args.url, wait_until='networkidle')
            page.evaluate("stores => { for (const [key, value] of Object.entries(stores)) localStorage.setItem(key, value); }",
                          {'uangku:new-look:v1': 'on', 'uangku:budgets:v1': '{"IDR":{"Makan & minum":400000,"Transportasi":900000}}', 'uangku:weekly-budget:v1': '{"IDR":100}', **stored})
            forced = page.evaluate("() => matchMedia('(forced-colors: active)').matches")

            def look(where):
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Horizontal page overflow at {where}'
                assert not (cut := page.evaluate(CUT_WORDS_JS)), (where, cut)
                # With the system's colours the browser answers for the contrast.
                for script in [] if forced else [TEXT_CONTRAST_JS, CONTROL_CONTRAST_JS]:
                    result = page.evaluate(script)
                    assert not result['failures'], (where, result['failures'][:3])
                page.screenshot(path=str(output / f'readable-{where.replace(" ", "-").replace("#/", "")}.png'), full_page=False)

            for address in ['', 'dompet', 'transaksi', 'rencana', 'rencana/lain']:
                # The hash alone: see `open_address` in run_plan.
                page.evaluate("address => { location.hash = address && `#/${address}`; }", address)
                page.reload(wait_until='networkidle')
                expect(title(page)).to_be_visible()
                if address == 'rencana':
                    expect(page.get_by_test_id('plan-list')).to_have_attribute('data-ready', 'true')
                look(f'{mode} {address.replace("/", "-") or "hari-ini"}')
                if address:
                    continue
                marked = page.locator('.today-day.is-within')
                expect(marked.first).to_be_visible()
                shade = marked.first.evaluate("item => getComputedStyle(item, '::before').backgroundColor")
                assert shade not in (page.evaluate("() => getComputedStyle(document.body).backgroundColor"), 'rgba(0, 0, 0, 0)'), (mode, shade)
                page.get_by_role('button', name='Catat cepat', exact=True).click()
                expect(page.locator('.quick-sheet')).to_be_visible()
                look(f'{mode} catat')
                page.keyboard.press('Escape')
            assert not errors, errors
            checks.append(mode if not media or forced else f'{mode} (not supported by this browser)')
        except Exception:
            page.screenshot(path=str(output / f'readable-{mode}-failure.png'), full_page=False)
            raise
        finally:
            context.close()
    return {'name': 'readable-new-look', 'status': 'passed', 'checks': [f'MW-380 {check}' for check in checks]}


def run_language(browser, args, output, mobile):
    """MW-326a (idea 49): with English chosen on this device, the shell shows its English text, follows React as
    the page changes, and goes back to Indonesian when the choice is cleared. The picker comes with the last part."""
    label = 'mobile' if mobile else 'desktop'
    context, page, _raw = open_context(browser, mobile, main_fixture())
    context.add_init_script("if(!sessionStorage.getItem('lang-test')){sessionStorage.setItem('lang-test','1');localStorage.setItem('uangku:language:v1','en');}")
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        page.goto(args.url, wait_until='networkidle')
        nav = page.locator('.mobile-nav' if mobile else '.sidebar')
        expect(nav.get_by_role('button', name=re.compile('^Overview'))).to_be_visible()
        assert page.evaluate('document.documentElement.lang') == 'en'
        nav.get_by_role('button', name=re.compile('^Transactions')).first.click()
        expect(title(page)).to_have_text('Small records, calmer mind.')
        nav.get_by_role('button', name=re.compile('^Wallets')).first.click()
        expect(title(page)).to_have_text('All your wallets.')
        expect(page.get_by_role('button', name='Account menu', exact=True)).to_be_visible()
        page.screenshot(path=str(output / f'{label}-language-en.png'), full_page=False)
        page.evaluate("() => { localStorage.removeItem('uangku:language:v1'); dispatchEvent(new StorageEvent('storage', { key: 'uangku:language:v1' })); }")
        expect(title(page)).to_have_text('Semua dompetmu.')
        expect(nav.get_by_role('button', name=re.compile('^Ringkasan'))).to_be_visible()
        assert page.evaluate('document.documentElement.lang') == 'id'
        assert not errors, errors
        return {'name': f'{label}-language', 'status': 'passed', 'checks': ['MW-326a English shell', 'follows page changes', 'back to Indonesian']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-language-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def run_language_picker(browser, args, output, mobile):
    """MW-326c (idea 49): Bahasa in the account menu reloads the page in the chosen language and can switch back."""
    label = 'mobile' if mobile else 'desktop'
    context, page, _raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        page.goto(args.url, wait_until='networkidle')
        page.get_by_role('button', name='Menu akun', exact=True).click()
        picker = page.get_by_label('Bahasa', exact=True)
        expect(picker).to_have_value('id')
        with page.expect_navigation():
            picker.select_option('tr')
        # Not `networkidle`: in Firefox Playwright sometimes misses it although every request has ended (MW-388).
        expect(page.locator('html')).to_have_attribute('lang', 'tr')
        nav = page.locator('.mobile-nav' if mobile else '.sidebar')
        expect(nav.get_by_role('button', name=re.compile('^Özet'))).to_be_visible()
        page.get_by_role('button', name='Hesap menüsü', exact=True).click()
        picker = page.get_by_label('Dil', exact=True)
        expect(picker.locator('option[value="id"]')).to_have_text('Bahasa Indonesia')
        page.screenshot(path=str(output / f'{label}-language-picker-tr.png'), full_page=False)
        with page.expect_navigation():
            picker.select_option('id')
        expect(page.locator('html')).to_have_attribute('lang', 'id')
        expect(nav.get_by_role('button', name=re.compile('^Ringkasan'))).to_be_visible()
        assert not errors, errors
        return {'name': f'{label}-language-picker', 'status': 'passed', 'checks': ['MW-326c picker reloads in Turkish', 'names stay untranslated', 'back to Indonesian']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-language-picker-failure.png'), full_page=True)
        raise
    finally:
        context.close()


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
            for mobile in [False, True]:
                # One column keeps the cards as the stylesheet lays them out, so the press case is for wide screens.
                for case in [run_main, run_start_guide, run_currency_search, run_guide, run_about, run_new_look, run_today_calendar, run_today_lists, run_week_story, run_today_alerts, run_plan, run_budget, run_bills, run_filled, run_forms, run_entry_form, run_entry_sheets, run_category_manager, run_dialogs, run_import, run_review, run_account, run_money, run_history, run_guide_topics, *([run_quick_sheet, run_readable] if mobile else [run_press_hold, run_press_target, run_wide]), run_language, run_language_picker]:
                    began = time.monotonic()
                    name = f"{'mobile' if mobile else 'desktop'}-{case.__name__.removeprefix('run_').replace('_', '-')}"
                    try:
                        result = case(browser, args, output, mobile)
                    except Exception as err:
                        result = {'name': name, 'status': 'failed', 'error': str(err), 'traceback': traceback.format_exc()}
                    result['seconds'] = round(time.monotonic() - began, 3)
                    results.append(result)
                    print(json.dumps(result, ensure_ascii=False), flush=True)
        finally:
            browser.close()
    report = {'scope': 'docs/archive/KERANGKA_HALAMAN.md 1.1.1, 1.6.2, 1.7.2, 1.7.3, 1.10.2, 2.3.3, 3.4.7, 3.6.3; MW-230 Panduan; MW-321 about page; MW-364 new look; MW-383 press hold; MW-326a screen language; MW-326c language picker; '
                       'desktop and phone emulation, synthetic data only',
              'synthetic_only': True, 'browser_version': version, 'dist_sha256': dist_sha,
              'results': results, 'passed': all(r['status'] == 'passed' for r in results)}
    (output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
