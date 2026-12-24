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

KEY = 'uangku:v1'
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
        page.wait_for_load_state('networkidle')
        assert page.url.endswith('/tentang.html'), page.url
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
        page.wait_for_load_state('networkidle')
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
        page.wait_for_load_state('networkidle')
        assert page.evaluate('document.documentElement.lang') == 'tr'
        nav = page.locator('.mobile-nav' if mobile else '.sidebar')
        expect(nav.get_by_role('button', name=re.compile('^Özet'))).to_be_visible()
        page.get_by_role('button', name='Hesap menüsü', exact=True).click()
        picker = page.get_by_label('Dil', exact=True)
        expect(picker.locator('option[value="id"]')).to_have_text('Bahasa Indonesia')
        page.screenshot(path=str(output / f'{label}-language-picker-tr.png'), full_page=False)
        with page.expect_navigation():
            picker.select_option('id')
        page.wait_for_load_state('networkidle')
        assert page.evaluate('document.documentElement.lang') == 'id'
        expect(nav.get_by_role('button', name=re.compile('^Ringkasan'))).to_be_visible()
        assert not errors, errors
        return {'name': f'{label}-language-picker', 'status': 'passed', 'checks': ['MW-326c picker reloads in Turkish', 'names stay untranslated', 'back to Indonesian']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-language-picker-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def assert_qr_layout(page, dialog, where):
    """MW-359a: nothing in a QR dialog is drawn over anything else, and the code is a square that takes its own room.

    On a real iPhone the code had no height in the layout, so the lines and buttons below it were drawn on top of it."""
    box = dialog.locator('[data-testid="qr-code-box"]')
    if box.count():
        rect = box.bounding_box()
        svg = dialog.locator('svg.qr-code').bounding_box()
        assert rect and svg and rect['height'] >= 200, f'{where}: QR box {rect}'
        assert abs(rect['height'] - rect['width']) <= 1 and abs(svg['height'] - rect['height']) <= 1, f'{where}: QR {rect} drawn as {svg}'
    clashes = dialog.locator('.qr-transfer').evaluate("""body => {
        const parts = [...body.children].filter(el => el.getClientRects().length && getComputedStyle(el).position !== 'absolute');
        const out = [];
        for (let i = 1; i < parts.length; i++) {
            const above = parts[i - 1].getBoundingClientRect(), below = parts[i].getBoundingClientRect();
            if (below.top < above.bottom - 0.5) out.push(`${parts[i - 1].className || parts[i - 1].tagName} ends at ${above.bottom}, ${parts[i].className || parts[i].tagName} starts at ${below.top}`);
        }
        return out;
    }""")
    assert not clashes, f'{where}: {clashes}'


def run_qr_transfer(browser, args, output, mobile):
    """MW-325a (idea 39): the account menu shows the full backup as QR codes and opens the camera receiver.

    The camera itself is not run here; qrTransfer.test.ts reads a drawn code back with jsQR."""
    label = 'mobile' if mobile else 'desktop'
    context, page, _raw = open_context(browser, mobile, main_fixture())
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    try:
        # Whatever browser runs this, "Kirim sebagai file" falls back to the download here.
        page.add_init_script('delete Navigator.prototype.share; delete Navigator.prototype.canShare;')
        page.goto(args.url, wait_until='networkidle')
        expect(title(page)).to_be_visible()
        page.get_by_role('button', name='Menu akun', exact=True).click()
        page.get_by_role('button', name='Kirim ke perangkat lain', exact=True).click()
        dialog = page.get_by_role('dialog', name='Kirim ke perangkat lain', exact=True)
        count = dialog.get_by_test_id('qr-send-count')
        expect(count).to_be_visible()
        total = int(count.get_attribute('data-count'))
        assert total >= 1, total
        code = dialog.locator('svg.qr-code')
        box = code.bounding_box()
        assert box and box['width'] >= 200, f'QR code is {box} on {label}'
        # Dark modules on a white field whatever the theme, so a camera can read it.
        fill = dialog.locator('.qr-code-field').evaluate('el => getComputedStyle(el).fill')
        assert fill in ('rgb(255, 255, 255)', '#fff', '#ffffff'), fill
        # MW-355a: the single file (photos included) is offered beside the codes, first when there are many codes.
        file_route = dialog.get_by_test_id('qr-send-file')
        expect(file_route).to_be_visible()
        expect(file_route.get_by_role('button', name='Kirim sebagai file', exact=True)).to_be_visible()
        expect(file_route).to_contain_text('AirDrop')
        page.screenshot(path=str(output / f'{label}-qr-send.png'), full_page=False)
        assert_qr_layout(page, dialog, f'{label} send')
        if mobile:
            # iPad upright and on its side, then back to the phone.
            for width, height in ((820, 1180), (1180, 820), (390, 844)):
                page.set_viewport_size({'width': width, 'height': height})
                settle(page)
                assert_qr_layout(page, dialog, f'send at {width}x{height}')
        if total > 1:
            dialog.get_by_role('button', name='Jeda', exact=True).click()
            before = int(count.get_attribute('data-index'))
            dialog.get_by_role('button', name='Kode berikutnya', exact=True).click()
            expect(count).to_have_attribute('data-index', str(before % total + 1))
        # MW-356a: one code a second by default; "Kamera jelek" makes bigger, sparser codes (more of them) and slows
        # the pace; a typed list of missing codes cycles only those.
        speed = dialog.get_by_role('combobox', name='Kecepatan')
        expect(speed).to_have_value('1000')
        # MW-360: from 0.2 to 2 seconds; at 0.2 the codes really change faster than one a second.
        speeds = speed.locator('option').evaluate_all('options => options.map(option => option.value)')
        assert speeds == ['200', '400', '600', '1000', '1500', '2000'], speeds
        if total > 1:
            speed.select_option('200')
            dialog.get_by_role('button', name='Lanjutkan', exact=True).click()
            elapsed = count.evaluate("""el => new Promise(done => {
              const began = performance.now(); let changes = 0;
              const watch = new MutationObserver(() => { if (++changes === 3) { watch.disconnect(); done(performance.now() - began); } });
              watch.observe(el, { attributes: true, attributeFilter: ['data-index'] });
            })""")
            assert elapsed < 2500, f'three codes took {elapsed} ms at 0.2 s a code'
            dialog.get_by_role('button', name='Jeda', exact=True).click()
            speed.select_option('1000')
        # MW-356b: the time one round takes is shown for every size before anything is scanned.
        estimates = dialog.get_by_test_id('qr-send-estimates')
        expect(estimates.locator('li')).to_have_count(3)
        for size in ('Padat: ', 'Biasa: ', 'Kamera jelek: '):
            expect(estimates).to_contain_text(size)
        dense_box = dialog.locator('svg.qr-code').get_attribute('viewBox')
        dialog.get_by_role('button', name='Kamera jelek', exact=True).click()
        expect(dialog.get_by_role('button', name='Kamera jelek', exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(speed).to_have_value('1500')
        # MW-359b: each estimate names the speed it counts with, and the chosen size uses the chosen speed, so its
        # time matches the round shown under the code.
        active = estimates.locator('li.active')
        expect(active).to_contain_text('Pelan (1,5 detik)')
        speed.select_option('1000')
        expect(active).to_contain_text('Sedang (1 detik)')
        round_time = active.locator('span').nth(1).inner_text()
        if int(count.get_attribute('data-count')) > 1:
            expect(count).to_contain_text(f'satu putaran sekitar {round_time}')
        for item in estimates.locator('li:not(.active)').all():
            expect(item).to_contain_text('Sedang (1 detik)')
        speed.select_option('1500')
        big_total = int(count.get_attribute('data-count'))
        assert big_total >= total, (big_total, total)
        big_box = dialog.locator('svg.qr-code').get_attribute('viewBox')
        assert int(big_box.split()[2]) < int(dense_box.split()[2]), (big_box, dense_box)
        if big_total > 2:
            dialog.get_by_role('textbox', name='Hanya kode yang belum terbaca').fill('1, 3')
            dialog.get_by_role('button', name='Tampilkan nomor ini', exact=True).click()
            expect(count).to_have_attribute('data-shown', '2')
            dialog.get_by_role('button', name='Semua kode', exact=True).click()
            expect(count).to_have_attribute('data-shown', str(big_total))
        page.screenshot(path=str(output / f'{label}-qr-send-besar.png'), full_page=False)
        assert_qr_layout(page, dialog, f'{label} send, Kamera jelek')
        dialog.get_by_role('button', name='Selesai', exact=True).click()
        expect(dialog).to_have_count(0)
        # "Kirim sebagai file" closes the codes and hands over the same full backup (here a download, since the test
        # browser has no share sheet for files).
        page.get_by_role('button', name='Menu akun', exact=True).click()
        page.get_by_role('button', name='Kirim ke perangkat lain', exact=True).click()
        with page.expect_download() as download:
            dialog.get_by_test_id('qr-send-file').get_by_role('button', name='Kirim sebagai file', exact=True).click()
        assert download.value.suggested_filename.endswith('.json'), download.value.suggested_filename
        expect(dialog).to_have_count(0)
        page.get_by_role('button', name='Menu akun', exact=True).click()
        page.get_by_role('button', name='Terima dari perangkat lain', exact=True).click()
        receive = page.get_by_role('dialog', name='Terima dari perangkat lain', exact=True)
        expect(receive.get_by_role('button', name='Buka kamera', exact=True)).to_be_visible()
        expect(receive.get_by_test_id('qr-receive')).to_have_attribute('data-state', 'idle')
        expect(receive.get_by_role('button', name='Pakai file cadangan', exact=True)).to_be_visible()
        assert_qr_layout(page, receive, f'{label} receive')
        receive.get_by_role('button', name='Batal', exact=True).click()
        expect(receive).to_have_count(0)
        assert not errors, errors
        return {'name': f'{label}-qr-transfer', 'status': 'passed', 'checks': ['MW-325a send dialog', f'{total} codes', 'MW-355a file route', 'MW-356a code size, speed and missing list', 'receive dialog opens']}
    except Exception:
        page.screenshot(path=str(output / f'{label}-qr-transfer-failure.png'), full_page=True)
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
                for case in [run_main, run_start_guide, run_currency_search, run_guide, run_about, run_qr_transfer, run_language, run_language_picker]:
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
    report = {'scope': 'docs/archive/KERANGKA_HALAMAN.md 1.1.1, 1.6.2, 1.7.2, 1.7.3, 1.10.2, 2.3.3, 3.4.7, 3.6.3; MW-230 Panduan; MW-321 about page; MW-325a QR transfer dialogs; MW-326a screen language; MW-326c language picker; '
                       'desktop and phone emulation, synthetic data only',
              'synthetic_only': True, 'browser_version': version, 'dist_sha256': dist_sha,
              'results': results, 'passed': all(r['status'] == 'passed' for r in results)}
    (output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
