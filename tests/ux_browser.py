"""Local F browser coverage: actual UI, immutable read/filter flows, synthetic data."""
from __future__ import annotations

import argparse
from contextlib import ExitStack, contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
from threading import Thread
import time
import traceback
from urllib.parse import urlsplit

from browser_support import (FIXED_TIME, assert_production_url, backup_action, browser_name,
                             install_playwright_path, launch_browser, new_page, stored_document)
install_playwright_path()
from playwright.sync_api import sync_playwright, expect
from offline_browser import offline_cases

KEY = 'uangku:v1'


def fixture():
    entries = [{'id': f'row-{i}', 'date': '2026-10-30', 'type': 'expense', 'walletId': 'bank',
                'amount': 100 + i, 'category': 'Belanja', 'note': f'Synthetic current row {i:03d}'}
               for i in range(65)]
    entries += [
        {'id': 'old', 'date': '2025-01-05', 'type': 'income', 'walletId': 'bank', 'amount': 12_345,
         'category': 'Pemasukan', 'note': 'Synthetic older history'},
        {'id': 'large', 'date': '2026-10-31', 'type': 'expense', 'walletId': 'bank', 'amount': 9_007_199_254_000_001,
         'category': 'Belanja', 'note': 'Synthetic exact large amount'},
        {'id': 'transfer', 'date': '2026-10-31', 'type': 'transfer', 'walletId': 'bank', 'amount': 1000,
         'toWalletId': 'cash', 'toAmount': 1000, 'fee': 200, 'rate': 1, 'category': '', 'note': 'Synthetic transfer detail'},
    ]
    return {'app': 'uangku', 'version': 1, 'demo': False, 'state': {'version': 1,
        'wallets': [{'id': 'bank', 'name': 'Synthetic bank', 'currency': 'IDR', 'kind': 'bank', 'openingBalance': 100_000},
                    {'id': 'cash', 'name': 'Synthetic second bank', 'currency': 'IDR', 'kind': 'bank', 'openingBalance': 0},
                    {'id': 'try-bank', 'name': 'Synthetic TRY', 'currency': 'TRY', 'kind': 'bank', 'openingBalance': 0}],
        'entries': entries}}


CONTRAST_JS = r'''() => {
 const parse = text => {const numbers=text.match(/[\d.]+/g)?.map(Number) ?? []; return [...numbers.slice(0,3),numbers[3]??1];};
 const over = (fg,bg) => [0,1,2].map(i=>fg[i]*fg[3]+bg[i]*(1-fg[3]));
 const luminance = rgb => rgb.map(v=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;})
   .reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const results=[], excluded={gradient:0,disabled:0,invisible:0};
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()) { const node=walker.currentNode,el=node.parentElement;
   const text=node.textContent.trim(); if(!text||!el||el.closest('script,style,svg,.screen-reader-only,.brand-mark,.currency-flag'))continue;
   const cs=getComputedStyle(el),r=el.getBoundingClientRect();
   if(!r.width||!r.height||r.bottom<0||r.top>innerHeight||cs.visibility==='hidden'||cs.display==='none'){excluded.invisible++;continue;}
   if(el.closest(':disabled,[aria-disabled=true]')){excluded.disabled++;continue;}
   const ancestors=[];for(let a=el;a;a=a.parentElement)ancestors.unshift(a);
   if(ancestors.some(a=>getComputedStyle(a).backgroundImage!=='none')){excluded.gradient++;continue;}
   let bg=[255,255,255];for(const a of ancestors)bg=over(parse(getComputedStyle(a).backgroundColor),bg);
   const fg=over(parse(cs.color),bg),l1=luminance(fg),l2=luminance(bg),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
   const large=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6667&&Number(cs.fontWeight)>=700);
   results.push({text:text.slice(0,90),tag:el.tagName,class:el.className,foreground:cs.color,background:bg,ratio,required:large?3:4.5});
 }
 return {samples:results.length,excluded,minimum:Math.min(...results.map(x=>x.ratio)),failures:results.filter(x=>x.ratio+.01<x.required),results};
}'''


def check_phone_fields(scope):
    fields = scope.locator('input:not([type=checkbox],[type=radio]):visible, select:visible, textarea:visible')
    sizes = fields.evaluate_all("""fields => fields.map(field => [field.getAttribute('aria-label') || field.name
        || field.className, parseFloat(getComputedStyle(field).fontSize)])""")
    assert sizes and all(size >= 16 for _, size in sizes), sizes


def check_transaction_types(dialog):
    choices = dialog.get_by_role('group', name='Jenis transaksi', exact=True)
    expect(choices.get_by_role('button')).to_have_count(5)
    expect(choices.get_by_role('button', name='Transfer', pressed=True, exact=True)).to_be_visible()
    for mode in ('Pengeluaran', 'Pemasukan', 'Perpindahan dana', 'Cek saldo', 'Transfer'):
        choices.get_by_role('button', name=mode, exact=True).click()
        expect(choices.get_by_role('button', pressed=False)).to_have_count(4)
        expect(choices.get_by_role('button', name=mode, pressed=True, exact=True)).to_be_visible()
        wallet = 'Dari dompet' if mode == 'Transfer' else 'Dompet'
        amount = {'Cek saldo': 'Saldo yang benar sekarang', 'Transfer': 'Nominal yang keluar'}.get(mode, 'Nominal')
        expect(dialog.get_by_role('combobox', name=wallet, exact=True)).to_be_visible()
        expect(dialog.get_by_role('textbox', name=amount, exact=True)).to_be_visible()
        expect(dialog.get_by_label('Tanggal', exact=True)).to_be_visible()
        if mode == 'Perpindahan dana':
            # MW-92: the example names the user's own accounts; money to other people is an expense.
            hint = dialog.get_by_test_id('type-hint')
            expect(hint).to_contain_text('rekeningmu sendiri')
            expect(hint).not_to_contain_text('orang lain')
    expect(dialog.get_by_role('combobox', name='Ke dompet', exact=True)).to_be_visible()


def run_case(browser, args, output, mobile):
    label = 'mobile' if mobile else 'desktop'
    context = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000},
                                  is_mobile=mobile, has_touch=mobile, timezone_id='Europe/Istanbul')
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context.add_init_script('if(localStorage.getItem(' + json.dumps(KEY) + ')===null)localStorage.setItem('
                            + json.dumps(KEY) + ',' + json.dumps(raw) + ');')
    page = new_page(context)
    page.set_default_timeout(15_000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    comparisons = 0
    contrasts = []
    def unchanged():
        nonlocal comparisons
        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'Read/filter operation mutated financial storage'
        comparisons += 1
    def contrast(state):
        report = page.evaluate(CONTRAST_JS)
        report['state'] = state
        contrasts.append(report)
        assert not report['failures'], 'Contrast failures: ' + repr(report['failures'])
    try:
        page.goto(args.url, wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        contrast('overview')
        unchanged()
        nav = page.locator('.mobile-nav' if mobile else '.sidebar')
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        expect(page.locator('.transactions-table tbody tr')).to_have_count(50)
        period_controls = page.get_by_role('combobox', name=re.compile(r'^(Periode transaksi|Bulan laporan)$'))
        expect(period_controls).to_have_count(1)
        period = page.get_by_role('combobox', name='Periode transaksi', exact=True)
        expect(period).to_have_value('2026-10')
        page.get_by_role('button', name='Bulan sebelumnya', exact=True).click()
        expect(period).to_have_value('2026-09')
        page.get_by_role('button', name='Bulan berikutnya', exact=True).click()
        expect(period).to_have_value('2026-10')
        unchanged()
        if mobile:
            for width in (360, 390):
                page.set_viewport_size({'width': width, 'height': 844})
                check_phone_fields(page)
                toolbar = page.locator('.category-toolbar')
                manage = toolbar.get_by_role('button', name='Kelola kategori', exact=True).bounding_box()
                auto = toolbar.get_by_role('button', name='Isi kategori otomatis', exact=True)
                expect(auto).to_have_accessible_description(re.compile('semua periode'))
                fill = auto.bounding_box()
                assert manage['height'] >= 44 and fill['height'] >= 44
                assert manage['x'] + manage['width'] <= fill['x']
                assert abs(manage['y'] - fill['y']) <= abs(manage['height'] - fill['height']) + 1
                height = toolbar.bounding_box()['height']
                assert height <= max(manage['height'], fill['height']) + 16, (width, height, manage, fill)
                grid = page.locator('.filter-fields')
                assert grid.evaluate("grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length") == 2
                assert grid.evaluate('grid => grid.scrollWidth <= grid.clientWidth + 1')
            toolbar.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
            preview = page.get_by_role('dialog', name='Isi kategori otomatis')
            expect(preview.get_by_text(re.compile('dari semua periode'))).to_be_visible()
            page.keyboard.press('Escape')
            expect(preview).to_have_count(0)
            unchanged()
        if not mobile:
            search = page.get_by_label('Cari transaksi', exact=True)
            search.fill('Synthetic transfer detail')
            legacy = page.locator('tr[data-entry-id="transfer"]')
            note = legacy.get_by_text('Satu tanggal untuk kedua sisi; tanggal bank tiap sisi belum dipastikan', exact=True)
            for width in (900, 1100, 1440):
                page.set_viewport_size({'width': width, 'height': 1000})
                expect(note).to_be_visible()
                geometry = note.evaluate("""note => {
                    const date = document.createRange();
                    date.selectNodeContents(note.parentNode.firstChild);
                    const wrap = note.closest('.table-wrap');
                    return {dateBottom: date.getBoundingClientRect().bottom,
                            noteTop: note.getBoundingClientRect().top,
                            scrollWidth: wrap.scrollWidth, available: wrap.clientWidth};
                }""")
                assert geometry['noteTop'] >= geometry['dateBottom'], (width, geometry)
                assert geometry['scrollWidth'] <= geometry['available'] + 1, (width, geometry)
            search.fill('')
            unchanged()
        page.get_by_role('button', name='Halaman berikutnya', exact=True).click()
        expect(page.locator('.transactions-table tbody tr')).to_have_count(17)
        # Turning the page scrolls the list into view on the next animation frame. Let that settle first,
        # otherwise it can land after the scroll below and move the page away from the recorded offset.
        page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
        offset = page.evaluate('() => { window.scrollTo(0, 450); return window.scrollY; }')
        assert offset > 200
        nav.get_by_role('button', name='Dompet', exact=True).click()
        assert page.evaluate('window.scrollY') == 0
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        expect(page.locator('.transactions-table tbody tr')).to_have_count(17)
        assert abs(page.evaluate('window.scrollY') - offset) <= 2
        unchanged()
        page.get_by_label('Cari transaksi', exact=True).fill('Synthetic older history')
        expect(page.get_by_label('Periode transaksi', exact=True)).to_have_value('all')
        expect(page.locator('.transactions-table tbody tr')).to_have_count(1)
        expect(page.get_by_text('Synthetic older history', exact=True)).to_be_visible()
        page.get_by_label('Dompet riwayat', exact=True).select_option('bank')
        page.get_by_label('Filter jenis transaksi', exact=True).select_option('income')
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        expect(page.get_by_label('Cari transaksi', exact=True)).to_have_value('Synthetic older history')
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        expect(page.locator('.transactions-table tbody tr')).to_have_count(5)
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        expect(page.get_by_label('Periode transaksi', exact=True)).to_have_value('all')
        expect(page.get_by_label('Dompet riwayat', exact=True)).to_have_value('bank')
        expect(page.get_by_label('Filter jenis transaksi', exact=True)).to_have_value('income')
        expect(page.get_by_label('Cari transaksi', exact=True)).to_have_value('Synthetic older history')
        expect(page.get_by_text('Synthetic older history', exact=True)).to_be_visible()
        page.get_by_role('button', name='Reset filter', exact=True).click()
        expect(page.get_by_label('Cari transaksi', exact=True)).to_have_value('')
        expect(page.get_by_label('Dompet riwayat', exact=True)).to_have_value('all')
        expect(page.get_by_label('Filter jenis transaksi', exact=True)).to_have_value('all')
        expect(period).to_have_value('2026-10')
        expect(page.locator('.transactions-table tbody tr')).to_have_count(50)
        unchanged()
        page.get_by_label('Cari transaksi', exact=True).fill('')
        period.select_option('2025-01')
        expect(page.locator('.transactions-table tbody tr')).to_have_count(1)
        unchanged()
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        expect(page.get_by_text('Uang masuk rekening', exact=True)).to_be_visible()
        expect(page.get_by_text('Uang keluar rekening', exact=True)).to_be_visible()
        expect(page.get_by_label('Bulan laporan', exact=True)).to_have_value('2025-01')
        # MW-275: a phone names the dates once, on the balance card.
        expect(page.locator('.balance-period') if mobile else page.get_by_test_id('cashflow-period')).to_have_text('1 Jan 2025 – 31 Jan 2025')
        if mobile:
            expect(page.get_by_test_id('cashflow-period')).to_have_count(0)
        page.get_by_role('button', name='TL Lira Turki', exact=True).click()
        page.get_by_label('Bulan laporan', exact=True).select_option('2026-10')
        unchanged()
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        expect(page.get_by_role('button', name='IDR Rupiah', exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(period).to_have_value('2025-01')
        expect(page.get_by_text('Synthetic older history', exact=True)).to_be_visible()
        page.get_by_label('Cari transaksi', exact=True).fill('Synthetic exact large amount')
        page.get_by_role('button', name='Rincian transaksi Synthetic exact large amount', exact=True).click()
        detail = page.get_by_role('dialog', name='Rincian transaksi', exact=True)
        expect(detail).to_be_visible()
        expect(detail).to_contain_text('90.071.992.540.000,01')
        expect(detail.locator('input,select,textarea')).to_have_count(0)
        unchanged()
        contrast('large-amount-detail')
        detail.get_by_role('button', name='Tutup rincian', exact=True).click()
        page.get_by_label('Cari transaksi', exact=True).fill('Synthetic transfer detail')
        page.get_by_role('button', name='Rincian transaksi Synthetic transfer detail', exact=True).click()
        detail = page.get_by_role('dialog', name='Rincian transaksi', exact=True)
        expect(detail).to_contain_text('Biaya tambahan')
        expect(detail).to_contain_text('Total debit dompet asal')
        expect(detail).to_contain_text('Nominal diterima')
        unchanged()
        detail.get_by_role('button', name='Tutup rincian', exact=True).click()
        page.get_by_label('Cari transaksi', exact=True).fill('')
        # Emptying the search box returns to the period that was in use before the search widened it.
        expect(period).to_have_value('2025-01')
        page.get_by_label('Periode transaksi', exact=True).select_option('all')
        page.get_by_label('Filter jenis transaksi', exact=True).select_option('transfer')
        expect(page.locator('.transactions-table tbody tr')).to_have_count(1)
        for aria in ['Cari transaksi', 'Periode transaksi', 'Filter jenis transaksi']:
            control = page.get_by_label(aria, exact=True)
            expect(control).to_be_visible()
            box = control.bounding_box()
            assert box and box['x'] >= 0 and box['x'] + box['width'] <= page.viewport_size['width'] + 1
        assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
        unchanged()
        contrast('filtered-history')
        page.screenshot(path=str(output / f'{label}.png'), full_page=True)
        page.get_by_role('button', name='Pindah uang', exact=True).first.click()
        dlg = page.get_by_role('dialog')
        check_transaction_types(dlg)
        if mobile:
            check_phone_fields(dlg)
        for source, target, sent, received in [('bank', 'try-bank', 'IDR', 'TRY'),
                                               ('try-bank', 'bank', 'TRY', 'IDR')]:
            dlg.get_by_label('Dari dompet', exact=True).select_option(source)
            dlg.get_by_label('Ke dompet', exact=True).select_option(target)
            rate = dlg.get_by_role('textbox', name=f'1 {sent} = berapa {received}?', exact=True)
            expect(rate).to_have_attribute('placeholder', f'Jumlah {received} untuk 1 {sent}')
            expect(dlg.locator('#fx-input-help')).to_contain_text('tanpa titik ribuan')
            expect(dlg.locator('.fx-section')).not_to_contain_text('16000')
        methods = dlg.get_by_role('group', name='Cara mengisi kurs', exact=True)
        for active, inactive in [('Isi kurs', 'Isi jumlah diterima'), ('Isi jumlah diterima', 'Isi kurs')]:
            expect(methods.get_by_role('button', name=active, exact=True, pressed=True)).to_be_visible()
            methods.get_by_role('button', name=inactive, exact=True, pressed=False).click()
            if inactive == 'Isi jumlah diterima':
                expect(dlg.get_by_role('textbox', name='Nominal yang diterima (IDR)', exact=True)).to_be_visible()
        expect(rate).to_be_visible()
        dlg.get_by_label('Nominal yang keluar', exact=True).fill('10')
        rate.fill('0')
        expect(dlg.locator('#fx-input-feedback')).to_be_visible()
        expect(rate).to_have_attribute('aria-invalid', 'true')
        unchanged()
        contrast('invalid-fx')
        assert not errors, errors
        return {'name': label, 'status': 'passed', 'read_only_comparisons': comparisons, 'contrasts': contrasts}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


STORAGE_SUM_JS = """() => { let used = 0;
 for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); used += key.length + localStorage.getItem(key).length; }
 return used; }"""
# Another page's key on the same origin: the quota is per origin, so it counts although it is not Uangku's.
STORAGE_FILL_JS = """(target) => { const key = 'synthetic-other-page';
 let used = key.length;
 for (let i = 0; i < localStorage.length; i++) { const name = localStorage.key(i); used += name.length + localStorage.getItem(name).length; }
 try { localStorage.setItem(key, 'x'.repeat(target - used)); return 'stored'; } catch (error) { return String(error && error.name); } }"""


STORAGE_WARNING_CHARS = 3_145_728  # 60% of 5,242,880
REJECT_LEDGER_WRITES_JS = """() => { window.__setItem = Storage.prototype.setItem;
 Storage.prototype.setItem = function (key, value) {
  if (key === 'uangku:v1') throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
  return window.__setItem.call(this, key, value); }; }"""


def storage_page(browser, mobile, stored):
    context = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000},
                                  is_mobile=mobile, has_touch=mobile, timezone_id='Europe/Istanbul')
    if stored is not None:
        context.add_init_script('if(localStorage.getItem(' + json.dumps(KEY) + ')===null)localStorage.setItem('
                                + json.dumps(KEY) + ',' + json.dumps(stored) + ');')
    page = new_page(context)
    page.set_default_timeout(15_000)
    errors = []
    page.on('pageerror', lambda err: errors.append(err))
    return context, page, errors


def privacy_mode_case(browser, args, output, mobile):
    """MW-153c: the privacy toggle survives reload and only changes presentation."""
    label = 'privacy-mode-mobile' if mobile else 'privacy-mode-desktop'
    data = fixture()
    state = data['state']
    state['wallets'] = [dict(state['wallets'][0], openingBalance=12_345_678)]
    state['entries'] = [dict(state['entries'][0], id='privacy-expense', amount=234_567)]
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    address = urlsplit(args.url)
    origin = f'{address.scheme}://{address.netloc}'
    # Seed once. A rewrite or deletion by the app must stay observable across reload.
    context = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000},
                                  is_mobile=mobile, has_touch=mobile, timezone_id='Europe/Istanbul',
                                  storage_state={'cookies': [], 'origins': [{'origin': origin, 'localStorage': [
                                      {'name': KEY, 'value': raw}]}]})
    page = new_page(context)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    toggle = page.get_by_role('button', name='Mode privasi', exact=True)
    main = page.get_by_role('main')
    views = [
        ('Ringkasan', page.get_by_test_id('cashflow-closing'), '121.111,11'),
        ('Transaksi', page.locator('tr[data-entry-id="privacy-expense"] .amount-cell'), '2.345,67'),
        ('Dompet', page.locator('[data-wallet-id="bank"] .wallet-card-balance'), '121.111,11'),
    ]
    # Keep dates and counts readable. This fixture has one currency and distinctive amounts.
    exposed = re.compile(r'(?:Rp\.?|\bIDR)[ \u00a0\u202f]*[+−-]?[ \u00a0\u202f]*\d|121\.111,11|2\.345,67', re.IGNORECASE)
    checked_bytes = 0
    try:
        page.goto(args.url, wait_until='networkidle')
        expect(views[0][1]).to_contain_text('121.111,11')
        expect(toggle).to_have_attribute('aria-pressed', 'false')
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed', 'true')
        expect(views[0][1]).to_contain_text('IDR •••••')

        # Record the first committed balance, before Playwright waits for a stable page.
        context.add_init_script("""new MutationObserver((records, observer) => {
          const amount = document.querySelector('[data-testid="cashflow-closing"]');
          if (!amount?.textContent.trim()) return;
          window.firstPrivacyBalance = amount.textContent;
          observer.disconnect();
        }).observe(document, {childList: true, subtree: true, characterData: true});""")
        page.reload(wait_until='networkidle')
        expect(toggle).to_have_attribute('aria-pressed', 'true')
        assert page.evaluate('window.firstPrivacyBalance') == 'IDR •••••'
        for hidden in (True, False):
            if not hidden:
                toggle.click()
                expect(toggle).to_have_attribute('aria-pressed', 'false')
            for view, amount, original in views:
                nav.get_by_role('button', name=view, exact=True).click()
                if hidden:
                    expect(amount).to_contain_text('IDR •••••')
                    assert 'IDR •••••' in amount.aria_snapshot()
                    titles = main.locator('[title]').evaluate_all('elements => elements.map(el => el.title)')
                    for text in [main.inner_text(), main.aria_snapshot(), *titles]:
                        match = exposed.search(text)
                        assert match is None, (view, match.group())
                else:
                    expect(amount).to_contain_text(original)
                assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw
                checked_bytes += 1
        assert not errors, errors
        return {'name': label, 'status': 'passed', 'first_render_masked': True,
                'views_checked_per_mode': len(views), 'exact_financial_byte_comparisons': checked_bytes}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def open_privacy(page):
    privacy = page.get_by_role('button', name='Lokal & pribadi', exact=True)
    (privacy if privacy.is_visible() else backup_action(page, 'Privasi')).click()
    dialog = page.get_by_role('dialog', name='Privasi dan cadangan', exact=True)
    expect(dialog).to_be_visible()
    return dialog


def close_privacy(page, dialog):
    dialog.get_by_role('button', name='Tutup penjelasan privasi', exact=True).click()
    expect(page.get_by_role('dialog')).to_have_count(0)


@contextmanager
def loopback_origin(reply):
    """Serve real HTTP responses on a private port allocated for this case."""
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            status, headers, body = reply(self)
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def build_update_case(browser, args, output, mobile):
    """MW-103: only a verified same-origin release can offer a deliberate reload."""
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    requested = []
    same_origin_hits = []
    redirect_hits = []
    blocked = []
    redirect_diagnostics = []
    script_errors = []
    app_path = urlsplit(args.url).path.rstrip('/') + '/'
    manifest_path = app_path + 'BUILD_INFO.json'
    assert_production_url(args.url)
    html = (Path(__file__).resolve().parents[1] / 'dist' / 'index.html').read_bytes()
    response = (404, {}, b'')

    def application(request):
        if request.path == manifest_path:
            requested.append((response[0], request.headers))
            return response
        if request.path == app_path + 'redirected-release':
            same_origin_hits.append(request.path)
        if urlsplit(request.path).path == app_path:
            return 200, {'Content-Type': 'text/html; charset=utf-8'}, html
        return 404, {}, b''

    def destination(request):
        redirect_hits.append(request.path)
        return 200, {}, b''

    def block_external(route):
        blocked.append(route.request.url)
        route.abort()

    def focus():
        seen = len(requested)
        before = page.evaluate('window.releaseChecks.length')
        assert not errors, errors
        with page.expect_request(target, timeout=5000):
            page.evaluate('window.dispatchEvent(new Event("focus"))')
        page.wait_for_function('n => window.releaseChecks.length > n', arg=before)
        assert len(requested) > seen and requested[-1][0] == response[0]
        check = page.evaluate('window.releaseChecks.at(-1)')
        assert check['rejected'] == (response[0] == 302), check
        if errors:
            # Playwright WebKit reports a rejected redirect as a network diagnostic on pageerror.
            assert browser_name() == 'webkit' and response[0] == 302, errors
            assert len(errors) == 1 and errors[0].name == 'Fetch API cannot load http', errors
            assert errors[0].message == f'/{urlsplit(target).netloc}{manifest_path} due to access control checks.', errors
            redirect_diagnostics.append(errors.pop().message)
        assert not script_errors, script_errors

    with ExitStack() as servers:
        origin = servers.enter_context(loopback_origin(application))
        foreign = servers.enter_context(loopback_origin(destination))
        context, page, errors = storage_page(browser, mobile, raw)
        servers.callback(context.close)
        page.expose_function('recordBuildCheckError', lambda kind, message: script_errors.append((kind, message)))
        context.add_init_script("localStorage.setItem('uangku:budgets:v1', JSON.stringify({IDR:{Belanja:1000}}))")
        context.add_init_script('''(() => {
          window.addEventListener('error', event => window.recordBuildCheckError('error', event.message));
          window.addEventListener('unhandledrejection', event => window.recordBuildCheckError('unhandledrejection', String(event.reason)));
          window.releaseChecks = [];
          const original = window.fetch.bind(window);
          window.fetch = async (...args) => {
            const request = new Request(...args);
            let rejected = false;
            try { return await original(...args); }
            catch (error) { rejected = true; throw error; }
            finally {
              if (new URL(request.url).pathname.endsWith('/BUILD_INFO.json')) {
                const options = [request.cache, request.credentials, request.redirect, request.mode, request.referrerPolicy];
                window.releaseChecks.push({options, rejected});
              }
            }
          };
        })()''')
        local_hosts = {urlsplit(origin).netloc, urlsplit(foreign).netloc}
        context.route(lambda url: urlsplit(url).scheme in ('http', 'https') and urlsplit(url).netloc not in local_hosts, block_external)
        target = origin + manifest_path
        context.add_cookies([{'name': 'synthetic', 'value': 'private', 'url': origin}])
        loaded = page.goto(origin + app_path + '?private=synthetic', wait_until='networkidle')
        assert loaded.status == 200 and loaded.body() == html
        assert 'synthetic=private' in page.evaluate('document.cookie').split('; ')
        build = page.get_by_test_id('build-version').inner_text().split()[-1]
        assert re.fullmatch('[a-f0-9]{7,40}', build), build
        warning = page.get_by_test_id('build-update')
        backup = page.get_by_test_id('backup-reminder')
        expect(backup).to_be_visible()
        # A real check needs no referrer, cookies, financial bytes or query string.
        focus()
        expect(warning).to_have_count(0)
        json_headers = {'Content-Type': 'application/json'}
        newer = (200, json_headers, json.dumps({'commit': ('a' if build[0] != 'a' else 'b') * 40}).encode())
        response = newer
        focus()
        expect(backup).to_be_visible()
        expect(warning).to_have_count(0)
        with page.expect_download():
            backup.get_by_role('button', name='Cadangkan sekarang').click()
        expect(backup).to_have_count(0)
        expect(warning).to_be_visible()
        expect(page.get_by_test_id('budget-warning')).to_have_count(0)
        for reply in [
            (200, json_headers, json.dumps({'commit': build.ljust(40, '0')}).encode()),
            (200, {'Content-Type': 'text/html'}, b'<html>Preview fallback</html>'),
            (200, json_headers, b'{"commit":"invalid"}'),
            (302, {'Location': origin + app_path + 'redirected-release'}, b''),
            (302, {'Location': foreign + '/foreign-release'}, b''),
        ]:
            response = reply
            focus()
            expect(warning).to_have_count(0)
        expect(page.get_by_test_id('budget-warning')).to_be_visible()
        assert not same_origin_hits and not redirect_hits, (same_origin_hits, redirect_hits)
        before_offline = page.evaluate('window.releaseChecks.length')
        context.set_offline(True)
        page.wait_for_function('() => !navigator.onLine')
        page.evaluate('window.dispatchEvent(new Event("focus"))')
        expect(warning).to_have_count(0)
        assert page.evaluate('window.releaseChecks.length') == before_offline
        context.set_offline(False)
        page.wait_for_function('() => navigator.onLine')
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        note = dialog.get_by_label(re.compile('Keterangan'))
        note.fill('Synthetic draft for a version check')
        response = newer
        focus()
        expect(note).to_have_value('Synthetic draft for a version check')
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw
        dialog.get_by_role('button', name='Tutup', exact=True).click()
        page.get_by_role('button', name='Buang isian', exact=True).click()
        expect(warning).to_be_visible()
        expect(warning).to_contain_text('Versi baru tersedia')
        for _, headers in requested:
            assert 'Referer' not in headers and 'Cookie' not in headers
            assert headers.get('Content-Length', '0') == '0' and 'Transfer-Encoding' not in headers
        checks = page.evaluate('window.releaseChecks')
        assert all(check['options'] == ['no-store', 'omit', 'error', 'same-origin', 'no-referrer'] for check in checks), checks
        privacy = open_privacy(page)
        expect(privacy).to_contain_text('memeriksa versi terbaru di alamat situs yang sama')
        close_privacy(page, privacy)
        assert not script_errors, script_errors
        with page.expect_navigation(wait_until='networkidle'):
            warning.get_by_role('button', name='Muat ulang', exact=True).click()
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw
        assert not same_origin_hits and not redirect_hits and not blocked, (same_origin_hits, redirect_hits, blocked)
        assert not errors, errors
        assert not script_errors, script_errors
        return {'name': 'build-update-mobile' if mobile else 'build-update-desktop', 'status': 'passed',
                'manifest_checks': len(requested), 'same_origin_redirect_requests': len(same_origin_hits),
                'cross_origin_requests': len(redirect_hits), 'webkit_redirect_diagnostics': len(redirect_diagnostics),
                'uncaught_script_errors': len(script_errors)}


def wait_storage_quiet(page, label):
    """Waits until no write is landing. A save can be followed by the net worth card's value-history snapshot
    (MW-184b), which is stored after the save status already reads saved; a filler measured before it lands is off."""
    last = page.evaluate(STORAGE_SUM_JS)
    for _ in range(40):
        page.wait_for_timeout(250)
        now = page.evaluate(STORAGE_SUM_JS)
        if now == last:
            return
        last = now
    raise AssertionError(f'{label}: storage kept changing for 10 seconds')


def fill_storage(page, target, label):
    """Fills the origin to exactly `target` characters. Returns False when this engine's own quota refuses it."""
    wait_storage_quiet(page, label)
    filled = page.evaluate(STORAGE_FILL_JS, target)
    if filled != 'stored':
        # An engine whose own quota is below the Chromium threshold cannot reach the warning this way. That is a
        # finding about that engine, not a pass of the warning: it is reported, and Chromium must not get here.
        assert browser_name() != 'chromium', f'{label}: Chromium rejected the {target}-character filler: {filled}'
        return False
    assert page.evaluate(STORAGE_SUM_JS) == target
    return True


def record_expense(page, note):
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Dompet', exact=True).select_option('bank')
    dialog.get_by_label('Nominal', exact=True).fill('7')
    dialog.get_by_label(re.compile('Keterangan')).fill(note)
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    return dialog


def storage_case(browser, args, output, mobile):
    """MW-96: the storage meter in "Privasi dan cadangan" and the early warning from 60% of the Chromium quota."""
    label = 'storage-mobile' if mobile else 'storage-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    warning = page.get_by_test_id('storage-warning')
    reminder = page.get_by_test_id('backup-reminder')
    try:
        page.goto(args.url, wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        # A small ledger that was never backed up: the backup reminder shows and the storage warning does not.
        expect(reminder).to_be_visible()
        expect(warning).to_have_count(0)
        dialog = open_privacy(page)
        expect(dialog.get_by_text('Nyalakan mode privasi sebelum meninggalkan Uangku di sebuah tab, karena tab yang tersimpan di riwayat bisa sempat menampilkan layar lamanya saat kamu menekan Kembali.', exact=True)).to_be_visible()
        expect(dialog).to_contain_text('Safari dapat menghapus catatan setelah 7 hari penggunaan Safari tanpa interaksi dengan Uangku.')
        # MW-114c: offline opening is disclosed in one sentence, and it says the copy is the page, not the records.
        expect(dialog.get_by_test_id('offline-help')).to_have_text('Di situs terbitnya (alamat https), setelah pernah dibuka dengan internet, Uangku bisa dibuka lagi tanpa internet: browser menyimpan salinan halaman aplikasi, bukan catatanmu, dan memakainya hanya saat jaringan tidak terjangkau, jadi yang terbuka adalah versi terakhir yang pernah dimuat di perangkat ini.', use_inner_text=True)
        expect(dialog.get_by_test_id('offline-help')).to_be_visible()
        used = page.evaluate(STORAGE_SUM_JS)
        assert len(raw) < used < 100_000, used
        usage = dialog.get_by_test_id('storage-usage')
        expect(usage).to_have_attribute('data-level', 'ok')
        expect(usage).to_contain_text('Ruang penyimpanan: 0% terpakai.')
        expect(usage).to_contain_text(f'{used:,}'.replace(',', '.') + ' dari 5.242.880 karakter')
        expect(usage.locator('meter')).to_have_attribute('value', str(used))
        close_privacy(page, dialog)
        # The meter only reads: the ledger text is still what the fixture stored.
        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'Storage meter changed the ledger'

        # One save through the app first, so the stored text has the app's own shape before sizes are compared.
        expect(record_expense(page, 'Synthetic storage first')).to_have_count(0)
        expect(page.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
        if not fill_storage(page, STORAGE_WARNING_CHARS - 20, label):
            assert not errors, errors
            return {'name': label, 'status': 'passed', 'used_chars': used, 'warning_checked': False,
                    'filler_rejected': True}
        # Twenty characters short of the threshold: the meter, measured again when the window opens, says 59%.
        dialog = open_privacy(page)
        expect(dialog.get_by_test_id('storage-usage')).to_have_attribute('data-level', 'ok')
        expect(dialog.get_by_test_id('storage-usage')).to_contain_text('Ruang penyimpanan: 59% terpakai.')
        close_privacy(page, dialog)
        expect(warning).to_have_count(0)
        expect(reminder).to_be_visible()
        # The next save crosses the threshold. The warning appears without a reload, and the reminder waits behind it.
        expect(record_expense(page, 'Synthetic storage second')).to_have_count(0)
        expect(warning).to_be_visible()
        expect(warning).to_contain_text('Ruang penyimpanan browser terpakai 60%.')
        expect(reminder).to_have_count(0)
        assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
        warning.scroll_into_view_if_needed()
        page.screenshot(path=str(output / f'{label}.png'))
        dialog = open_privacy(page)
        expect(dialog.get_by_test_id('storage-usage')).to_have_attribute('data-level', 'warning')
        expect(dialog.get_by_test_id('storage-usage')).to_contain_text('Ruang penyimpanan: 60% terpakai.')
        close_privacy(page, dialog)

        # A refused save has its own box with the download that works then; the warning waits behind it.
        page.evaluate(REJECT_LEDGER_WRITES_JS)
        dialog = record_expense(page, 'Synthetic storage refused')
        problem = page.locator('.notice.save-problem')
        expect(problem).to_contain_text('Belum tersimpan')
        expect(warning).to_have_count(0)
        dialog.get_by_role('button', name='Batal', exact=True).click()
        page.get_by_role('button', name='Buang isian', exact=True).click()
        expect(warning).to_have_count(0)
        page.evaluate('() => { Storage.prototype.setItem = window.__setItem; }')
        problem.get_by_role('button', name='Coba simpan lagi', exact=True).click()
        expect(page.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
        expect(warning).to_be_visible()

        # "Nanti saja" closes the box for the day, also after a reload, and does not bring the reminder up instead.
        warning.get_by_role('button', name='Nanti saja', exact=True).click()
        expect(warning).to_have_count(0)
        expect(reminder).to_have_count(0)
        page.reload(wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        expect(warning).to_have_count(0)
        expect(reminder).to_have_count(0)
        # It was the dismissal that hid it: without that record the warning is back.
        page.evaluate("() => localStorage.removeItem('uangku:backup-reminder-dismissed:v1')")
        page.reload(wait_until='networkidle')
        expect(warning).to_be_visible()
        # Its own button satisfies it: after a full backup of what is stored now, neither box asks again.
        with page.expect_download() as pending:
            warning.get_by_role('button', name='Cadangkan sekarang', exact=True).click()
        assert pending.value.suggested_filename.startswith('uangku-lengkap-')
        expect(warning).to_have_count(0)
        expect(reminder).to_have_count(0)
        page.reload(wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        expect(warning).to_have_count(0)
        expect(reminder).to_have_count(0)
        assert not errors, errors
        return {'name': label, 'status': 'passed', 'used_chars': used, 'warning_checked': True}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


PERSIST_ANSWER_JS = '''(() => {
  const answer = %s;
  const stub = { persist: async () => answer, persisted: async () => answer };
  Object.defineProperty(Navigator.prototype, 'storage', { configurable: true, get: () => stub });
})();'''


def persistence_case(browser, args, output, mobile):
    """MW-100b: a refused persist() is said beside the save label (account menu on narrow screens), with a way to
    its explanation. The browser's answer is replaced here, so every engine sees both answers."""
    label = 'persistence-mobile' if mobile else 'persistence-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    checked = []
    for answer, status in [('false', 'denied'), ('true', 'granted')]:
        context, page, errors = storage_page(browser, mobile, raw)
        context.add_init_script(PERSIST_ANSWER_JS % answer)
        indicator = page.get_by_test_id('persistence-indicator')
        in_menu = page.get_by_test_id('persistence-menu')
        account = page.get_by_role('button', name='Menu akun', exact=True)
        try:
            page.goto(args.url, wait_until='networkidle')
            expect(page.locator('.balance-card')).to_be_visible()
            # The privacy window states the answer the app received; the short notes must agree with it.
            dialog = open_privacy(page)
            expect(dialog.get_by_test_id('storage-persistence')).to_have_attribute('data-status', status)
            close_privacy(page, dialog)
            if status == 'granted':
                expect(indicator).to_have_count(0)
                account.click()
                expect(page.locator('.account-panel')).to_be_visible()
                expect(in_menu).to_have_count(0)
                page.keyboard.press('Escape')
            else:
                if mobile:
                    # The save label is a dot at this width, so the note lives in the account menu only.
                    expect(indicator).to_be_hidden()
                else:
                    expect(indicator).to_be_visible()
                    expect(indicator).to_have_text('Cadangkan rutin')
                    pill, note = page.get_by_test_id('save-status').bounding_box(), indicator.bounding_box()
                    assert 0 <= note['x'] - (pill['x'] + pill['width']) <= 40, (pill, note)
                    assert abs((note['y'] + note['height'] / 2) - (pill['y'] + pill['height'] / 2)) <= 12, (pill, note)
                    indicator.click()
                    dialog = page.get_by_role('dialog', name='Privasi dan cadangan', exact=True)
                    expect(dialog.get_by_test_id('storage-persistence')).to_contain_text('Dilindungi dari hapus otomatis: tidak.')
                    close_privacy(page, dialog)
                account.click()
                expect(in_menu).to_be_visible()
                expect(in_menu).to_have_text('Browser bisa menghapus catatan saat penuh')
                assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
                page.screenshot(path=str(output / f'{label}.png'))
                in_menu.click()
                dialog = page.get_by_role('dialog', name='Privasi dan cadangan', exact=True)
                expect(dialog.get_by_test_id('storage-persistence')).to_contain_text('Dilindungi dari hapus otomatis: tidak.')
                close_privacy(page, dialog)
            # Showing the note only reads: the ledger text is still what the fixture stored.
            assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'Persistence note changed the ledger'
            assert not errors, errors
            checked.append(status)
        except Exception:
            page.screenshot(path=str(output / f'{label}-{status}-failure.png'), full_page=True)
            raise
        finally:
            context.close()
    return {'name': label, 'status': 'passed', 'answers_checked': checked, 'browser_answer_replaced': True}


AUTO_BACKUP_DB = 'uangku-auto-backup'
# The save dialog cannot be answered from a test, so it is replaced by a file in the origin-private file system. That
# handle has no permission methods, so the app treats it as writable; the browser permission prompt is not covered.
AUTO_BACKUP_PICKER_JS = '''window.showSaveFilePicker = async (options) => {
  window.__autoBackupPicks = (window.__autoBackupPicks || 0) + 1;
  window.__autoBackupSuggested = options && options.suggestedName;
  const root = await navigator.storage.getDirectory();
  return root.getFileHandle('uangku-cadangan-otomatis.json', { create: true });
};'''
AUTO_BACKUP_NO_PICKER_JS = 'delete window.showSaveFilePicker; delete Window.prototype.showSaveFilePicker;'
AUTO_BACKUP_FILE_JS = '''async () => { if (!navigator.storage || !navigator.storage.getDirectory) return null;
  const root = await navigator.storage.getDirectory();
  try { return await (await (await root.getFileHandle('uangku-cadangan-otomatis.json')).getFile()).text(); }
  catch (error) { return null; } }'''
AUTO_BACKUP_DB_JS = '''async (name) => typeof indexedDB.databases !== 'function' ? null
  : (await indexedDB.databases()).some(info => info.name === name)'''


def auto_backup_file_text(page):
    return page.evaluate(AUTO_BACKUP_FILE_JS)


def wait_for_auto_backup(page, needle, label):
    deadline = time.monotonic() + 15
    text = None
    while time.monotonic() < deadline:
        text = auto_backup_file_text(page)
        if text and needle in text:
            return json.loads(text)
        page.wait_for_timeout(200)
    raise AssertionError(f'{label}: the automatic backup file never held {needle!r}: {(text or "")[:200]!r}')


def auto_backup_case(browser, args, output, mobile):
    """MW-100d: the automatic backup file is offered only where the browser has a save dialog, is opt-in (nothing is
    stored before a file is picked), rewrites the whole backup after each successful save and can be stopped."""
    label = 'auto-backup-mobile' if mobile else 'auto-backup-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    picker = not mobile and browser_name() == 'chromium'
    context.add_init_script(AUTO_BACKUP_PICKER_JS if picker else AUTO_BACKUP_NO_PICKER_JS)
    section = page.get_by_test_id('auto-backup')
    try:
        page.goto(args.url, wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        dialog = open_privacy(page)
        if not picker:
            # Phones and engines without the save dialog get no section, no indicator and no new storage.
            expect(section).to_have_count(0)
            close_privacy(page, dialog)
            expect(page.get_by_test_id('auto-backup-indicator')).to_have_count(0)
            assert page.evaluate(AUTO_BACKUP_DB_JS, AUTO_BACKUP_DB) in (False, None)
            assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'Auto backup changed the ledger'
            assert not errors, errors
            return {'name': label, 'status': 'passed', 'offered': False, 'engine': browser_name()}
        expect(section).to_have_attribute('data-status', 'off')
        expect(section).to_contain_text('Cadangan otomatis: tidak aktif.')
        # Opt-in: opening the window stores nothing and writes no file.
        assert page.evaluate(AUTO_BACKUP_DB_JS, AUTO_BACKUP_DB) is False, 'Handle database exists before a pick'
        assert auto_backup_file_text(page) is None
        # MW-174: the values kept beside the ledger are part of the file the automatic backup writes.
        extras = {'uangku:budget-total:v1': ('totalBudgets', {'TRY': 99_999_999_900}),
                  'uangku:reference-rates:v1': ('referenceRates', {'base': 'TRY', 'rates': {'IDR': '0.002'}}),
                  'uangku:investments:v1': ('investmentValues', {'TRY': {'value': 9_000_000, 'returnBp': 300, 'asOf': '2026-12-01'}}),
                  # MW-178c: the debt list too (sample data only).
                  'uangku:debts:v1': ('debts', [{'id': 'd1', 'name': 'Paylater sintetis', 'currency': 'TRY', 'installment': 50_000,
                                                 'total': 6, 'paid': 2, 'dueDay': 20, 'firstMonth': '2026-10'}]),
                  'uangku:savings-goals:v1': ('savingsGoals', [{'id': 'g1', 'name': 'Tiket sintetis', 'currency': 'TRY', 'target': 500_000,
                                                                'saved': 10_000, 'startMonth': '2026-07', 'dueOn': '2027-06-01'}]),
                  'uangku:credit-cards:v1': ('creditCards', [{'walletId': 'bank', 'statementDay': 15, 'dueDay': 5}]),
                  'uangku:assets:v1': ('assets', [{'id': 'a1', 'name': 'Emas sintetis', 'currency': 'TRY', 'value': 250_000, 'asOf': '2026-12-01'}]),
                  'uangku:category-icons:v1': ('categoryIcons', [{'name': 'Belanja', 'icon': '🛒'}]),
                  'uangku:events:v1': ('events', [{'id': 'trip', 'name': 'Trip sintetis', 'from': '2026-10-10', 'to': '2026-10-14', 'excluded': []}]),
                  'uangku:pay-period:v1': ('payPeriod', {'startDay': 25}),
                  'uangku:budget-rollover:v1': ('budgetRollover', ['TRY']),
                  'uangku:merchant-watch:v1': ('merchantWatches', [{'id': 'm1', 'name': 'Kantin sintetis', 'keyword': 'kantin', 'currency': 'TRY', 'limit': 30_000}]),
                  'uangku:friend-splits:v1': ('friendSplits', [{'id': 'b1', 'title': 'Makan sintetis', 'date': '2026-12-10', 'currency': 'TRY', 'total': 3_000, 'payer': '', 'shares': [{'name': '', 'amount': 1_500, 'settled': False}, {'name': 'Teman sintetis', 'amount': 1_500, 'settled': False}]}]),
                  'uangku:work-hours:v1': ('workHours', {'currency': 'TRY', 'wage': 5000, 'months': [{'month': '2026-12', 'minutes': 5190}]}),
                  'uangku:emergency-fund:v1': ('emergencyFund', {'TRY': {'months': 6, 'wallets': ['bank']}}),
                  'uangku:official-inflation:v1': ('officialInflation', {'TRY': 3110}),
                  'uangku:portfolio:v1': ('portfolio', [{'id': 'c1', 'name': 'Koin sintetis', 'currency': 'TRY', 'price': 15_000, 'priceAsOf': '2026-12-10', 'trades': [{'id': 't1', 'date': '2026-12-01', 'side': 'buy', 'units': 100_000_000, 'amount': 12_000}]}]),
                  'uangku:kakeibo:v1': ('kakeibo', {'months': [], 'groups': [{'category': 'Makan', 'group': 'kebutuhan'}]}),
                  'uangku:save-rules:v1': ('saveRules', [{'id': 'r1', 'kind': 'habit', 'goalId': 'g1', 'match': 'category', 'value': 'Kopi', 'amount': 1_000, 'markedThrough': '2026-12-01'}]),
                  'uangku:challenge-52:v1': ('challenge52', {'currency': 'TRY', 'unit': 1_000, 'start': '2026-11-30', 'done': 2}),
                  'uangku:saving-targets:v1': ('savingTargets', [{'currency': 'TRY', 'category': 'Makan', 'percent': 20}]),
                  'uangku:weekly-budget:v1': ('weeklyBudgets', {'TRY': 50_000}),
                  'uangku:view-mode:v1': ('viewMode', {'overview': 'sederhana'}),
                  'uangku:cost-per-use:v1': ('costPerUse', [{'id': 'laptop', 'name': 'Laptop sintetis', 'currency': 'TRY', 'price': 3_000_000,
                                                            'bought': '2026-10-01', 'uses': 12}]),
                  'uangku:receipt-splits:v1': ('receiptSplits', {'synthetic-split': [{'category': 'Makan', 'amount': 3_000}, {'category': 'Belanja', 'amount': 1_000}]}),
                  'uangku:no-spend:v1': ('noSpend', ['Jajan sintetis']),
                  'uangku:needs-wants:v1': ('needsWants', [{'name': 'Belanja', 'kind': 'need'}]),
                  'uangku:wallet-minimum:v1': ('walletMinimums', [{'walletId': 'bank', 'minimum': 50_000}]),
                  'uangku:subscription-marks:v1': ('subscriptionMarks', [{'walletId': 'bank', 'merchant': 'langganan musik sintetis'}]),
                  'uangku:value-history:v1': ('valueHistory', [{'currency': 'TRY', 'month': '2026-01', 'date': '2026-01-10', 'investments': 1_000, 'assets': 2_000, 'portfolio': 0, 'portfolioCost': 0, 'debts': 500}])}
        page.evaluate('items => items.forEach(([key, value]) => localStorage.setItem(key, value))',
                      [[key, json.dumps(value)] for key, (_, value) in extras.items()])
        section.get_by_role('button', name='Pilih file cadangan otomatis', exact=True).click()
        expect(section).to_have_attribute('data-status', 'ready')
        expect(section).to_contain_text('Cadangan otomatis: aktif.')
        expect(section.get_by_test_id('auto-backup-detail')).to_contain_text('File: uangku-cadangan-otomatis.json.')
        assert page.evaluate('window.__autoBackupSuggested') == 'uangku-cadangan-otomatis.json'
        written = wait_for_auto_backup(page, 'Synthetic current row 064', label)
        assert written, 'Empty automatic backup'
        for name, value in extras.values():
            # MW-184b: the net worth card may add this month after the stored history.
            got = written.get(name)
            assert (got[:len(value)] if name == 'valueHistory' and got else got) == value, f'{name} missing from the automatic backup file'
        expect(section.get_by_test_id('auto-backup-detail')).to_contain_text('Terakhir ditulis')
        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'Picking the file changed the ledger'
        page.screenshot(path=str(output / f'{label}-privacy.png'))
        close_privacy(page, dialog)
        # A successful save rewrites the whole backup, new row included.
        expect(record_expense(page, 'Synthetic auto backup row')).to_have_count(0)
        wait_for_auto_backup(page, 'Synthetic auto backup row', label)
        stored = page.evaluate('(key)=>localStorage.getItem(key)', KEY)
        assert 'Synthetic auto backup row' in stored and 'Synthetic current row 064' in stored
        expect(page.get_by_test_id('auto-backup-indicator')).to_have_count(0)
        # The choice survives a reload; reading it back does not open the save dialog.
        page.reload(wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        dialog = open_privacy(page)
        expect(section).to_have_attribute('data-status', 'ready')
        section.get_by_role('button', name='Hentikan cadangan otomatis', exact=True).click()
        expect(section).to_have_attribute('data-status', 'off')
        close_privacy(page, dialog)
        # Stopping forgets the file but leaves it in place; the next save does not touch it.
        kept = auto_backup_file_text(page)
        assert kept and 'Synthetic auto backup row' in kept
        expect(record_expense(page, 'Synthetic after stop row')).to_have_count(0)
        page.wait_for_function('(key)=>(localStorage.getItem(key)||"").includes("Synthetic after stop row")', arg=KEY)
        page.wait_for_timeout(500)
        assert auto_backup_file_text(page) == kept, 'Stopped automatic backup still wrote the file'
        assert page.evaluate('window.__autoBackupPicks') in (None, 0), 'Reload or stop opened the save dialog'
        assert not errors, errors
        return {'name': label, 'status': 'passed', 'offered': True, 'save_dialog_replaced': True,
                'permission_prompt_checked': False}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def storage_gating_case(browser, args, output, mobile):
    """MW-96: over the threshold, sample data and unreadable stored data show the meter but not the warning."""
    label = 'storage-gating'
    checked = []
    for name, stored, banner in [('sample', None, '.demo-banner'),
                                 ('unreadable', json.dumps({'app': 'uangku', 'version': 1, 'state': None}), '.notice.save-problem')]:
        context, page, errors = storage_page(browser, mobile, stored)
        try:
            page.goto(args.url, wait_until='networkidle')
            expect(page.locator(banner)).to_be_visible()
            if name == 'sample':
                # MW-261: sample mode names the features that need the owner's own data in one card, not one card each.
                expect(page.get_by_test_id('net-worth')).to_have_count(0)
                if page.get_by_test_id('overview-cards').count():
                    expect(page.get_by_test_id('own-data-features')).to_have_count(1)
            if not fill_storage(page, STORAGE_WARNING_CHARS + 100_000, f'{label}-{name}'):
                continue
            page.reload(wait_until='networkidle')
            expect(page.locator(banner)).to_be_visible()
            expect(page.get_by_test_id('storage-warning')).to_have_count(0)
            dialog = open_privacy(page)
            expect(dialog.get_by_test_id('storage-usage')).to_have_attribute('data-level', 'warning')
            close_privacy(page, dialog)
            expect(page.get_by_test_id('storage-warning')).to_have_count(0)
            assert not errors, errors
            checked.append(name)
        except Exception:
            page.screenshot(path=str(output / f'{label}-{name}-failure.png'), full_page=True)
            raise
        finally:
            context.close()
    return {'name': label, 'status': 'passed', 'profiles_checked': checked}


def another_page(context):
    """A further tab of a context whose first tab came from new_page().

    The clock installed there belongs to the context and covers every tab. Installing it again fails in WebKit when the
    context seeds its ledger through an init script (CI on PR #69: "undefined is not an object (evaluating
    'globalThis.__pwClock.controller')"); recovery_browser.py installs it once for the same reason."""
    return context.new_page()


def route_case(browser, args, output, mobile):
    """MW-113a: the page is in the address. A reload stays on it; Back and Forward move between pages."""
    label = 'routes-mobile' if mobile else 'routes-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')

    def at(target, name, address, landmark):
        expect(target.locator('.breadcrumb strong')).to_have_text(name)
        expect(target.locator(landmark).first).to_be_visible()
        assert target.evaluate('location.hash') == address, target.evaluate('location.href')

    try:
        page.goto(args.url, wait_until='networkidle')
        at(page, 'Ringkasan', '', '.balance-card')
        entries = page.evaluate('history.length')
        nav.get_by_role('button', name='Dompet', exact=True).click()
        at(page, 'Dompet', '#/dompet', '.wallet-card')
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
        # Choosing the page that is already open adds no history entry.
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        assert page.evaluate('history.length') == entries + 2
        # A reload stays on the page instead of returning to Ringkasan.
        page.reload(wait_until='networkidle')
        at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
        # Back and Forward walk the pages; the first Back does not leave the app.
        page.go_back()
        at(page, 'Dompet', '#/dompet', '.wallet-card')
        page.go_back()
        at(page, 'Ringkasan', '', '.balance-card')
        page.go_forward()
        at(page, 'Dompet', '#/dompet', '.wallet-card')
        # An address typed into the same tab is followed too.
        page.evaluate("location.hash = '#/impor'")
        at(page, 'Impor mutasi', '#/impor', '.import-format-tabs, .tab-list, [aria-label="Dompet impor"]')
        # A page opened directly on an address starts there.
        direct = another_page(context)
        try:
            direct.goto(args.url + '#/dompet', wait_until='networkidle')
            at(direct, 'Dompet', '#/dompet', '.wallet-card')
            # An older entry can still have native scroll restoration enabled. Revisit that entry via Back.
            direct.evaluate("history.scrollRestoration = 'auto'")
            direct.locator('.mobile-nav' if mobile else '.sidebar').get_by_role('button', name='Transaksi', exact=True).click()
            at(direct, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
            direct.go_back()
            at(direct, 'Dompet', '#/dompet', '.wallet-card')
            assert direct.evaluate('history.scrollRestoration') == 'manual', 'Back left the older entry in auto mode'
        finally:
            direct.close()
        # An unknown address opens Ringkasan. A new page, so this is a first load and not a hash change.
        unknown = another_page(context)
        try:
            unknown.goto(args.url + '#/tidak-ada', wait_until='networkidle')
            expect(unknown.locator('.breadcrumb strong')).to_have_text('Ringkasan')
            expect(unknown.locator('.balance-card')).to_be_visible()
        finally:
            unknown.close()
        # A path that starts with two slashes is still this site: changing page works there too.
        doubled = another_page(context)
        doubled_errors = []
        doubled.on('pageerror', lambda err: doubled_errors.append(str(err)))
        try:
            doubled.goto(args.url.rstrip('/') + '//', wait_until='networkidle')
            (doubled.locator('.mobile-nav' if mobile else '.sidebar')).get_by_role('button', name='Dompet', exact=True).click()
            at(doubled, 'Dompet', '#/dompet', '.wallet-card')
            assert not doubled_errors, doubled_errors
        finally:
            doubled.close()
        # A browser may refuse a write to the history (Safari allows 100 in 30 seconds). The page still changes; only
        # the address lags.
        refused = another_page(context)
        refused_errors = []
        refused.on('pageerror', lambda err: refused_errors.append(str(err)))
        try:
            refused.goto(args.url, wait_until='networkidle')
            refused.evaluate("() => { History.prototype.pushState = () => { throw new DOMException('Synthetic refusal', 'SecurityError'); }; }")
            refused.locator('.mobile-nav' if mobile else '.sidebar').get_by_role('button', name='Dompet', exact=True).click()
            at(refused, 'Dompet', '', '.wallet-card')
            assert not refused_errors, refused_errors
        finally:
            refused.close()

        # Transaksi keeps its own month and scroll position while another page is shown. Back and Forward bring them
        # back the way the navigation buttons do.
        month = page.get_by_role('group', name='Periode laporan', exact=True).get_by_role('combobox')

        def transaksi_as_left():
            at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
            expect(month).to_have_value('2026-10')
            try:
                page.wait_for_function('() => Math.abs(scrollY - 600) <= 2')
            except Exception as error:
                state = page.evaluate('''() => ({scrollY, mode: history.scrollRestoration,
                    documentHeight: document.scrollingElement.scrollHeight, viewportHeight: innerHeight})''')
                raise AssertionError(f'Expected Transaksi at 600px (±2px), observed {state}') from error

        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        at(page, 'Ringkasan', '', '.balance-card')
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
        expect(month).to_have_value('2026-10')
        page.evaluate('window.scrollTo(0, 600)')
        page.wait_for_function('() => scrollY === 600')
        # Left by the navigation button, returned to by Back.
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        at(page, 'Ringkasan', '', '.balance-card')
        month.select_option('2026-09')
        page.go_back()
        transaksi_as_left()
        # Left by Back, returned to by Forward.
        page.go_back()
        at(page, 'Ringkasan', '', '.balance-card')
        month.select_option('2026-08')
        page.go_forward()
        transaksi_as_left()

        # Moving between pages reads only.
        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'Navigation changed the ledger'

        # While a save is running the page stays: Back and a typed address are put back, and the save finishes once.
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
        holder = another_page(context)
        try:
            holder.goto(args.url, wait_until='networkidle')
            # A second tab of the same profile holds the ledger's lock, so the save below has to wait.
            holder.evaluate('''(name) => new Promise(held => { navigator.locks.request(name, () => new Promise(release => {
                window.__release = release; held(true); })); })''', 'uangku:v1:coordinated-write')
            page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
            dialog = page.get_by_role('dialog')
            dialog.get_by_label('Dompet', exact=True).select_option('bank')
            dialog.get_by_label('Nominal', exact=True).fill('7')
            dialog.get_by_label(re.compile('Keterangan')).fill('Synthetic saved while Back was pressed')
            dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
            page.evaluate('''() => { window.__moves = 0; for (const type of ['popstate', 'hashchange']) addEventListener(type, () => { window.__moves += 1; }); }''')
            for leave in ('history.back()', "location.hash = '#/dompet'"):
                seen = page.evaluate('window.__moves')
                page.evaluate(leave)
                page.wait_for_function('(seen) => window.__moves > seen', arg=seen)
                page.wait_for_function("() => location.hash === '#/transaksi'")
                at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
                expect(dialog).to_be_visible()
                assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'The waiting save was written early'
            holder.evaluate('window.__release()')
            expect(page.get_by_role('dialog')).to_have_count(0)
            at(page, 'Transaksi', '#/transaksi', '.transactions-table tbody tr')
            saved = json.loads(page.evaluate('(key)=>localStorage.getItem(key)', KEY))['state']['entries']
            assert [entry['note'] for entry in saved if entry['note'].startswith('Synthetic saved while')] == ['Synthetic saved while Back was pressed']
            assert len(saved) == len(fixture()['state']['entries']) + 1
        finally:
            holder.close()
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def dialog_back_case(browser, args, output, mobile):
    """MW-113b: an open dialog has a history entry of its own; Back closes it through the discard question."""
    label = 'dialog-back-mobile' if mobile else 'dialog-back-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    dialogs = page.get_by_role('dialog')
    on_entry = '() => !!(history.state && history.state.uangkuDialog)'

    def at(name, address):
        expect(page.locator('.breadcrumb strong')).to_have_text(name)
        assert page.evaluate('location.hash') == address, page.evaluate('location.href')

    def record():
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        expect(dialogs).to_have_count(1)
        page.wait_for_function(on_entry)
        return page.get_by_role('dialog')

    def back():
        # The dialog's entry has the page's own address, so this is the History API's Back, as in MW-113a's note.
        page.evaluate('history.back()')

    try:
        page.goto(args.url, wait_until='networkidle')
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        at('Transaksi', '#/transaksi')
        entries = page.evaluate('history.length')

        # An untouched dialog: Back closes it and the page stays.
        opener = page.get_by_role('button', name='Catat transaksi', exact=True).first
        opener.focus()
        opener.press('Enter')
        expect(dialogs).to_have_count(1)
        page.wait_for_function(on_entry)
        assert page.evaluate('history.length') == entries + 1
        at('Transaksi', '#/transaksi')
        back()
        expect(dialogs).to_have_count(0)
        at('Transaksi', '#/transaksi')
        expect(opener).to_be_focused()

        # A filled form: Back asks first, and what was typed is still there afterwards.
        dialog = record()
        dialog.get_by_label('Nominal', exact=True).fill('7')
        dialog.get_by_label(re.compile('Keterangan')).fill('Synthetic back draft')
        # A push after Back would truncate the forward entry and leave history.length unchanged.
        page.evaluate('''() => {
            window.__dialogPushes = 0;
            const push = history.pushState.bind(history);
            history.pushState = (...args) => { window.__dialogPushes++; return push(...args); };
        }''')
        back()
        expect(page.get_by_role('dialog', name='Buang isian transaksi?', exact=True)).to_be_visible()
        page.get_by_role('button', name='Lanjut mengisi', exact=True).click()
        expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('7')
        expect(dialog.get_by_label(re.compile('Keterangan'))).to_have_value('Synthetic back draft')
        # The dialog is back on the entry it had; nothing was added to the history.
        page.wait_for_function(on_entry)
        assert page.evaluate('history.length') == entries + 1
        assert page.evaluate('window.__dialogPushes') == 0, 'The discarded forward entry was replaced with a new one'
        back()
        expect(page.get_by_role('dialog', name='Buang isian transaksi?', exact=True)).to_be_visible()
        page.get_by_role('button', name='Buang isian', exact=True).click()
        expect(dialogs).to_have_count(0)
        at('Transaksi', '#/transaksi')

        # Dialogs closed by their own button: three rounds add one entry in all, and one Back still leaves the page.
        for _ in range(3):
            dialog = record()
            dialog.get_by_role('button', name='Batal', exact=True).click()
            expect(dialogs).to_have_count(0)
        assert page.evaluate('history.length') == entries + 1
        back()
        at('Ringkasan', '')
        page.go_forward()
        at('Transaksi', '#/transaksi')
        # Forward once more reaches the entry the dialogs used: no dialog comes back, and the page is the same.
        page.evaluate('history.forward()')
        page.wait_for_function(on_entry)
        expect(dialogs).to_have_count(0)
        at('Transaksi', '#/transaksi')

        # One dialog replaced by another keeps the entry: Back from Kelola mata uang returns to the wallet form.
        nav.get_by_role('button', name='Dompet', exact=True).click()
        at('Dompet', '#/dompet')
        entries = page.evaluate('history.length')
        page.get_by_role('button', name='Tambah dompet', exact=True).first.click()
        wallet = page.get_by_role('dialog', name='Tambah dompet', exact=True)
        expect(wallet).to_be_visible()
        page.wait_for_function(on_entry)
        wallet.get_by_role('button', name='Mata uang lain…', exact=True).click()
        expect(page.get_by_role('dialog', name='Kelola mata uang', exact=True)).to_be_visible()
        page.wait_for_function(on_entry)
        assert page.evaluate('history.length') == entries + 1
        back()
        expect(wallet).to_be_visible()
        expect(dialogs).to_have_count(1)
        page.wait_for_function(on_entry)
        back()
        expect(dialogs).to_have_count(0)
        at('Dompet', '#/dompet')

        # Wallets use the shared discard guard. Back while it asks means keep editing, with the draft and focus intact.
        wallet_opener = page.get_by_role('button', name='Tambah dompet', exact=True).first
        wallet_opener.focus()
        wallet_opener.press('Enter')
        expect(wallet).to_be_visible()
        page.wait_for_function(on_entry)
        name = wallet.get_by_label('Nama dompet', exact=True)
        name.fill('Synthetic wallet draft')
        back()
        question = wallet.get_by_role('alertdialog', name='Buang perubahan?', exact=True)
        expect(question.get_by_role('button', name='Lanjut mengisi', exact=True)).to_be_focused()
        page.wait_for_function(on_entry)
        back()
        expect(question).to_have_count(0)
        expect(name).to_have_value('Synthetic wallet draft')
        expect(name).to_be_focused()
        page.wait_for_function(on_entry)
        back()
        question.get_by_role('button', name='Buang perubahan', exact=True).click()
        expect(dialogs).to_have_count(0)
        expect(wallet_opener).to_be_focused()
        at('Dompet', '#/dompet')

        # A reload with a dialog open: the page stays, the dialog is gone, and one Back leaves the page.
        page.get_by_role('button', name='Tambah dompet', exact=True).first.click()
        expect(wallet).to_be_visible()
        page.wait_for_function(on_entry)
        page.reload(wait_until='networkidle')
        expect(dialogs).to_have_count(0)
        at('Dompet', '#/dompet')
        back()
        at('Transaksi', '#/transaksi')
        # A reload right after a dialog closes is not cut short by anything the dialog left behind.
        record().get_by_role('button', name='Batal', exact=True).click()
        page.reload(wait_until='networkidle')
        at('Transaksi', '#/transaksi')

        # A direct visit has no earlier page. After Back runs out of history, the next navigation still writes its URL.
        direct = another_page(context)
        try:
            # Replace the tab's initial about:blank too, so Back really has nowhere else to go.
            direct.evaluate('(url) => location.replace(url)', args.url)
            direct.get_by_role('button', name='Catat transaksi', exact=True).first.wait_for()
            assert direct.evaluate('history.length') == 1
            direct.get_by_role('button', name='Catat transaksi', exact=True).first.click()
            direct.wait_for_function(on_entry)
            direct.get_by_role('dialog').get_by_role('button', name='Batal', exact=True).click()
            expect(direct.get_by_role('dialog')).to_have_count(0)
            # Let the close's queued timer finish before Back, as when the user pauses after closing.
            direct.evaluate('() => new Promise(resolve => setTimeout(resolve, 50))')
            direct.evaluate('history.back()')
            direct.wait_for_function('() => !!history.state?.uangkuUnder')
            direct.locator('.mobile-nav' if mobile else '.sidebar').get_by_role('button', name='Transaksi', exact=True).click()
            expect(direct.locator('.breadcrumb strong')).to_have_text('Transaksi')
            assert direct.evaluate('location.hash') == '#/transaksi', direct.url
        finally:
            direct.close()

        # Two Back calls can cancel the keeper's forward move, or reach the preceding document.
        # Both documents show Transaksi. Moving on must still write the URL and leave a working Back.
        page.goto(args.url + '?dialog-back#/transaksi', wait_until='networkidle')
        record().get_by_label('Nominal', exact=True).fill('7')
        page.evaluate("""() => {
            addEventListener('popstate', () => { window.__dialogBackSeen = true; }, {once: true});
            history.back();
            history.back();
        }""")
        page.wait_for_function("() => location.search !== '?dialog-back' || window.__dialogBackSeen")
        if page.evaluate("location.search === '?dialog-back'"):
            discard = page.get_by_role('button', name='Buang isian', exact=True)
            if not discard.is_visible():
                dialogs.get_by_role('button', name='Batal', exact=True).click()
            discard.click()
        expect(dialogs).to_have_count(0)
        at('Transaksi', '#/transaksi')
        previous = page.url
        nav.get_by_role('button', name='Dompet', exact=True).click()
        at('Dompet', '#/dompet')
        page.go_back()
        expect(page).to_have_url(previous)
        at('Transaksi', '#/transaksi')

        # Opening and closing dialogs reads only.
        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'A dialog closed by Back changed the ledger'
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def unload_warning_case(browser, args, output, mobile):
    """MW-113c: closing or reloading the tab asks first while a form holds something typed."""
    label = 'unload-warning-mobile' if mobile else 'unload-warning-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    dialogs = page.get_by_role('dialog')
    # What the browser reads to decide whether to ask: did a listener cancel `beforeunload`?
    warns = "() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; }"
    try:
        page.goto(args.url, wait_until='networkidle')
        assert page.evaluate(warns) is False, 'A page without a form warned'
        # The transaction form: silent while untouched, warns once something is typed.
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_label('Nominal', exact=True)).to_be_visible()
        assert page.evaluate(warns) is False, 'An untouched transaction form warned'
        # Template names can be the only value changed. The suggested/existing name itself is clean.
        dialog.get_by_role('button', name='Simpan sebagai template', exact=True).click()
        name = dialog.get_by_label('Nama template', exact=True)
        suggested = name.input_value()
        assert page.evaluate(warns) is False, 'The suggested template name warned'
        name.fill('Synthetic template')
        assert page.evaluate(warns) is True, 'A new template name did not warn'
        name.fill(suggested)
        assert page.evaluate(warns) is False, 'Restoring the suggested name still warned'
        name.fill('Synthetic template')
        dialog.get_by_role('button', name='Simpan template', exact=True).click()
        expect(name).to_have_count(0)
        assert page.evaluate(warns) is False, 'A saved template name still warned'
        dialog.get_by_role('button', name='Kelola template', exact=True).click()
        dialog.get_by_role('button', name='Ganti nama template Synthetic template', exact=True).click()
        renamed = dialog.get_by_label('Nama baru untuk template Synthetic template', exact=True)
        assert page.evaluate(warns) is False, 'The existing template name warned'
        renamed.fill('Synthetic rename')
        assert page.evaluate(warns) is True, 'An edited template name did not warn'
        renamed.press('Escape')
        expect(renamed).to_have_count(0)
        assert page.evaluate(warns) is False, 'A cancelled template rename still warned'
        dialog.get_by_label('Nominal', exact=True).fill('7')
        assert page.evaluate(warns) is True, 'A filled transaction form did not warn'
        if browser_name() == 'chromium':
            # The real thing: the browser's own question appears, and staying keeps the form as it was.
            seen = []
            def stay(prompt):
                seen.append(prompt.type)
                prompt.dismiss()
            page.on('dialog', stay)
            page.close(run_before_unload=True)
            page.wait_for_timeout(500)
            page.remove_listener('dialog', stay)
            assert seen == ['beforeunload'], seen
            assert not page.is_closed()
            expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('7')
        dialog.get_by_role('button', name='Batal', exact=True).click()
        page.get_by_role('button', name='Buang isian', exact=True).click()
        expect(dialogs).to_have_count(0)
        assert page.evaluate(warns) is False, 'A discarded transaction form still warned'

        # The forms that share the discard question (wallet, currencies, categories) warn the same way.
        nav.get_by_role('button', name='Dompet', exact=True).click()
        page.get_by_role('button', name='Tambah dompet', exact=True).first.click()
        wallet = page.get_by_role('dialog', name='Tambah dompet', exact=True)
        expect(wallet.get_by_label('Nama dompet', exact=True)).to_be_visible()
        assert page.evaluate(warns) is False, 'An untouched wallet form warned'
        wallet.get_by_label('Nama dompet', exact=True).fill('Synthetic unload')
        assert page.evaluate(warns) is True, 'A filled wallet form did not warn'
        wallet.get_by_role('button', name='Batal', exact=True).click()
        wallet.get_by_role('button', name='Buang perubahan', exact=True).click()
        expect(dialogs).to_have_count(0)
        assert page.evaluate(warns) is False, 'A discarded wallet form still warned'

        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'The warning changed the ledger'
        assert not errors, errors
        return {'name': label, 'status': 'passed', 'browser_prompt_checked': browser_name() == 'chromium'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def saved_elsewhere_case(browser, args, output, mobile):
    """MW-115: a transaction saved outside the month on screen says where it went and offers to show it."""
    label = 'saved-elsewhere-mobile' if mobile else 'saved-elsewhere-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    dialogs = page.get_by_role('dialog')
    toast = page.locator('.toast')
    scope = page.get_by_test_id('history-scope')
    rows = page.locator('.transactions-table tbody tr')

    def record(note, date):
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Dompet', exact=True).select_option('bank')
        dialog.get_by_label('Nominal', exact=True).fill('7')
        dialog.get_by_label(re.compile('Keterangan')).fill(note)
        if date:
            dialog.get_by_label('Tanggal', exact=True).fill(date)
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialogs).to_have_count(0)

    def stored_dates():
        return page.evaluate('(key) => Object.fromEntries(JSON.parse(localStorage.getItem(key)).state.entries'
                             '.filter(entry => entry.note.startsWith("Synthetic elsewhere")).map(entry => [entry.note, entry.date]))', KEY)

    try:
        page.goto(args.url, wait_until='networkidle')
        nav.get_by_role('button', name='Transaksi', exact=True).click()
        expect(scope).to_contain_text('Oktober 2026')

        # Dated in the month on screen: the usual words, no button, and the row is there.
        record('Synthetic elsewhere same month', '')
        expect(toast).to_have_text('Transaksi tersimpan.')
        expect(toast.get_by_role('button', name='Lihat', exact=True)).to_have_count(0)
        expect(rows.filter(has_text='Synthetic elsewhere same month')).to_have_count(1)

        # A receipt from the previous save clears when a new dialog opens.
        transfer = page.get_by_role('button', name='Pindah uang', exact=True).first
        transfer.click()
        expect(dialogs).to_be_visible()
        expect(toast).to_have_count(0, timeout=1_000)
        dialogs.get_by_role('button', name='Tutup', exact=True).click()

        # Lihat clears a filter that would hide this expense even in its destination month.
        type_filter = page.get_by_label('Filter jenis transaksi', exact=True)
        type_filter.select_option('income')
        record('Synthetic elsewhere march', '2025-03-15')
        expect(toast).to_contain_text('Tersimpan di Maret 2025.')
        expect(rows.filter(has_text='Synthetic elsewhere march')).to_have_count(0)
        expect(scope).to_contain_text('Oktober 2026')
        toast.get_by_role('button', name='Lihat', exact=True).click()
        expect(toast).to_have_count(0)
        expect(scope).to_contain_text('Maret 2025')
        expect(type_filter).to_have_value('all')
        expect(rows.filter(has_text='Synthetic elsewhere march')).to_have_count(1)
        expect(scope).to_contain_text('1 transaksi')

        # An edit that moves the row to another month: the toast names it, and focus goes to the list's status line
        # instead of being left on the page body.
        page.get_by_role('button', name=re.compile('^Ubah .*Synthetic elsewhere march')).first.click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Tanggal', exact=True).fill('2025-01-20')
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialogs).to_have_count(0)
        expect(toast).to_contain_text('Tersimpan di Januari 2025.')
        expect(toast.get_by_role('button', name='Lihat', exact=True)).to_be_visible()
        expect(rows.filter(has_text='Synthetic elsewhere march')).to_have_count(0)
        expect(scope).to_be_focused()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'The toast with a button widened the page'
        toast.screenshot(path=str(output / f'{label}-toast.png'))

        # From Ringkasan the same toast leads to the row on Transaksi.
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Ringkasan')
        record('Synthetic elsewhere from overview', '2025-02-10')
        expect(toast).to_contain_text('Tersimpan di Februari 2025.')
        toast.get_by_role('button', name='Lihat', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Transaksi')
        expect(scope).to_contain_text('Februari 2025')
        expect(rows.filter(has_text='Synthetic elsewhere from overview')).to_have_count(1)

        # Exactly what was typed is what was stored.
        assert stored_dates() == {'Synthetic elsewhere same month': '2026-10-31', 'Synthetic elsewhere march': '2025-01-20',
                                  'Synthetic elsewhere from overview': '2025-02-10'}, stored_dates()
        # A same-currency transfer can leave the selected wallet's month even though its other leg stays in it.
        page.get_by_label('Periode transaksi', exact=True).select_option('2026-10')
        page.get_by_label('Dompet riwayat', exact=True).select_option('cash')
        page.get_by_role('button', name='Pindah uang', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Dari dompet', exact=True).select_option('bank')
        dialog.get_by_label('Ke dompet', exact=True).select_option('cash')
        dialog.get_by_role('button', name='Tanggal masuk berbeda?', exact=True).click()
        dialog.get_by_label('Tanggal debit', exact=True).fill('2026-10-31')
        dialog.get_by_label('Tanggal kredit', exact=True).fill('2026-11-01')
        dialog.get_by_label('Nominal yang keluar', exact=True).fill('7')
        dialog.get_by_label(re.compile('Keterangan')).fill('Synthetic split transfer')
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialogs).to_have_count(0)
        expect(rows.filter(has_text='Synthetic split transfer')).to_have_count(0)
        expect(toast).to_contain_text('Transfer tersimpan di November 2026.')
        toast.get_by_role('button', name='Lihat', exact=True).click()
        expect(scope).to_contain_text('November 2026')
        expect(page.get_by_label('Dompet riwayat', exact=True)).to_have_value('all')
        expect(rows.filter(has_text='Synthetic split transfer')).to_have_count(1)

        # A persistent error from an unreadable backup stays available in the next dialog.
        with page.expect_file_chooser() as pending:
            backup_action(page, 'Pulihkan cadangan').click()
        pending.value.set_files({'name': 'synthetic-invalid.json', 'mimeType': 'application/json', 'buffer': b'{'})
        error = page.get_by_role('alert').filter(has_text='File ini bukan cadangan Uangku')
        expect(error).to_be_visible()
        transfer.click()
        expect(dialogs).to_be_visible()
        expect(error).to_be_visible()
        error.get_by_text('Detail teknis', exact=True).click()
        expect(error.locator('details')).to_have_attribute('open', '')
        error.get_by_role('button', name='Tutup pemberitahuan').click()
        dialogs.get_by_role('button', name='Tutup', exact=True).click()
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


ROW_ON_SCREEN_JS = """(row) => { const box = row.getBoundingClientRect();
 const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
 return box.height > 0 && box.top >= 0 && box.bottom <= innerHeight && row.contains(hit); }"""


def saved_page_case(browser, args, output, mobile):
    """MW-165: Lihat opens the page of the list that holds the saved transaction, and brings its row on screen.

    The fixture has 67 IDR rows in October 2026: two pages of 50, so a row dated early in the month is on page 2."""
    label = 'saved-page-mobile' if mobile else 'saved-page-desktop'
    data = fixture()
    # Older backups accept identifiers containing NUL. CSS selectors cannot represent this character.
    next(entry for entry in data['state']['entries'] if entry['id'] == 'old')['id'] = 'old\x00row'
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    dialogs = page.get_by_role('dialog')
    toast = page.locator('.toast')
    scope = page.get_by_test_id('history-scope')
    rows = page.locator('.transactions-table tbody tr')
    paging = page.get_by_role('navigation', name='Halaman riwayat', exact=True).get_by_role('status')
    month = page.get_by_role('group', name='Periode laporan', exact=True).get_by_role('combobox')

    def record(note, date, again=False):
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Dompet', exact=True).select_option('bank')
        dialog.get_by_label('Nominal', exact=True).fill('7')
        dialog.get_by_label(re.compile('Keterangan')).fill(note)
        dialog.get_by_label('Tanggal', exact=True).fill(date)
        dialog.get_by_role('button', name='Simpan & catat lagi' if again else 'Simpan transaksi', exact=True).click()
        if not again:
            expect(dialogs).to_have_count(0)

    def see(note, pages):
        """Lihat, then: October 2026 without filters, on the page given, with this row in the list and on screen."""
        toast.get_by_role('button', name='Lihat', exact=True).click()
        expect(toast).to_have_count(0)
        expect(page.locator('.breadcrumb strong')).to_have_text('Transaksi')
        expect(scope).to_contain_text('Oktober 2026')
        expect(page.get_by_label('Dompet riwayat', exact=True)).to_have_value('all')
        expect(paging).to_have_text(pages)
        row = rows.filter(has_text=note)
        expect(row).to_have_count(1)
        # In the viewport and not under the fixed navigation: the point in its middle hits the row itself.
        page.wait_for_function(ROW_ON_SCREEN_JS, arg=row.element_handle())
        return row

    try:
        page.goto(args.url, wait_until='networkidle')
        # A row that another tab removes before Lihat is pressed is not in the list Lihat opens: page 1 stays and no
        # place is guessed for it. The balance on Ringkasan tells when this tab has taken the other tab's change over.
        other = another_page(context)
        other.goto(args.url + '#/transaksi', wait_until='networkidle')
        other.get_by_label('Cari transaksi', exact=True).fill('Synthetic page removed')
        month.select_option('2025-01')
        balance = '() => document.querySelector(".balance-card").innerText'
        before = page.evaluate(balance)
        record('Synthetic page removed', '2026-10-01')
        expect(toast).to_contain_text('Tersimpan di Oktober 2026.')
        assert page.evaluate(balance) != before, 'The balance on Ringkasan does not show the saved row'
        other.get_by_role('button', name='Ubah Synthetic page removed', exact=True).click()
        other.get_by_role('dialog').get_by_role('button', name='Hapus', exact=True).click()
        other.get_by_role('dialog').get_by_role('button', name='Hapus transaksi', exact=True).click()
        expect(other.locator('.toast')).to_contain_text('Transaksi dihapus')
        after_deletion = other.evaluate('(key) => localStorage.getItem(key)', KEY)
        page.wait_for_function('(text) => document.querySelector(".balance-card").innerText === text', arg=before)
        other.close()
        toast.get_by_role('button', name='Lihat', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Transaksi')
        expect(scope).to_contain_text('Oktober 2026')
        expect(paging).to_have_text('1–50 dari 67 · Halaman 1 dari 2')
        expect(rows.filter(has_text='Synthetic page removed')).to_have_count(0)
        assert page.evaluate('scrollY') == 0, 'The list moved for a row that is not in it'
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == after_deletion, 'Lihat wrote to the ledger'

        # The oldest row of the month, saved from another month: it is on page 2, far down the list.
        month.select_option('2025-01')
        expect(scope).to_contain_text('Januari 2025')
        record('Synthetic page oldest', '2026-10-01')
        expect(toast).to_contain_text('Tersimpan di Oktober 2026.')
        row = see('Synthetic page oldest', '51–68 dari 68 · Halaman 2 dari 2')
        row.screenshot(path=str(output / f'{label}-row.png'))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Showing the row widened the page'
        # The pager still works from the page Lihat opened.
        page.get_by_role('button', name='Halaman sebelumnya', exact=True).click()
        expect(paging).to_have_text('1–50 dari 68 · Halaman 1 dari 2')
        expect(rows.filter(has_text='Synthetic page oldest')).to_have_count(0)

        # A row that belongs on page 1 opens page 1: the page is the row's own, not the last one. The page is counted
        # in the order Lihat leaves the list in (newest first), not the order chosen before it.
        month.select_option('2025-01')
        order = page.get_by_label('Urutan transaksi', exact=True)
        order.select_option('oldest')
        record('Synthetic page newest', '2026-10-31')
        expect(toast).to_contain_text('Tersimpan di Oktober 2026.')
        see('Synthetic page newest', '1–50 dari 69 · Halaman 1 dari 2')
        expect(order).to_have_value('newest')

        # From Ringkasan: the page changes too, and the list still opens on the row's page.
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Ringkasan')
        month.select_option('2025-01')
        record('Synthetic page from overview', '2026-10-02')
        expect(toast).to_contain_text('Tersimpan di Oktober 2026.')
        see('Synthetic page from overview', '51–70 dari 70 · Halaman 2 dari 2')

        # A transfer debited in September and credited in October, saved while the receiving wallet is selected:
        # Lihat opens October for every wallet, where the transfer sorts by its 1 October credit on page 2.
        month.select_option('2025-01')
        page.get_by_label('Dompet riwayat', exact=True).select_option('cash')
        page.get_by_role('button', name='Pindah uang', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Dari dompet', exact=True).select_option('bank')
        dialog.get_by_label('Ke dompet', exact=True).select_option('cash')
        dialog.get_by_role('button', name='Tanggal masuk berbeda?', exact=True).click()
        dialog.get_by_label('Tanggal debit', exact=True).fill('2026-09-30')
        dialog.get_by_label('Tanggal kredit', exact=True).fill('2026-10-01')
        dialog.get_by_label('Nominal yang keluar', exact=True).fill('7')
        dialog.get_by_label(re.compile('Keterangan')).fill('Synthetic page transfer')
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialogs).to_have_count(0)
        expect(toast).to_contain_text('Transfer tersimpan di Oktober 2026.')
        see('Synthetic page transfer', '51–71 dari 71 · Halaman 2 dari 2')

        # Simpan & catat lagi names the month but offers no Lihat; the form stays open.
        month.select_option('2025-01')
        record('Synthetic page again', '2026-10-03', again=True)
        receipt = dialogs.get_by_role('status').filter(has_text='Tersimpan di Oktober 2026. Lanjut catat berikutnya.')
        expect(receipt).to_be_visible()
        expect(page.get_by_role('button', name='Lihat', exact=True)).to_have_count(0)
        expect(dialogs).to_have_count(1)
        # The repeat form restores focus on the next animation frame. Escape reaches
        # the dialog only after focus has returned from the disabled submit button.
        amount = dialogs.get_by_label('Nominal', exact=True)
        expect(amount).to_have_value('')
        expect(amount).to_be_focused()
        page.keyboard.press('Escape')
        expect(dialogs).to_have_count(0)
        expect(scope).to_contain_text('Januari 2025')

        # Edit an existing row with a legacy id, then follow it to page 2 of its new month.
        page.get_by_role('button', name='Ubah Synthetic older history', exact=True).click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Tanggal', exact=True).fill('2026-10-01')
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialogs).to_have_count(0)
        see('Synthetic older history', '51–73 dari 73 · Halaman 2 dari 2')

        # Exactly what was typed is what was stored, both dates of the transfer included.
        document = stored_document(page, KEY)
        saved = {entry['note']: entry for entry in document['state']['entries'] if entry['note'].startswith('Synthetic page')}
        assert {note: entry['date'] for note, entry in saved.items()} == {
            'Synthetic page oldest': '2026-10-01', 'Synthetic page newest': '2026-10-31', 'Synthetic page again': '2026-10-03',
            'Synthetic page from overview': '2026-10-02', 'Synthetic page transfer': '2026-09-30'}, saved
        posting = [row for row in document['metadata']['transfers'] if row['entryId'] == saved['Synthetic page transfer']['id']]
        assert [(row['sourceDate'], row['destinationDate']) for row in posting] == [('2026-09-30', '2026-10-01')], posting
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def repeat_entry_close_case(browser, args, output, width):
    label = f'repeat-entry-close-{width}'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, True, raw)
    try:
        page.set_viewport_size({'width': width, 'height': 844})
        page.goto(args.url, wait_until='networkidle')
        page.get_by_label('Bulan laporan', exact=True).select_option('2025-01')
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Dompet', exact=True).select_option('bank')
        amount = dialog.get_by_label('Nominal', exact=True)
        amount.fill('7')
        note = 'Synthetic repeat entry'
        dialog.get_by_label(re.compile('Keterangan')).fill(note)
        again = dialog.get_by_role('button', name='Simpan & catat lagi', exact=True)
        again.click()
        receipt = page.get_by_role('status').filter(has_text='Tersimpan di Oktober 2026. Lanjut catat berikutnya.')
        expect(receipt).to_be_visible()
        expect(amount).to_have_value('')
        expect(amount).to_be_focused()
        if width == 390:
            # Dismissing just the receipt leaves the form ready to record a second transaction.
            receipt.get_by_role('button', name='Tutup pemberitahuan', exact=True).click()
            expect(receipt).to_have_count(0)
            amount.fill('8')
            dialog.get_by_label(re.compile('Keterangan')).fill(note)
            again.click()
            expect(receipt).to_be_visible()
        # An ordinary click must reach the header while the save receipt is still on screen.
        dialog.get_by_role('button', name='Tutup', exact=True).click(timeout=1_000)
        expect(dialog).to_have_count(0)
        stored = stored_document(page)
        amounts = sorted(entry['amount'] for entry in stored['state']['entries'] if entry['note'] == note)
        assert amounts == ([700, 800] if width == 390 else [700]), amounts
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def quick_entry_case(browser, args, output, mobile):
    """MW-185a: a #/catat address opens a filled form, records nothing by itself, and is not reopened by a reload."""
    label = 'quick-entry-mobile' if mobile else 'quick-entry-desktop'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    try:
        page.goto(args.url + '#/catat?jenis=keluar&nominal=25&kategori=belanja&catatan=Kopi%20sintetis&dompet=synthetic+try',
                  wait_until='networkidle')
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_test_id('quick-entry-notice')).to_have_text(
            'Formulir diisi dari alamat Catat cepat dengan tanggal hari ini. Belum ada yang dicatat; periksa lalu simpan.')
        expect(dialog.get_by_label('Dompet', exact=True)).to_have_value('try-bank')
        expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('25')
        expect(dialog.get_by_label(re.compile('Keterangan'))).to_have_value('Kopi sintetis')
        assert '#/catat' not in page.url, page.url
        before = stored_document(page)
        assert not any(entry['note'] == 'Kopi sintetis' for entry in before['state']['entries'])
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialog).to_have_count(0)
        saved = [entry for entry in stored_document(page)['state']['entries'] if entry['note'] == 'Kopi sintetis']
        assert [(entry['type'], entry['walletId'], entry['amount'], entry['category']) for entry in saved] == [('expense', 'try-bank', 2500, 'Belanja')], saved
        page.reload(wait_until='networkidle')
        expect(page.get_by_role('dialog')).to_have_count(0)
        # A shortcut opened while the app is already on screen arrives as a hash change.
        page.evaluate("() => { location.hash = '#/catat?jenis=masuk&nominal=abc&dompet=Tidak%20ada'; }")
        notice = page.get_by_role('dialog').get_by_test_id('quick-entry-notice')
        expect(notice).to_contain_text('Dompet “Tidak ada” tidak ditemukan. Periksa dompet sebelum menyimpan.')
        expect(notice).to_contain_text('Nominal “abc” belum bisa dibaca. Isi nominal di formulir.')
        expect(page.get_by_role('dialog').get_by_label('Nominal', exact=True)).to_have_value('')
        page.get_by_role('dialog').get_by_role('button', name='Tutup', exact=True).click()
        # The filled form counts as unsaved input, so closing may ask first.
        discard = page.get_by_role('button', name='Buang isian', exact=True)
        page.wait_for_timeout(300)
        if discard.count():
            discard.click()
        expect(page.get_by_role('dialog')).to_have_count(0)
        assert len(stored_document(page)['state']['entries']) == len(before['state']['entries']) + 1
        # MW-185b: the Panduan copies the address of this copy, so it never has to be typed.
        stored = page.evaluate('(key) => localStorage.getItem(key)', KEY)
        page.evaluate("() => { location.hash = '#/panduan'; }")
        copy = page.get_by_test_id('quick-entry-copy')
        copy.scroll_into_view_if_needed()
        page.evaluate("""Object.defineProperty(navigator, 'clipboard', { configurable: true,
          value: { writeText: async (text) => { window.__copied = text; } } })""")
        copy.get_by_role('button', name='Salin alamat pengeluaran', exact=True).click()
        expected = page.evaluate('location.origin + location.pathname') + '#/catat?jenis=keluar'
        expect(copy.get_by_role('status')).to_contain_text('Alamat pengeluaran disalin.')
        assert page.evaluate('window.__copied') == expected, page.evaluate('window.__copied')
        page.evaluate("""Object.defineProperty(navigator, 'clipboard', { configurable: true,
          value: { writeText: async () => { throw new DOMException('Denied', 'NotAllowedError'); } } })""")
        copy.get_by_role('button', name='Salin alamat pemasukan', exact=True).click()
        expect(copy.get_by_role('status')).to_contain_text('Salin manual alamat pemasukan')
        manual = copy.get_by_label('Alamat Catat cepat pemasukan', exact=True)
        expect(manual).to_have_value(expected.replace('keluar', 'masuk'))
        expect(manual).to_have_attribute('readonly', '')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == stored, 'Copying changed saved data'
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def receipt_keyboard_case(browser, args, output, mobile):
    data = fixture()
    data['state']['entries'] = []
    data['state']['wallets'] = data['state']['wallets'][:1]
    context, page, errors = storage_page(browser, mobile, json.dumps(data))
    try:
        page.goto(args.url, wait_until='networkidle')
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        dialog = page.get_by_role('dialog')
        amount = dialog.get_by_label('Nominal', exact=True)
        for wait_first in (True, False):
            amount.fill('7')
            dialog.get_by_role('button', name='Simpan & catat lagi', exact=True).click()
            dismiss = dialog.get_by_role('button', name='Tutup pemberitahuan', exact=True)
            expect(amount).to_be_focused()
            # Reach the receipt with the keyboard just as a user can while it is being announced.
            for _ in range(30):
                if dismiss.evaluate('(el) => document.activeElement === el'):
                    break
                page.keyboard.press('Shift+Tab')
            expect(dismiss).to_be_focused()
            if wait_first:
                # MW-294: while focus is on the receipt it does not run out, so it is still there to close.
                page.clock.fast_forward(5_500)
                expect(dismiss).to_be_focused()
            page.keyboard.press('Enter')
            expect(dismiss).to_have_count(0)
            expect(amount).to_be_focused(timeout=1_000)
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)

        # With only one wallet, opening the wallet form produces a fresh explanation.
        page.get_by_role('button', name='Pindah uang', exact=True).first.click()
        expect(page.get_by_role('dialog', name='Tambah dompet', exact=True)).to_be_visible()
        expect(page.get_by_text('Transfer membutuhkan dua dompet.', exact=True)).to_be_visible(timeout=1_000)
        assert not errors, errors
        return {'name': 'receipt-keyboard', 'status': 'passed'}
    except Exception:
        page.screenshot(path=str(output / 'receipt-keyboard-failure.png'), full_page=True)
        raise
    finally:
        context.close()


def statement_fixture(period_end):
    """A bank wallet kept from one stored statement that ends on `period_end`, and a wallet without statements."""
    return {'app': 'uangku', 'version': 1, 'demo': False, 'state': {'version': 1,
        'wallets': [{'id': 'bank', 'name': 'Synthetic statement bank', 'currency': 'TRY', 'kind': 'bank', 'openingBalance': 12_000},
                    {'id': 'manual', 'name': 'Synthetic manual wallet', 'currency': 'TRY', 'kind': 'bank', 'openingBalance': 0}],
        'entries': [{'id': 'source-out', 'date': period_end, 'type': 'expense', 'walletId': 'bank', 'amount': 1000,
                     'category': 'Belanja', 'note': 'Synthetic statement row', 'sourceKey': 'ziraat:0000000000000001'},
                    {'id': 'manual-old', 'date': '2026-01-05', 'type': 'expense', 'walletId': 'manual', 'amount': 500,
                     'category': 'Belanja', 'note': 'Synthetic old manual row'}]},
        'metadata': {'policy': 'unverified-unless-linked',
            'facts': [{'id': 'synthetic-fact', 'walletId': 'bank', 'currency': 'TRY', 'postedOn': period_end, 'signedAmount': -1000,
                       'balanceAfter': 11_000, 'description': 'SYNTHETIC STATEMENT ROW', 'reference': 'SYN-STATEMENT-1',
                       'fingerprintVersion': 'ziraat-v1', 'fingerprint': 'ziraat:0000000000000001'}],
            'links': [{'entryId': 'source-out', 'source': 'synthetic-fact'}],
            'statements': [{'id': 'synthetic-statement', 'walletId': 'bank', 'currency': 'TRY', 'periodStart': period_end,
                            'periodEnd': period_end, 'openingBalance': 12_000, 'closingBalance': 11_000, 'rowIds': ['synthetic-fact']}]}}


def statement_reminder_case(browser, args, output, mobile):
    """MW-129c: on Ringkasan, a wallet whose stored statements stop before last month began gets a reminder.

    The clock is fixed on 31 Oct 2026, so last month began on 1 Sep."""
    label = 'statement-reminder-mobile' if mobile else 'statement-reminder-desktop'

    def opened(data):
        raw = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
        context, page, errors = storage_page(browser, mobile, raw)
        page.goto(args.url, wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        return raw, context, page, errors

    def back_up(page):
        # One box at a time: the backup reminder goes first. A backup of what is stored satisfies it.
        backup = page.get_by_test_id('backup-reminder')
        expect(backup).to_be_visible()
        expect(page.get_by_test_id('statement-reminder')).to_have_count(0)
        with page.expect_download():
            backup.get_by_role('button', name='Cadangkan sekarang', exact=True).click()
        expect(backup).to_have_count(0)

    raw, context, page, errors = opened(statement_fixture('2026-08-31'))
    reminder = page.get_by_test_id('statement-reminder')
    nav = page.locator('.mobile-nav' if mobile else '.sidebar')
    try:
        back_up(page)
        expect(reminder).to_be_visible()
        expect(reminder).to_have_attribute('data-wallets', '1')
        expect(reminder.locator('strong')).to_have_text('Mutasi Synthetic statement bank baru tersimpan sampai 31 Agu 2026.')
        # The wallet that was never kept from statements is not named, however old its last record is.
        expect(reminder).not_to_contain_text('Synthetic manual wallet')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'The reminder overflows the page'
        page.screenshot(path=str(output / f'{label}.png'))
        # It belongs to Ringkasan only.
        nav.get_by_role('button', name='Dompet', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Dompet')
        expect(reminder).to_have_count(0)
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        # Its action opens the import page.
        reminder.get_by_role('button', name='Impor mutasi', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Impor mutasi')
        nav.get_by_role('button', name='Ringkasan', exact=True).click()
        expect(reminder).to_be_visible()
        # "Nanti saja" closes it until tomorrow, also after a reload, and nothing in the ledger is touched.
        reminder.get_by_role('button', name='Nanti saja', exact=True).click()
        expect(reminder).to_have_count(0)
        page.reload(wait_until='networkidle')
        expect(page.locator('.balance-card')).to_be_visible()
        expect(reminder).to_have_count(0)
        expect(page.get_by_test_id('backup-reminder')).to_have_count(0)
        assert page.evaluate('(key)=>localStorage.getItem(key)', KEY) == raw, 'The reminder changed the ledger'
        # The next day it is back.
        page.clock.set_fixed_time('2026-11-01T12:00:00Z')
        page.reload(wait_until='networkidle')
        expect(reminder).to_be_visible()
        assert not errors, errors
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()

    # A statement that reaches last month, even by one day, asks for nothing.
    raw, context, page, errors = opened(statement_fixture('2026-09-01'))
    try:
        back_up(page)
        expect(page.locator('.balance-card')).to_be_visible()
        expect(page.get_by_test_id('statement-reminder')).to_have_count(0)
        assert not errors, errors
    except Exception:
        page.screenshot(path=str(output / f'{label}-control-failure.png'), full_page=True)
        raise
    finally:
        context.close()

    # Only the active non-cash wallets are listed, oldest statement end first.
    from currency_import_browser import encode_fixture

    data = statement_fixture('2026-08-31')
    long_name = 'W' * 60
    for wallet_id, name, kind, end in [
        ('second', long_name, 'ewallet', '2026-07-31'),
        ('archived', 'Synthetic archived', 'bank', '2026-06-30'),
        ('cash', 'Synthetic cash', 'cash', '2026-05-31'),
    ]:
        data['state']['wallets'].append({'id': wallet_id, 'name': name, 'kind': kind, 'currency': 'TRY', 'openingBalance': 0})
        data['metadata']['statements'].append({'id': f'statement-{wallet_id}', 'walletId': wallet_id, 'currency': 'TRY',
            'periodStart': end, 'periodEnd': end, 'openingBalance': 0, 'closingBalance': 0, 'rowIds': []})
    data['metadata']['walletArchives'] = [{'walletId': 'archived', 'at': '2026-09-15T12:00:00Z'}]
    raw, context, page, errors = opened(encode_fixture(data))
    try:
        back_up(page)
        reminder = page.get_by_test_id('statement-reminder')
        expect(reminder).to_have_attribute('data-wallets', '2')
        expect(reminder.locator('strong')).to_have_text('Mutasi 2 dompet belum menjangkau bulan lalu.')
        expect(reminder).to_contain_text(re.compile(f'{long_name} sampai 31 Jul 2026.*Synthetic statement bank sampai 31 Agu 2026', re.S))
        expect(reminder).not_to_contain_text('Synthetic archived')
        expect(reminder).not_to_contain_text('Synthetic cash')
        assert reminder.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Wallet names overflow the reminder'
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw
        assert not errors, errors
    except Exception:
        page.screenshot(path=str(output / f'{label}-multiple-failure.png'), full_page=True)
        raise
    finally:
        context.close()
    return {'name': label, 'status': 'passed'}


def statement_storage_case(browser, args, output, mobile):
    label = 'statement-reminder-storage-recovery'
    raw = json.dumps(statement_fixture('2026-08-31'), ensure_ascii=False, separators=(',', ':'))
    context, page, errors = storage_page(browser, mobile, raw)
    try:
        page.goto(args.url, wait_until='networkidle')
        reminder = page.get_by_test_id('statement-reminder')
        backup = page.get_by_test_id('backup-reminder')
        with page.expect_download():
            backup.get_by_role('button', name='Cadangkan sekarang', exact=True).click()
        expect(reminder).to_be_visible()

        page.evaluate(REJECT_LEDGER_WRITES_JS)
        dialog = record_expense(page, 'Synthetic reminder recovery')
        expect(page.get_by_test_id('save-status')).to_contain_text('penyimpanan gagal')
        dialog.get_by_role('button', name='Batal', exact=True).click()
        page.get_by_role('button', name='Buang isian', exact=True).click()
        expect(reminder).to_have_count(0)
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == raw

        page.evaluate('() => { Storage.prototype.setItem = window.__setItem; }')
        page.get_by_role('button', name='Coba simpan lagi', exact=True).click()
        expect(page.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
        expect(reminder).to_be_visible()
        durable = page.evaluate('(key) => localStorage.getItem(key)', KEY)
        assert durable != raw

        other = context.new_page()
        other.goto(args.url, wait_until='networkidle')
        other.evaluate('(key) => localStorage.setItem(key, "{broken")', KEY)
        expect(page.get_by_test_id('save-status')).to_contain_text('pemulihan diperlukan')
        expect(reminder).to_have_count(0)
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == '{broken'
        other.evaluate('([key, value]) => localStorage.setItem(key, value)', [KEY, durable])
        expect(page.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
        expect(reminder).to_be_visible()
        assert page.evaluate('(key) => localStorage.getItem(key)', KEY) == durable
        assert not errors, errors
    except Exception:
        page.screenshot(path=str(output / f'{label}-failure.png'), full_page=True)
        raise
    finally:
        context.close()
    return {'name': label, 'status': 'passed'}


FAKE_KEYBOARD = """(() => {
  const real = window.visualViewport;
  if (!real) return;
  const fake = new EventTarget();
  let covered = 0;
  Object.defineProperty(fake, 'height', { get: () => real.height - covered });
  Object.defineProperty(fake, 'offsetTop', { get: () => real.offsetTop });
  Object.defineProperty(fake, 'scale', { get: () => real.scale });
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
  window.__keyboard = px => { covered = px; fake.dispatchEvent(new Event('resize')); };
})();"""


def sheet_fits_keyboard(page, dialog, field):
    """MW-328b: the close button shows, the magnifier sits level with the text, and an on-screen keyboard
    that covers the bottom of the page leaves the search field and the close button in the part still visible."""
    close = dialog.get_by_role('button', name='Tutup', exact=True)
    expect(close).to_be_visible()
    # The sheet slides up when it opens; measure both boxes in one go once that has finished.
    icon, box = dialog.locator('.guide-search').evaluate('''async label => {
      await Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => null)));
      const box = element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      return [box(label.querySelector('svg')), box(label.querySelector('input'))];
    }''')
    assert icon and box and abs((icon['y'] + icon['height'] / 2) - (box['y'] + box['height'] / 2)) <= 1.5, (icon, box)
    assert page.evaluate('typeof window.__keyboard') == 'function', 'visual viewport stand-in not installed'
    backdrop = page.locator('.modal-backdrop')
    height = page.evaluate('innerHeight')
    keyboard = round(height * 0.45)
    page.evaluate('px => window.__keyboard(px)', keyboard)
    expect(backdrop).to_have_attribute('data-keyboard', 'open')
    visible = height - keyboard
    for part in (field, close):
        part_box = part.bounding_box()
        assert part_box and part_box['y'] >= 0 and part_box['y'] + part_box['height'] <= visible + 1, (part_box, visible)
    expect(field).to_be_focused()
    page.evaluate('() => window.__keyboard(0)')
    expect(backdrop).not_to_have_attribute('data-keyboard', 'open')
    last = dialog.bounding_box()
    assert last and last['y'] + last['height'] <= height + 1, (last, height)


def guide_search_case(browser, args, output, width):
    """MW-231a: the magnifier in the top bar searches the Panduan from any page and opens the chosen section."""
    label = f'guide-search-{width}'
    raw = json.dumps(fixture(), ensure_ascii=False, separators=(',', ':'))
    context = browser.new_context(viewport={'width': width, 'height': 844 if width < 600 else 1000},
                                  is_mobile=width < 600, has_touch=width < 600, timezone_id='Europe/Istanbul')
    context.add_init_script('if(localStorage.getItem(' + json.dumps(KEY) + ')===null)localStorage.setItem('
                            + json.dumps(KEY) + ',' + json.dumps(raw) + ');')
    # MW-328b: no browser here has an on-screen keyboard, so the visible-viewport reading a keyboard changes is stood in for.
    context.add_init_script(FAKE_KEYBOARD)
    page = new_page(context)
    page.set_default_timeout(15_000)
    errors = []
    page.on('pageerror', lambda err: errors.append(err))
    try:
        page.goto(args.url, wait_until='networkidle')
        page.evaluate("location.hash = '#/transaksi'")
        expect(page.locator('.breadcrumb strong')).to_have_text('Transaksi')
        opener = page.get_by_test_id('guide-search-open')
        expect(opener).to_be_visible()
        box = opener.bounding_box()
        assert box and box['width'] >= 44 and box['height'] >= 44, box
        opener.click()
        dialog = page.get_by_role('dialog', name='Cari di panduan')
        expect(dialog).to_be_visible()
        field = dialog.get_by_label('Kata yang dicari', exact=True)
        expect(field).to_be_focused()
        sheet_fits_keyboard(page, dialog, field)
        field.fill('zzzz tidak ada')
        expect(dialog.get_by_test_id('guide-search-count')).to_have_text('Tidak ada topik yang cocok. Coba kata lain.')
        field.fill('cadangan')
        results = dialog.get_by_test_id('guide-search-result')
        expect(results.first).to_be_visible()
        assert results.count() <= 8, results.count()
        dialog.locator('[data-guide="cadangan"]').click()
        expect(page.get_by_role('dialog')).to_have_count(0)
        expect(page.locator('.breadcrumb strong')).to_have_text('Panduan')
        heading = page.locator('#guide-cadangan-title')
        expect(heading).to_be_focused()
        expect(heading).to_be_in_viewport()
        expect(page.get_by_test_id('guide-search-open')).to_have_count(0)
        page.go_back()
        expect(page.locator('.breadcrumb strong')).to_have_text('Transaksi')
        page.get_by_test_id('guide-search-open').click()
        page.get_by_role('dialog').get_by_role('button', name='Buka Panduan lengkap', exact=True).click()
        expect(page.locator('.breadcrumb strong')).to_have_text('Panduan')
        assert page.evaluate('location.hash') == '#/panduan', page.evaluate('location.href')
        page.screenshot(path=str(output / f'{label}.png'))
        # MW-328b: every sheet goes through the same dialog, so the transaction form gets the same keyboard check.
        page.evaluate("location.hash = '#/transaksi'")
        expect(page.locator('.breadcrumb strong')).to_have_text('Transaksi')
        page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
        form = page.get_by_role('dialog')
        expect(form).to_have_count(1)
        focused = form.locator('input:focus, select:focus, textarea:focus')
        expect(focused).to_have_count(1)
        # The keyboard opens when a field is tapped, after the sheet has slid up.
        page.evaluate('() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => null)))')
        height = page.evaluate('innerHeight')
        keyboard = round(height * 0.45)
        page.evaluate('px => window.__keyboard(px)', keyboard)
        expect(page.locator('.modal-backdrop')).to_have_attribute('data-keyboard', 'open')
        for part in (focused, form.get_by_role('button', name='Tutup', exact=True)):
            part_box = part.bounding_box()
            assert part_box and part_box['y'] >= 0 and part_box['y'] + part_box['height'] <= height - keyboard + 1, (part_box, height, keyboard)
        page.screenshot(path=str(output / f'{label}-keyboard.png'))
        page.evaluate('() => window.__keyboard(0)')
        assert not errors, errors
        return {'name': label, 'status': 'passed'}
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
            for name, case, mobile in [('desktop', run_case, False), ('mobile', run_case, True),
                                       ('storage-desktop', storage_case, False), ('storage-mobile', storage_case, True),
                                       ('privacy-mode-desktop', privacy_mode_case, False),
                                       ('privacy-mode-mobile', privacy_mode_case, True),
                                       ('storage-gating', storage_gating_case, False),
                                       ('persistence-desktop', persistence_case, False),
                                       ('persistence-mobile', persistence_case, True),
                                       ('auto-backup-desktop', auto_backup_case, False),
                                       ('auto-backup-mobile', auto_backup_case, True),
                                       ('build-update-desktop', build_update_case, False), ('build-update-mobile', build_update_case, True),
                                       ('routes-desktop', route_case, False), ('routes-mobile', route_case, True),
                                       ('dialog-back-desktop', dialog_back_case, False),
                                       ('dialog-back-mobile', dialog_back_case, True),
                                       ('unload-warning-desktop', unload_warning_case, False),
                                       ('unload-warning-mobile', unload_warning_case, True),
                                       ('saved-elsewhere-desktop', saved_elsewhere_case, False),
                                       ('saved-elsewhere-mobile', saved_elsewhere_case, True),
                                       ('saved-page-desktop', saved_page_case, False),
                                       ('saved-page-mobile', saved_page_case, True),
                                       ('repeat-entry-close-320', repeat_entry_close_case, 320),
                                       ('repeat-entry-close-390', repeat_entry_close_case, 390),
                                       ('receipt-keyboard', receipt_keyboard_case, True),
                                       ('quick-entry-desktop', quick_entry_case, False),
                                       ('quick-entry-mobile', quick_entry_case, True),
                                       ('statement-reminder-storage-recovery', statement_storage_case, False),
                                       ('statement-reminder-desktop', statement_reminder_case, False),
                                       ('statement-reminder-mobile', statement_reminder_case, True),
                                       ('guide-search-320', guide_search_case, 320),
                                       ('guide-search-390', guide_search_case, 390),
                                       ('guide-search-1440', guide_search_case, 1440),
                                       *offline_cases()]:
                began = time.monotonic()
                try:
                    result = case(browser, args, output, mobile)
                except Exception as err:
                    result = {'name': name, 'status': 'failed', 'error': str(err), 'traceback': traceback.format_exc()}
                result['seconds'] = round(time.monotonic() - began, 3)
                results.append(result)
                print(json.dumps({k: v for k, v in result.items() if k != 'contrasts'}, ensure_ascii=False), flush=True)
        finally:
            browser.close()
    report = {'scope': 'UX001–006 automated desktop/mobile-emulation states; no physical device or manual screen-reader claim',
              'synthetic_only': True, 'browser_version': version, 'dist_sha256': dist_sha,
              'contrast_scope': 'Visible text on solid computed backgrounds; gradients and disabled controls explicitly excluded',
              'results': results, 'passed': all(r['status'] == 'passed' for r in results)}
    (output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
