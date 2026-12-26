"""Synthetic, read-only cashflow overview coverage against the pinned build.

Every context is fresh and contains generated data. No personal statement,
financial backup, existing browser profile, or merchant schedule is read.
The aggregate reference totals are distributed independently into synthetic
entries; they are not a reconstruction of the user's financial history.
"""
from __future__ import annotations

import argparse
import copy
import csv
import json
import os
from pathlib import Path
import re
import time
import traceback
from urllib.parse import urlsplit

from browser_support import (backup_action, assert_production_url, install_playwright_path,
                             launch_browser, new_page, read_document, recent_events,
                             stored_document)
install_playwright_path()
from playwright.sync_api import sync_playwright, expect
from category_browser import compact, nav
from currency_import_browser import encode_fixture
from theme_browser import TEXT_CONTRAST_JS, CONTROL_CONTRAST_JS

FINANCE = 'uangku:v1'
UNCAT = 'Belum dikategorikan'
AT = '2026-10-31T12:00:00Z'


def wallet(id_='bank', name='Synthetic bank alpha', currency='TRY',
           opening=10_000, kind='bank'):
    return {'id': id_, 'name': name, 'currency': currency,
            'kind': kind, 'openingBalance': opening}


def entry(id_, amount, type_='unreviewed', *, date='2026-10-15',
          wallet_id='bank', category=UNCAT, **extra):
    return {'id': id_, 'date': date, 'type': type_, 'walletId': wallet_id,
            'amount': amount, 'category': category,
            'note': f'Synthetic flow {id_}', **extra}


def document(entries=None, wallets=None, metadata=None):
    value = {'app': 'uangku', 'version': 1, 'demo': False,
             'state': {'version': 1, 'wallets': wallets or [wallet()],
                       'entries': entries or []}}
    if metadata is not None:
        value['metadata'] = metadata
    return value


def metadata(transfers=None):
    return {'policy': 'unverified-unless-linked', 'facts': [], 'links': [],
            'statements': [], **({'transfers': transfers} if transfers else {})}


def transfer_context(id_, source='2026-10-15', destination='2026-10-15'):
    return {'entryId': id_, 'sourceDate': source, 'destinationDate': destination,
            'decision': {'reason': 'Synthetic explicit transfer dates', 'at': AT}}


def divided(total, count):
    """Independent weighted partition with an exact remainder, not bank rows."""
    weights = [index * index + 3 for index in range(1, count + 1)]
    amounts = [total * weight // sum(weights) for weight in weights]
    amounts[-1] += total - sum(amounts)
    assert sum(amounts) == total and all(amount > 0 for amount in amounts)
    return amounts


def reference_fixture():
    rows = []
    for side, total, count in [('credit', 19_489_724, 7),
                               ('debit', 19_038_042, 11)]:
        for index, amount in enumerate(divided(total, count)):
            type_ = ['income' if side == 'credit' else 'expense',
                     'movement', 'unreviewed'][index % 3]
            signed = -amount if side == 'debit' and type_ != 'expense' else amount
            rows.append(entry(f'{side}-{index}', signed, type_,
                              date=f'2026-10-{index + 2:02d}'))
    assert 3_330 + 19_489_724 - 19_038_042 == 455_012
    return document(rows, [wallet(opening=3_330)])


def ordinary_fixture():
    return document([
        entry('confirmed-in', 5_000, 'income', category='Pemasukan'),
        entry('confirmed-out', 2_100, 'expense', category='Pendidikan'),
        entry('pending-in', 700), entry('pending-out', -400),
        entry('movement-in', 1_300, 'movement', category='Transfer'),
        entry('movement-out', -600, 'movement', category='Transfer'),
        entry('adjustment', 250, 'adjustment', category=''),
    ])


def money_text(amount):
    whole, fraction = divmod(abs(amount), 100)
    return ('-' if amount < 0 else '') + f'{whole:,}'.replace(',', '.') + (
        f',{fraction:02d}' if fraction else '')


class Case:
    def __init__(self, browser, args, name, *, data=None, width=1440,
                 height=None, theme='light', currency='TRY'):
        self.args, self.name, self.width = args, name, width
        self.month_before_all = None
        self.errors, self.byte_checks, self.semantic_checks = [], 0, 0
        self.contrasts = []
        self.data = copy.deepcopy(data if data is not None else ordinary_fixture())
        wire = copy.deepcopy(self.data)
        if any(row['type'] == 'movement' for row in wire['state']['entries']):
            assert not wire.get('metadata'), 'Use compatible source entries in logical metadata fixtures'
            wire['version'] = 3
        if wire.get('metadata', {}).get('walletArchives'):
            wire = encode_fixture(wire)
        self.raw = compact(wire)
        parts = urlsplit(args.url)
        self.context = browser.new_context(
            viewport={'width': width, 'height': height or (1000 if width > 600 else 844)},
            is_mobile=width < 600, has_touch=width < 600, color_scheme=theme,
            timezone_id='Europe/Istanbul', accept_downloads=True,
            storage_state={'cookies': [], 'origins': [{
                'origin': f'{parts.scheme}://{parts.netloc}',
                'localStorage': [{'name': FINANCE, 'value': self.raw},
                    {'name': 'uangku:theme:v1', 'value': theme},
                    {'name': 'uangku:preferences:v1', 'value': compact({
                        'currency': currency, 'lastWallets': {currency: 'bank'}})}]}]})
        self.page = new_page(self.context)
        self.page.set_default_timeout(12_000)
        self.page.on('pageerror', lambda err: self.errors.append(str(err)))
        self.page.goto(args.url, wait_until='networkidle')
        nav(self.page, 'Ringkasan')
        expect(self.page.get_by_label('Dompet', exact=True)).to_be_visible()
        expect(self.page.get_by_label('Bulan laporan', exact=True)).not_to_have_value('all')
        self.assert_unchanged()

    def assert_unchanged(self):
        assert self.page.evaluate('(key)=>localStorage.getItem(key)', FINANCE) == self.raw, 'Read/filter action changed financial bytes'
        self.byte_checks += 1

    def unfold(self):
        # Phones start with the reconciliation and breakdown panels folded.
        toggles = self.page.locator('[data-cashflow-fold][aria-expanded="false"]')
        while toggles.count():
            toggles.first.click()

    def amount(self, field, value):
        self.unfold()
        node = self.page.get_by_test_id('cashflow-' + field)
        expect(node).to_be_visible()
        actual = node.inner_text().replace('\u2212', '-').replace('\xa0', '').replace(' ', '')
        expected = money_text(value)
        if node.get_attribute('data-amount') is not None:
            assert node.get_attribute('data-amount') == str(value), (field, value, actual)
        else:
            # Currency glyphs may be before or after the exact decimal. Match
            # numeric boundaries so 1.000 is never accepted as 11.000.
            assert re.search(r'(?<![\d.,-])' + re.escape(expected) + r'(?![\d.,])', actual), (field, expected, actual)

    def totals(self, inflow, outflow, opening, closing, adjustment=0, internal=0):
        for field, value in [('inflow', inflow), ('outflow', outflow),
                             ('opening', opening), ('closing', closing),
                             ('adjustment', adjustment), ('internal-net', internal)]:
            self.amount(field, value)
        assert opening + inflow - outflow + adjustment + internal == closing
        reconciliation = self.page.get_by_test_id('cashflow-reconciliation')
        expect(reconciliation).to_be_visible()
        expect(reconciliation).to_have_attribute('data-complete', 'true')
        expect(reconciliation).to_contain_text('Perhitungan saldo periode cocok.')
        # The breakdown's "Jumlah" row repeats the two cards, and its rows add up to it.
        sums = self.page.get_by_test_id('cashflow-breakdown').evaluate('''table => {
          const column = (rows, index) => rows.map(row => Number(row.cells[index].querySelector('[data-amount]').dataset.amount));
          const body = [...table.tBodies[0].rows].filter(row => !row.classList.contains('cashflow-empty'));
          const foot = table.tFoot ? [...table.tFoot.rows] : [];
          return { rows: body.length, body: [1, 2].map(i => column(body, i).reduce((a, b) => a + b, 0)), foot: foot.length ? [1, 2].map(i => column(foot, i)[0]) : null };
        }''')
        if sums['rows']:
            assert sums['foot'] == [inflow, outflow] and sums['body'] == [inflow, outflow], sums
        else:
            assert sums['foot'] is None and inflow == 0 and outflow == 0, sums
        self.assert_unchanged()

    def scope(self, value):
        self.page.get_by_label('Dompet', exact=True).select_option(value)
        self.assert_unchanged()

    def month(self, value):
        self.page.get_by_label('Bulan laporan', exact=True).select_option(value)
        self.assert_unchanged()

    def period(self, value):
        # MW-270: the month picker is the one period control ('all' = Seluruh catatan).
        pick = self.page.get_by_label('Bulan laporan', exact=True)
        current = pick.input_value()
        if value == 'all':
            if current != 'all':
                self.month_before_all = current
            pick.select_option('all')
        elif current == 'all':
            pick.select_option(self.month_before_all)
        self.assert_unchanged()


def reference(case):
    expect(case.page.get_by_label('Dompet', exact=True)).to_have_value('all')
    expect(case.page.get_by_text(re.compile('^Uang masuk rekening'))).to_be_visible()
    expect(case.page.get_by_text(re.compile('^Uang keluar rekening'))).to_be_visible()
    case.totals(19_489_724, 19_038_042, 3_330, 455_012)
    case.period('all')
    case.totals(19_489_724, 19_038_042, 3_330, 455_012)
    case.page.reload(wait_until='networkidle')
    case.assert_unchanged()
    case.totals(19_489_724, 19_038_042, 3_330, 455_012)


def purpose(case, income, expense):
    """MW-128b: the row under the cards reads the period by purpose: confirmed income, confirmed spending, the rest."""
    row = case.page.get_by_test_id('purpose-summary')
    net = income - expense
    for field, value in [('income-total', income), ('expense-total', expense), ('purpose-net', net)]:
        shown = row.get_by_test_id('cashflow-' + field)
        expect(shown).to_be_visible()
        expect(shown).to_have_attribute('data-amount', str(value))
        text = shown.inner_text()
        assert re.findall(r'\d[\d.,]*', text) == [money_text(abs(value))], (field, text)
        signs = ['+' if net > 0 else '−'] if field == 'purpose-net' and net else []
        assert re.findall(r'[+−-]', text) == signs, (field, text)
    expect(row).to_contain_text('tanpa pindah uang antar dompetmu')
    expect(row).to_contain_text('“Perlu dicek” belum ikut sampai ditinjau')


def pending_and_adjustment(case):
    # MW-166: a report that was computed and has rows says how many kinds of operation it holds. Phones start
    # with this panel folded, so there the line is read before anything is touched.
    breakdown_fold = case.page.locator('.cashflow-breakdown-panel [data-cashflow-fold]')
    starts_open = case.width > 760
    expect(breakdown_fold).to_have_attribute('aria-expanded', 'true' if starts_open else 'false')
    if starts_open:
        breakdown_fold.click()
    expect(breakdown_fold.locator('.fold-desc')).to_have_text('2 jenis operasi · ketuk untuk melihat')
    breakdown_fold.click()
    expect(case.page.get_by_test_id('cashflow-breakdown').locator('tbody tr')).to_have_count(2)
    case.totals(7_000, 3_100, 10_000, 14_150, 250)
    # The cards count everything that moved through the account; by purpose the month is 5.000 in and 2.100 out.
    # The rows that wait for a check, the one-sided movements and the balance adjustment are in neither figure.
    purpose(case, 5_000, 2_100)
    panel = case.page.locator('.panel').filter(has=case.page.get_by_role(
        'heading', name=re.compile('^Kategori pengeluaran terkonfirmasi')))
    expect(panel).to_be_visible()
    expect(panel).to_contain_text('Pendidikan')
    # The flow above was computed, so the note under the rows can point at it.
    legend = panel.locator('.category-legend')
    expect(legend).to_be_visible()
    expect(legend).to_have_text('Hanya kategori pengeluaran terkonfirmasi. Semua debit rekening tetap dihitung pada arus di atas.')
    # The panel folds and opens like the two cashflow panels; folding only hides, it changes no data.
    fold = panel.locator('[data-category-fold]')
    expect(fold).to_have_attribute('aria-expanded', 'true')
    # MW-128a: the confirmed-expense total is on screen while the panel is open, not only in the folded header.
    total = panel.get_by_test_id('category-total')
    expect(total).to_be_visible()
    expect(total).to_have_attribute('data-amount', '2100')
    expect(total.locator('span')).to_have_text('Total pengeluaran · 1 kategori')
    expect(total.locator('strong')).to_contain_text(money_text(2_100))
    shown = total.locator('strong').inner_text()
    assert total.evaluate('el => el.getBoundingClientRect().bottom <= el.parentElement.querySelector(".category-row").getBoundingClientRect().top'), 'The total is not above the category rows'
    fold.click()
    expect(fold).to_have_attribute('aria-expanded', 'false')
    expect(panel.locator('.category-row').first).to_be_hidden()
    expect(total).to_be_hidden()
    expect(fold).to_contain_text('ketuk untuk melihat')
    # Folded, the header line carries the same figure.
    expect(fold).to_contain_text(shown)
    fold.click()
    expect(panel.locator('.category-row').first).to_be_visible()
    expect(total).to_be_visible()
    case.assert_unchanged()
    expect(panel).to_contain_text('21')
    expect(panel).not_to_contain_text('Transfer')
    nav(case.page, 'Transaksi')
    case.page.get_by_role('button', name=re.compile(r'^Rapikan \d+ catatan$')).click()
    expect(case.page.locator('.transactions-table tbody tr')).to_have_count(2)
    case.assert_unchanged()
    nav(case.page, 'Ringkasan')
    case.totals(7_000, 3_100, 10_000, 14_150, 250)


def category_report_overflow(case):
    p = case.page
    budgets = compact({'TRY': {'Pendidikan': 5000}})
    p.evaluate('(value) => localStorage.setItem("uangku:budgets:v1", value)', budgets)
    p.reload(wait_until='networkidle')
    expect(p.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
    expect(p.get_by_text('Total laporan arus rekening melewati batas nominal aman.', exact=True)).to_be_visible()
    expect(p.get_by_test_id('purpose-summary')).to_have_count(0)
    panel = p.locator('.category-panel')
    message = panel.get_by_text('Total pengeluaran belum dapat dihitung.', exact=True)
    expect(message).to_be_visible()
    expect(panel.get_by_test_id('category-total')).to_have_count(0)
    expect(panel.locator('.category-row')).to_have_count(0)
    # The two cards above show "—", so the panel does not say that every debit is counted in the flow above.
    legend = panel.locator('.category-legend')
    expect(legend).to_have_count(0)
    expect(panel).not_to_contain_text('arus di atas')
    # MW-166: folded, a header says the same as its open panel. The flows and the spending are there and only
    # lack a total, so neither panel may call the period empty or show a stand-in amount.
    breakdown = p.locator('.cashflow-breakdown-panel')
    category_fold = panel.locator('[data-category-fold]')
    for area, fold, body, said, starts_open in [
            (breakdown, breakdown.locator('[data-cashflow-fold]'), breakdown.locator('.cashflow-empty'),
             'Rincian arus belum dapat dihitung', case.width > 760),
            (panel, category_fold, message, 'Total pengeluaran belum dapat dihitung', True)]:
        expect(fold).to_have_attribute('aria-expanded', 'true' if starts_open else 'false')
        if starts_open:
            fold.click()
        expect(fold).to_have_attribute('aria-expanded', 'false')
        expect(body).to_be_hidden()
        expect(fold.locator('.fold-desc')).to_have_text(said + ' · ketuk untuk melihat')
        assert not re.search(r'\d', fold.inner_text()), fold.inner_text()
        expect(area).not_to_contain_text('Belum ada')
        box = fold.bounding_box()
        assert box and box['x'] >= 0 and box['x'] + box['width'] <= case.width + 1, box
        fold.click()
        expect(fold).to_have_attribute('aria-expanded', 'true')
        expect(body).to_be_visible()
        expect(body).to_have_text(said + '.')
        expect(area).not_to_contain_text('Belum ada')
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    # The folded lines follow the report on screen. A currency whose report was computed names its kinds of
    # operation and its total in that currency: the dollar sign is pinned, the spacing after it is left to the
    # browser's locale data. Back on the failed one both lines say "belum dapat dihitung" again.
    breakdown_fold = breakdown.locator('[data-cashflow-fold]')
    breakdown_fold.click()
    category_fold.click()
    p.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    expect(breakdown_fold.locator('.fold-desc')).to_have_text('1 jenis operasi · ketuk untuk melihat')
    expect(category_fold.locator('.fold-desc')).to_have_text(re.compile(r'^1 kategori · \$\s?7 · ketuk untuk melihat$'))
    expect(legend).to_have_count(1)
    p.get_by_role('button', name=re.compile('TL.*Lira Turki')).click()
    expect(breakdown_fold.locator('.fold-desc')).to_have_text('Rincian arus belum dapat dihitung · ketuk untuk melihat')
    expect(category_fold.locator('.fold-desc')).to_have_text('Total pengeluaran belum dapat dihitung · ketuk untuk melihat')
    expect(legend).to_have_count(0)
    category_fold.click()
    expect(message).to_be_visible()
    assert p.evaluate('localStorage.getItem("uangku:budgets:v1")') == budgets
    case.assert_unchanged()


def history_overflow(case):
    # MW-167: a zero net balance can contain inflows and outflows larger than MAX_SAFE_INTEGER.
    p = case.page
    nav(p, 'Transaksi')
    scope = p.get_by_test_id('history-scope')
    expect(scope).to_contain_text('4 transaksi')

    def expect_flow(kind, label, value, symbol='₺'):
        field = scope.get_by_test_id('history-' + kind)
        expect(field).to_have_attribute('data-amount', str(value))
        expect(field).to_have_text(re.compile('^' + label + ' ' + re.escape(symbol) + r'\s?' + re.escape(money_text(value)) + '$'))

    limit = 2**53 - 1
    expect_flow('inflow', 'masuk', limit + 100)
    expect_flow('outflow', 'keluar', limit + 100)
    row = p.locator('tr[data-entry-id="pending-out"]')
    row.get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    detail = p.get_by_role('dialog', name='Rincian transaksi')
    expect(detail).to_contain_text(money_text(limit))
    detail.get_by_role('button', name='Tutup rincian').click()

    # The totals follow all matching rows, and each direction is independent.
    query = p.get_by_label('Cari transaksi', exact=True)
    query.fill('pending-out')
    expect(scope).to_contain_text('1 transaksi')
    expect_flow('inflow', 'masuk', 0)
    expect_flow('outflow', 'keluar', limit)
    query.fill('confirmed-in')
    expect_flow('inflow', 'masuk', 100)
    expect_flow('outflow', 'keluar', 0)
    query.fill('')
    p.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    expect(scope).to_contain_text('1 transaksi')
    expect_flow('inflow', 'masuk', 0, '$')
    expect_flow('outflow', 'keluar', 700, '$')
    case.assert_unchanged()


def transfer_dominant(case):
    case.totals(25_000, 24_000, 1_000, 2_000)
    expect(case.page.get_by_test_id('cashflow-breakdown')).to_contain_text('Transfer')
    case.assert_unchanged()


def period_cutoff(case):
    previous = [case.page.get_by_test_id('cashflow-previous-inflow'), case.page.get_by_test_id('cashflow-previous-outflow')]
    case.totals(7_000, 3_100, 10_700, 14_850, 250)
    # October is compared with September's totals for the same scope.
    expect(previous[0]).to_have_attribute('data-amount', '1000'); expect(previous[0]).to_contain_text('September 2026')
    expect(previous[1]).to_have_attribute('data-amount', '300')
    # MW-128c: the purpose row carries last month's confirmed income and spending too, named as a full month.
    purpose(case, 5_000, 2_100)
    before = case.page.get_by_test_id('purpose-previous')
    expect(before).to_have_attribute('data-income', '1000'); expect(before).to_have_attribute('data-expense', '300')
    expect(before).to_have_text(re.compile(r'^September 2026, sebulan penuh: pemasukan \D*10 · pengeluaran \D*3 · selisih \+\D*7 · pengeluaran naik 600% dari bulan lalu$'))
    case.period('all')
    case.totals(8_000, 3_400, 10_000, 14_850, 250)
    expect(previous[0]).to_have_count(0)
    expect(before).to_have_count(0)
    purpose(case, 6_000, 2_400)
    case.period('month'); case.month('2026-09')
    case.totals(1_000, 300, 10_000, 10_700)
    expect(previous[0]).to_have_count(0); expect(previous[1]).to_have_count(0)  # August has no flow
    case.month('2026-10')
    case.totals(7_000, 3_100, 10_700, 14_850, 250)


def previous_purpose_year_boundary(case):
    # Both endpoints of December count. The pending credit only belongs to the account-flow card.
    case.month('2026-01')
    before = case.page.get_by_test_id('purpose-previous')

    def december(income, expense):
        # The currency symbol and its spacing can vary with the browser's locale data.
        unit = r'[^0-9+−-]*'
        net = income - expense
        sign = r'\+' if net > 0 else '−' if net < 0 else ''
        expect(before).to_have_text(re.compile(
            rf'^Desember 2025, sebulan penuh: pemasukan {unit}{income} · '
            rf'pengeluaran {unit}{expense} · selisih {sign}{unit}{abs(net)}'
            r'(?: · pengeluaran (?:(?:naik|turun) \d+% dari|sama dengan) bulan lalu)?$'))

    december(6, 10)
    case.scope('bank')
    december(6, 6)
    case.scope('other')
    december(0, 4)
    case.scope('pending')
    expect(case.page.get_by_test_id('cashflow-previous-inflow')).to_have_attribute('data-amount', '300')
    expect(before).to_have_count(0)
    case.assert_unchanged()


def internal_same_date(case):
    case.totals(0, 200, 15_000, 14_800)
    # Money moved between the user's own wallets is neither income nor spending in any scope; its fee is spending.
    purpose(case, 0, 200)
    case.scope('bank')
    case.totals(0, 4_200, 10_000, 5_800)
    purpose(case, 0, 200)
    case.scope('digital')
    case.totals(4_000, 0, 5_000, 9_000)
    purpose(case, 0, 0)
    case.scope('all')
    case.totals(0, 200, 15_000, 14_800)


def split_dates(case):
    case.totals(0, 0, 10_800, 14_800, internal=4_000)
    case.scope('bank')
    case.totals(0, 0, 5_800, 5_800)
    case.scope('digital')
    case.totals(4_000, 0, 5_000, 9_000)
    case.scope('all'); case.month('2026-09')
    case.totals(0, 200, 15_000, 10_800, internal=-4_000)
    case.period('all')
    case.totals(0, 200, 15_000, 14_800)


def scoped_activity(case):
    p = case.page
    rows = p.locator('.transactions-table .transaction-title')
    case.scope('digital')
    expect(rows).to_have_text(['Synthetic flow paired'])
    for action in ['Catat transaksi', 'Pindah uang']:
        p.get_by_role('button', name=action, exact=True).click()
        dialog = p.get_by_role('dialog')
        expect(dialog.get_by_label('Dari dompet' if action == 'Pindah uang' else 'Dompet', exact=True)).to_have_value('digital')
        if action == 'Pindah uang':
            expect(dialog.get_by_label('Ke dompet', exact=True)).to_have_value('bank')
        dialog.get_by_role('button', name='Batal', exact=True).click()
    case.month('2026-09')
    expect(rows).to_have_text(['Synthetic flow digital-september'])
    p.get_by_role('button', name='Semua transaksi', exact=True).click()
    expect(p.get_by_label('Dompet riwayat', exact=True)).to_have_value('digital')
    expect(p.get_by_label('Periode transaksi', exact=True)).to_have_value('2026-09')
    expect(rows).to_have_text(['Synthetic flow digital-september'])
    nav(p, 'Ringkasan')
    case.period('all')
    expect(rows).to_have_text(['Synthetic flow paired', 'Synthetic flow digital-september'])
    p.get_by_role('button', name='Semua transaksi', exact=True).click()
    expect(p.get_by_label('Periode transaksi', exact=True)).to_have_value('all')
    expect(p.get_by_label('Dompet riwayat', exact=True)).to_have_value('digital')
    expect(rows).to_have_text(['Synthetic flow paired', 'Synthetic flow digital-september'])
    nav(p, 'Ringkasan')
    case.scope('all')
    expect(rows).to_have_count(3)
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    expect(p.get_by_role('dialog').get_by_label('Dompet', exact=True)).to_have_value('bank')
    p.get_by_role('button', name='Batal', exact=True).click()
    case.assert_unchanged()


def transfer_csv(case):
    page = case.page
    nav(page, 'Transaksi')
    wallets = page.get_by_label('Dompet riwayat', exact=True)
    page.get_by_label('Filter jenis transaksi', exact=True).select_option('transfer')

    def check_export(expected):
        with page.expect_download() as pending:
            page.get_by_role('button', name='Unduh CSV', exact=True).click()
        with pending.value.path().open(encoding='utf-8-sig', newline='') as downloaded:
            rows = list(csv.DictReader(downloaded))
        actual = [(row['Keterangan'], row['Dompet'], row['Nominal'], row['Mata uang']) for row in rows]
        assert sorted(actual) == sorted(expected), actual
        case.assert_unchanged()

    internal_out = ('Synthetic flow paired', 'Synthetic bank alpha', '-42.00', 'TRY')
    internal_in = ('Synthetic flow paired', 'Synthetic ewallet', '40.00', 'TRY')
    fx_out = ('Synthetic flow fx', 'Synthetic bank alpha', '-42.00', 'TRY')
    fx_in = ('Synthetic flow fx', 'Synthetic dollar bank', '10.00', 'USD')
    check_export([internal_out, internal_in, fx_out])
    wallets.select_option('bank')
    check_export([internal_out, fx_out])
    wallets.select_option('digital')
    check_export([internal_in])
    page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    wallets.select_option('usd')
    check_export([fx_in])


def fx(case):
    case.totals(0, 4_200, 10_000, 5_800)
    case.scope('bank')
    case.page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    expect(case.page.get_by_label('Dompet', exact=True)).to_have_value('all')
    case.totals(1_000, 0, 2_000, 3_000)
    case.scope('usd')
    case.totals(1_000, 0, 2_000, 3_000)
    case.page.get_by_role('button', name=re.compile('TL.*Lira Turki')).click()
    expect(case.page.get_by_label('Dompet', exact=True)).to_have_value('all')
    case.totals(0, 4_200, 10_000, 5_800)


def unknown_dates(case):
    case.amount('inflow', 0); case.amount('outflow', 0)
    expect(case.page.get_by_test_id('cashflow-warning')).to_be_visible()
    expect(case.page.get_by_test_id('cashflow-warning')).to_contain_text(re.compile('tanggal|Tanggal'))
    expect(case.page.get_by_test_id('cashflow-closing')).to_contain_text(re.compile('Belum|belum|—'))
    expect(case.page.get_by_test_id('cashflow-reconciliation')).to_have_attribute('data-complete', 'false')
    expect(case.page.get_by_test_id('cashflow-reconciliation')).not_to_contain_text('Perhitungan saldo periode cocok.')
    expect(case.page.get_by_test_id('cashflow-reconciliation')).not_to_contain_text(re.compile('selisih\\s*:?\\s*₺?\\s*0', re.I))
    expect(case.page.get_by_test_id('cashflow-verdict')).to_contain_text(re.compile(r'belum dapat dipastikan: \d+ posting belum memiliki tanggal'))
    case.assert_unchanged()
    case.scope('digital')
    case.totals(4_000, 0, 5_000, 9_000)


def future_month(case):
    case.month('2026-11')
    case.amount('inflow', 0); case.amount('outflow', 0)
    expect(case.page.get_by_test_id('cashflow-warning')).to_contain_text(re.compile('belum|Belum'))
    expect(case.page.get_by_test_id('cashflow-closing')).to_contain_text(re.compile('Belum|belum|—'))
    expect(case.page.get_by_test_id('cashflow-reconciliation')).to_have_attribute('data-complete', 'false')
    # MW-166: a period that was computed and holds nothing still reads as empty, open and folded;
    # "belum dapat dihitung" is kept for a report that failed.
    breakdown = case.page.locator('.cashflow-breakdown-panel')
    category = case.page.locator('.category-panel')
    empty = category.locator('.empty-state')
    expect(breakdown.locator('.cashflow-empty')).to_have_text('Belum ada arus pada periode ini.')
    expect(empty).to_have_text('Belum ada pengeluaran terkonfirmasi dalam cakupan ini.')
    for fold, said in [(breakdown.locator('[data-cashflow-fold]'), 'Belum ada arus'),
                       (category.locator('[data-category-fold]'), 'Belum ada pengeluaran terkonfirmasi')]:
        fold.click()
        expect(fold.locator('.fold-desc')).to_have_text(said + ' · ketuk untuk melihat')
        fold.click()
        expect(fold).to_have_attribute('aria-expanded', 'true')
    expect(empty).to_be_visible()
    expect(category).not_to_contain_text('belum dapat dihitung')
    # The flow above is zero, not missing, so the note that points at it stays.
    expect(category.locator('.category-legend')).to_be_visible()
    case.assert_unchanged()
    case.period('all')
    case.totals(7_000, 3_100, 10_000, 14_150, 250)
    # The income dated after today is not in the figure for "all records up to today".
    purpose(case, 5_000, 2_100)


def cash_archive(case):
    case.totals(1_200, 700, 10_000, 10_500)
    scope = case.page.get_by_label('Dompet', exact=True)
    assert 'archived-cash' not in scope.locator('option').evaluate_all('(rows)=>rows.map(row=>row.value)')
    case.scope('bank'); case.totals(1_200, 700, 10_000, 10_500)
    before = stored_document(case.page)
    assert next(w for w in before['state']['wallets'] if w['id'] == 'archived-cash')['kind'] == 'cash'
    assert len([e for e in before['state']['entries'] if e['walletId'] == 'archived-cash']) == 2
    case.semantic_checks += 1
    case.page.reload(wait_until='networkidle')
    case.assert_unchanged()


def all_currency_balances(case):
    page = case.page
    region = page.get_by_role('region', name='Semua mata uang', exact=True)
    balances = {'TRY': (12_871, '₺128,71'), 'USD': (2_125, '$21,25'), 'IDR': (93_400, 'Rp934')}

    def assert_balances():
        expect(region).to_be_visible()
        expect(region).to_contain_text('Saldo aktual')
        expect(region).to_contain_text('31 Okt 2026')
        expect(region.locator('dd')).to_have_count(len(balances))
        assert sorted(region.locator('dt').all_text_contents()) == sorted(balances)
        for selector in ['dt', 'dd']:
            nodes = region.locator(selector)
            first, second = (nodes.nth(i).bounding_box() for i in (0, 1))
            assert abs(first['y'] - second['y']) < 1, (selector, first, second)
            assert first['x'] + first['width'] <= second['x'], (selector, first, second)
        for code, (minor, formatted) in balances.items():
            term = region.get_by_role('term').filter(has_text=re.compile(f'^{code}$'))
            value = term.locator('xpath=following-sibling::dd[1]')
            expect(value).to_be_visible()
            expect(value).to_have_attribute('data-amount', str(minor))
            assert ''.join(value.inner_text().split()) == formatted
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        case.assert_unchanged()

    assert_balances()
    case.month('2026-09')
    assert_balances()
    nav(page, 'Dompet')
    assert_balances()
    for label in ['Transaksi', 'Impor mutasi']:
        nav(page, label)
        expect(region).to_have_count(0)
    case.assert_unchanged()


def reference_total(case):
    """MW-132b: an estimated total with typed reference rates, under its own key and never in the ledger."""
    page, key = case.page, 'uangku:reference-rates:v1'
    region = page.get_by_role('region', name='Semua mata uang', exact=True)
    estimate = region.get_by_test_id('reference-estimate')
    stored = lambda: page.evaluate('(key)=>localStorage.getItem(key)', key)
    expect(region).to_be_visible()
    assert stored() is None, 'The key must not exist before the first rate is saved'
    expect(estimate).to_have_count(0)
    region.get_by_text('Perkiraan total dengan kurs acuan', exact=True).click()
    region.get_by_label('Mata uang dasar', exact=True).select_option('IDR')
    region.get_by_label('Kurs 1 TRY dalam IDR', exact=True).fill('470,5')
    region.get_by_label('Kurs 1 USD dalam IDR', exact=True).fill('16000')
    region.get_by_role('button', name='Simpan kurs', exact=True).click()
    expect(region.get_by_role('status')).to_have_text('Kurs acuan tersimpan.')
    # Rp934 + 128,71 TRY * 470,5 (Rp60.558,0555) + 21,25 USD * 16.000 (Rp340.000) = Rp401.492,0555 → Rp401.492,06.
    total = estimate.locator('[data-amount]')
    expect(total).to_have_attribute('data-amount', '40149206')
    expect(estimate).to_contain_text('Perkiraan total dalam IDR')
    expect(estimate).to_contain_text('bukan saldo')
    assert stored() == '{"base":"IDR","rates":{"TRY":"470.5","USD":"16000"}}', stored()
    case.assert_unchanged()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    for label in ['Kurs 1 TRY dalam IDR', 'Simpan kurs']:
        node = region.get_by_label(label, exact=True) if label.startswith('Kurs') else region.get_by_role('button', name=label, exact=True)
        box = node.bounding_box()
        assert box and box['x'] >= -1 and box['x'] + box['width'] <= case.width + 1, (label, box)
    for kind, target, script in [('reference-estimate', estimate, TEXT_CONTRAST_JS),
                                 ('reference-rate', region.get_by_label('Kurs 1 TRY dalam IDR', exact=True), CONTROL_CONTRAST_JS)]:
        target.scroll_into_view_if_needed()
        result = page.evaluate(script)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    page.screenshot(path=str(case.args.output / f'{case.name}-reference.png'), full_page=True)

    # Kept after a reload and on the wallets page; the ledger bytes never change.
    page.reload(wait_until='networkidle')
    expect(estimate.locator('[data-amount]')).to_have_attribute('data-amount', '40149206')
    nav(page, 'Dompet')
    expect(estimate.locator('[data-amount]')).to_have_attribute('data-amount', '40149206')
    case.assert_unchanged()

    # A rate left empty gives no total, only the missing currency.
    region.get_by_text('Atur kurs acuan', exact=True).click()
    region.get_by_label('Kurs 1 TRY dalam IDR', exact=True).fill('')
    region.get_by_role('button', name='Simpan kurs', exact=True).click()
    expect(region.get_by_role('status')).to_have_text('Kurs acuan tersimpan.')
    expect(estimate).to_have_text('Perkiraan total belum lengkap: isi kurs TRY ke IDR.')
    assert stored() == '{"base":"IDR","rates":{"USD":"16000"}}', stored()

    # An invalid rate is refused before anything is written.
    region.get_by_label('Kurs 1 TRY dalam IDR', exact=True).fill('1.000,5')
    region.get_by_role('button', name='Simpan kurs', exact=True).click()
    expect(region.get_by_role('alert')).to_contain_text('Kurs TRY belum valid')
    assert stored() == '{"base":"IDR","rates":{"USD":"16000"}}', stored()

    # Another tab changed the rates: the stale form is refused and shows the newer rates.
    newer = '{"base":"IDR","rates":{"TRY":"480","USD":"16000"}}'
    page.evaluate('([key, value])=>localStorage.setItem(key, value)', [key, newer])
    region.get_by_label('Kurs 1 TRY dalam IDR', exact=True).fill('470')
    region.get_by_role('button', name='Simpan kurs', exact=True).click()
    expect(region.get_by_role('alert')).to_contain_text('berubah di tab lain')
    assert stored() == newer, stored()
    expect(region.get_by_label('Kurs 1 TRY dalam IDR', exact=True)).to_have_value('480')

    # Removing every rate removes the key itself.
    region.get_by_role('button', name='Hapus semua kurs', exact=True).click()
    expect(region.get_by_role('status')).to_have_text('Kurs acuan dihapus.')
    expect(estimate).to_have_count(0)
    assert stored() is None, stored()

    # An unreadable stored value is shown as such and never overwritten.
    page.evaluate('([key])=>localStorage.setItem(key, "{rusak")', [key])
    page.reload(wait_until='networkidle')
    nav(page, 'Ringkasan')
    expect(estimate).to_contain_text('tidak dapat dibaca')
    region.get_by_text('Perkiraan total dengan kurs acuan', exact=True).click()
    expect(region.get_by_role('button', name='Simpan kurs', exact=True)).to_be_disabled()
    assert stored() == '{rusak', stored()
    case.assert_unchanged()


def source_read_and_backup(case):
    before = stored_document(case.page)
    assert before['metadata']['facts'] == case.data['metadata']['facts']
    case.semantic_checks += 1
    case.totals(1_000, 300, 10_000, 10_700)
    for scope in ['digital', 'bank', 'all']:
        case.scope(scope)
    for period in ['all', 'month']:
        case.period(period)
    nav(case.page, 'Transaksi')
    case.page.get_by_label('Cari transaksi', exact=True).fill('Synthetic')
    case.assert_unchanged()
    nav(case.page, 'Ringkasan')
    file = case.args.output / f'{case.name}-synthetic-backup.json'
    with case.page.expect_download() as download:
        backup_action(case.page, 'Cadangkan transaksi saja').click()
    download.value.save_as(file)
    assert read_document(file) == before
    case.semantic_checks += 1
    case.assert_unchanged()
    case.page.reload(wait_until='networkidle')
    assert stored_document(case.page) == before
    case.semantic_checks += 1
    case.assert_unchanged()


def visual(case):
    pending_and_adjustment(case)
    page = case.page
    for selector in ['Dompet', 'Bulan laporan']:
        node = page.get_by_label(selector, exact=True)
        node.scroll_into_view_if_needed()
        box = node.bounding_box()
        assert box and box['x'] >= -1 and box['x'] + box['width'] <= case.width + 1, (selector, box)
        node.focus(); expect(node).to_be_focused()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.get_by_test_id('cashflow-inflow').scroll_into_view_if_needed()
    case.unfold()
    page.screenshot(path=str(case.args.output / f'{case.name}-overview.png'), full_page=True)
    samples = [('headline', page.get_by_test_id('cashflow-inflow'), TEXT_CONTRAST_JS),
               ('reconciliation-equation', page.locator('.cashflow-equation'), TEXT_CONTRAST_JS),
               ('reconciliation-explanation', page.locator('.cashflow-explanation').last, TEXT_CONTRAST_JS),
               ('breakdown', page.get_by_test_id('cashflow-breakdown'), TEXT_CONTRAST_JS),
               ('control', page.get_by_label('Dompet', exact=True), CONTROL_CONTRAST_JS)]
    for kind, target, script in samples:
        target.scroll_into_view_if_needed()
        result = page.evaluate(script)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    case.assert_unchanged()


def first_fold(case):
    page = case.page
    card = page.locator('.balance-card')
    action = page.get_by_role('button', name='Catat transaksi', exact=True)
    amount = page.get_by_test_id('cashflow-closing')

    def check_frame():
        assert page.evaluate('window.scrollY') == 0
        nav_top = page.locator('.mobile-nav').bounding_box()['y']
        for node in [amount, card.locator('.balance-meta'), card.locator('.balance-period'), action]:
            expect(node).to_have_count(1)
            box = node.bounding_box()
            assert box and box['y'] >= 0 and box['y'] + box['height'] <= nav_top, (box, nav_top)
            assert box['x'] >= 0 and box['x'] + box['width'] <= case.width + 1, box
        assert action.evaluate('el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }')

    check_frame()
    expect(card.locator('.balance-demo')).to_have_count(1 if case.data['demo'] else 0)
    expect(amount).to_have_attribute('data-amount', '29750')
    expect(card.locator('.balance-label')).to_have_text(re.compile(r'^Saldo per \d{1,2} \S+ \d{4}$'))
    case.scope('second')
    page.evaluate('window.scrollTo(0, 0)')
    check_frame()
    expect(card.locator('.balance-meta')).to_have_text('Synthetic second bank')
    expect(amount).to_have_attribute('data-amount', '19750')
    case.month('2026-11')  # MW-314: the picker offers next month; on the fixed clock (31 Oct 2026) November has not started.
    page.evaluate('window.scrollTo(0, 0)')
    check_frame()
    expect(amount).to_have_text('Belum tersedia')
    expect(card.locator('.balance-label')).to_have_text('Saldo akhir periode')
    expect(page.get_by_test_id('cashflow-verdict')).to_have_text('Periode belum dimulai, jadi belum ada saldo periode yang dihitung.')
    expect(card.locator('.balance-period')).to_contain_text('periode belum dimulai')
    # An opened panel stays open after visiting another page; the untouched one keeps its default.
    folds = page.locator('[data-cashflow-fold]')
    expect(folds.first).to_have_attribute('aria-expanded', 'false')
    folds.first.click()
    mobile_nav = page.locator('.mobile-nav')
    mobile_nav.get_by_role('button', name='Dompet', exact=True).click()
    mobile_nav.get_by_role('button', name='Ringkasan', exact=True).click()
    expect(folds.first).to_have_attribute('aria-expanded', 'true')
    expect(folds.nth(1)).to_have_attribute('aria-expanded', 'false')
    case.assert_unchanged()


def source_fixture():
    rows = [entry('source-in', 1_000, 'income'),
            entry('source-out', 300, 'expense', category='Pendidikan')]
    m = metadata()
    balance = 10_000
    for index, row in enumerate(rows):
        signed = -row['amount'] if row['type'] == 'expense' else row['amount']
        balance += signed
        fact_id = f'fact-{index}'
        m['facts'].append({'id': fact_id, 'walletId': 'bank', 'currency': 'TRY',
            'postedOn': row['date'], 'signedAmount': signed,
            'balanceAfter': balance, 'description': f'Synthetic source row {index}',
            'fingerprintVersion': 'ziraat-v1', 'fingerprint': f'ziraat:{index + 1:016x}'})
        m['links'].append({'entryId': row['id'], 'source': fact_id})
    m['statements'] = [{'id': 'statement', 'walletId': 'bank', 'currency': 'TRY',
        'periodStart': '2026-10-15', 'periodEnd': '2026-10-15',
        'openingBalance': 10_000, 'closingBalance': 10_700,
        'rowIds': [fact['id'] for fact in m['facts']]}]
    return document(rows, [wallet(), wallet('digital', 'Synthetic ewallet', opening=0, kind='ewallet')], m)


def spending_calendar(case):
    page = case.page
    toggle = page.get_by_role('button', name=re.compile('^Kalender pengeluaran'))
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(page.locator('.spending-day')).to_have_count(0)
    toggle.click()
    expect(page.locator('.spending-day')).to_have_count(371)
    day = page.get_by_role('button', name=re.compile(r'^30 Sep 2026:.*4,50$'))
    day.click()
    details = page.get_by_role('region', name='Pengeluaran 30 Sep 2026', exact=True)
    expect(details).to_contain_text('Buku sintetis')
    expect(details).to_contain_text('Pendidikan')
    expect(details).to_contain_text('Biaya transfer')
    expect(details).not_to_contain_text('50,00')
    details.get_by_role('button', name='Lihat bulan ini di Transaksi').click()
    expect(page.get_by_label('Periode transaksi', exact=True)).to_have_value('2026-09')
    expect(page.get_by_test_id('history-scope')).to_contain_text('September 2026')
    case.assert_unchanged()


def spending_calendar_controls(case):
    page = case.page
    toggle = page.get_by_role('button', name=re.compile('^Kalender pengeluaran'))
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(page.locator('.spending-day')).to_have_count(0)
    case.month('2026-09')
    # The calendar still ends today while the cashflow report shows September.
    mobile = case.width == 390
    if mobile:
        toggle.tap()
    else:
        toggle.click()
    grid = page.get_by_role('group', name='Pengeluaran per hari')
    cells = grid.get_by_role('button')
    expect(cells).to_have_count(371)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # MW-211a: the weekday and month-part averages sit under the grid, inside the panel.
    pattern = page.get_by_test_id('spending-pattern')
    expect(pattern.locator('h3')).to_contain_text('Paling boros di hari')
    expect(pattern.get_by_test_id('spending-weekday-pattern').locator('li')).to_have_count(7)
    expect(pattern.get_by_test_id('spending-month-pattern').locator('li')).to_have_count(3)
    # MW-328c: in each list every bar starts and ends at the same place, so lengths compare however wide a label or amount is.
    for list_id in ('spending-weekday-pattern', 'spending-month-pattern'):
        tracks = page.evaluate('''id => [...document.querySelectorAll(`[data-testid="${id}"] .spending-pattern-bar`)]
          .map(bar => { const r = bar.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; })''', list_id)
        assert tracks and len(set(map(tuple, tracks))) == 1, (list_id, tracks)
    pattern_box = pattern.bounding_box()
    assert pattern_box and pattern_box['x'] >= -1 and pattern_box['x'] + pattern_box['width'] <= case.width + 1, pattern_box
    pattern_contrast = page.evaluate(TEXT_CONTRAST_JS)
    pattern_contrast['kind'] = 'spending-pattern'
    case.contrasts.append(pattern_contrast)
    assert not pattern_contrast['failures'], pattern_contrast['failures']
    expect(page.locator('.spending-weekdays span')).to_have_text(['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'])
    expect(grid.locator('[tabindex="0"]')).to_have_count(1)
    scroll = page.locator('.spending-scroll')
    extent, position = scroll.evaluate('el => [el.scrollWidth - el.clientWidth, el.scrollLeft]')
    assert abs(extent - position) <= 1, (extent, position)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    if mobile:
        assert extent > 0
        box = cells.last.bounding_box()
        assert box['width'] >= 44 and box['height'] >= 44, box

    toggle.focus()
    # MW-228a: the range picker sits between the header and the grid.
    page.keyboard.press('Tab')
    expect(page.get_by_label('Rentang kalender', exact=True)).to_be_focused()
    page.keyboard.press('Tab')
    expect(cells.last).to_be_focused()
    for key, date in [('ArrowLeft', '24 Okt 2026'), ('ArrowUp', '23 Okt 2026'),
                      ('ArrowDown', '24 Okt 2026'), ('ArrowRight', '31 Okt 2026'),
                      ('Home', '26 Okt 2025'), ('End', '31 Okt 2026')]:
        page.keyboard.press(key)
        focused = grid.locator(':focus')
        expect(focused).to_have_attribute('aria-label', re.compile('^' + date))
        expect(grid.locator('[tabindex="0"]')).to_have_count(1)
    page.keyboard.press('Enter')
    expect(page.get_by_role('region', name='Pengeluaran 31 Okt 2026')).to_contain_text('Tidak ada pengeluaran tercatat.')

    colours = []
    for i in range(5):
        cell = cells.last if i == 0 else grid.get_by_role('button', name=re.compile(f'^{26 + i} Sep 2026:'))
        expect(cell).to_have_attribute('data-level', str(i))
        colours.append(cell.evaluate('el => getComputedStyle(el).backgroundColor'))
    assert len(set(colours)) == 5, colours
    day = grid.get_by_role('button', name=re.compile('^30 Sep 2026:.*4$'))
    if mobile:
        day.tap()
    else:
        day.click()
    details = page.get_by_role('region', name='Pengeluaran 30 Sep 2026')
    expect(details).to_contain_text('Buku terakhir')
    expect(details).to_contain_text('Pendidikan')
    expect(day).to_have_attribute('aria-pressed', 'true')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    panel = page.locator('.spending-calendar')
    panel.evaluate("el => el.scrollIntoView({ block: 'center' })")
    panel.screenshot(path=str(case.args.output / f'{case.name}.png'))
    details.get_by_role('button', name='Lihat bulan ini di Transaksi').click()
    expect(page.get_by_label('Periode transaksi', exact=True)).to_have_value('2026-09')
    expect(page.get_by_test_id('history-scope')).to_contain_text('September 2026')
    case.assert_unchanged()


def spending_calendar_year(case):
    """MW-228a: the calendar shows the last 53 weeks or one whole year, with a line that sums the days shown; nothing is stored."""
    page = case.page
    toggle = page.get_by_role('button', name=re.compile('^Kalender pengeluaran'))
    toggle.click()
    panel = page.locator('.spending-calendar')
    grid = page.get_by_role('group', name='Pengeluaran per hari')
    cells = grid.get_by_role('button')
    summary = page.get_by_test_id('spending-calendar-summary')
    picker = page.get_by_label('Rentang kalender', exact=True)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    expect(cells).to_have_count(371)
    expect(picker.locator('option')).to_have_text(['53 minggu terakhir', 'Tahun 2026', 'Tahun 2025'])
    # 26 Oct 2025 to 31 Oct 2026: the 31 December and 2 October rows.
    expect(summary).to_have_attribute('data-total', '600')
    expect(summary).to_have_attribute('data-days', '2')
    expect(summary).to_have_attribute('data-quiet', '369')
    picker.select_option('2025')
    expect(cells).to_have_count(365)
    expect(cells.first).to_have_attribute('aria-label', re.compile('^1 Jan 2025:'))
    expect(cells.last).to_have_attribute('aria-label', re.compile('^31 Des 2025:'))
    expect(summary).to_have_attribute('data-total', '1400')
    expect(summary).to_have_attribute('data-days', '2')
    expect(summary).to_have_attribute('data-quiet', '363')
    expect(summary).to_contain_text('terbesar 4 Mar 2025')
    expect(grid.get_by_role('button', name=re.compile('^4 Mar 2025:'))).to_have_attribute('data-level', '3')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    for target in [picker, summary]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    panel.evaluate("el => el.scrollIntoView({ block: 'center' })")
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'spending-calendar-year'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    panel.screenshot(path=str(case.args.output / f'{case.name}.png'))
    picker.select_option('2026')
    expect(cells).to_have_count(304)
    expect(cells.last).to_have_attribute('aria-label', re.compile('^31 Okt 2026:'))
    expect(summary).to_have_attribute('data-total', '200')
    case.assert_unchanged()
    # Hidden amounts keep the counts but drop the total and the colours.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.get_by_role('button', name=re.compile('^Kalender pengeluaran')).click()
    expect(summary).to_have_attribute('data-days', '2')
    expect(summary).not_to_have_attribute('data-total', re.compile('.'))
    expect(grid.locator('[data-level="0"]')).to_have_count(371)
    case.assert_unchanged()


def monthly_trend(case):
    page = case.page
    mobile = case.width < 600
    # The fold's name follows the chosen range (MW-201a), so the same button is found under every range.
    toggle = page.get_by_role('button', name=re.compile('^Tren (\\d+ (bulan|tahun)|semua catatan)'))
    table = page.get_by_test_id('trend-table')
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(table).to_have_count(0)
    # The trend ends with today's month whatever month the report above shows.
    case.month('2026-09')

    def press():
        if mobile:
            toggle.tap()
        else:
            toggle.click()
    press()
    expect(toggle).to_have_attribute('aria-expanded', 'true')
    expect(table).to_be_visible()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    rows = table.locator('tbody tr')
    expect(rows).to_have_count(6)
    assert rows.evaluate_all('rows => rows.map(row => row.dataset.month)') == [
        '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']
    expect(table.locator('tbody th')).to_have_text(['Mei 2026', 'Jun 2026', 'Jul 2026', 'Agu 2026', 'Sep 2026', 'Okt 2026'])
    # 31 October is the last day of its month, so no row is marked as still running.
    expect(table.locator('.trend-partial')).to_have_count(0)
    # Pending, cash, other-currency and future rows are in the fixture but not in these totals.
    expected = {'2026-05': (100_000, 25_000), '2026-06': (0, 0), '2026-07': (0, 0),
                '2026-08': (0, 0), '2026-09': (0, 40_150), '2026-10': (20_000, 50_000)}
    for month, (income, expense) in expected.items():
        row = table.locator(f'tr[data-month="{month}"]')
        for kind, value in [('income', income), ('expense', expense)]:
            cell = row.locator(f'td[data-trend="{kind}"]')
            expect(cell).to_have_attribute('data-amount', str(value))
            if value:
                expect(cell).to_contain_text(money_text(value))
                share = cell.evaluate("""cell => {
                  const bar = cell.querySelector('.trend-bar').getBoundingClientRect();
                  const track = cell.querySelector('.trend-track').getBoundingClientRect();
                  return bar.height > 0 && track.width > 0 ? bar.width / track.width : -1;
                }""")
                assert abs(share - value / 100_000) <= .03, (month, kind, share)
            else:
                expect(cell.locator('.trend-bar')).to_have_count(0)
                expect(cell.locator('.screen-reader-only')).to_have_text(re.compile('0'))
    colours = table.evaluate("""table => ['.trend-bar.income', '.trend-bar.expense', '.trend-track']
      .map(selector => getComputedStyle(table.querySelector(selector)).backgroundColor)""")
    assert len(set(colours)) == 3 and 'rgba(0, 0, 0, 0)' not in colours, colours
    expect(page.locator('.trend-caption')).to_contain_text('Panjang batang dibandingkan dengan angka terbesar')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    wrap = page.locator('.trend-wrap')
    assert wrap.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Trend table does not fit its panel'
    panel = page.locator('.monthly-trend')
    panel.evaluate("el => el.scrollIntoView({ block: 'center' })")
    panel.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # MW-131c: one category followed across the same six months.
    choice = page.get_by_label('Kategori tren', exact=True)
    expect(choice).to_have_value('')
    expect(choice.locator('option')).to_have_text(['Semua pemasukan dan pengeluaran', 'Makan', 'Pendidikan', 'Biaya transfer'])
    for name, spent in [('Makan', [0, 0, 0, 0, 40_000, 50_000]), ('Biaya transfer', [0, 0, 0, 0, 150, 0])]:
        choice.select_option(name)
        expect(table).to_have_attribute('data-category', name)
        expect(table.locator('thead th')).to_have_text(['Bulan', 'Pengeluaran'])
        expect(table.locator('td[data-trend="income"], td[data-trend="expense"]')).to_have_count(0)
        cells = table.locator('td[data-trend="category"]')
        expect(cells).to_have_count(6)
        assert cells.evaluate_all('cells => cells.map(cell => Number(cell.dataset.amount))') == spent
        for index, value in enumerate(spent):
            cell = cells.nth(index)
            if value:
                expect(cell).to_contain_text(money_text(value))
                share = cell.evaluate("""cell => {
                  const bar = cell.querySelector('.trend-bar.expense').getBoundingClientRect();
                  const track = cell.querySelector('.trend-track').getBoundingClientRect();
                  return bar.height > 0 && track.width > 0 ? bar.width / track.width : -1;
                }""")
                assert abs(share - value / max(spent)) <= .03, (name, index, share)
            else:
                expect(cell.locator('.trend-bar')).to_have_count(0)
        expect(page.locator('.trend-caption')).to_contain_text(f'Hanya pengeluaran “{name}” yang terkonfirmasi')
        expect(page.locator('.trend-caption')).to_contain_text('bulan terbesar kategori ini')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert wrap.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Category trend table does not fit its panel'
        assert choice.evaluate('el => el.getBoundingClientRect().right <= innerWidth + 1'), 'Category choice leaves the screen'
    panel.screenshot(path=str(case.args.output / f'{case.name}-category.png'))
    choice.select_option('')
    expect(table).not_to_have_attribute('data-category', re.compile('.'))
    expect(table.locator('td[data-trend="income"]')).to_have_count(6)
    expect(table.locator('td[data-trend="category"]')).to_have_count(0)
    case.assert_unchanged()
    # MW-201a: the same months as a chart, and a range that is remembered on this device.
    chart = page.get_by_test_id('trend-chart')
    expect(chart).to_have_attribute('data-months', '6')
    expect(chart.locator('.trend-col')).to_have_count(6)
    october = chart.locator('[data-chart-month="2026-10"]')
    heights = october.evaluate("""col => [...col.querySelectorAll('.trend-col-bar')].map(bar => bar.getBoundingClientRect().height)""")
    tallest = chart.evaluate("""chart => Math.max(...[...chart.querySelectorAll('.trend-col-bar')].map(bar => bar.getBoundingClientRect().height))""")
    # October: 200 income and 500 spending against May's 1000 income.
    assert tallest > 0 and abs(heights[0] / tallest - .2) <= .03 and abs(heights[1] / tallest - .5) <= .03, (heights, tallest)
    assert chart.evaluate('el => el.getBoundingClientRect().right <= innerWidth + 1'), 'Trend chart leaves the screen'
    # MW-201b: income minus spending as a line under the bars.
    difference = page.get_by_test_id('trend-difference')
    expect(difference).to_be_visible()
    chart_months = chart.evaluate("chart => [...chart.querySelectorAll('[data-chart-month]')].map(col => col.dataset.chartMonth)")
    values = difference.get_attribute('data-values').split(' ')
    # In minor units like the table's data-amount: October is 20.000 in minus 50.000 out.
    assert len(values) == 6 and values[chart_months.index('2026-10')] == '-30000', (chart_months, values)
    box = difference.bounding_box()
    assert box and box['width'] > 0 and box['height'] > 0, box
    assert difference.evaluate('el => el.getBoundingClientRect().right <= innerWidth + 1'), 'Difference line leaves the screen'
    expect(page.locator('.trend-legend')).to_contain_text('Selisih')
    range_choice = page.get_by_label('Rentang tren', exact=True)
    expect(range_choice).to_have_value('6')
    range_choice.select_option(label='1 tahun')
    expect(rows).to_have_count(12)
    expect(chart).to_have_attribute('data-months', '12')
    expect(toggle).to_contain_text('Tren 1 tahun')
    assert page.evaluate("localStorage.getItem('uangku:trend-range:v1')") == '12'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    panel.screenshot(path=str(case.args.output / f'{case.name}-year.png'))
    range_choice.select_option(label='1 bulan')
    expect(rows).to_have_count(1)
    expect(chart.locator('.trend-col')).to_have_count(1)
    expect(difference).to_have_count(0)
    range_choice.select_option(label='Semua catatan')
    expect(toggle).to_contain_text('Tren semua catatan')
    range_choice.select_option(label='6 bulan')
    expect(rows).to_have_count(6)
    assert page.evaluate("localStorage.getItem('uangku:trend-range:v1')") is None
    case.assert_unchanged()
    press()
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(table).to_have_count(0)
    case.assert_unchanged()


def monthly_trend_empty(case):
    page = case.page
    toggle = page.get_by_role('button', name=re.compile('^Tren 6 bulan'))
    expect(toggle).to_contain_text('semua rekening USD')
    toggle.click()
    expect(page.get_by_test_id('trend-empty')).to_have_text('Belum ada pemasukan atau pengeluaran terkonfirmasi dalam rentang ini.')
    expect(page.get_by_test_id('trend-table')).to_have_count(0)
    expect(page.locator('.trend-caption')).not_to_contain_text('Panjang batang')
    expect(page.get_by_label('Kategori tren', exact=True)).to_have_count(0)
    case.assert_unchanged()


def recurring_panel(case):
    """MW-157b: read-only list of what looks recurring, with this month's status."""
    page = case.page
    mobile = case.width < 600
    toggle = page.get_by_role('button', name=re.compile('^Kelihatannya rutin'))
    items = page.locator('.recurring-row')
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(toggle).to_contain_text('semua rekening TRY')
    expect(items).to_have_count(0)
    # The status is about today's month whatever month the report above shows.
    case.month('2026-09')

    def press():
        if mobile:
            toggle.tap()
        else:
            toggle.click()
    press()
    expect(toggle).to_have_attribute('aria-expanded', 'true')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # Cash, other-currency, pending and one-off rows are in the fixture but not in this list.
    expect(items).to_have_count(3)
    expect(items.locator('.recurring-name')).to_have_text(['langganan musik sintetis', 'uang saku sintetis', 'sewa kamar sintetis'])
    assert items.evaluate_all('rows => rows.map(row => [row.dataset.status, row.dataset.late || "", row.dataset.cadence, row.dataset.type])') == [
        ['awaited', 'true', 'monthly', 'expense'], ['arrived', '', 'weekly', 'income'], ['arrived', '', 'monthly', 'expense']]
    assert items.locator('.recurring-amount').evaluate_all('cells => cells.map(cell => cell.dataset.amount)') == ['5000', '10000', '250000']
    expect(items.nth(0).locator('.recurring-amount')).to_contain_text('sekitar')
    expect(items.nth(2).locator('.recurring-amount')).not_to_contain_text('sekitar')
    expect(items.nth(0).locator('.recurring-status')).to_have_text('Belum tercatat bulan ini · biasanya sekitar 28 Okt 2026')
    expect(items.nth(2).locator('.recurring-status')).to_have_text('Sudah tercatat bulan ini · 5 Okt 2026')
    expect(items.nth(1).locator('.recurring-status')).to_have_text('Sudah tercatat bulan ini · 24 Okt 2026, berikutnya 31 Okt 2026')
    expect(items.nth(2).locator('.recurring-meta')).to_have_text('Pengeluaran tiap bulan · Synthetic bank alpha · 3 kali berturut-turut')
    expect(items.nth(1).locator('.recurring-meta')).to_have_text('Pemasukan tiap minggu · Synthetic ewallet · 3 kali berturut-turut')
    panel = page.locator('.recurring-panel')
    # MW-187a: a year of each bill and their total; no price went up in this fixture.
    total = panel.get_by_test_id('recurring-yearly-total')
    expect(total).to_have_attribute('data-amount', '3060000')
    expect(total).to_contain_text('(2 tagihan, dengan harga terbaru)')
    assert items.evaluate_all('rows => rows.map(row => row.querySelector(".recurring-yearly")?.dataset.amount || "")') == ['60000', '', '3000000']
    expect(panel.get_by_test_id('price-rise')).to_have_count(0)
    expect(panel.locator('.recurring-caption')).to_contain_text('tidak ada catatan yang dibuat atau diubah')
    # MW-187b: besides the fold toggle, each bill has a "Langganan" box and nothing else.
    expect(panel.locator('button, input, select, a')).to_have_count(3)
    marks = panel.get_by_role('checkbox', name=re.compile('sebagai langganan$'))
    expect(marks).to_have_count(2)
    expect(panel.get_by_test_id('recurring-mark-help')).to_be_visible()
    expect(panel.get_by_test_id('recurring-split')).to_have_count(0)
    music = panel.get_by_role('checkbox', name='Tandai langganan musik sintetis sebagai langganan', exact=True)
    # The box follows the stored mark, which is saved a moment after the click, so wait for it rather than use check().
    if mobile:
        music.tap()
    else:
        music.click()
    expect(music).to_be_checked()
    expect(panel.get_by_test_id('recurring-subscriptions')).to_have_attribute('data-amount', '60000')
    expect(panel.get_by_test_id('recurring-subscriptions')).to_contain_text('(1 tagihan)')
    expect(panel.get_by_test_id('recurring-other-bills')).to_have_attribute('data-amount', '3000000')
    expect(panel.get_by_test_id('recurring-mark-help')).to_have_count(0)
    stored = page.evaluate("() => localStorage.getItem('uangku:subscription-marks:v1')")
    assert stored and 'langganan musik sintetis' in stored, 'The subscription mark was not stored'
    # Marking a bill is not a change to the ledger.
    case.assert_unchanged()
    if mobile:
        music.tap()
    else:
        music.click()
    expect(music).not_to_be_checked()
    expect(panel.get_by_test_id('recurring-split')).to_have_count(0)
    assert page.evaluate("() => localStorage.getItem('uangku:subscription-marks:v1')") is None, 'Unmarking left a stored mark'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert panel.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Recurring list does not fit its panel'
    panel.evaluate("el => el.scrollIntoView({ block: 'center' })")
    panel.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    press()
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(items).to_have_count(0)
    case.assert_unchanged()


def recurring_price_rise(case):
    """MW-187a: the newest charge of a bill costs more than the one before."""
    page = case.page
    toggle = page.get_by_role('button', name=re.compile('^Kelihatannya rutin'))
    toggle.click()
    rise = page.get_by_test_id('price-rise')
    expect(rise).to_have_count(1)
    expect(rise).to_contain_text('Harga naik dari')
    expect(rise).to_contain_text('5 Okt 2026')
    expect(page.locator('.recurring-yearly')).to_have_attribute('data-amount', '3120000')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    page.locator('.recurring-panel').screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()


def forecast_card(case):
    """MW-157c: read-only month-end estimate: today's balance plus what still looks due this month."""
    page = case.page
    mobile = case.width < 600
    panel = page.locator('.forecast-panel')
    toggle = page.get_by_role('button', name=re.compile('^Perkiraan saldo akhir bulan'))
    rows = panel.locator('.forecast-row')
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(toggle).to_contain_text('semua rekening TRY')
    expect(panel.get_by_test_id('forecast-total')).to_have_count(0)
    # The estimate is about today's month whatever month the report above shows.
    case.month('2026-09')

    def press():
        if mobile:
            toggle.tap()
        else:
            toggle.click()
    press()
    expect(toggle).to_have_attribute('aria-expanded', 'true')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    total = panel.get_by_test_id('forecast-total')
    expect(total).to_contain_text('Perkiraan')
    expect(total).to_contain_text('Saldo 31 Okt 2026')
    # Today is the month's last day: only what is expected today still counts. The rent already came, the
    # music subscription is overdue, and cash, other-currency, pending and one-off rows never count.
    expect(rows).to_have_count(2)
    expect(rows.locator('.recurring-name')).to_have_text(['internet sintetis', 'uang saku sintetis'])
    assert rows.evaluate_all('rows => rows.map(row => [row.dataset.type, row.dataset.date])') == [
        ['expense', '2026-10-31'], ['income', '2026-10-31']]
    assert rows.locator('.recurring-amount').evaluate_all('cells => cells.map(cell => cell.dataset.amount)') == ['-40000', '10000']
    expect(rows.nth(0).locator('.recurring-meta')).to_have_text('Pengeluaran tiap bulan · Synthetic bank alpha · perkiraan 31 Okt 2026')
    expect(rows.nth(1).locator('.recurring-meta')).to_have_text('Pemasukan tiap minggu · Synthetic ewallet · perkiraan 31 Okt 2026')
    amount = lambda name: int(panel.get_by_test_id('forecast-' + name).get_attribute('data-amount'))
    assert (amount('income'), amount('expense')) == (10_000, 40_000)
    assert amount('balance') > 0 and amount('total') == amount('balance') - 30_000, 'Forecast is not balance plus what is expected'
    expect(panel.get_by_test_id('forecast-balance').locator('xpath=preceding-sibling::dt')).to_have_text('Saldo hari ini · 31 Okt 2026')
    expect(panel.get_by_test_id('forecast-overdue')).to_contain_text('1 pola rutin sudah lewat tanggal biasanya')
    expect(panel.locator('.forecast-caption')).to_contain_text('Ini perkiraan, bukan saldo bank')
    expect(panel.locator('.forecast-caption')).to_contain_text('tidak ada catatan yang dibuat atau diubah')
    # MW-157d: the ordinary daily spending is a separate guess under the estimate. The history reaches back 90
    # days (from 28 July); the one-off purchase is a single day out of 90, so the median day is without
    # spending, and on the month's last day no day is left anyway.
    daily = panel.get_by_test_id('forecast-daily')
    expect(daily.locator('.forecast-heading')).to_have_text('Tebakan Pengeluaran harian biasa')
    expect(daily).to_contain_text('per hari × 0 hari lagi')
    expect(daily.locator('.forecast-daily-caption')).to_contain_text('Tebakan statistik, terpisah dari perkiraan di atas')
    expect(daily.locator('.forecast-daily-caption')).to_contain_text('90 hari terakhir (2 Agu 2026–30 Okt 2026)')
    assert amount('daily-total') == 0 and amount('daily-balance') == amount('total'), 'Daily guess changed the month-end figure'
    assert panel.evaluate("el => el.querySelector('.forecast-caption').compareDocumentPosition(el.querySelector('.forecast-daily')) & Node.DOCUMENT_POSITION_FOLLOWING"), 'Daily guess is not below the estimate'
    # MW-212a: under it, a straight line to 31 December from the average of the finished months. On 31 October
    # two whole months are left this year and fourteen up to the end of next year.
    year = panel.get_by_test_id('year-end')
    expect(year.locator('.forecast-heading')).to_have_text('Tebakan Proyeksi saldo akhir tahun')
    pick = year.get_by_label('Proyeksi sampai', exact=True)
    expect(pick).to_have_value('0')
    assert panel.evaluate("el => el.querySelector('.forecast-daily').compareDocumentPosition(el.querySelector('[data-testid=year-end]')) & Node.DOCUMENT_POSITION_FOLLOWING"), 'Year-end line is not below the daily guess'
    expect(year).to_contain_text('× 2 bulan lagi')
    yearly = lambda name: int(year.get_by_test_id('year-end-' + name).get_attribute('data-amount'))
    assert yearly('balance') == amount('balance') and yearly('total') == yearly('balance') + 2 * yearly('average'), 'Year-end line is not balance plus the average'
    pick.select_option('1')
    expect(year).to_contain_text('Saldo 31 Des 2027')
    expect(year).to_contain_text('× 14 bulan lagi')
    assert yearly('total') == yearly('balance') + 14 * yearly('average')
    expect(year.locator('.forecast-daily-caption')).to_contain_text('Garis lurus, bukan janji')
    assert year.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Year-end line does not fit'
    # Read-only: the fold toggle, the year choice and the 3/6/12-month range of the lowest-balance line (MW-340a) are the card's only controls.
    expect(panel.get_by_test_id('low-point').locator('button')).to_have_text(['3 bulan', '6 bulan', '12 bulan'])
    expect(panel.locator('button, input, select, a')).to_have_count(5)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert panel.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Forecast card does not fit its panel'
    panel.evaluate("el => el.scrollIntoView({ block: 'center' })")
    panel.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    press()
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(rows).to_have_count(0)
    case.assert_unchanged()


def forecast_card_empty(case):
    page = case.page
    panel = page.locator('.forecast-panel')
    toggle = page.get_by_role('button', name=re.compile('^Perkiraan saldo akhir bulan'))
    expect(toggle).to_contain_text('semua rekening USD')
    toggle.click()
    expect(panel.get_by_test_id('forecast-empty')).to_contain_text('perkiraannya sama dengan saldo hari ini')
    expect(panel.locator('.forecast-row')).to_have_count(0)
    # Nothing is expected, so the estimate is today's balance: the opening balance of the only USD account.
    expect(panel.get_by_test_id('forecast-total')).to_have_attribute('data-amount', '0')
    expect(panel.get_by_test_id('forecast-balance')).to_have_attribute('data-amount', '0')
    expect(panel.get_by_test_id('forecast-overdue')).to_have_count(0)
    expect(panel.locator('.forecast-caption')).to_contain_text('rekening dan e-wallet USD')
    # MW-157d: no USD history at all, so there is no daily guess yet.
    expect(panel.get_by_test_id('forecast-daily-none')).to_contain_text('Riwayat rekening dan e-wallet USD belum sampai 90 hari')
    expect(panel.get_by_test_id('forecast-daily-total')).to_have_count(0)
    case.assert_unchanged()


def recurring_panel_empty(case):
    page = case.page
    toggle = page.get_by_role('button', name=re.compile('^Kelihatannya rutin'))
    expect(toggle).to_contain_text('semua rekening USD')
    toggle.click()
    expect(page.get_by_test_id('recurring-empty')).to_contain_text('Belum ada pola rutin yang terlihat.')
    expect(page.locator('.recurring-row')).to_have_count(0)
    expect(page.locator('.recurring-caption')).to_contain_text('rekening dan e-wallet USD')
    case.assert_unchanged()


def sankey_copy(case):
    page = case.page
    button = page.get_by_role('button', name='Salin untuk SankeyMATIC', exact=True)
    dialog = page.get_by_role('dialog', name='Ekspor untuk SankeyMATIC', exact=True)
    preview = dialog.get_by_role('textbox', name='Teks diagram', exact=True)
    external = []
    def observe(request):
        if urlsplit(request.url).hostname == 'sankeymatic.com':
            external.append(request.url)
    page.on('request', observe)
    # Check the actual preview in a fresh browser; no access to the system clipboard is needed.
    page.evaluate("""Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: async () => { throw new DOMException('Denied', 'NotAllowedError'); } } })""")
    button.click()
    expected = ('// Uangku · 2026-10 · TRY\nPemasukan [50.00] Kas bulan ini\n'
                'Kas bulan ini [21.00] Pendidikan\nKas bulan ini [29.00] Sisa')
    expect(preview).to_have_value(expected)
    expect(dialog.get_by_role('status')).to_contain_text('salin manual')
    expect(preview).to_have_attribute('readonly', '')
    preview.focus()
    preview.press('ControlOrMeta+a')
    assert preview.evaluate('el => el.value.slice(el.selectionStart, el.selectionEnd)') == expected
    link = dialog.get_by_role('link', name='Buka SankeyMATIC', exact=True)
    expect(link).to_have_attribute('href', 'https://sankeymatic.com/build/')
    expect(link).to_have_attribute('target', '_blank')
    dialog.get_by_role('button', name='Selesai', exact=True).click()
    case.month('2026-09')
    page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    case.scope('usd')
    page.evaluate('navigator.clipboard.writeText = async () => {}')
    button.click()
    expect(preview).to_have_value('// Uangku · 2026-09 · USD\nKas bulan ini [7.25] Tiket\nDari saldo [7.25] Kas bulan ini')
    expect(dialog.get_by_role('status')).to_contain_text('Teks disalin')
    dialog.get_by_role('button', name='Selesai', exact=True).click()
    case.period('all')
    expect(button).to_have_count(0)
    assert external == []
    case.assert_unchanged()


def ai_summary_copy(case):
    """MW-158a: a preview first, then a copy; one month and one currency, every account, no request leaves the page."""
    page = case.page
    privacy = 'uangku:privacy:v1'
    page.evaluate('(value) => localStorage.setItem("uangku:budgets:v1", value)', compact({'TRY': {'Pendidikan': 2500}}))
    page.reload(wait_until='networkidle')
    case.assert_unchanged()
    origin = urlsplit(case.args.url).netloc
    external = []
    page.on('request', lambda request: external.append(request.url)
            if urlsplit(request.url).netloc not in ('', origin) else None)
    page.evaluate("""Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: async text => { window.copiedSummary = text; } } })""")
    button = page.get_by_role('button', name='Salin ringkasan untuk AI', exact=True)
    dialog = page.get_by_role('dialog', name='Ringkasan untuk AI', exact=True)
    preview = dialog.get_by_role('textbox', name='Teks ringkasan', exact=True)
    button.scroll_into_view_if_needed()
    box = button.bounding_box()
    assert box and box['x'] >= -1 and box['x'] + box['width'] <= case.width + 1, box
    button.click()
    expect(dialog.get_by_role('status')).to_contain_text('Uangku tidak mengirim teks ini ke mana pun')
    text = preview.input_value()
    lines = text.split('\n')
    assert lines[:3] == ['Ringkasan keuangan dari Uangku',
                         'Bulan: Oktober 2026 (1 Okt 2026 – 31 Okt 2026, bulan berjalan)',
                         'Mata uang: TRY · semua rekening dan e-wallet, tanpa dompet tunai'], lines[:3]
    for line in ['Pemasukan: ₺50', 'Pengeluaran: ₺21', 'Selisih: +₺29',
                 '- Pendidikan: ₺21 dari anggaran ₺25 (sisa ₺4, hampir habis)',
                 'Anggaran bulanan: 0 lewat batas, 1 hampir habis (80% atau lebih), 0 aman.']:
        assert line in lines, (line, lines)
    # Nothing reaches the clipboard before the owner has seen the text and pressed copy.
    assert page.evaluate('window.copiedSummary') is None
    expect(preview).to_have_attribute('readonly', '')
    for target in [dialog, preview]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.screenshot(path=str(case.args.output / f'{case.name}-dialog.png'))
    dialog.get_by_role('button', name='Salin teks', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('Teks disalin')
    assert page.evaluate('window.copiedSummary') == text
    # MW-352b (idea 122): last month and the explain-only note come with the numbers; an own question goes on top.
    assert any(line.startswith('Bulan lalu (September 2026): ') for line in lines), lines
    assert any(line.startswith('Catatan untuk AI: semua angka di atas dihitung Uangku.') for line in lines), lines
    question = dialog.get_by_role('textbox', name='Pertanyaanmu (boleh kosong)', exact=True)
    expect(question).to_have_value('')
    dialog.get_by_role('group', name='Contoh pertanyaan', exact=True).get_by_role(
        'button', name='Apakah anggaranku masuk akal?', exact=True).click()
    expect(question).to_have_value('Apakah anggaranku masuk akal?')
    expect(dialog.get_by_role('status')).to_contain_text('Uangku tidak mengirim teks ini ke mana pun')
    asked = preview.input_value()
    assert asked == 'Pertanyaan saya: Apakah anggaranku masuk akal?\n\n' + text, asked[:120]
    question.fill('Kenapa pendidikan hampir habis?')
    assert preview.input_value().startswith('Pertanyaan saya: Kenapa pendidikan hampir habis?\n\nRingkasan keuangan dari Uangku\n')
    assert page.evaluate('window.copiedSummary') == text
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'ai-question'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0 and not contrast['failures'], contrast['failures']
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.screenshot(path=str(case.args.output / f'{case.name}-question.png'))
    dialog.get_by_role('button', name='Salin teks', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('Teks disalin')
    assert page.evaluate('window.copiedSummary').startswith('Pertanyaan saya: Kenapa pendidikan hampir habis?\n\n')
    dialog.get_by_role('button', name='Tutup', exact=True).last.click()
    expect(dialog).to_have_count(0)
    # A new preview starts without the last question.
    button.click()
    expect(question).to_have_value('')
    dialog.get_by_role('button', name='Tutup', exact=True).last.click()
    expect(dialog).to_have_count(0)
    if case.width > 760:
        # Another month in another currency, while one wallet is in view: the summary still covers every account.
        case.month('2026-09')
        page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
        case.scope('usd')
        button.click()
        text = preview.input_value()
        for line in ['Bulan: September 2026 (1 Sep 2026 – 30 Sep 2026)', 'Pemasukan: $8', 'Pengeluaran: $7,25',
                     'Selisih: +$0,75', '- Tiket: $7,25', 'Anggaran bulanan: belum diatur.']:
            assert line in text.split('\n'), (line, text)
        assert 'Synthetic' not in text, text
        dialog.get_by_role('button', name='Tutup', exact=True).last.click()
    case.period('all')
    expect(button).to_have_count(0)
    assert external == [], external
    case.assert_unchanged()
    # With amounts hidden the preview stays folded until asked for; copying still works.
    page.evaluate('(key) => localStorage.setItem(key, "on")', privacy)
    page.reload(wait_until='networkidle')
    page.evaluate("""Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: async text => { window.copiedSummary = text; } } })""")
    case.period('month')
    button.click()
    expect(dialog.get_by_role('status')).to_be_visible()
    expect(preview).to_have_count(0)
    dialog.get_by_role('button', name='Salin teks', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('Teks disalin')
    assert page.evaluate('window.copiedSummary').startswith('Ringkasan keuangan dari Uangku\n')
    dialog.get_by_role('button', name='Tampilkan teks beserta nominal', exact=True).click()
    expect(preview).to_be_visible()
    dialog.get_by_role('button', name='Tutup', exact=True).last.click()
    case.assert_unchanged()


def age_of_money(case):
    page = case.page
    card = page.get_by_role('region', name='Umur uang', exact=True)
    expect(card).to_contain_text('14 hari')
    expect(card).to_contain_text('semua rekening TRY')
    case.month('2026-09')
    case.scope('other')
    expect(card).to_contain_text('14 hari')
    page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    expect(card).to_contain_text('Belum cukup data')
    expect(card).to_contain_text('semua rekening USD')
    case.assert_unchanged()


def fi_target(case):
    """MW-159a: median confirmed monthly spending of the last full months x 12 / 4%, read-only, per currency."""
    page = case.page
    card = page.get_by_role('region', name='Angka kebebasan finansial', exact=True)
    value = card.get_by_test_id('fi-target-value')
    basis = card.get_by_test_id('fi-target-basis')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # July 100, August 300 (the 5.000 fund purchase is Investasi, not living cost), September 200;
    # October is not over and its large purchase does not count. Median 200 x 12 / 4% = 60.000.
    expect(value).to_have_attribute('data-amount', '6000000')
    expect(basis).to_have_attribute('data-amount', '20000')
    expect(basis).to_contain_text('dari 3 bulan penuh (Juli 2026–September 2026) × 12 ÷ 4%')
    expect(card).to_contain_text('Patokan kasar, bukan saran keuangan')
    expect(card).to_contain_text('kategori Investasi tidak dihitung')
    # The number follows the currency, not the month or wallet chosen for the report above.
    case.month('2026-08')
    expect(value).to_have_attribute('data-amount', '6000000')
    for target in [card, value]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # Hidden amounts hide the number and its basis too.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(value).not_to_have_attribute('data-amount', re.compile('.'))
    expect(basis).not_to_have_attribute('data-amount', re.compile('.'))
    expect(value).to_contain_text('•')
    assert '60.000' not in card.inner_text() and '200' not in basis.inner_text(), card.inner_text()
    if case.width > 760:
        page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
        expect(value).to_have_text('Belum cukup data')
        expect(value).not_to_have_attribute('data-amount', re.compile('.'))
        expect(basis).to_contain_text('Butuh catatan minimal 3 bulan penuh di rekening USD; baru 2 bulan')
    case.assert_unchanged()


def fi_contributions(case):
    """MW-230a: what each counted month put toward the number: income minus living spending, folded until asked."""
    page = case.page
    card = page.get_by_role('region', name='Angka kebebasan finansial', exact=True)
    part = card.get_by_test_id('fi-contributions')
    toggle = part.get_by_role('button', name='Lihat kontribusi per bulan', exact=True)
    rows = part.get_by_test_id('fi-contribution-row')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(rows).to_have_count(0)
    toggle.click()
    expect(rows).to_have_count(3)
    # Income 1.000 a month; living cost 100, 300 and 200 (the 5.000 fund purchase is put aside, not spent).
    for month, saved, share in [('2026-07', '90000', '150'), ('2026-08', '70000', '116'), ('2026-09', '80000', '133')]:
        row = part.locator(f'[data-month="{month}"]')
        expect(row).to_have_attribute('data-amount', saved)
        expect(row).to_have_attribute('data-share', share)
    expect(part.locator('[data-month="2026-07"]')).to_contain_text('1,5% dari target')
    expect(part.locator('[data-month="2026-08"]')).to_contain_text('investasi')
    total = part.get_by_test_id('fi-contributions-total')
    expect(total).to_have_attribute('data-amount', '240000')
    expect(total).to_have_attribute('data-average', '80000')
    for target in [card, rows.first]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    part.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'fi-contributions'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    part.screenshot(path=str(case.args.output / f'{case.name}.png'))
    part.get_by_role('button', name='Sembunyikan kontribusi per bulan', exact=True).click()
    expect(rows.first).to_be_hidden()
    case.assert_unchanged()
    # Hidden amounts keep the months but drop the numbers and shares.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    toggle.click()
    expect(rows).to_have_count(3)
    expect(rows.first).not_to_have_attribute('data-amount', re.compile('.'))
    expect(rows.first).not_to_have_attribute('data-share', re.compile('.'))
    assert 'dari target' not in part.inner_text()
    case.assert_unchanged()


def fi_scenario(case):
    """MW-221a: sliders under the financial-independence number; MW-254 remembers them until "Kembalikan", and the ledger never changes."""
    page = case.page
    card = page.get_by_role('region', name='Angka kebebasan finansial', exact=True)
    part = card.get_by_test_id('fi-scenario')
    part.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    before = page.evaluate('Object.keys(localStorage).sort()')
    months = part.get_by_test_id('fi-scenario-months')
    target = part.get_by_test_id('fi-scenario-target')
    # Median 200 a month: 60.000 at 4% a year. No value recorded, so it starts from zero with 20% (40) a month.
    expect(part).to_contain_text('Mulai dari nol')
    expect(target).to_have_attribute('data-amount', '6000000')
    expect(part.get_by_test_id('fi-scenario-deposit')).to_have_attribute('data-amount', '4000')
    expect(months).to_contain_text('Belum tercapai dalam 50 tahun')
    part.get_by_label('Setoran per bulan', exact=True).fill('100')
    expect(part.get_by_test_id('fi-scenario-deposit')).to_have_attribute('data-amount', '20000')
    expect(months).to_contain_text('Tercapai dalam sekitar')
    first = int(months.get_attribute('data-months'))
    assert 180 < first < 300, first
    # Taking out 5% a year lowers the number and brings the date closer.
    part.get_by_label('Ditarik per tahun', exact=True).fill('500')
    expect(target).to_have_attribute('data-amount', '4800000')
    expect(months).not_to_have_attribute('data-months', str(first))
    assert int(months.get_attribute('data-months')) < first
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    for contrast_js, kind in [(TEXT_CONTRAST_JS, 'fi-scenario'), (CONTROL_CONTRAST_JS, 'fi-scenario-controls')]:
        part.scroll_into_view_if_needed()
        result = page.evaluate(contrast_js)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    part.screenshot(path=str(case.args.output / f'{case.name}.png'))
    saved = json.loads(page.evaluate('(key) => localStorage.getItem(key)', 'uangku:fi-scenario:v1'))
    assert saved['depositPct'] == 100 and saved['withdrawBp'] == 500, saved
    page.reload(wait_until='networkidle')
    part.scroll_into_view_if_needed()
    expect(target).to_have_attribute('data-amount', '4800000')
    part.get_by_role('button', name='Kembalikan', exact=True).click()
    expect(target).to_have_attribute('data-amount', '6000000')
    expect(months).to_contain_text('Belum tercapai dalam 50 tahun')
    assert page.evaluate('Object.keys(localStorage).sort()') == before
    case.assert_unchanged()
    # Hidden amounts: the sliders keep working in percent and no amount is on the page.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    part.scroll_into_view_if_needed()
    expect(target).not_to_have_attribute('data-amount', re.compile('.'))
    expect(part.get_by_label('Setoran per bulan', exact=True)).to_have_attribute('aria-valuetext', '20% dari pengeluaran bulanan')
    assert '60.000' not in part.inner_text(), part.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def fi_investment(case):
    """MW-159b: the owner's investment value under its own key against the MW-159a target; ledger bytes never change."""
    page = case.page
    key = 'uangku:investments:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_role('region', name='Angka kebebasan finansial', exact=True)
    part = card.get_by_test_id('fi-investment')
    message = part.get_by_test_id('fi-investment-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # Nothing is stored until a value is saved.
    assert stored() is None
    expect(part.get_by_test_id('fi-chart')).to_have_count(0)
    part.get_by_role('button', name='Catat nilai investasi', exact=True).click()
    value = part.get_by_label('Nilai investasi sekarang (TRY)', exact=True)
    rate = part.get_by_label('Perkiraan imbal hasil per tahun setelah inflasi (%)', exact=True)
    value.fill('40000')
    rate.fill('25')
    part.get_by_role('button', name='Simpan nilai', exact=True).click()
    expect(message).to_contain_text('dari 0 sampai 20')
    assert stored() is None
    rate.fill('5')
    for target, script, kind in [(value, CONTROL_CONTRAST_JS, 'fi-investment-input')]:
        target.scroll_into_view_if_needed()
        result = page.evaluate(script)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    part.get_by_role('button', name='Simpan nilai', exact=True).click()
    expect(message).to_contain_text('Nilai investasi tersimpan di browser ini.')
    assert json.loads(stored()) == {'TRY': {'value': 4_000_000, 'returnBp': 500, 'asOf': '2026-10-31'}}, stored()
    case.assert_unchanged()
    # Target 6.000.000 (MW-159a); 4.000.000 at 5% a year first reaches it after 9 years. Income now: 4.000.000 x 4% / 12.
    crossover = part.get_by_test_id('fi-crossover')
    expect(part.get_by_test_id('fi-investment-value')).to_have_attribute('data-amount', '4000000')
    expect(part.get_by_test_id('fi-investment-income')).to_have_attribute('data-amount', '13333')
    expect(crossover).to_have_attribute('data-year', '9')
    expect(crossover).to_contain_text('9 tahun lagi (sekitar 2035)')
    chart = part.get_by_test_id('fi-chart')
    expect(chart).to_be_visible()
    expect(chart).to_have_attribute('data-horizon', '14')
    for target in [card, chart, crossover]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    crossover.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'fi-crossover'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Kept after a reload; removing it removes the key instead of storing an empty map.
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(crossover).to_have_attribute('data-year', '9')
    part.get_by_role('button', name='Ubah nilai investasi', exact=True).click()
    expect(value).to_have_value('40000')
    expect(rate).to_have_value('5')
    part.get_by_role('button', name='Hapus nilai', exact=True).click()
    expect(message).to_contain_text('Nilai investasi dihapus dari browser ini.')
    assert stored() is None
    expect(part.get_by_test_id('fi-chart')).to_have_count(0)
    case.assert_unchanged()


def debts(case):
    """MW-178a: installment debts under their own key; counting a payment never changes ledger bytes."""
    page = case.page
    key = 'uangku:debts:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('debts')
    message = card.get_by_test_id('debts-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(card.get_by_test_id('debt-row')).to_have_count(0)
    card.get_by_role('button', name='Tambah utang', exact=True).click()
    card.get_by_label('Nama utang', exact=True).fill('Paylater sintetis')
    expect(card.get_by_label('Mata uang utang', exact=True)).to_have_value('TRY')
    installment = card.get_by_label('Cicilan per bulan (TRY)', exact=True)
    installment.fill('500')
    card.get_by_label('Jumlah cicilan', exact=True).fill('6')
    card.get_by_label('Cicilan yang sudah dibayar', exact=True).fill('7')
    card.get_by_label('Jatuh tempo cicilan berikutnya', exact=True).fill('2026-11-08')
    card.get_by_role('button', name='Simpan utang', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    card.get_by_label('Cicilan yang sudah dibayar', exact=True).fill('2')
    installment.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'debt-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan utang', exact=True).click()
    expect(message).to_contain_text('Utang tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [{'name': 'Paylater sintetis', 'currency': 'TRY',
        'installment': 50_000, 'total': 6, 'paid': 2, 'dueDay': 8, 'firstMonth': '2026-09'}], saved
    case.assert_unchanged()
    total = card.get_by_test_id('debts-total').locator('dd').first
    row = card.get_by_test_id('debt-row')
    expect(total).to_have_attribute('data-amount', '200000')
    expect(row).to_contain_text('Cicilan ke-3 dari 6')
    expect(card.get_by_test_id('debt-chart')).to_be_visible()
    expect(card.get_by_test_id('debt-extra-result')).to_contain_text('Tanpa tambahan: 4 cicilan lagi')
    card.get_by_label('Tambahan per bulan (TRY)', exact=True).fill('500')
    expect(card.get_by_test_id('debt-extra-result')).to_have_attribute('data-months', '2')
    for target in [card, row]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Counting a payment only moves the debt forward; the ledger stays as it was.
    card.get_by_role('button', name='Sudah bayar cicilan Paylater sintetis', exact=True).click()
    expect(message).to_contain_text('Transaksinya tetap dicatat sendiri.')
    expect(total).to_have_attribute('data-amount', '150000')
    assert json.loads(stored())[0]['paid'] == 3
    case.assert_unchanged()
    # Kept after a reload; hidden amounts hide the name, the numbers and the chart.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(row).to_contain_text('Utang 1')
    assert 'Paylater sintetis' not in card.inner_text()
    expect(total).not_to_have_attribute('data-amount', re.compile('.'))
    expect(card.get_by_test_id('debt-chart')).to_have_count(0)
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah utang Paylater sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus utang', exact=True).click()
    expect(message).to_contain_text('Utang dihapus dari daftar.')
    assert stored() is None
    expect(card.get_by_test_id('debt-row')).to_have_count(0)
    case.assert_unchanged()


def same_day_last_month(case):
    """MW-190a: on 15 December the comparison is 1 to 15 November; on the last day it is all of November."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    case.month('2026-12')
    before = page.get_by_test_id('purpose-previous')
    outflow = page.get_by_test_id('cashflow-previous-outflow')
    expect(before).to_have_attribute('data-income', '6000')
    expect(before).to_have_attribute('data-expense', '1000')
    expect(before).to_have_text(re.compile(r'^Bulan lalu sampai tanggal yang sama, 1–15 Nov 2026: pemasukan '))
    expect(outflow).to_have_attribute('data-amount', '1000')
    expect(outflow).to_contain_text('1–15 Nov 2026')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.clock.set_system_time('2026-12-31T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    expect(before).to_have_attribute('data-expense', '5000')
    expect(before).to_have_text(re.compile(r'^November 2026, sebulan penuh: pemasukan '))
    expect(outflow).to_contain_text('November 2026')
    case.assert_unchanged()


def weekly_recap(case):
    """MW-204a: the last 12 weeks; the current week against last week up to the same day; reading never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card = page.get_by_test_id('weekly-recap')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    weeks = card.get_by_test_id('recap-week')
    expect(weeks).to_have_count(12)
    expect(weeks.last).to_have_attribute('aria-pressed', 'true')
    expect(card.get_by_test_id('recap-range')).to_have_text('Minggu ini, 14–20 Des 2026')
    total = card.get_by_test_id('recap-total')
    expect(total).to_have_attribute('data-amount', '64000')
    expect(card.get_by_test_id('recap-change')).to_contain_text('Naik 220% dari minggu lalu sampai hari yang sama.')
    expect(card.get_by_test_id('recap-day')).to_have_count(7)
    expect(card.get_by_test_id('recap-category').first).to_contain_text('Belanja')
    expect(card.get_by_test_id('recap-biggest')).to_contain_text('Synthetic shop')
    expect(card.get_by_test_id('recap-frequent')).to_have_attribute('data-count', '2')
    for target in [card, weeks.first, weeks.last]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    # The week bars are buttons, which the control audit (form fields only) does not sample; the text audit covers the card.
    for kind, target in [('recap-total', total)]:
        target.scroll_into_view_if_needed()
        result = page.evaluate(TEXT_CONTRAST_JS)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    # Picking last week shows the whole week against the week before.
    weeks.nth(10).click()
    expect(weeks.nth(10)).to_have_attribute('aria-pressed', 'true')
    expect(card.get_by_test_id('recap-range')).to_have_text('7–13 Des 2026')
    expect(total).to_have_attribute('data-amount', '20000')
    expect(card.get_by_test_id('recap-change')).to_contain_text('Tidak ada pengeluaran di minggu sebelumnya.')
    # Hidden amounts hide the numbers and the notes.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(total).not_to_have_attribute('data-amount', re.compile('.'))
    assert 'Synthetic shop' not in card.inner_text() and 'Synthetic cafe' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def safe_to_spend(case):
    """MW-179a: today's bank balance minus unpaid installments this month, per day left; reading never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card = page.get_by_test_id('safe-to-spend')
    per_day = card.get_by_test_id('safe-per-day')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # Bank 10.000 + income 1.000.000 (minor units); the cash wallet is left out. 17 days from 15 to 31 December.
    expect(card.get_by_test_id('safe-balance')).to_have_attribute('data-amount', '1010000')
    expect(per_day).to_contain_text('17 hari termasuk hari ini')
    expect(per_day).to_have_attribute('data-amount', '59400')  # MW-303: whole rupiah, rounded down
    expect(card.get_by_test_id('safe-items')).to_have_count(0)
    for target in [card, per_day]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    per_day.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'safe-to-spend'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    case.assert_unchanged()
    # A debt saved on the same page is set aside at once: one installment of 50.000 falls this month.
    debts = page.get_by_test_id('debts')
    debts.scroll_into_view_if_needed()
    debts.get_by_role('button', name='Tambah utang', exact=True).click()
    debts.get_by_label('Nama utang', exact=True).fill('Paylater sintetis')
    debts.get_by_label('Cicilan per bulan (TRY)', exact=True).fill('500')
    debts.get_by_label('Jumlah cicilan', exact=True).fill('6')
    debts.get_by_label('Cicilan yang sudah dibayar', exact=True).fill('2')
    debts.get_by_label('Jatuh tempo cicilan berikutnya', exact=True).fill('2026-12-20')
    debts.get_by_role('button', name='Simpan utang', exact=True).click()
    expect(debts.get_by_test_id('debts-message')).to_contain_text('Utang tersimpan di browser ini.')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('safe-installments')).to_have_attribute('data-amount', '50000')
    expect(card.get_by_test_id('safe-free')).to_have_attribute('data-amount', '960000')
    expect(per_day).to_have_attribute('data-amount', '56400')
    card.locator('summary').click()
    expect(card.get_by_test_id('safe-items')).to_contain_text('Paylater sintetis · cicilan ke-3')
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # MW-178b: the same installment shows in "Rutin bulan ini"; "Sudah bayar" there only counts it in the debt list.
    routines = page.get_by_test_id('monthly-routines')
    routines.scroll_into_view_if_needed()
    expect(routines).to_contain_text('1 cicilan belum dibayar')
    pay = routines.get_by_role('button', name='Sudah bayar Paylater sintetis · cicilan ke-3', exact=True)
    pay.click()
    expect(routines.get_by_test_id('routine-message')).to_contain_text('Transaksinya tetap dicatat sendiri.')
    expect(routines.get_by_test_id('routine-installment')).to_have_count(0)
    assert json.loads(page.evaluate('(key) => localStorage.getItem(key)', 'uangku:debts:v1'))[0]['paid'] == 3
    expect(card.get_by_test_id('safe-installments')).to_have_attribute('data-amount', '0')
    expect(debts.get_by_test_id('debt-row')).to_contain_text('Cicilan ke-4 dari 6')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    case.assert_unchanged()


def savings_goals(case):
    """MW-182a: savings goals under their own key; marking a deposit never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:savings-goals:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('savings-goals')
    message = card.get_by_test_id('goals-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah target', exact=True).click()
    card.get_by_label('Nama target', exact=True).fill('Tiket sintetis')
    target = card.get_by_label('Jumlah target (TRY)', exact=True)
    target.fill('12000')
    card.get_by_label('Tanggal target', exact=True).fill('2026-12-01')
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('sudah lewat')
    assert stored() is None
    # Due at the end of November 2027: twelve months from December, 1.000.000 minor units a month.
    card.get_by_label('Tanggal target', exact=True).fill('2027-11-30')
    target.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'goal-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_contain_text('Target tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [{'name': 'Tiket sintetis', 'currency': 'TRY',
        'target': 1_200_000, 'saved': 0, 'startMonth': '2026-12', 'dueOn': '2027-11-30'}], saved
    case.assert_unchanged()
    row = card.get_by_test_id('goal-row')
    per_month = card.get_by_test_id('goal-per-month')
    expect(row).to_have_attribute('data-state', 'onTrack')
    expect(per_month).to_have_attribute('data-amount', '100000')
    expect(per_month).to_contain_text('selama 12 bulan')
    expect(card.get_by_test_id('goal-chart')).to_be_visible()
    expect(card.get_by_test_id('goals-marked')).to_have_count(0)
    # MW-179b: this month's deposit not yet marked is set aside in "Aman dibelanjakan hari ini" (bank 1.010.000).
    safe = page.get_by_test_id('safe-to-spend')
    expect(safe.get_by_test_id('safe-goals')).to_have_attribute('data-amount', '100000')
    expect(safe.get_by_test_id('safe-marked')).to_have_count(0)
    expect(safe.get_by_test_id('safe-free')).to_have_attribute('data-amount', '910000')
    # A deposit is only marked: this month is covered, so the rest spreads over the eleven months after it.
    card.get_by_role('button', name='Tambah setoran Tiket sintetis', exact=True).click()
    card.get_by_label('Setoran (TRY)', exact=True).fill('1000')
    card.get_by_role('button', name='Tandai setoran', exact=True).click()
    expect(message).to_contain_text('tidak ada transaksi yang dibuat')
    expect(per_month).to_contain_text('selama 11 bulan')
    marked = card.get_by_test_id('goals-marked')
    expect(marked).to_have_attribute('data-over', 'false')
    expect(marked.locator('dd').first).to_have_attribute('data-amount', '100000')
    assert json.loads(stored())[0]['saved'] == 100_000
    # Once marked, the same 100.000 stays set aside as marked money, and nothing more is due this month.
    expect(safe.get_by_test_id('safe-marked')).to_have_attribute('data-amount', '100000')
    expect(safe.get_by_test_id('safe-goals')).to_have_count(0)
    expect(safe.get_by_test_id('safe-free')).to_have_attribute('data-amount', '910000')
    case.assert_unchanged()
    for target_box in [card, row]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # More than the target stops at the target; then more is marked than the bank balance of 1.010.000 holds.
    card.get_by_role('button', name='Tambah setoran Tiket sintetis', exact=True).click()
    card.get_by_label('Setoran (TRY)', exact=True).fill('15000')
    card.get_by_role('button', name='Tandai setoran', exact=True).click()
    expect(row).to_have_attribute('data-state', 'done')
    expect(card.get_by_test_id('goal-state')).to_have_text('Tercapai')
    expect(marked).to_have_attribute('data-over', 'true')
    expect(card.get_by_test_id('goal-chart')).to_have_count(0)
    assert json.loads(stored())[0]['saved'] == 1_200_000
    case.assert_unchanged()
    # Kept after a reload; hidden amounts hide the name and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(row).to_contain_text('Target 1')
    assert 'Tiket sintetis' not in card.inner_text()
    expect(marked.locator('dd').first).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah target Tiket sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus target', exact=True).click()
    expect(message).to_contain_text('Target dihapus dari daftar.')
    assert stored() is None
    expect(card.get_by_test_id('goal-row')).to_have_count(0)
    case.assert_unchanged()
    # MW-182b: a yearly bill whose date has passed repeats next year from 0.
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', [key, compact([{
        'id': 'g-tahunan', 'name': 'Langganan sintetis', 'currency': 'TRY', 'target': 120_000,
        'saved': 120_000, 'startMonth': '2025-12', 'dueOn': '2026-12-01'}])])
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ulangi Langganan sintetis tahun depan', exact=True).click()
    expect(message).to_contain_text('Langganan sintetis diulang untuk')
    repeated = json.loads(stored())[0]
    assert repeated['dueOn'] == '2027-12-01' and repeated['saved'] == 0, repeated
    assert repeated['startMonth'] == '2026-12' and repeated['target'] == 120_000, repeated
    expect(card.get_by_role('button', name='Ulangi Langganan sintetis tahun depan', exact=True)).to_have_count(0)
    case.assert_unchanged()

def save_rules(case):
    """MW-206a: saving rules under their own key; marking moves the goal's marked amount and never the ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    goals_key, rules_key = 'uangku:savings-goals:v1', 'uangku:save-rules:v1'
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', [goals_key, json.dumps([{
        'id': 'g1', 'name': 'Tiket sintetis', 'currency': 'TRY', 'target': 1_200_000, 'saved': 0, 'startMonth': '2026-12', 'dueOn': '2027-11-30'}])])
    page.reload(wait_until='networkidle')
    stored = lambda key: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('save-rules')
    message = card.get_by_test_id('save-rules-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored(rules_key) is None
    card.get_by_role('button', name='Tambah aturan', exact=True).click()
    card.get_by_label('Kategori aturan', exact=True).fill('Kopi')
    card.get_by_label('Sisihkan tiap kali', exact=True).fill('abc')
    card.get_by_role('button', name='Simpan aturan', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored(rules_key) is None
    card.get_by_label('Sisihkan tiap kali', exact=True).fill('100')
    card.get_by_role('button', name='Simpan aturan', exact=True).click()
    expect(message).to_contain_text('Aturan tersimpan.')
    saved = json.loads(stored(rules_key))
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [{'kind': 'habit', 'goalId': 'g1', 'match': 'category',
        'value': 'Kopi', 'amount': 10_000, 'markedThrough': '2026-12-15'}], saved
    case.assert_unchanged()
    # Two coffees today count; yesterday's does not, since the rule starts today.
    progress = card.get_by_test_id('save-rule-progress')
    expect(progress).to_have_attribute('data-count', '2')
    expect(progress).to_have_attribute('data-amount', '20000')
    progress.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'save-rule-progress'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    for target_box in [card, card.get_by_test_id('save-rule')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    card.get_by_role('button', name='Tandai ke Tiket sintetis', exact=True).click()
    expect(message).to_contain_text('tidak ada transaksi yang dibuat')
    assert json.loads(stored(goals_key))[0]['saved'] == 20_000
    assert json.loads(stored(rules_key))[0]['markedThrough'] == '2026-12-16'
    expect(progress).to_have_attribute('data-amount', '0')
    expect(card.get_by_role('button', name='Tandai ke Tiket sintetis', exact=True)).to_have_count(0)
    goals = page.get_by_test_id('savings-goals')
    expect(goals.get_by_test_id('goal-progress')).to_have_attribute('data-amount', '20000')
    case.assert_unchanged()
    # Hidden amounts hide the goal's name; removing the rule removes the key.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    assert 'Tiket sintetis' not in card.inner_text()
    expect(progress).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Hapus aturan', exact=True).click()
    expect(message).to_contain_text('Aturan dihapus.')
    assert stored(rules_key) is None
    case.assert_unchanged()


def simple_overview(case):
    """MW-234a: "Sederhana" folds the extra Ringkasan cards away under its own key; nothing in the ledger changes."""
    page = case.page
    key = 'uangku:view-mode:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(page.get_by_test_id('challenge-52')).to_be_visible()
    expect(page.get_by_test_id('simple-overview-note')).to_have_count(0)
    # MW-272: the pay splitter is an extra card and folds away too.
    expect(page.get_by_test_id('pay-split')).to_have_count(1)
    page.get_by_role('button', name='Menu akun', exact=True).click()
    page.get_by_test_id('overview-mode-sederhana').click()
    expect(page.get_by_test_id('overview-mode-sederhana')).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('Escape')
    note = page.get_by_test_id('simple-overview-note')
    expect(note).to_be_visible()
    expect(page.get_by_test_id('challenge-52')).to_have_count(0)
    expect(page.get_by_test_id('safe-to-spend')).to_have_count(1)
    expect(page.get_by_test_id('pay-split')).to_have_count(0)
    assert json.loads(stored()) == {'overview': 'sederhana'}, stored()
    case.assert_unchanged()
    note.scroll_into_view_if_needed()
    area = note.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'simple-overview'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    note.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Kept after a reload, and "Tampilkan semua kartu" brings every card back and removes the key.
    page.reload(wait_until='networkidle')
    expect(page.get_by_test_id('simple-overview-note')).to_be_visible()
    page.get_by_test_id('simple-overview-note').get_by_role('button', name='Tampilkan semua kartu', exact=True).click()
    expect(page.get_by_test_id('simple-overview-note')).to_have_count(0)
    expect(page.get_by_test_id('challenge-52')).to_be_visible()
    assert stored() is None
    case.assert_unchanged()


def profiles(case):
    """MW-329b (idea 50): a second, empty profile opens with a reload; the first comes back byte for byte."""
    page = case.page
    stored = lambda key: page.evaluate('(key) => localStorage.getItem(key)', key)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored('uangku:profiles:v1') is None
    def dialog():
        page.get_by_role('button', name='Menu akun', exact=True).click()
        page.get_by_role('button', name='Profil', exact=True).click()
        box = page.get_by_role('dialog', name='Profil')
        expect(box).to_be_visible()
        return box
    box = dialog()
    expect(box.get_by_test_id('profile-row')).to_have_count(1)
    box.get_by_label('Profil baru', exact=True).fill('  Usaha   contoh ')
    box.get_by_role('button', name='Tambah profil', exact=True).click()
    expect(box.get_by_test_id('profiles-message')).to_have_text('Profil Usaha contoh ditambahkan. Masih kosong sampai dibuka.')
    expect(box.get_by_test_id('profile-row')).to_have_count(2)
    case.assert_unchanged()
    area = box.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'profiles'
    case.contrasts.append(result)
    assert not result['failures'], result['failures']
    box.screenshot(path=str(case.args.output / f'{case.name}.png'))
    with page.expect_navigation():
        box.get_by_role('button', name='Buka profil Usaha contoh', exact=True).click()
    # The page that came back, not `networkidle`: see run_language_picker in kerangka_browser.py (MW-388).
    expect(page.get_by_role('button', name='Menu akun', exact=True)).to_be_visible()
    assert stored(FINANCE) is None
    assert json.loads(stored('uangku:profile:profil-1:v1'))['keys'][FINANCE] == case.raw
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    page.get_by_role('button', name='Menu akun', exact=True).click()
    expect(page.get_by_test_id('account-profile')).to_have_text('Profil Usaha contoh')
    page.keyboard.press('Escape')
    box = dialog()
    with page.expect_navigation():
        box.get_by_role('button', name='Buka profil Profil 1', exact=True).click()
    expect(page.get_by_role('button', name='Menu akun', exact=True)).to_be_visible()
    case.assert_unchanged()
    assert stored('uangku:profile:profil-1:v1') is None
    assert stored('uangku:profile:profil-2:v1') is not None
    nav(page, 'Ringkasan')
    expect(page.get_by_label('Dompet', exact=True)).to_be_visible()

def challenge_52(case):
    """MW-207a: the 52-week challenge under its own key; ticking never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:challenge-52:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('challenge-52')
    message = card.get_by_test_id('challenge-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Mulai tantangan', exact=True).click()
    card.get_by_label('Satu bagian (TRY)', exact=True).fill('nol')
    card.get_by_role('button', name='Mulai', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    card.get_by_label('Satu bagian (TRY)', exact=True).fill('10')
    card.get_by_label('Tanggal mulai tantangan', exact=True).fill('2026-12-02')
    card.get_by_role('button', name='Mulai', exact=True).click()
    expect(message).to_contain_text('Tantangan dimulai.')
    assert json.loads(stored()) == {'currency': 'TRY', 'unit': 1_000, 'start': '2026-11-30', 'done': 0}, stored()
    case.assert_unchanged()
    # 16 December is week 3; weeks 1 and 2 were missed, so 1 + 2 + 3 parts are due.
    due = card.get_by_test_id('challenge-due')
    expect(due).to_have_attribute('data-amount', '6000')
    expect(due).to_have_attribute('data-missed', '2')
    expect(card.locator('.challenge-week')).to_have_count(52)
    expect(card.locator('.challenge-week.missed')).to_have_count(2)
    card.get_by_role('button', name='Sudah nabung minggu ini', exact=True).click()
    expect(message).to_contain_text('tidak ada transaksi yang dibuat')
    assert json.loads(stored())['done'] == 3
    expect(due).to_have_count(0)
    expect(card.get_by_test_id('challenge-saved')).to_have_attribute('data-amount', '6000')
    expect(card.locator('.challenge-week.done')).to_have_count(3)
    case.assert_unchanged()
    grid = card.locator('.challenge-grid')
    grid.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'challenge-grid'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    for target_box in [card, grid]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    card.get_by_role('button', name='Batalkan centang terakhir', exact=True).click()
    expect(message).to_contain_text('Centang minggu ke-3 dibatalkan.')
    assert json.loads(stored())['done'] == 2
    expect(due).to_have_attribute('data-amount', '3000')
    # Kept after a reload; hidden amounts hide the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(due).not_to_have_attribute('data-amount', re.compile('.'))
    expect(card.locator('.challenge-week.done')).to_have_count(2)
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Hapus tantangan', exact=True).click()
    card.get_by_role('button', name='Ya, hapus tantangan', exact=True).click()
    expect(message).to_contain_text('Tantangan dihapus.')
    assert stored() is None
    case.assert_unchanged()


def saving_targets(case):
    """MW-232a: a saving target per category under its own key; saving never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:saving-targets:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('saving-targets')
    message = card.get_by_test_id('saving-target-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah target hemat', exact=True).click()
    card.get_by_label('Kategori target hemat', exact=True).select_option('Makan')
    card.get_by_label('Potongan persen', exact=True).fill('95')
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    card.get_by_label('Potongan persen', exact=True).fill('20')
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_contain_text('Target hemat Makan tersimpan')
    assert json.loads(stored()) == [{'currency': 'TRY', 'category': 'Makan', 'percent': 20}], stored()
    case.assert_unchanged()
    # Usual is TL300 a month; 20% less is TL240. TL130 spent by the 16th is ahead of the pace for 16 of 31 days.
    target = card.get_by_test_id('saving-target')
    expect(target).to_have_attribute('data-state', 'fast')
    expect(card.get_by_test_id('saving-target-usual')).to_have_attribute('data-amount', '30000')
    expect(card.get_by_test_id('saving-target-left')).to_have_attribute('data-amount', '11000')
    expect(card.get_by_test_id('saving-target-state')).to_contain_text('Lebih cepat dari jadwal')
    target.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'saving-target'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    for target_box in [card, target]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    card.get_by_role('button', name='Ubah target hemat Makan', exact=True).click()
    card.get_by_label('Potongan persen', exact=True).fill('60')
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_contain_text('tersimpan')
    assert json.loads(stored())[0]['percent'] == 60
    expect(target).to_have_attribute('data-state', 'over')
    case.assert_unchanged()
    # Kept after a reload; hidden amounts hide the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('saving-target-left')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Hapus target hemat Makan', exact=True).click()
    expect(message).to_contain_text('Target hemat Makan dihapus.')
    assert stored() is None
    case.assert_unchanged()


def pay_split(case):
    """MW-191a: this month's salary split into bills, installments, goals and the rest; nothing is stored or recorded."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card = page.get_by_test_id('pay-split')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # The salary is the income in category Gaji, not the newer bonus.
    expect(card.get_by_test_id('pay-split-income')).to_have_attribute('data-amount', '1000000')
    expect(card.get_by_test_id('pay-split-free')).to_have_attribute('data-amount', '1000000')
    expect(card.get_by_test_id('pay-split-short')).to_have_count(0)
    for target_box in [card, card.get_by_test_id('pay-split-free')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'pay-split'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    case.assert_unchanged()
    # An installment of 500 due on the 20th is set aside.
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', ['uangku:debts:v1', json.dumps([{'id': 'd1',
        'name': 'Paylater sintetis', 'currency': 'TRY', 'installment': 50_000, 'total': 6, 'paid': 2, 'dueDay': 20, 'firstMonth': '2026-10'}])])
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('pay-split-installments')).to_have_attribute('data-amount', '50000')
    expect(card.get_by_test_id('pay-split-free')).to_have_attribute('data-amount', '950000')
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Splitting the smaller bonus instead: 3.000 still covers the 500.
    picker = card.get_by_label('Pemasukan yang dibagi', exact=True)
    picker.select_option(value='bonus')
    expect(card.get_by_test_id('pay-split-income')).to_have_attribute('data-amount', '300000')
    expect(card.get_by_test_id('pay-split-free')).to_have_attribute('data-amount', '250000')
    case.assert_unchanged()
    # Hidden amounts hide the income's name and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('pay-split-income')).not_to_have_attribute('data-amount', re.compile('.'))
    assert 'Bonus sintetis' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    case.assert_unchanged()
    # MW-191b: with payday on the 5th, only the bonus of the 5th is in this pay period.
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', ['uangku:pay-period:v1', json.dumps({'startDay': 5})])
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('pay-split-income')).to_have_attribute('data-amount', '300000')
    expect(card.get_by_test_id('pay-split-since')).to_contain_text('Pemasukan dihitung sejak gajian 5 Des 2026')
    expect(card.get_by_label('Pemasukan yang dibagi', exact=True)).to_have_count(0)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:pay-period:v1')
    case.assert_unchanged()


def budget_rollover(case):
    """MW-192a: last month's leftover and overspend carry into this month's category limits; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    key = 'uangku:budget-rollover:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    page.evaluate('(value) => localStorage.setItem("uangku:budgets:v1", value)', compact({'TRY': {'Makan': 100_000, 'Transport': 50_000}}))
    page.reload(wait_until='networkidle')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    panel = page.locator('.category-panel')
    toggle = panel.get_by_test_id('budget-rollover')
    box = toggle.get_by_role('checkbox', name='Sisa anggaran bulan lalu ikut ke bulan ini')
    food = panel.get_by_role('progressbar', name='Anggaran Makan', exact=True)
    transport = panel.get_by_role('progressbar', name='Anggaran Transport', exact=True)
    toggle.scroll_into_view_if_needed()
    assert stored() is None
    expect(box).not_to_be_checked()
    # Off: the set limits alone. 200 of 1.000 for food.
    expect(food).to_have_attribute('aria-valuenow', '20')
    # MW-186b's pace lines share the note style, so count only the limit notes.
    notes = panel.locator('.category-budget-note:not([data-testid])')
    expect(notes).to_have_count(2)
    assert not any('bulan lalu' in text for text in notes.all_inner_texts())
    box.check()
    expect(toggle.get_by_test_id('budget-rollover-message')).to_contain_text('sekarang ikut dihitung')
    assert json.loads(stored()) == ['TRY']
    # On: food left 300 in November, so 200 of 1.300; transport went 150 over, so its limit is 350.
    expect(food).to_have_attribute('aria-valuenow', '15')
    expect(panel.locator('.category-row', has=page.get_by_role('progressbar', name='Anggaran Makan', exact=True))).to_contain_text('termasuk sisa bulan lalu')
    expect(panel.locator('.category-row', has=page.get_by_role('progressbar', name='Anggaran Transport', exact=True))).to_contain_text('sudah dipotong lewat bulan lalu')
    expect(transport).to_have_attribute('aria-valuetext', re.compile(r'/ .*350'))
    for target_box in [toggle, panel]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    toggle.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'budget-rollover'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    panel.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # MW-192b: the expense form uses the same carried limits: 1.300 - 200 for food, 500 - 150 for transport.
    # The form offers only the categories in the settings, and this fixture's are not among the defaults.
    page.evaluate('(value) => localStorage.setItem("uangku:categories:v1", value)',
                  compact({'version': 1, 'names': ['Belum dikategorikan', 'Makan', 'Transport'], 'rules': [], 'keywordPackVersion': 7}))
    page.reload(wait_until='networkidle')
    expect(food).to_have_attribute('aria-valuenow', '15')
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    left = dialog.get_by_test_id('budget-remaining')
    category = dialog.get_by_label(re.compile('^Kategori'))
    category.select_option('Makan')
    expect(left).to_contain_text(re.compile(r'Sisa anggaran Makan bulan ini: ₺1[.,]100\.'))
    expect(left).to_contain_text('Batasnya termasuk sisa bulan sebelumnya.')
    category.select_option('Transport')
    expect(left).to_contain_text('Sisa anggaran Transport bulan ini: ₺350.')
    expect(left).to_contain_text('Batasnya sudah dipotong lewat bulan sebelumnya.')
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    discard = page.get_by_role('button', name='Buang isian', exact=True)
    page.wait_for_timeout(300)
    if discard.count():
        discard.click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    case.assert_unchanged()
    # Kept after a reload; turning it off removes the key.
    page.reload(wait_until='networkidle')
    expect(box).to_be_checked()
    expect(food).to_have_attribute('aria-valuenow', '15')
    box.uncheck()
    expect(toggle.get_by_test_id('budget-rollover-message')).to_contain_text('batas yang diatur saja')
    assert stored() is None
    expect(food).to_have_attribute('aria-valuenow', '20')
    # Off again: the form goes back to the set limit, with no word about last month.
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog.get_by_label(re.compile('^Kategori')).select_option('Makan')
    expect(left).to_contain_text(re.compile(r'Sisa anggaran Makan bulan ini: ₺800\.'))
    expect(left).not_to_contain_text('bulan sebelumnya')
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    page.wait_for_timeout(300)
    if discard.count():
        discard.click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    case.assert_unchanged()


def budget_suggest(case):
    """MW-193a/b: category limits filled from the three months' average or from last month, on Ringkasan and in Kelola kategori; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    case.month('2026-12')
    stored = lambda: page.evaluate('localStorage.getItem("uangku:budgets:v1")')
    panel = page.locator('.category-panel')
    suggest = panel.get_by_test_id('budget-suggest')
    rows = suggest.get_by_test_id('budget-suggest-row')
    message = suggest.get_by_test_id('budget-suggest-message')
    suggest.scroll_into_view_if_needed()
    assert stored() is None
    suggest.locator('summary').click()
    # Food: 300, 600 and 900 in September to November average 600. Transport: 90 in November alone is 30 a month.
    expect(rows).to_have_count(2)
    expect(rows.nth(0)).to_contain_text('Makan')
    expect(rows.nth(0).locator('dd')).to_have_attribute('data-amount', '60000')
    expect(rows.nth(1).locator('dd')).to_have_attribute('data-amount', '3000')
    for target_box in [suggest, rows.nth(0)]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'budget-suggest'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    suggest.screenshot(path=str(case.args.output / f'{case.name}.png'))
    suggest.get_by_role('button', name='Pakai batas ini', exact=True).click()
    expect(message).to_contain_text('2 batas anggaran TRY diisi')
    assert json.loads(stored()) == {'TRY': {'Makan': 60_000, 'Transport': 3_000}}, stored()
    expect(panel.get_by_role('progressbar', name='Anggaran Makan', exact=True)).to_have_attribute('aria-valuenow', '33')
    case.assert_unchanged()
    # Last month instead: November's 900 and 90, each shown against the limit it replaces.
    suggest.get_by_role('button', name='Bulan lalu', exact=True).click()
    expect(rows.nth(0).locator('dd')).to_have_attribute('data-amount', '90000')
    expect(rows.nth(0)).to_contain_text('jadi')
    suggest.get_by_role('button', name='Pakai batas ini', exact=True).click()
    expect(message).to_contain_text('(Pengeluaran November 2026)')
    assert json.loads(stored()) == {'TRY': {'Makan': 90_000, 'Transport': 9_000}}, stored()
    case.assert_unchanged()
    # MW-193b: the Anggaran tab of Kelola kategori fills its fields from the same average without saving.
    # Kelola kategori lists only the categories in the settings, and this fixture's are not among the defaults.
    page.evaluate('(value) => localStorage.setItem("uangku:categories:v1", value)',
                  compact({'version': 1, 'names': ['Belum dikategorikan', 'Makan', 'Transport'], 'rules': [], 'keywordPackVersion': 7}))
    page.reload(wait_until='networkidle')
    nav(page, 'Transaksi')
    page.get_by_role('button', name='Kelola kategori', exact=True).click()
    dialog = page.get_by_role('dialog', name='Kelola kategori', exact=True)
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    fill = dialog.get_by_test_id('manager-budget-suggest')
    makan = dialog.get_by_label('Anggaran Makan (TRY)', exact=True)
    expect(makan).to_have_value('900')
    fill.get_by_role('button', name='Rata-rata 3 bulan', exact=True).click()
    expect(makan).to_have_value('600')
    expect(dialog.get_by_label('Anggaran Transport (TRY)', exact=True)).to_have_value('30')
    assert json.loads(stored()) == {'TRY': {'Makan': 90_000, 'Transport': 9_000}}, stored()
    area = fill.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    page.get_by_test_id('discard-guard').get_by_role('button', name='Buang perubahan', exact=True).click()
    expect(dialog).to_have_count(0)
    assert json.loads(stored()) == {'TRY': {'Makan': 90_000, 'Transport': 9_000}}, stored()
    case.assert_unchanged()


OVERVIEW_LAYOUT = """() => {
  const grid = document.querySelector('[data-testid="overview-cards"]'), box = grid.getBoundingClientRect();
  return { width: box.width, overflow: document.documentElement.scrollWidth - innerWidth,
    gap: parseFloat(getComputedStyle(grid).columnGap),
    cards: [...grid.children].filter(card => card.offsetParent !== null).map(card => { const r = card.getBoundingClientRect();
      return { name: card.className, wide: card.matches('.monthly-trend, .forecast-panel, .spending-calendar'),
        lone: card.hasAttribute('data-masonry-lone'),
        left: Math.round(r.left - box.left), width: r.width, top: Math.round(r.top), bottom: Math.round(r.bottom) }; }),
    masonry: grid.classList.contains('is-masonry') };
}"""


def check_overview_columns(page, case):
    """T14/MW-328c: no card sits alone at half width, both columns end level before each wide card and at the end,
    and the gap between cards in a column is the card gap."""
    layout = page.evaluate(OVERVIEW_LAYOUT)
    cards = layout['cards']
    assert len(cards) >= 4, layout
    assert layout['overflow'] <= 0, layout
    if case.width <= 1000:
        for card in cards:
            assert card['left'] == 0 and abs(card['width'] - layout['width']) < 2, layout
        return layout
    assert layout['masonry'], layout
    full = lambda card: card['wide'] or card['lone']
    for card in cards:
        if full(card):
            assert card['left'] == 0 and abs(card['width'] - layout['width']) < 2, (card, layout)
        else:
            assert card['width'] < layout['width'] * 0.55, (card, layout)
    assert any(card['left'] > 0 for card in cards), layout
    segments, current = [], []
    for card in cards:
        if full(card):
            segments.append(current)
            current = []
        else:
            current.append(card)
    segments.append(current)
    for segment in segments:
        assert len(segment) != 1, (segment, layout)
        columns = {}
        for card in segment:
            columns.setdefault(card['left'], []).append(card)
        if segment:
            assert len(columns) == 2, (segment, layout)
            ends = [max(card['bottom'] for card in column) for column in columns.values()]
            assert abs(ends[0] - ends[1]) <= 2, (ends, segment)
        for column in columns.values():
            column.sort(key=lambda card: card['top'])
            for upper, lower in zip(column, column[1:]):
                assert abs(lower['top'] - upper['bottom'] - layout['gap']) <= 5, (upper, lower)
    ordered = sorted(cards, key=lambda card: card['top'])
    for upper, lower in zip(ordered, ordered[1:]):
        if full(lower):
            above = max(card['bottom'] for card in cards if card['top'] < lower['top'])
            assert abs(lower['top'] - above - layout['gap']) <= 5, (above, lower)
    return layout


STRETCH_JS = """() => [...document.querySelectorAll('.overview-cards > *, .dashboard-columns > *')]
  .filter(card => card.offsetParent !== null && card.children.length).map(card => {
    const r = card.getBoundingClientRect(), content = Math.max(...[...card.children].filter(child => child.offsetParent !== null || getComputedStyle(child).position === 'fixed')
      .map(child => child.getBoundingClientRect().bottom), r.top);
    return { name: card.className, slack: Math.round(r.bottom - content - parseFloat(getComputedStyle(card).paddingBottom)) };
  })"""


def check_no_stretched_cards(page, where):
    """MW-354a: no Ringkasan card is stretched more than 96px past its own content, open or closed."""
    cards = page.evaluate(STRETCH_JS)
    assert cards, where
    stretched = [card for card in cards if card['slack'] > 104]
    assert not stretched, (where, stretched)


def overview_two_columns(case):
    """MW-222a/T14/MW-328c: above 1000px the Ringkasan cards sit in two columns with no hole beside or under a short
    card; wide charts span both; a card without a partner is wide; at 1000px and below one column."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    grid = page.get_by_test_id('overview-cards')
    grid.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    expect(grid.locator(':scope > .monthly-trend')).to_be_visible()
    if case.width > 1000:
        expect(grid).to_have_class(re.compile(r'\bis-masonry\b'))
    page.wait_for_timeout(200)
    check_overview_columns(page, case)
    check_no_stretched_cards(page, 'open')
    # MW-354a: closing the category card beside Dompetmu leaves neither card stretched into an empty box.
    category = page.locator('.category-panel .fold-header button[aria-expanded]').first
    if category.count():
        category.click()
        page.wait_for_timeout(200)
        check_no_stretched_cards(page, 'category closed')
        category.click()
        page.wait_for_timeout(200)
        check_no_stretched_cards(page, 'category open')
    # Opening and closing cards changes their heights; the columns follow.
    toggles = grid.locator(':scope > .panel button[aria-expanded]')
    if toggles.count():
        toggles.first.click()
        page.wait_for_timeout(200)
        check_overview_columns(page, case)
        check_no_stretched_cards(page, 'first card toggled')
        toggles.first.click()
        page.wait_for_timeout(200)
        check_overview_columns(page, case)
    # MW-354r: turning a loaded page from landscape to portrait (and back) lays the cards out again: one full-width
    # column with no card narrower than the grid or lying over another, then two columns again.
    if case.width > 1000:
        start = page.viewport_size
        page.set_viewport_size({'width': 820, 'height': 1180})
        page.wait_for_timeout(300)
        layout = page.evaluate(OVERVIEW_LAYOUT)
        assert not layout['masonry'], layout
        cards = sorted(layout['cards'], key=lambda card: card['top'])
        for card in cards:
            assert card['left'] == 0 and abs(card['width'] - layout['width']) < 2, (card, layout)
        for upper, lower in zip(cards, cards[1:]):
            assert lower['top'] >= upper['bottom'] - 1, (upper, lower)
        page.set_viewport_size(start)
        page.wait_for_timeout(300)
        check_overview_columns(page, case)
    # MW-328c: the full side menu fits a short screen (iPad mendatar as an installed app, and in Safari with its bars)
    # without scrolling on its own; the encouragement card is left out there.
    if case.width > 1000:
        start = page.viewport_size['height']
        for height in (start, 760):
            page.set_viewport_size({'width': case.width, 'height': height})
            page.wait_for_timeout(100)
            sidebar = page.evaluate('''() => { const s = document.querySelector('.sidebar');
              return { scroll: s.scrollHeight, client: s.clientHeight, tip: !!s.querySelector('.sidebar-tip')?.offsetParent,
                overscroll: getComputedStyle(s).overscrollBehaviorY }; }''')
            assert sidebar['scroll'] <= sidebar['client'] + 1, (height, sidebar)
            assert sidebar['overscroll'] == 'none', sidebar
            assert sidebar['tip'] == (height > 960), (height, sidebar)
        page.set_viewport_size({'width': case.width, 'height': start})
    case.assert_unchanged()


def income_forecast(case):
    """MW-226a: recurring income expected next month beside the recent average; nothing is stored."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    before = page.evaluate('Object.keys(localStorage).sort()')
    card = page.get_by_test_id('income-forecast')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    total, recent = card.get_by_test_id('income-forecast-total'), card.get_by_test_id('income-forecast-recent')
    # The salary came on the 25th three months running; a one-off sale in November only lifts the average.
    expect(total).to_have_attribute('data-amount', '30000')
    expect(total).to_have_attribute('data-basis', 'recurring')
    expect(total).to_contain_text('di Januari 2027')
    expect(card.get_by_test_id('income-forecast-list').locator('li')).to_have_count(1)
    expect(card.get_by_test_id('income-forecast-list')).to_contain_text('gaji contoh')
    expect(recent).to_have_attribute('data-amount', '32000')
    expect(recent).to_contain_text('Rata-rata pemasukan September 2026 sampai November 2026:')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'income-forecast'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'Income forecast stored something'
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(total).not_to_have_attribute('data-amount', re.compile('.'))
    expect(recent).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def last_year_purpose(case):
    """MW-223a: the purpose row compares with the same month a year earlier, cut at the same day while the month runs."""
    page = case.page
    unit = r'[^0-9+−-]*'
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    case.month('2026-12')
    row = page.get_by_test_id('purpose-last-year')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # 20 Dec 2025 falls after the 16th, so it waits for the full-month comparison.
    expect(row).to_have_attribute('data-income', '10000'); expect(row).to_have_attribute('data-expense', '2000')
    expect(row).to_have_text(re.compile(
        rf'^Tahun lalu sampai tanggal yang sama, 1–16 Des 2025: pemasukan {unit}100 · pengeluaran {unit}20 · '
        rf'selisih \+{unit}80 · pengeluaran naik 50% dari tahun lalu$'))
    case.month('2026-11')
    expect(row).to_have_count(0)  # no November 2025
    case.period('all')
    expect(row).to_have_count(0)
    case.period('month')
    page.clock.set_system_time('2027-01-05T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    case.month('2026-12')
    expect(row).to_have_attribute('data-expense', '7000')
    expect(row).to_have_text(re.compile(
        rf'^Desember 2025, sebulan penuh: pemasukan {unit}100 · pengeluaran {unit}70 · selisih \+{unit}30 · '
        rf'pengeluaran turun 57% dari tahun lalu$'))
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2027-01-05T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    case.month('2026-12')
    expect(row).to_be_visible()
    expect(row).not_to_have_attribute('data-income', re.compile('.'))
    assert 'turun' not in row.inner_text() and '100' not in row.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def unusual_spending(case):
    """MW-224a: this month's expenses far above the category's usual cost are listed; nothing is stored or changed."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    before = page.evaluate('Object.keys(localStorage).sort()')
    card = page.get_by_test_id('unusual')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    items = card.get_by_test_id('unusual-item')
    # Five October and November meals give a middle value of 50; 210 on 5 December is 4.2 times that, 140 is not.
    expect(items).to_have_count(1)
    expect(items.first).to_have_attribute('data-amount', '21000')
    expect(items.first).to_have_attribute('data-typical', '5000')
    expect(items.first).to_contain_text('Makan')
    expect(items.first).to_contain_text('5 Des 2026 · Restoran sintetis')
    expect(items.first).to_contain_text('sekitar 4,2× biasanya')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'unusual'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'Unusual spending stored something'
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(items).to_have_count(1)
    expect(items.first).not_to_have_attribute('data-amount', re.compile('.'))
    expect(items.first).to_contain_text('jauh di atas biasanya')
    assert 'Restoran sintetis' not in card.inner_text() and '×' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def daily_cost(case):
    """MW-225a: spending per day this month against the last three full months; nothing is stored."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    before = page.evaluate('Object.keys(localStorage).sort()')
    card = page.get_by_test_id('daily-cost')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    now, recent = card.get_by_test_id('daily-cost-now'), card.get_by_test_id('daily-cost-recent')
    # 240 over 16 days is 15 a day; September to November spent 910 over 91 days, 10 a day.
    expect(now).to_have_attribute('data-amount', '1500')
    expect(now).to_have_attribute('data-days', '16')
    expect(card).to_contain_text('dalam 16 hari pertama Desember 2026.')
    expect(recent).to_have_attribute('data-amount', '1000')
    expect(recent).to_contain_text('Rata-rata September 2026 sampai November 2026:')
    expect(recent).to_contain_text('Bulan ini 50% lebih tinggi.')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'daily-cost'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'Daily cost stored something'
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(now).not_to_have_attribute('data-amount', re.compile('.'))
    expect(recent).not_to_have_attribute('data-change', re.compile('.'))
    assert 'lebih tinggi' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def upcoming(case):
    """MW-194a: "Akan datang" lists installments due in the next 14 days, scrolls sideways inside itself; reading never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    strip = page.get_by_test_id('upcoming')
    strip.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    expect(strip).to_contain_text('Akan datang · 14 hari ke depan')
    expect(strip.get_by_test_id('upcoming-empty')).to_be_visible()
    case.assert_unchanged()
    # Sample debts only: one due in 5 days, one already late, one outside the window.
    debts = [
        {'id': 'd1', 'name': 'Paylater sintetis', 'currency': 'TRY', 'installment': 50_000, 'total': 6, 'paid': 2, 'dueDay': 20, 'firstMonth': '2026-10'},
        {'id': 'd2', 'name': 'Cicilan contoh', 'currency': 'TRY', 'installment': 25_000, 'total': 4, 'paid': 1, 'dueDay': 12, 'firstMonth': '2026-11'},
        {'id': 'd3', 'name': 'Pinjaman jauh', 'currency': 'TRY', 'installment': 10_000, 'total': 3, 'paid': 0, 'dueDay': 5, 'firstMonth': '2027-01'},
    ]
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', ['uangku:debts:v1', json.dumps(debts)])
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    strip.scroll_into_view_if_needed()
    items = strip.get_by_test_id('upcoming-item')
    expect(items).to_have_count(2)
    expect(items.nth(0)).to_have_attribute('data-due', '2026-12-12')
    expect(items.nth(0)).to_contain_text('Terlambat · 3 hari lalu')
    expect(items.nth(1)).to_have_attribute('data-due', '2026-12-20')
    expect(items.nth(1)).to_contain_text('Paylater sintetis · cicilan ke-3')
    expect(items.nth(1).locator('.upcoming-amount')).to_have_attribute('data-amount', '50000')
    assert 'Pinjaman jauh' not in strip.inner_text()
    area = strip.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    # MW-358e: on a tablet or laptop the items widen into the free room, so "Terlambat · 3 hari lalu" stays on one line.
    if case.width >= 761:
        boxes = [items.nth(index).bounding_box() for index in range(2)]
        assert all(box and box['width'] >= 215 for box in boxes), boxes
        when = items.nth(0).locator('.upcoming-when')
        # line-height is "normal" here, so measure against the font size: two lines would be well over 2x.
        font = when.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')
        assert when.bounding_box()['height'] < font * 2, (when.bounding_box(), font)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'upcoming'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    strip.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # Hidden amounts hide the names and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    strip.scroll_into_view_if_needed()
    assert 'Paylater sintetis' not in strip.inner_text()
    expect(items.nth(1)).to_contain_text('Cicilan 2')
    expect(strip.locator('.upcoming-amount[data-amount]')).to_have_count(0)
    case.assert_unchanged()
    # MW-194b: "Sudah bayar" counts the next installment in the debt list only; the ledger stays as it was.
    strip.get_by_role('button', name='Sudah bayar Cicilan 2', exact=True).click()
    expect(strip.get_by_test_id('upcoming-message')).to_contain_text('Cicilan 2 ditandai sudah dibayar. Transaksinya tetap dicatat sendiri.')
    expect(items).to_have_count(1)
    saved = json.loads(page.evaluate('(key) => localStorage.getItem(key)', 'uangku:debts:v1'))
    assert [item['paid'] for item in saved] == [3, 1, 0], saved
    case.assert_unchanged()


def merchant_watch(case):
    """MW-195a: a monthly limit for one place under its own key; matching expenses are only read, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:merchant-watch:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('merchant-watch')
    message = card.get_by_test_id('merchant-message')
    row = card.get_by_test_id('merchant-row')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(row).to_have_count(0)
    card.get_by_role('button', name='Tambah pantauan', exact=True).click()
    card.get_by_label('Nama tempat', exact=True).fill('Kantin')
    limit = card.get_by_label('Batas per bulan (TRY)', exact=True)
    limit.fill('0')
    card.get_by_role('button', name='Simpan pantauan', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    limit.fill('200')
    limit.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'merchant-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan pantauan', exact=True).click()
    expect(message).to_contain_text('Pantauan tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in item.items() if k != 'id'} for item in saved] == [{'name': 'Kantin', 'keyword': 'Kantin', 'currency': 'TRY', 'limit': 20_000}], saved
    case.assert_unchanged()
    # December's bank and cash rows at the canteen: 150 + 100 against 200. November and GoFood are left out.
    expect(row).to_contain_text('2 transaksi bulan ini')
    expect(row).to_have_attribute('data-over', 'true')
    expect(row.get_by_test_id('merchant-spent')).to_have_attribute('data-amount', '25000')
    expect(row.get_by_test_id('merchant-left')).to_have_attribute('data-amount', '-5000')
    expect(row.get_by_test_id('merchant-left')).to_contain_text('Lewat')
    for target in [card, row]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    row.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'merchant-row'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # A higher limit, kept after a reload.
    card.get_by_role('button', name='Ubah pantauan Kantin', exact=True).click()
    limit.fill('300')
    card.get_by_role('button', name='Simpan pantauan', exact=True).click()
    expect(message).to_contain_text('Pantauan diperbarui.')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(row.get_by_test_id('merchant-left')).to_have_attribute('data-amount', '5000')
    expect(row).not_to_have_attribute('data-over', 'true')
    case.assert_unchanged()
    # MW-195b: the expense form warns before a new canteen expense pushes the place past its limit: 250 + 60 against 300.
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    over = dialog.get_by_test_id('merchant-over')
    dialog.get_by_label('Nominal', exact=True).fill('40')
    dialog.get_by_label(re.compile('^Keterangan')).fill('Makan di kantin')
    expect(over).to_have_count(0)
    dialog.get_by_label('Nominal', exact=True).fill('60')
    expect(over).to_have_text(re.compile(r'Kalau disimpan, pantauan “Kantin” bulan ini jadi ₺310 dari batas ₺300, lewat ₺10\.'))
    dialog.get_by_label(re.compile('^Keterangan')).fill('Makan di warung')
    expect(over).to_have_count(0)
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    discard = page.get_by_role('button', name='Buang isian', exact=True)
    expect(discard).to_be_visible()
    discard.click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    case.assert_unchanged()
    # Hidden amounts hide the name and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(row).to_contain_text('Tempat 1')
    assert 'Kantin' not in card.inner_text()
    expect(row.get_by_test_id('merchant-spent')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah pantauan Kantin', exact=True).click()
    card.get_by_role('button', name='Hapus pantauan', exact=True).click()
    expect(message).to_contain_text('Pantauan dihapus. Transaksinya tidak berubah.')
    assert stored() is None
    expect(row).to_have_count(0)
    case.assert_unchanged()


def no_spend(case):
    """MW-215a: no-spend days from the ledger and the picked categories under their own key; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:no-spend:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('no-spend')
    count = card.get_by_test_id('no-spend-count')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    # Every expense counts: the 2nd, 10th and 14th are spent, so 12 of 15 days are clear; the 3rd to the 9th is the best run.
    expect(count).to_have_attribute('data-clear', '12')
    expect(count).to_have_attribute('data-elapsed', '15')
    expect(card.get_by_test_id('no-spend-streak')).to_have_text('1 hari')
    expect(card.get_by_test_id('no-spend-best')).to_have_text('7 hari')
    expect(card.locator('.no-spend-day')).to_have_count(31)
    expect(card.locator('.no-spend-day[data-state="spent"]')).to_have_count(3)
    expect(card.locator('.no-spend-day[data-state="ahead"]')).to_have_count(16)
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'no-spend-days'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    for target_box in [card, card.locator('.no-spend-days')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Only shopping counts as jajan: the 14th alone is spent.
    card.get_by_role('button', name='Pilih yang dihitung jajan', exact=True).click()
    card.get_by_test_id('no-spend-form').get_by_label('Belanja', exact=True).check()
    card.get_by_role('button', name='Simpan pilihan jajan', exact=True).click()
    expect(card.get_by_test_id('no-spend-message')).to_contain_text('Yang dihitung jajan: Belanja.')
    assert json.loads(stored()) == ['Belanja'], stored()
    case.assert_unchanged()
    expect(count).to_have_attribute('data-clear', '14')
    expect(card.get_by_test_id('no-spend-best')).to_have_text('13 hari')
    expect(card.get_by_test_id('no-spend-counted')).to_contain_text('Dihitung jajan: Belanja.')
    # Unticking everything removes the key and every expense counts again.
    card.get_by_role('button', name='Pilih yang dihitung jajan', exact=True).click()
    card.get_by_test_id('no-spend-form').get_by_label('Belanja', exact=True).uncheck()
    card.get_by_role('button', name='Simpan pilihan jajan', exact=True).click()
    expect(card.get_by_test_id('no-spend-message')).to_contain_text('Semua pengeluaran dihitung jajan.')
    assert stored() is None
    expect(count).to_have_attribute('data-clear', '12')
    # MW-215b: November can be looked at; only the 20th is spent, and nothing is stored for the choice.
    # MW-268: the 20th is the first record, so the 1st to the 19th are not counted.
    months = card.get_by_label('Bulan hari tanpa jajan', exact=True)
    expect(months.locator('option')).to_have_text(['Desember 2026', 'November 2026'])
    before = page.evaluate('Object.keys(localStorage).sort()')
    months.select_option('2026-11')
    expect(count).to_have_attribute('data-clear', '10')
    expect(count).to_have_attribute('data-elapsed', '11')
    expect(card.locator('.no-spend-day[data-state="ahead"]')).to_have_count(0)
    expect(card.locator('.no-spend-day[data-state="before"]')).to_have_count(19)
    expect(card.get_by_text('Berturut-turut di akhir bulan', exact=True)).to_be_visible()
    expect(card.get_by_test_id('no-spend-streak')).to_have_text('10 hari')
    expect(card.get_by_test_id('no-spend-best')).to_have_text('10 hari')
    months.select_option('2026-12')
    expect(count).to_have_attribute('data-clear', '12')
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'The month choice stored something'
    case.assert_unchanged()


def due_calendar(case):
    """MW-216a: installment and card due dates downloaded as one iCalendar file; nothing is stored, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('([debts, cards]) => { localStorage.setItem("uangku:debts:v1", debts); localStorage.setItem("uangku:credit-cards:v1", cards); }', [
        json.dumps([{'id': 'd1', 'name': 'Paylater sintetis', 'currency': 'TRY', 'installment': 50_000, 'total': 6, 'paid': 2, 'dueDay': 20, 'firstMonth': '2026-10'}]),
        json.dumps([{'walletId': 'card', 'statementDay': 15, 'dueDay': 5}])])
    page.reload(wait_until='networkidle')
    card = page.get_by_test_id('due-calendar')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # Installments 3 to 6 from 20 December, and the card on the 5th of each of the next 12 months.
    expect(card.get_by_test_id('due-calendar-count')).to_have_attribute('data-count', '16')
    expect(card.get_by_test_id('due-calendar-row').first).to_contain_text('Cicilan Paylater sintetis (3/6)')
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'due-calendar'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    keys = page.evaluate('Object.keys(localStorage).sort()')
    with page.expect_download() as download:
        card.get_by_role('button', name='Unduh untuk Kalender iPhone', exact=True).click()
    assert download.value.suggested_filename == 'uangku-jatuh-tempo-2026-12-15.ics', download.value.suggested_filename
    # Bytes, not read_text: universal newlines would turn the CRLF the format requires into \n.
    text = Path(download.value.path()).read_bytes().decode('utf-8')
    assert text.startswith('BEGIN:VCALENDAR\r\n') and text.endswith('END:VCALENDAR\r\n'), text[:80]
    assert text.count('BEGIN:VEVENT') == 16, text.count('BEGIN:VEVENT')
    assert 'SUMMARY:Cicilan Paylater sintetis (3/6)' in text and 'DTSTART;VALUE=DATE:20261220' in text, text[:600]
    assert 'SUMMARY:Jatuh tempo Synthetic card' in text and 'DTSTART;VALUE=DATE:20270105' in text
    expect(card.get_by_test_id('due-calendar-message')).to_contain_text('16 tanggal diunduh')
    assert page.evaluate('Object.keys(localStorage).sort()') == keys, 'The download stored something'
    case.assert_unchanged()


def savings_rate(case):
    """MW-219a: the share of each month's income left over, newest month first; MW-254 remembers only the range."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    keys = lambda: page.evaluate('() => Object.keys(localStorage).sort()')
    before = keys()
    card = page.get_by_test_id('savings-rate')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    rows = card.get_by_test_id('savings-rate-row')
    expect(rows).to_have_count(6)
    expect(rows.first).to_have_attribute('data-month', '2026-12')
    november = card.locator('[data-month="2026-11"]')
    october = card.locator('[data-month="2026-10"]')
    expect(november).to_have_attribute('data-rate', '25')
    expect(november).to_contain_text('25%')
    expect(october).to_have_attribute('data-rate', '-25')
    expect(october).to_contain_text('Minus 25%')
    average = card.get_by_test_id('savings-rate-average')
    expect(average).to_have_attribute('data-average', '8')
    expect(average).to_have_attribute('data-months', '2')
    expect(card.locator('[data-month="2026-09"]')).to_contain_text('Tanpa pemasukan')
    card.get_by_role('button', name='12 bulan', exact=True).click()
    expect(card).to_have_attribute('data-range', '12')
    expect(rows).to_have_count(12)
    # MW-276: the card has no field, only buttons, so its controls are measured as text. The field check that stood
    # here only ever found the select inside the closed "Ikon kategori" card, which is now hidden like other folds.
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'savings-rate-text'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    range_buttons = [sample for sample in result['results'] if sample['tag'] == 'BUTTON' and 'bulan' in sample['text']]
    assert len(range_buttons) >= 2, [sample['text'] for sample in result['results']][:30]
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    assert keys() == sorted(before + ['uangku:savings-rate-range:v1']), keys()
    assert page.evaluate('(key) => localStorage.getItem(key)', 'uangku:savings-rate-range:v1') == '12'
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card).to_have_attribute('data-range', '12')
    expect(november).to_contain_text('25%')
    assert 'Sisa' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def top_merchants(case):
    """MW-229a: places with the most spending across every record, folded until opened; nothing is stored."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card = page.get_by_test_id('top-merchants')
    toggle = card.get_by_role('button', name=re.compile('^Tempat belanja teratas'))
    rows = card.get_by_test_id('top-merchant-row')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    expect(rows).to_have_count(0)
    toggle.click()
    # Twelve places; the canteen leads with a bank row from last year and a cash row this month.
    expect(rows).to_have_count(10)
    expect(card.get_by_test_id('top-merchants-total')).to_have_attribute('data-places', '12')
    first = rows.first
    expect(first).to_contain_text('kantin sintetis')
    expect(first).to_have_attribute('data-count', '2')
    expect(first).to_have_attribute('data-amount', '30000')
    expect(first).to_contain_text('terakhir 9 Des 2026')
    more = card.get_by_role('button', name='Tampilkan 2 lagi', exact=True)
    more.click()
    expect(rows).to_have_count(12)
    expect(more).to_have_count(0)
    for target in [card, first]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    first.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'top-merchants'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # Hidden amounts hide the names and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    toggle.click()
    expect(first).to_contain_text('Tempat 1')
    assert 'kantin' not in card.inner_text().lower()
    expect(first).not_to_have_attribute('data-amount', re.compile('.'))
    case.assert_unchanged()



def wallet_minimum(case):
    """MW-227a: a minimum balance per wallet under its own key; balances are only read, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:wallet-minimum:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('wallet-minimum')
    message = card.get_by_test_id('wallet-minimum-message')
    row = card.get_by_test_id('wallet-minimum-row')
    alert = card.get_by_test_id('wallet-minimum-alert')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(row).to_have_count(0)
    card.get_by_role('button', name='Tambah saldo minimum', exact=True).click()
    card.get_by_label('Dompet', exact=True).select_option('bank')
    amount = card.get_by_label('Saldo minimum', exact=True)
    amount.fill('0')
    card.get_by_role('button', name='Simpan saldo minimum', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    amount.fill('5000')
    amount.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'wallet-minimum-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan saldo minimum', exact=True).click()
    expect(message).to_contain_text('Saldo minimum tersimpan di browser ini.')
    assert json.loads(stored()) == [{'walletId': 'bank', 'minimum': 500_000}], stored()
    case.assert_unchanged()
    expect(row).to_have_attribute('data-state', 'below')
    expect(row).to_contain_text('Di bawah minimum, kurang')
    expect(alert).to_have_text('1 dompet di bawah saldo minimum.')
    # The cash wallet holds 50 against a minimum of 46: close, and listed after the one below.
    card.get_by_role('button', name='Tambah saldo minimum', exact=True).click()
    card.get_by_label('Dompet', exact=True).select_option('cash')
    amount.fill('46')
    card.get_by_role('button', name='Simpan saldo minimum', exact=True).click()
    expect(row).to_have_count(2)
    expect(row.nth(0)).to_have_attribute('data-state', 'below')
    expect(row.nth(1)).to_have_attribute('data-state', 'near')
    expect(row.nth(1)).to_have_attribute('data-margin', '400')
    expect(row.nth(1)).to_contain_text('Hampir menyentuh minimum, tinggal')
    case.assert_unchanged()
    for target in [card, row.nth(0), row.nth(1)]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'wallet-minimum-rows'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Hidden amounts keep the states but drop the margins.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(row).to_have_count(2)
    expect(row.nth(1)).not_to_have_attribute('data-margin', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah saldo minimum Synthetic bank alpha', exact=True).click()
    card.get_by_role('button', name='Hapus saldo minimum', exact=True).click()
    expect(row).to_have_count(1)
    assert json.loads(stored()) == [{'walletId': 'cash', 'minimum': 4_600}], stored()
    case.assert_unchanged()


def net_worth(case):
    """MW-184a: net worth from every wallet, the other assets under their own key, and the debts; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:assets:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('net-worth')
    message = card.get_by_test_id('assets-message')
    total = card.get_by_test_id('net-worth-total')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    # The bank's 10.000 and the cash wallet's 500 both count.
    expect(total).to_have_attribute('data-amount', '1050000')
    expect(card.get_by_test_id('net-worth-wallets')).to_have_attribute('data-amount', '1050000')
    card.get_by_role('button', name='Tambah aset lain', exact=True).click()
    card.get_by_label('Nama aset', exact=True).fill('Emas sintetis')
    value = card.get_by_label('Nilai sekarang (TRY)', exact=True)
    value.fill('0')
    card.get_by_role('button', name='Simpan aset', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('isi nominal positif')
    assert stored() is None
    value.fill('2500')
    value.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'asset-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan aset', exact=True).click()
    expect(message).to_contain_text('Aset tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [{'name': 'Emas sintetis', 'currency': 'TRY',
        'value': 250_000, 'asOf': '2026-12-15'}], saved
    case.assert_unchanged()
    expect(card.get_by_test_id('net-worth-assets')).to_have_attribute('data-amount', '250000')
    expect(total).to_have_attribute('data-amount', '1300000')
    for target_box in [card, card.get_by_test_id('asset-row')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # A debt from "Utang dan cicilan" is taken off: 4 installments of 500 left.
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', ['uangku:debts:v1', json.dumps([{'id': 'd1',
        'name': 'Paylater sintetis', 'currency': 'TRY', 'installment': 50_000, 'total': 6, 'paid': 2, 'dueDay': 20, 'firstMonth': '2026-10'}])])
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('net-worth-debts')).to_have_attribute('data-amount', '200000')
    expect(total).to_have_attribute('data-amount', '1100000')
    case.assert_unchanged()
    # Hidden amounts hide the asset's name and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('asset-row')).to_contain_text('Aset 1')
    assert 'Emas sintetis' not in card.inner_text()
    expect(total).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah aset Emas sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus aset', exact=True).click()
    expect(message).to_contain_text('Aset dihapus dari daftar.')
    assert stored() is None
    expect(card.get_by_test_id('asset-row')).to_have_count(0)
    case.assert_unchanged()


def cost_per_use(case):
    """MW-214a: expensive items under their own key with what one use and one day cost; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:cost-per-use:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('cost-per-use')
    message = card.get_by_test_id('cost-per-use-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah barang', exact=True).click()
    # MW-214b: a purchase fills the price, the date and the empty name; nothing is saved yet.
    purchase = card.get_by_label('Isi dari transaksi pembelian', exact=True)
    expect(purchase.locator('option')).to_have_count(2)
    purchase.select_option(index=1)
    expect(card.get_by_label('Tanggal beli', exact=True)).to_have_value('2026-11-20')
    expect(card.get_by_label('Nama barang', exact=True)).to_have_value('Synthetic flow use-laptop')
    expect(card.get_by_label('Harga beli (TRY)', exact=True)).not_to_have_value('')
    assert stored() is None
    card.get_by_label('Nama barang', exact=True).fill('Laptop sintetis')
    price = card.get_by_label('Harga beli (TRY)', exact=True)
    price.fill('0')
    card.get_by_role('button', name='Simpan barang', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('isi nominal positif')
    assert stored() is None
    price.fill('3000')
    card.get_by_label('Tanggal beli', exact=True).fill('2026-12-06')
    card.get_by_label('Sudah dipakai', exact=True).fill('5')
    price.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'cost-per-use-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan barang', exact=True).click()
    expect(message).to_contain_text('Barang tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [{'name': 'Laptop sintetis', 'currency': 'TRY',
        'price': 300_000, 'bought': '2026-12-06', 'uses': 5}], saved
    case.assert_unchanged()
    row = card.get_by_test_id('cost-per-use-row')
    # 3.000 over 5 uses is 600 each; 10 days counting the purchase day is 300 a day.
    expect(row.get_by_test_id('cost-per-use-each')).to_have_attribute('data-amount', '60000')
    expect(row.get_by_test_id('cost-per-use-day')).to_have_attribute('data-amount', '30000')
    expect(row.get_by_test_id('cost-per-use-day')).to_contain_text('selama 10 hari')
    row.get_by_role('button', name='Tambah satu pakai Laptop sintetis', exact=True).click()
    expect(message).to_contain_text('Laptop sintetis: 6 kali dipakai.')
    expect(row.get_by_test_id('cost-per-use-each')).to_have_attribute('data-amount', '50000')
    assert json.loads(stored())[0]['uses'] == 6, stored()
    case.assert_unchanged()
    for target_box in [card, row]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Hidden amounts hide the item's name and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(row).to_contain_text('Barang 1')
    assert 'Laptop sintetis' not in card.inner_text()
    expect(row.get_by_test_id('cost-per-use-each')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah barang Laptop sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus barang', exact=True).click()
    expect(message).to_contain_text('Barang dihapus dari daftar.')
    assert stored() is None
    expect(row).to_have_count(0)
    case.assert_unchanged()


def wallet_balance_chart(case):
    """MW-218a: one wallet's month-end balances as a line on the Dompet page; MW-254 remembers the wallet and range."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    keys = lambda: page.evaluate('() => Object.keys(localStorage).sort()')
    before = keys()
    nav(page, 'Dompet')
    chart = page.get_by_test_id('wallet-balance-chart')
    chart.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    change = chart.get_by_test_id('wallet-balance-change')
    expect(chart).to_have_attribute('data-range', '6')
    expect(chart).to_have_attribute('data-wallet-id', 'bank')
    # Month ends of Jul to Nov 2026, then today: 100, 600, 600, 400, 400, 700.
    expect(change).to_have_attribute('data-change', '60000')
    expect(change).to_contain_text('naik')
    expect(change).to_contain_text('akhir Jul 2026')
    expect(chart.get_by_test_id('wallet-balance-range')).to_contain_text('(akhir Jul 2026)')
    expect(chart.get_by_test_id('wallet-balance-range')).to_contain_text('(hari ini)')
    assert len(chart.get_by_test_id('wallet-balance-line').get_attribute('points').split()) == 6
    chart.get_by_role('button', name='3 bulan', exact=True).click()
    expect(chart).to_have_attribute('data-range', '3')
    expect(change).to_have_attribute('data-change', '30000')
    expect(change).to_contain_text('akhir Okt 2026')
    chart.get_by_role('button', name='12 bulan', exact=True).click()
    assert len(chart.get_by_test_id('wallet-balance-line').get_attribute('points').split()) == 12
    expect(change).to_have_attribute('data-change', '60000')
    chart.get_by_label('Dompet untuk grafik saldo', exact=True).select_option('ewallet')
    expect(chart).to_have_attribute('data-wallet-id', 'ewallet')
    expect(change).to_have_attribute('data-change', '0')
    expect(change).to_contain_text('sama dengan')
    for kind, script in [('wallet-balance-text', TEXT_CONTRAST_JS), ('wallet-balance-controls', CONTROL_CONTRAST_JS)]:
        result = page.evaluate(script)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    area = chart.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    chart.screenshot(path=str(case.args.output / f'{case.name}.png'))
    assert keys() == sorted(before + ['uangku:wallet-chart:v1']), keys()
    assert json.loads(page.evaluate('(key) => localStorage.getItem(key)', 'uangku:wallet-chart:v1')) == {'walletId': 'ewallet', 'range': 12}
    case.assert_unchanged()
    # The choice survives a reload; forgetting it brings back the first wallet and 6 months.
    page.reload(wait_until='networkidle')
    nav(page, 'Dompet')
    expect(chart).to_have_attribute('data-wallet-id', 'ewallet')
    expect(chart).to_have_attribute('data-range', '12')
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:wallet-chart:v1')
    # Hidden amounts keep only the direction.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    nav(page, 'Dompet')
    chart.scroll_into_view_if_needed()
    expect(change).to_contain_text('naik')
    expect(change).not_to_have_attribute('data-change', re.compile('.'))
    expect(chart.get_by_test_id('wallet-balance-line')).to_have_count(0)
    expect(chart.get_by_test_id('wallet-balance-range')).to_have_count(0)
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def portfolio(case):
    """MW-203a: buys and sells under their own key, average cost and results, counted in net worth; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:portfolio:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('portfolio')
    message = card.get_by_test_id('portfolio-message')
    worth = page.get_by_test_id('net-worth')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah aset portofolio', exact=True).click()
    card.get_by_label('Nama aset portofolio', exact=True).fill('Koin sintetis')
    card.get_by_role('button', name='Simpan aset portofolio', exact=True).click()
    expect(message).to_contain_text('Aset portofolio tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [{'name': 'Koin sintetis', 'currency': 'TRY',
        'price': None, 'priceAsOf': None, 'trades': []}], saved

    def trade(side, date, units, amount):
        card.get_by_role('button', name='Catat beli atau jual Koin sintetis', exact=True).click()
        form = card.get_by_test_id('portfolio-trade-form')
        form.get_by_label('Jual' if side == 'sell' else 'Beli', exact=True).check()
        form.get_by_label('Tanggal transaksi portofolio', exact=True).fill(date)
        form.get_by_label('Jumlah unit', exact=True).fill(units)
        label = 'Total diterima, sesudah biaya (TRY)' if side == 'sell' else 'Total dibayar, termasuk biaya (TRY)'
        form.get_by_label(label, exact=True).fill(amount)
        form.get_by_role('button', name='Simpan transaksi', exact=True).click()

    trade('buy', '2026-12-01', '2', '200')
    expect(message).to_contain_text('Pembelian dicatat.')
    trade('buy', '2026-12-05', '2', '300')
    expect(message).to_contain_text('Pembelian dicatat.')
    trade('sell', '2026-12-10', '5', '900')
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('lebih banyak dari unit')
    units = card.get_by_label('Jumlah unit', exact=True)
    units.fill('3')
    units.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'portfolio-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_label('Total diterima, sesudah biaya (TRY)', exact=True).fill('540')
    card.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(message).to_contain_text('Penjualan dicatat.')
    assert [(t['side'], t['units'], t['amount']) for t in json.loads(stored())[0]['trades']] == [
        ('buy', 200_000_000, 20_000), ('buy', 200_000_000, 30_000), ('sell', 300_000_000, 54_000)], stored()
    case.assert_unchanged()
    # Average 125 a unit; selling 3 for 540 took 165 profit; 1 unit left at 125.
    holding = card.get_by_test_id('portfolio-holding')
    expect(holding.get_by_test_id('portfolio-units')).to_have_attribute('data-units', '100000000')
    expect(holding.get_by_test_id('portfolio-average')).to_have_attribute('data-amount', '12500')
    expect(holding.get_by_test_id('portfolio-cost')).to_have_attribute('data-amount', '12500')
    expect(holding.get_by_test_id('portfolio-realized')).to_have_attribute('data-amount', '16500')
    expect(holding.get_by_test_id('portfolio-price')).to_contain_text('Harga sekarang belum diisi')
    worth.scroll_into_view_if_needed()
    expect(worth.get_by_test_id('net-worth-portfolio')).to_have_attribute('data-amount', '12500')
    expect(worth.get_by_test_id('net-worth-total')).to_have_attribute('data-amount', '1012500')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah harga atau nama Koin sintetis', exact=True).click()
    card.get_by_label('Harga sekarang per unit (TRY)', exact=True).fill('150')
    card.get_by_role('button', name='Simpan aset portofolio', exact=True).click()
    expect(message).to_contain_text('Aset portofolio diperbarui.')
    assert json.loads(stored())[0]['price'] == 15_000 and json.loads(stored())[0]['priceAsOf'] == '2026-12-16', stored()
    expect(holding.get_by_test_id('portfolio-value')).to_have_attribute('data-amount', '15000')
    expect(holding.get_by_test_id('portfolio-unrealized')).to_have_attribute('data-amount', '2500')
    expect(holding.get_by_test_id('portfolio-unrealized')).to_contain_text('+20,0%')
    expect(worth.get_by_test_id('net-worth-total')).to_have_attribute('data-amount', '1015000')
    card.get_by_role('button', name='Riwayat Koin sintetis', exact=True).click()
    expect(card.get_by_test_id('portfolio-trade')).to_have_count(3)
    card.get_by_role('button', name='Hapus transaksi beli 1 Des 2026', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('penjualan sesudahnya')
    expect(card.get_by_test_id('portfolio-trade')).to_have_count(3)
    case.assert_unchanged()
    for target_box in [card, holding]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'portfolio'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Hidden amounts hide the name, the units and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(holding).to_contain_text('Aset 1')
    expect(holding).to_contain_text('Jumlah unit disembunyikan')
    assert 'Koin sintetis' not in card.inner_text()
    expect(holding.get_by_test_id('portfolio-value')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah harga atau nama Koin sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus dari portofolio', exact=True).click()
    expect(message).to_contain_text('Aset dihapus dari portofolio.')
    assert stored() is None
    expect(card.get_by_test_id('portfolio-holding')).to_have_count(0)
    expect(worth.get_by_test_id('net-worth-portfolio')).to_have_count(0)
    case.assert_unchanged()


def overview_stack_spacing(page):
    """MW-328a: on Ringkasan every card keeps the block gap from whatever card sits above it, and the cards share
    one inner inset, whichever of them the month and the mode show."""
    rows = page.evaluate("""() => {
        const stack = document.querySelector('.overview-stack');
        const gap = parseFloat(getComputedStyle(stack).getPropertyValue('--block-gap'));
        const shown = el => el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== 'none';
        const blocks = [...stack.children].filter(shown);
        const pairs = [];
        for (let i = 1; i < blocks.length; i++) {
            if (!blocks[i].matches('.panel, .dashboard-columns')) continue;
            const above = blocks[i - 1].getBoundingClientRect(), below = blocks[i].getBoundingClientRect();
            pairs.push({ above: blocks[i - 1].className, below: blocks[i].className, gap: Math.round(below.top - above.bottom) });
        }
        const insets = [...stack.querySelectorAll(':scope > .panel')].filter(shown)
            .map(el => ({ name: el.className, inset: getComputedStyle(el).paddingLeft }));
        return { gap, pairs, insets };
    }""")
    assert rows['pairs'], rows
    short = [pair for pair in rows['pairs'] if pair['gap'] < rows['gap'] - 1]
    assert not short, (rows['gap'], short)
    assert len({row['inset'] for row in rows['insets']}) == 1, rows['insets']
    return rows


def needs_wants(case):
    """MW-220a: each expense category is marked as a need or a want; the month is set against 50/30/20 of its income."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    key = 'uangku:needs-wants:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    page.reload(wait_until='networkidle')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    card = page.get_by_test_id('needs-wants')
    card.scroll_into_view_if_needed()
    assert stored() is None
    # MW-328a: the year recap shows in December right under this card; neither touches the other.
    expect(page.get_by_test_id('recap-entry')).to_be_visible()
    overview_stack_spacing(page)
    # Nothing marked yet: everything spent counts as not chosen, and the picker starts open.
    expect(card.get_by_test_id('needs-wants-income')).to_have_attribute('data-amount', '1000000')
    expect(card.get_by_test_id('needs-wants-unsorted')).to_contain_text('dari 3 kategori belum dipilih')
    expect(card.get_by_test_id('needs-wants-saved')).to_have_attribute('data-amount', '350000')
    for name, kind in [('Sewa', 'need'), ('Makan', 'need'), ('Hiburan', 'want')]:
        card.get_by_label(name, exact=True).select_option(value=kind)
        expect(card.get_by_test_id('needs-wants-message')).to_contain_text(f'{name} sekarang dihitung')
    assert json.loads(stored()) == [{'name': 'Hiburan', 'kind': 'want'}, {'name': 'Makan', 'kind': 'need'}, {'name': 'Sewa', 'kind': 'need'}]
    expect(card.get_by_test_id('needs-wants-unsorted')).to_have_count(0)
    need = card.get_by_test_id('needs-wants-need')
    expect(need).to_have_attribute('data-amount', '550000')
    expect(need).to_contain_text('55% · target 50%')
    expect(need).to_contain_text('lewat')
    expect(card.get_by_test_id('needs-wants-want')).to_have_attribute('data-amount', '100000')
    expect(card.get_by_test_id('needs-wants-want')).to_contain_text('masih sesuai')
    expect(card.get_by_test_id('needs-wants-saved')).to_contain_text('35% · target 20%')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    for contrast_js, kind in [(TEXT_CONTRAST_JS, 'needs-wants'), (CONTROL_CONTRAST_JS, 'needs-wants-controls')]:
        card.scroll_into_view_if_needed()
        result = page.evaluate(contrast_js)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # Kept after a reload, with the picker closed; clearing a mark puts its spending back as not chosen.
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('needs-wants-need')).to_have_attribute('data-amount', '550000')
    edit = card.locator('details.needs-wants-edit')
    expect(edit).not_to_have_attribute('open', re.compile('.*'))
    edit.locator('summary').click()
    card.get_by_label('Hiburan', exact=True).select_option(value='')
    expect(card.get_by_test_id('needs-wants-unsorted')).to_contain_text('dari 1 kategori belum dipilih')
    assert json.loads(stored()) == [{'name': 'Makan', 'kind': 'need'}, {'name': 'Sewa', 'kind': 'need'}]
    # Hidden amounts keep the shares but not the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('needs-wants-need')).not_to_have_attribute('data-amount', re.compile('.'))
    expect(card.get_by_test_id('needs-wants-need')).to_contain_text('55% · target 50%')
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()
    # MW-220b: with payday on the 5th, the card reads 5 Dec to 4 Jan: the salary of the 1st and the rent of the 2nd
    # belong to the period before, so there is no income yet and only food and fun are listed.
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', ['uangku:pay-period:v1', json.dumps({'startDay': 5})])
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('needs-wants-period')).to_have_text('Periode gajian 5 Des 2026 sampai 4 Jan 2027.')
    expect(card).to_contain_text('Belum ada pemasukan TRY terkonfirmasi di periode ini.')
    expect(card.get_by_test_id('needs-wants-need')).to_have_count(0)
    edit = card.locator('details.needs-wants-edit')
    if edit.get_attribute('open') is None:
        edit.locator('summary').click()
    expect(card.get_by_label('Hiburan', exact=True)).to_be_visible()
    expect(card.get_by_label('Sewa', exact=True)).to_have_count(0)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:pay-period:v1')
    case.assert_unchanged()


def wallet_interest(case):
    """MW-334b (idea 100): interest rates under their own key; the estimates are only read, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-23T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:wallet-interest:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('wallet-interest')
    message = card.get_by_test_id('interest-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah bunga dompet', exact=True).click()
    card.get_by_label('Dompet yang berbunga', exact=True).select_option('savings')
    rate = card.get_by_label('Bunga per tahun (%)', exact=True)
    rate.fill('empat')
    card.get_by_role('button', name='Simpan bunga', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('Bunga per tahun: tulis persennya')
    assert stored() is None
    rate.fill('36,5')
    card.get_by_label('Potongan pajak (%)', exact=True).fill('15')
    form = card.get_by_test_id('interest-form')
    for target_box in [card, form, rate]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.get_by_role('button', name='Simpan bunga', exact=True).click()
    expect(message).to_contain_text('Bunga dompet tersimpan di browser ini.')
    assert json.loads(stored()) == [{'walletId': 'savings', 'rate': 3650, 'tax': 1500}], stored()
    case.assert_unchanged()
    # The balance at the end of 23 December is 10.000 + 10 of interest = 10.010. At 36,5% for the 31 days of
    # December that is 310,31 gross and 263,77 after 15% tax; 10 is recorded, so 253,77 is still to come.
    row = card.get_by_test_id('interest-row')
    expect(row).to_contain_text('36,5% per tahun · pajak 15%')
    expect(card.get_by_test_id('interest-month')).to_have_attribute('data-amount', '26377')
    expect(card.get_by_test_id('interest-received')).to_have_attribute('data-amount', '1000')
    expect(card.get_by_test_id('interest-status')).to_contain_text('masih kurang')
    # A deposit runs from today to its maturity date: 5.000 for the 10 days to 2 January earns 50 with no tax.
    card.get_by_role('button', name='Tambah bunga dompet', exact=True).click()
    card.get_by_label('Dompet yang berbunga', exact=True).select_option('depo')
    rate.fill('36,5')
    card.get_by_label('Tanggal cair deposito', exact=True).fill('2027-01-02')
    card.get_by_role('button', name='Simpan bunga', exact=True).click()
    expect(message).to_contain_text('Bunga dompet tersimpan di browser ini.')
    expect(card.get_by_test_id('interest-deposit')).to_have_attribute('data-amount', '5000')
    expect(card.get_by_test_id('interest-total')).to_have_attribute('data-amount', '505000')
    expect(card.get_by_test_id('interest-row').nth(1)).to_contain_text('cair 2 Jan 2027')
    for target_box in [card, *card.get_by_test_id('interest-row').all()]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('interest-month')).to_have_attribute('data-amount', '26377')
    # Hidden amounts hide the wallet names and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('interest-row').first).to_contain_text('Dompet 1')
    assert 'Synthetic savings' not in card.inner_text()
    expect(card.get_by_test_id('interest-month')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    # Removing both rates removes the key.
    for name in ['Synthetic savings', 'Synthetic deposit']:
        card.get_by_role('button', name=f'Ubah bunga {name}', exact=True).click()
        card.get_by_role('button', name='Hapus bunga', exact=True).click()
        expect(message).to_contain_text('Bunga dompet dihapus.')
    assert stored() is None
    expect(card.get_by_test_id('interest-row')).to_have_count(0)
    case.assert_unchanged()


def income_sources(case):
    """MW-336a (idea 103): income split by category over the last full months; only a reading, nothing stored."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card = page.get_by_test_id('income-sources')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    expect(card).to_contain_text('Dari pemasukan Oktober 2026 sampai November 2026')
    rows = card.get_by_test_id('income-source')
    expect(rows).to_have_count(2)
    expect(rows.nth(0)).to_contain_text('Gaji')
    expect(rows.nth(0)).to_have_attribute('data-share', '8000')
    expect(rows.nth(0)).to_have_attribute('data-steadiness', 'steady')
    expect(rows.nth(1)).to_contain_text('Tip')
    expect(rows.nth(1)).to_have_attribute('data-steadiness', 'varies')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    # Hidden amounts hide the source names and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(rows.nth(0)).to_contain_text('Sumber 1')
    expect(card).not_to_contain_text('Gaji')
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def low_point(case):
    """MW-340a (idea 108): the balance day by day for months ahead, with the thinnest day marked; only read."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', ['uangku:debts:v1', json.dumps([{'id': 'd1',
        'name': 'Cicilan sintetis', 'currency': 'TRY', 'installment': 400_000, 'total': 3, 'paid': 0, 'dueDay': 20, 'firstMonth': '2026-12'}])])
    page.reload(wait_until='networkidle')
    panel = page.locator('.forecast-panel')
    panel.scroll_into_view_if_needed()
    panel.get_by_role('button', name=re.compile('^Perkiraan saldo akhir bulan')).click()
    view = panel.get_by_test_id('low-point')
    lowest = view.get_by_test_id('low-point-lowest')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    view.scroll_into_view_if_needed()
    # 10.000 today, then three installments of 4.000 on the 20th: below zero on 20 February.
    expect(view).to_have_attribute('data-months', '3')
    expect(lowest).to_have_attribute('data-date', '2027-02-20')
    expect(lowest).to_have_attribute('data-amount', '-200000')
    expect(view.get_by_test_id('low-point-negative')).to_have_attribute('data-date', '2027-02-20')
    expect(view.get_by_test_id('low-point-mark')).to_have_count(1)
    expect(view).to_contain_text('1 cicilan sampai 31 Mar 2027')
    for target in [panel, view]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    view.screenshot(path=str(case.args.output / f'{case.name}.png'))
    view.get_by_role('button', name='12 bulan', exact=True).click()
    expect(view).to_have_attribute('data-months', '12')
    expect(view).to_contain_text('sampai 31 Des 2027')
    expect(lowest).to_have_attribute('data-date', '2027-02-20')
    # Hidden amounts keep the date only, without the line.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    panel.get_by_role('button', name=re.compile('^Perkiraan saldo akhir bulan')).click()
    expect(lowest).to_have_attribute('data-date', '2027-02-20')
    expect(lowest).not_to_have_attribute('data-amount', re.compile('.'))
    expect(view.get_by_test_id('low-point-line')).to_have_count(0)
    case.assert_unchanged()


PHOTO_IDB_JS = """async ({ mode, rows }) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('uangku-foto', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('foto');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const tx = db.transaction('foto', mode === 'read' ? 'readonly' : 'readwrite');
  const store = tx.objectStore('foto');
  let result = null;
  if (mode === 'read') { const request = store.getAll(); request.onsuccess = () => { result = request.result; }; }
  else for (const row of rows) store.put(row, `profil-1/${row.id}`);
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  db.close();
  return result;
}"""


def photo_backup(case):
    """MW-345b: receipt photos kept in IndexedDB ride along in "Cadangkan semuanya" and come back with its restore."""
    page = case.page
    # Synthetic pictures only: a JPEG start and filler bytes.
    kept = {'id': 'foto-lama', 'entryId': 'photo-coffee', 'type': 'image/jpeg', 'data': '/9j/AAAAAAAA', 'width': 90, 'height': 120, 'addedOn': '2026-12-20'}
    orphan = dict(kept, id='foto-yatim', entryId='sudah-dihapus')
    page.evaluate(PHOTO_IDB_JS, {'mode': 'write', 'rows': [kept, orphan]})
    with page.expect_download() as pending:
        backup_action(page, 'Cadangkan semuanya').click()
    full = json.loads(Path(pending.value.path()).read_text(encoding='utf-8'))
    # The photo of a deleted transaction is left out; the section comes last.
    assert full['photos'] == [kept], full.get('photos')
    assert list(full)[-1] == 'photos', list(full)
    case.assert_unchanged()
    fresh = dict(kept, id='foto-baru', data='/9j/BBBBBBBB')
    full['photos'] = [fresh]
    restore = backup_action(page, 'Pulihkan cadangan')
    with page.expect_file_chooser() as chooser:
        restore.click()
    chooser.value.set_files({'name': 'synthetic-photos.json', 'mimeType': 'application/json', 'buffer': json.dumps(full).encode()})
    dialog = page.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)
    expect(dialog).to_contain_text('Foto bukti dari file')
    dialog.get_by_role('button', name='Pulihkan semuanya', exact=True).click()
    expect(page.locator('.toast')).to_contain_text('Cadangan lengkap dipulihkan.')
    rows = page.evaluate(PHOTO_IDB_JS, {'mode': 'read', 'rows': []})
    assert rows == [fresh], rows


def synthetic_png(width=480, height=320):
    """A made-up striped picture, built here so no real photo is ever used."""
    import struct
    import zlib
    rows = b''.join(b'\x00' + b''.join(bytes((x * 7 % 256, y * 5 % 256, 120)) for x in range(width)) for y in range(height))
    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xFFFFFFFF)
    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def photo_attach(case):
    """MW-345c: a photo is shrunk, kept at once, shown, enlarged and removed from a saved transaction."""
    page = case.page
    keys = page.evaluate('() => Object.keys(localStorage).sort()')
    nav(page, 'Transaksi')
    # The test clock is fixed at 31 October 2026, so Transaksi opens on October; the photo record is in December.
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    page.get_by_role('button', name='Ubah Kopi foto sintetis', exact=True).click()
    dialog = page.get_by_role('dialog', name='Ubah transaksi', exact=True)
    field = dialog.get_by_test_id('receipt-photos')
    field.scroll_into_view_if_needed()
    expect(field).to_contain_text('Ruang foto terpakai 0,0 dari 24 MiB.')
    with page.expect_file_chooser() as chooser:
        field.get_by_role('button', name='Tambah foto', exact=True).click()
    chooser.value.set_files({'name': 'struk-sintetis.png', 'mimeType': 'image/png', 'buffer': synthetic_png()})
    expect(field.get_by_role('status')).to_have_text('Foto bukti tersimpan di browser ini.')
    rows = page.evaluate(PHOTO_IDB_JS, {'mode': 'read', 'rows': []})
    assert len(rows) == 1 and rows[0]['entryId'] == 'photo-coffee' and rows[0]['type'] == 'image/jpeg', rows
    assert (rows[0]['width'], rows[0]['height']) == (480, 320), rows[0]
    assert len(rows[0]['data']) * 3 / 4 <= 200 * 1024
    thumb = field.get_by_role('button', name='Lihat foto 1', exact=True)
    expect(thumb.locator('img')).to_have_js_property('complete', True)
    assert thumb.locator('img').evaluate('img => img.naturalWidth') == 480
    thumb.click()
    expect(field.get_by_role('img', name='Foto bukti 1', exact=True)).to_be_visible()
    area = field.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'photo-attach'
    case.contrasts.append(result)
    assert not result['failures'], result['failures']
    dialog.screenshot(path=str(case.args.output / f'{case.name}.png'))
    field.get_by_role('button', name='Tutup foto', exact=True).click()
    field.get_by_role('button', name='Hapus foto 1', exact=True).click()
    expect(field.get_by_role('status')).to_have_text('Foto bukti dihapus.')
    assert page.evaluate(PHOTO_IDB_JS, {'mode': 'read', 'rows': []}) == []
    # A file that is not a picture is refused with the reason.
    with page.expect_file_chooser() as chooser:
        field.get_by_role('button', name='Tambah foto', exact=True).click()
    chooser.value.set_files({'name': 'catatan.txt', 'mimeType': 'text/plain', 'buffer': b'bukan gambar'})
    expect(field.get_by_role('alert')).to_have_text('Pilih file gambar, misalnya foto struk.')
    page.keyboard.press('Escape')
    case.assert_unchanged()
    assert page.evaluate('() => Object.keys(localStorage).sort()') == keys, 'Photos went into localStorage'


def entry_places(case):
    """MW-348c (idea 113): a location read on request is kept with the transaction, listed as a place, and suggests its category."""
    page, key = case.page, 'uangku:entry-places:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    # A made-up point; the browser grants it only in this test.
    case.context.grant_permissions(['geolocation'])
    case.context.set_geolocation({'latitude': -7.25, 'longitude': 112.75, 'accuracy': 12})
    assert stored() is None
    card = page.get_by_test_id('frequent-places')
    card.scroll_into_view_if_needed()
    card.locator('.fold-toggle').click()
    expect(card.get_by_test_id('frequent-places-empty')).to_contain_text('tekan “Simpan lokasi sekarang”')
    case.assert_unchanged()
    # Two earlier coffees nearby, then a third recorded with the location button.
    page.evaluate('([key, value]) => localStorage.setItem(key, value)', [key, compact([
        {'entryId': 'place-1', 'lat': -7.2502, 'lon': 112.75}, {'entryId': 'place-2', 'lat': -7.2499, 'lon': 112.7501}])])
    page.reload(wait_until='networkidle')
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Nominal', exact=True).fill('20')
    dialog.get_by_label(re.compile('^Keterangan')).fill('Kopi lokasi sintetis')
    dialog.get_by_label(re.compile('^Kategori')).select_option('Makan & minum')
    field = dialog.get_by_test_id('entry-place')
    field.scroll_into_view_if_needed()
    field.get_by_role('button', name='Simpan lokasi sekarang', exact=True).click()
    expect(field.get_by_role('status')).to_have_text('Lokasi terbaca, akurat sekitar 12 m. Ikut tersimpan saat kamu menekan Simpan transaksi.')
    assert len(json.loads(stored())) == 2, 'The point was kept before Simpan transaksi'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'entry-place'
    case.contrasts.append(result)
    assert not result['failures'], result['failures']
    area = field.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    field.screenshot(path=str(case.args.output / f'{case.name}-form.png'))
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(dialog).to_have_count(0)
    page.wait_for_function('(key) => JSON.parse(localStorage.getItem(key) || "[]").length === 3', arg=key)
    saved = stored_document(page)
    added = next(item for item in saved['state']['entries'] if item['note'] == 'Kopi lokasi sintetis' and item['id'] not in ('place-1', 'place-2'))
    assert json.loads(stored())[-1] == {'entryId': added['id'], 'lat': -7.25, 'lon': 112.75, 'accuracy': 12}, stored()
    # The place is listed once it has three transactions.
    nav(page, 'Ringkasan')
    card.scroll_into_view_if_needed()
    if card.locator('.fold-toggle[aria-expanded="false"]').count():
        card.locator('.fold-toggle').click()
    row = card.get_by_test_id('frequent-place-row')
    expect(row).to_have_count(1)
    expect(row).to_have_attribute('data-visits', '3')
    expect(row).to_contain_text('kopi lokasi sintetis')
    expect(row).to_contain_text('paling sering Makan & minum (3 dari 3)')
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # A fourth record at the same spot is offered that category.
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    field = dialog.get_by_test_id('entry-place')
    field.scroll_into_view_if_needed()
    field.get_by_role('button', name='Simpan lokasi sekarang', exact=True).click()
    hint = field.get_by_role('group', name='Saran kategori dari tempat ini', exact=True)
    expect(hint).to_contain_text('3 dari 3 transaksi di “kopi lokasi sintetis” memakai Makan & minum.')
    hint.get_by_role('button', name='Makan & minum', exact=True).click()
    expect(dialog.get_by_label(re.compile('^Kategori'))).to_have_value('Makan & minum')
    expect(hint).to_have_count(0)
    field.get_by_role('button', name='Hapus lokasi', exact=True).click()
    expect(field.get_by_role('button', name='Simpan lokasi sekarang', exact=True)).to_be_visible()
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Buang isian', exact=True).click()
    expect(dialog).to_have_count(0)
    assert len(json.loads(stored())) == 3
    # A refused permission says so and keeps nothing. WebKit leaves a cleared permission as an unanswered prompt
    # instead of refusing it, so the browser's refusal (code 1) is stood in for the same way in every engine.
    page.evaluate('''() => { navigator.geolocation.getCurrentPosition = (_ok, fail) => setTimeout(() => fail({
      code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 0); }''')
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    field = dialog.get_by_test_id('entry-place')
    field.scroll_into_view_if_needed()
    field.get_by_role('button', name='Simpan lokasi sekarang', exact=True).click()
    expect(field.get_by_role('alert')).to_contain_text('Izin lokasi ditolak browser.')
    page.keyboard.press('Escape')
    discard = page.get_by_role('button', name='Buang isian', exact=True)
    page.wait_for_timeout(300)
    if discard.count():
        discard.click()
    expect(dialog).to_have_count(0)


def monthly_recap(case):
    """MW-349b (idea 119): the last finished month against the one before; reading never changes ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card = page.get_by_test_id('monthly-recap')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    month = card.get_by_role('combobox', name='Bulan rekap', exact=True)
    expect(month).to_have_value('2026-11')
    expect(month.locator('option')).to_have_count(2)
    expect(card.get_by_test_id('monthly-recap-month')).to_have_text('November 2026')
    expect(card.get_by_test_id('monthly-recap-income')).to_have_attribute('data-amount', '550000')
    expect(card.get_by_test_id('monthly-recap-income')).to_contain_text('Naik 10% dari Oktober.')
    expect(card.get_by_test_id('monthly-recap-expense')).to_have_attribute('data-amount', '310000')
    expect(card.get_by_test_id('monthly-recap-net')).to_have_attribute('data-amount', '240000')
    rows = card.get_by_test_id('monthly-recap-category')
    expect(rows).to_have_count(3)
    expect(rows.first).to_contain_text('Makan')
    expect(rows.first).to_contain_text('39% dari pengeluaran')
    expect(rows.nth(2)).to_contain_text('tidak ada di Oktober')
    expect(card.get_by_test_id('monthly-recap-rise')).to_contain_text('Hiburan')
    expect(card.get_by_test_id('monthly-recap-fall')).to_have_attribute('data-amount', '-30000')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'monthly-recap'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # The month before has nothing earlier to compare with.
    month.select_option('2026-10')
    expect(card.get_by_test_id('monthly-recap-income')).to_contain_text('September tidak ada.')
    case.assert_unchanged()
    # Hidden amounts hide the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('monthly-recap-income')).not_to_have_attribute('data-amount', re.compile('.'))
    assert not re.search(r'₺\s?\d', card.inner_text()), card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    case.assert_unchanged()


def month_locks(case):
    """MW-343c (idea 114): lock a month whose closing balance matched the bank; its amounts then refuse to change."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:month-locks:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('month-locks')
    rows = card.get_by_test_id('month-lock-row')
    message = card.get_by_test_id('month-lock-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    month = card.get_by_role('combobox', name='Bulan yang dikunci', exact=True)
    expect(month).to_have_value('2026-11')
    expect(card.get_by_test_id('month-lock-preview')).to_contain_text('Saldo akhir November 2026 di catatan')
    card.get_by_role('button', name='Kunci bulan ini', exact=True).click()
    expect(message).to_contain_text('November 2026 di Synthetic bank alpha dikunci.')
    expect(rows).to_have_count(1)
    expect(rows.nth(0)).to_have_attribute('data-matches', 'true')
    assert json.loads(stored())[0] | {'id': ''} == {'id': '', 'walletId': 'bank', 'month': '2026-11', 'lockedOn': '2026-12-16', 'closing': 935_000}
    expect(month.locator('option[value="2026-11"]')).to_have_count(0)
    case.assert_unchanged()
    for target in [card, card.get_by_test_id('month-lock-rows')]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # A new amount for a November record is refused with the reason; the ledger keeps its bytes.
    nav(page, 'Transaksi')
    # The clock says 16 December, so Transaksi opens on December; the record to change is in November.
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-11')
    page.get_by_role('button', name='Ubah Kopi November sintetis', exact=True).click()
    dialog = page.get_by_role('dialog', name='Ubah transaksi', exact=True)
    dialog.get_by_label('Nominal', exact=True).fill('300')
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(page.locator('.toast')).to_contain_text('November 2026 di Synthetic bank alpha dikunci')
    case.assert_unchanged()
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Buang isian', exact=True).click()
    expect(dialog).to_have_count(0)
    # The note of the same record still changes.
    page.get_by_role('button', name='Ubah Kopi November sintetis', exact=True).click()
    dialog.get_by_label(re.compile('^Keterangan')).fill('Kopi November sintetis revisi')
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(dialog).to_have_count(0)
    saved = stored_document(page)
    row = next(item for item in saved['state']['entries'] if item['id'] == 'lock-nov')
    assert row['amount'] == 25_000 and row['note'] == 'Kopi November sintetis revisi', row
    # Unlocking leaves the ledger as it is and removes the key.
    raw = page.evaluate('(key) => localStorage.getItem(key)', FINANCE)
    nav(page, 'Ringkasan')
    card.scroll_into_view_if_needed()
    expect(rows.nth(0)).to_have_attribute('data-matches', 'true')
    card.get_by_role('button', name='Buka kunci November 2026 di Synthetic bank alpha', exact=True).click()
    expect(message).to_contain_text('Kunci November 2026 di Synthetic bank alpha dibuka. Transaksinya tidak berubah.')
    expect(rows).to_have_count(0)
    assert stored() is None
    assert page.evaluate('(key) => localStorage.getItem(key)', FINANCE) == raw


def scope_budgets(case):
    """MW-341b (idea 109): monthly limits for one tag or one wallet under their own key; the ledger is only read."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:scope-budgets:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('scope-budgets')
    rows = card.get_by_test_id('scope-budget-row')
    message = card.get_by_test_id('scope-budget-message')
    save = lambda: card.get_by_role('button', name='Simpan batas', exact=True).click()
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(card).to_contain_text('Pasang batas belanja per bulan')
    # A tag is needed first; then 500 for #pipit, which has 350 spent in two wallets this month.
    save()
    expect(message).to_contain_text('Isi satu tag')
    assert stored() is None
    # The tag field suggests saved tags through a datalist, which makes it a combobox, not a plain textbox.
    card.get_by_role('combobox', name='Tag', exact=True).fill('#Pipit')
    card.get_by_role('textbox', name='Batas per bulan', exact=True).fill('500')
    save()
    expect(message).to_contain_text('Batas tersimpan')
    expect(rows).to_have_count(1)
    expect(rows.nth(0)).to_have_attribute('data-target', 'pipit')
    expect(rows.nth(0)).to_have_attribute('data-spent', '35000')
    expect(rows.nth(0)).to_have_attribute('data-status', 'safe')
    expect(rows.nth(0)).to_contain_text('lebih cepat dari jalannya bulan')
    assert json.loads(stored())[0] | {'id': ''} == {'id': '', 'kind': 'tag', 'target': 'pipit', 'currency': 'TRY', 'limit': 50_000}
    # 100 for the e-wallet, which already spent 200.
    card.get_by_role('combobox', name='Batas untuk', exact=True).select_option(label='Dompet')
    card.get_by_role('combobox', name='Dompet', exact=True).select_option(label='Synthetic e-wallet')
    card.get_by_role('textbox', name='Batas per bulan', exact=True).fill('100')
    save()
    expect(rows).to_have_count(2)
    expect(rows.nth(1)).to_have_attribute('data-kind', 'wallet')
    expect(rows.nth(1)).to_have_attribute('data-status', 'over')
    expect(rows.nth(1)).to_contain_text('Lewat')
    for target in [card, card.get_by_test_id('scope-budget-rows')]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # The same tag again replaces its limit; the list stays at two after a reload.
    card.get_by_role('combobox', name='Batas untuk', exact=True).select_option(label='Tag')
    card.get_by_role('combobox', name='Tag', exact=True).fill('pipit')
    card.get_by_role('textbox', name='Batas per bulan', exact=True).fill('300')
    save()
    # The row follows what is stored. Without this the reload could come first and drop the save (MW-389).
    expect(rows.nth(0)).to_have_attribute('data-status', 'over')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(rows).to_have_count(2)
    expect(rows.nth(0)).to_have_attribute('data-status', 'over')
    card.get_by_role('button', name='Hapus batas #pipit', exact=True).click()
    expect(message).to_contain_text('Batas #pipit dihapus. Transaksinya tidak berubah.')
    expect(rows).to_have_count(1)
    assert len(json.loads(stored())) == 1
    case.assert_unchanged()


def custom_reports(case):
    """MW-339b (idea 107): reports the owner builds and saves under their own key; the ledger is only read."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:custom-reports:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('custom-reports')
    message = card.get_by_test_id('custom-report-message')
    rows = card.get_by_test_id('custom-report-row')
    pick = lambda name, label: card.get_by_role('combobox', name=name, exact=True).select_option(label=label)
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    # Opens on spending by category over the last 3 months; the income and the September spending stay out.
    expect(card.get_by_test_id('custom-report-total')).to_have_attribute('data-amount', '50000')
    expect(rows).to_have_count(2)
    expect(rows.nth(0)).to_have_attribute('data-key', 'Makan')
    # MW-354b: the bars are drawn, in both themes: the track and its fill have a colour, and the biggest row fills it.
    bar = rows.nth(0).locator('.spending-pattern-bar')
    drawn = bar.evaluate('''(track) => { const fill = track.firstElementChild, box = fill.getBoundingClientRect();
      const paint = (node) => getComputedStyle(node).backgroundColor;
      return { track: paint(track), fill: paint(fill), width: box.width, height: box.height, full: track.getBoundingClientRect().width }; }''')
    assert drawn['track'] not in ('rgba(0, 0, 0, 0)', 'transparent') and drawn['fill'] not in ('rgba(0, 0, 0, 0)', 'transparent'), drawn
    assert drawn['height'] >= 6 and drawn['width'] > 0 and abs(drawn['width'] - drawn['full']) <= 1, drawn
    pick('Dikelompokkan per', 'Tag')
    expect(rows).to_have_count(2)
    expect(rows.nth(0)).to_have_attribute('data-key', 'kampus')
    expect(rows.nth(0)).to_contain_text('#kampus')
    expect(rows.nth(1)).to_contain_text('Tanpa tag')
    pick('Yang dihitung', 'Pemasukan dikurangi pengeluaran')
    pick('Dikelompokkan per', 'Bulan')
    pick('Bentuk laporan', 'Tabel')
    expect(rows).to_have_count(3)
    expect(rows.nth(2)).to_have_attribute('data-key', '2026-12')
    expect(rows.nth(2)).to_have_attribute('data-amount', '70000')
    for target in [card, card.get_by_test_id('custom-report-rows')]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # A name is needed; then only the choices are stored, never the numbers.
    card.get_by_role('button', name='Simpan laporan', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('Isi nama laporan.')
    assert stored() is None
    card.get_by_role('textbox', name='Nama laporan', exact=True).fill('Arus per bulan')
    card.get_by_role('button', name='Simpan laporan', exact=True).click()
    expect(message).to_contain_text('Laporan tersimpan di browser ini')
    saved = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in saved] == [
        {'name': 'Arus per bulan', 'measure': 'net', 'group': 'month', 'currency': 'TRY', 'range': {'last': 3}, 'shape': 'table'}], saved
    # Kept after a reload and opened again from the list; a change of dates is saved over it.
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(rows).to_have_count(2)
    pick('Laporan tersimpan', 'Arus per bulan')
    expect(rows).to_have_count(3)
    expect(card.get_by_role('button', name='Simpan perubahan', exact=True)).to_be_disabled()
    pick('Rentang laporan', 'Pilih tanggal')
    card.get_by_label('Laporan dari tanggal', exact=True).fill('2026-11-01')
    card.get_by_label('Laporan sampai tanggal', exact=True).fill('2026-11-30')
    expect(rows).to_have_count(1)
    expect(rows.nth(0)).to_have_attribute('data-amount', '-30000')
    card.get_by_role('button', name='Simpan perubahan', exact=True).click()
    expect(message).to_contain_text('Perubahan laporan tersimpan.')
    assert json.loads(stored())[0]['range'] == {'from': '2026-11-01', 'to': '2026-11-30'}
    card.get_by_role('button', name='Hapus laporan', exact=True).click()
    expect(message).to_contain_text('Laporan “Arus per bulan” dihapus.')
    assert stored() is None
    case.assert_unchanged()


def semester_costs(case):
    """MW-335b (idea 102): start-of-semester costs under their own key; last semester's figure is only read, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2027-02-01T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:semester-costs:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('semester-costs')
    message = card.get_by_test_id('semester-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah biaya semester', exact=True).click()
    card.get_by_role('button', name='Simpan biaya', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('Isi nama biayanya dulu')
    assert stored() is None
    card.get_by_label('Nama biaya', exact=True).fill('Buku sintetis')
    card.get_by_label('Perkiraan jumlah', exact=True).fill('600')
    card.get_by_label('Jatuh tempo berikutnya', exact=True).fill('2027-02-15')
    card.get_by_label('Tanggal semester lalu', exact=True).fill('2026-09-15')
    card.get_by_label('Kategori pengeluaran', exact=True).select_option('Buku')
    for target_box in [card, card.get_by_test_id('semester-form')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.get_by_role('button', name='Simpan biaya', exact=True).click()
    expect(message).to_contain_text('Biaya semester tersimpan di browser ini.')
    rows = json.loads(stored())
    assert [{k: v for k, v in row.items() if k != 'id'} for row in rows] == [
        {'name': 'Buku sintetis', 'currency': 'TRY', 'amount': 60000, 'dueOn': '2027-02-15', 'lastDueOn': '2026-09-15', 'category': 'Buku'}], rows
    case.assert_unchanged()
    # Only the Buku expense from 10 September is within 30 days of 15 September; the August one and the food are not.
    expect(card.get_by_test_id('semester-total')).to_have_attribute('data-amount', '60000')
    expect(card.get_by_test_id('semester-total-last')).to_have_attribute('data-amount', '50000')
    expect(card.get_by_test_id('semester-row')).to_contain_text('14 hari lagi · Buku')
    expect(card.get_by_test_id('semester-status')).to_contain_text('lebih tinggi')
    # MW-335c: the total becomes a savings goal due on the earliest cost, planned from this month.
    goals = lambda: json.loads(page.evaluate('(key) => localStorage.getItem(key)', 'uangku:savings-goals:v1') or '[]')
    assert goals() == []
    card.get_by_role('button', name='Jadikan target tabungan TRY', exact=True).click()
    expect(message).to_contain_text('Target tabungan biaya awal semester dibuat.')
    assert [{k: v for k, v in goal.items() if k != 'id'} for goal in goals()] == [
        {'name': 'Biaya awal semester', 'currency': 'TRY', 'target': 60000, 'saved': 0, 'startMonth': '2027-02', 'dueOn': '2027-02-15'}], goals()
    expect(card.get_by_test_id('semester-goal')).to_have_text('Sudah jadi target tabungan.')
    for target_box in [card, card.get_by_test_id('semester-row')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('semester-total')).to_have_attribute('data-amount', '60000')
    card.get_by_role('button', name='Ubah biaya Buku sintetis', exact=True).click()
    card.get_by_label('Tanggal semester lalu', exact=True).fill('2027-03-01')
    card.get_by_role('button', name='Simpan biaya', exact=True).click()
    expect(message).to_contain_text('Tanggal semester lalu harus sebelum tanggal jatuh tempo.')
    card.get_by_label('Tanggal semester lalu', exact=True).fill('2026-09-15')
    card.get_by_label('Perkiraan jumlah', exact=True).fill('450')
    card.get_by_role('button', name='Simpan biaya', exact=True).click()
    expect(message).to_contain_text('Perubahan biaya semester tersimpan.')
    expect(card.get_by_test_id('semester-status')).to_contain_text('lebih rendah')
    card.get_by_role('button', name='Samakan target tabungan TRY', exact=True).click()
    expect(message).to_contain_text('Target tabungan biaya awal semester disamakan dengan total biayanya.')
    assert [goal['target'] for goal in goals()] == [45000], goals()
    case.assert_unchanged()
    card.get_by_role('button', name='Ubah biaya Buku sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus biaya', exact=True).click()
    expect(message).to_contain_text('Biaya semester dihapus.')
    assert stored() is None
    expect(card.get_by_test_id('semester-row')).to_have_count(0)
    # Removing the cost leaves the savings goal as it is.
    assert [goal['target'] for goal in goals()] == [45000], goals()
    case.assert_unchanged()


def credit_cards(case):
    """MW-183a: credit card settings under their own key; the bill and the running spending never change ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-20T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:credit-cards:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('credit-cards')
    message = card.get_by_test_id('cards-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah kartu kredit', exact=True).click()
    card.get_by_label('Dompet kartu', exact=True).select_option(label='Synthetic card · TRY')
    statement = card.get_by_label('Tanggal cetak tagihan', exact=True)
    statement.fill('15')
    card.get_by_label('Tanggal jatuh tempo kartu', exact=True).fill('15')
    card.get_by_role('button', name='Simpan kartu', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('harus berbeda')
    assert stored() is None
    card.get_by_label('Tanggal jatuh tempo kartu', exact=True).fill('5')
    statement.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'card-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan kartu', exact=True).click()
    expect(message).to_contain_text('Kartu kredit tersimpan di browser ini.')
    assert json.loads(stored()) == [{'walletId': 'card', 'statementDay': 15, 'dueDay': 5}], stored()
    case.assert_unchanged()
    # Printed on 15 December: 500 spent before it is the bill, 200 paid since leaves 300 due on 5 January,
    # and the 150 spent after it waits for the statement of 15 January.
    row = card.get_by_test_id('card-row')
    expect(row).to_have_attribute('data-state', 'open')
    expect(card.get_by_test_id('card-state')).to_have_text('Belum dibayar')
    expect(card.get_by_test_id('card-billed')).to_have_attribute('data-amount', '50000')
    expect(card.get_by_test_id('card-paid')).to_have_attribute('data-amount', '20000')
    expect(card.get_by_test_id('card-due')).to_have_attribute('data-amount', '30000')
    expect(card.get_by_test_id('card-current')).to_have_attribute('data-amount', '15000')
    expect(row).to_contain_text('jatuh tempo 5 Jan 2027')
    for target_box in [card, row]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # MW-183b: the card's debt is already below zero in today's balance, so "Aman dibelanjakan" says so instead of
    # setting the bill aside a second time.
    safe = page.get_by_test_id('safe-to-spend')
    expect(safe.get_by_test_id('safe-credit-cards')).to_contain_text('Utang kartu kredit TRY sudah mengurangi saldo di atas')
    # MW-332b (idea 98): the 500 bought on 10 December is split over 5 bills. Only 100 of it is on the December
    # statement, so the 200 paid since covers it; the plans have their own key and the ledger bytes never change.
    plans_key = 'uangku:card-installments:v1'
    plans = lambda: page.evaluate('(key) => localStorage.getItem(key)', plans_key)
    installments = card.get_by_test_id('card-installments')
    note = installments.get_by_test_id('installments-message')
    assert plans() is None
    installments.get_by_role('button', name='Jadikan cicilan', exact=True).click()
    installments.get_by_label('Belanja yang dicicil di Synthetic card', exact=True).select_option('card-buy-1')
    months = installments.get_by_label('Lama cicilan (bulan)', exact=True)
    months.fill('1')
    installments.get_by_role('button', name='Simpan cicilan', exact=True).click()
    expect(note).to_have_attribute('role', 'alert')
    expect(note).to_have_text('Isi lama cicilan dengan angka 2 sampai 36 bulan.')
    assert plans() is None
    months.fill('5')
    installments.get_by_role('button', name='Simpan cicilan', exact=True).click()
    expect(note).to_contain_text('Cicilan tersimpan.')
    assert json.loads(plans()) == [{'entryId': 'card-buy-1', 'months': 5}], plans()
    expect(card.get_by_test_id('card-billed')).to_have_attribute('data-amount', '10000')
    expect(card.get_by_test_id('card-due')).to_have_attribute('data-amount', '0')
    expect(row).to_have_attribute('data-state', 'paid')
    expect(card.get_by_test_id('card-later')).to_have_attribute('data-amount', '30000')
    expect(installments.get_by_test_id('installment-row')).to_have_count(1)
    expect(installments.get_by_test_id('installment-progress')).to_contain_text('1 dari 5 sudah ditagih.')
    expect(installments.get_by_test_id('installment-progress')).to_contain_text('di tagihan 15 Jan 2027')
    for target_box in [installments, installments.get_by_test_id('installment-row')]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('card-billed')).to_have_attribute('data-amount', '10000')
    installments.get_by_role('button', name='Batalkan cicilan Synthetic flow card-buy-1', exact=True).click()
    expect(note).to_contain_text('Cicilan dibatalkan.')
    assert plans() is None
    expect(card.get_by_test_id('card-billed')).to_have_attribute('data-amount', '50000')
    expect(installments.get_by_test_id('installment-row')).to_have_count(0)
    case.assert_unchanged()
    # MW-333b (idea 99): the card owes 500 + 150 - 200 = 450 today. A limit of 1.000 leaves 550 (45% used); 200
    # points worth 0,50 each and 25 of cashback are worth 125. Kept under their own key; the ledger never changes.
    extras_key = 'uangku:card-extras:v1'
    extras = lambda: page.evaluate('(key) => localStorage.getItem(key)', extras_key)
    extra_box = card.get_by_test_id('card-extras')
    extra_note = extra_box.get_by_test_id('card-extras-message')
    assert extras() is None
    expect(card.get_by_test_id('card-limit-left')).to_have_count(0)
    extra_box.get_by_role('button', name='Atur limit dan poin Synthetic card', exact=True).click()
    limit_input = extra_box.get_by_label('Limit kartu Synthetic card', exact=True)
    limit_input.fill('seribu')
    extra_box.get_by_role('button', name='Simpan limit dan poin', exact=True).click()
    expect(extra_note).to_have_attribute('role', 'alert')
    expect(extra_note).to_contain_text('Limit kartu: Nominal belum terbaca.')
    assert extras() is None
    limit_input.fill('1.000')
    extra_box.get_by_label('Jumlah poin Synthetic card', exact=True).fill('200')
    extra_box.get_by_label('Nilai satu poin Synthetic card', exact=True).fill('0,5')
    extra_box.get_by_label('Cashback terkumpul Synthetic card', exact=True).fill('25')
    for target_box in [extra_box, limit_input]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    extra_box.get_by_role('button', name='Simpan limit dan poin', exact=True).click()
    expect(extra_note).to_contain_text('Limit dan poin kartu tersimpan.')
    assert json.loads(extras()) == [{'walletId': 'card', 'limit': 100_000, 'points': 200, 'pointValue': 50, 'cashback': 2_500}], extras()
    expect(card.get_by_test_id('card-limit-left')).to_have_attribute('data-amount', '55000')
    expect(row).to_contain_text('Sisa limit · 45% terpakai')
    expect(card.get_by_test_id('card-rewards')).to_have_attribute('data-amount', '12500')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('card-limit-left')).to_have_attribute('data-amount', '55000')
    # A limit below what the card owes shows how far over it is; clearing every field removes the key.
    extra_box.get_by_role('button', name='Atur limit dan poin Synthetic card', exact=True).click()
    expect(limit_input).to_have_value('1000')
    limit_input.fill('300')
    extra_box.get_by_role('button', name='Simpan limit dan poin', exact=True).click()
    expect(extra_note).to_contain_text('Limit dan poin kartu tersimpan.')
    expect(row).to_contain_text('Lewat dari limit · 150% terpakai')
    expect(card.get_by_test_id('card-limit-left')).to_have_attribute('data-amount', '-15000')
    extra_box.get_by_role('button', name='Atur limit dan poin Synthetic card', exact=True).click()
    for label in ['Limit kartu', 'Jumlah poin', 'Nilai satu poin', 'Cashback terkumpul']:
        extra_box.get_by_label(f'{label} Synthetic card', exact=True).fill('')
    extra_box.get_by_role('button', name='Simpan limit dan poin', exact=True).click()
    expect(extra_note).to_contain_text('Limit dan poin kartu ini dikosongkan.')
    assert extras() is None
    expect(card.get_by_test_id('card-limit-left')).to_have_count(0)
    expect(card.get_by_test_id('card-rewards')).to_have_count(0)
    extra_box.get_by_role('button', name='Atur limit dan poin Synthetic card', exact=True).click()
    limit_input.fill('1.000')
    extra_box.get_by_role('button', name='Simpan limit dan poin', exact=True).click()
    expect(extra_note).to_contain_text('Limit dan poin kartu tersimpan.')
    case.assert_unchanged()
    # Kept after a reload; hidden amounts hide the wallet name and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(row).to_contain_text('Kartu 1')
    assert 'Synthetic card' not in card.inner_text()
    expect(card.get_by_test_id('card-due')).not_to_have_attribute('data-amount', re.compile('.'))
    expect(card.get_by_test_id('card-limit-left')).not_to_have_attribute('data-amount', re.compile('.'))
    expect(card.get_by_role('button', name=re.compile('^Atur limit dan poin'))).to_have_count(0)
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah kartu Synthetic card', exact=True).click()
    card.get_by_role('button', name='Hapus kartu', exact=True).click()
    expect(message).to_contain_text('Kartu dihapus dari daftar.')
    expect(page.get_by_test_id('safe-to-spend').get_by_test_id('safe-credit-cards')).to_have_count(0)
    assert stored() is None
    expect(card.get_by_test_id('card-row')).to_have_count(0)
    case.assert_unchanged()


def category_icons(case):
    """MW-198a: an emoji per category under its own key, shown in the category report; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    case.month('2026-12')
    key = 'uangku:category-icons:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('category-icons')
    message = card.get_by_test_id('category-icon-message')
    report = page.locator('.category-row').filter(has_text='Belanja').locator('.category-emoji')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(report).to_have_count(0)
    card.scroll_into_view_if_needed()
    card.get_by_text('Ikon kategori', exact=True).click()
    card.get_by_label('Kategori', exact=True).select_option(label='Belanja')
    icon = card.get_by_label('Ikon (satu emoji)', exact=True)
    icon.fill('abc')
    card.get_by_role('button', name='Simpan ikon', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    card.get_by_role('button', name='Pakai 🛒', exact=True).click()
    expect(icon).to_have_value('🛒')
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'category-icon-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan ikon', exact=True).click()
    expect(message).to_contain_text('Ikon Belanja tersimpan.')
    assert json.loads(stored()) == [{'name': 'Belanja', 'icon': '🛒'}], stored()
    case.assert_unchanged()
    expect(card.get_by_test_id('category-icon-list')).to_contain_text('Belanja')
    expect(report).to_have_text('🛒')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Kept after a reload, and cleared back to the built-in look.
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    case.month('2026-12')
    expect(report).to_have_text('🛒')
    card.scroll_into_view_if_needed()
    card.get_by_text('Ikon kategori', exact=True).click()
    card.get_by_label('Kategori', exact=True).select_option(label='🛒 Belanja')
    expect(icon).to_have_value('🛒')
    icon.fill('')
    card.get_by_role('button', name='Simpan ikon', exact=True).click()
    expect(message).to_contain_text('Ikon Belanja dihapus.')
    assert stored() is None
    expect(report).to_have_count(0)
    case.assert_unchanged()


def events_trip(case):
    """MW-188a: events under their own key; totals per currency and category never change ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-20T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:events:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('events')
    message = card.get_by_test_id('events-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Tambah acara', exact=True).click()
    name = card.get_by_label('Nama acara', exact=True)
    name.fill('Trip sintetis')
    card.get_by_label('Tanggal mulai acara', exact=True).fill('2026-10-14')
    card.get_by_label('Tanggal selesai acara', exact=True).fill('2026-10-10')
    card.get_by_role('button', name='Simpan acara', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('Tanggal selesai tidak boleh sebelum tanggal mulai.')
    assert stored() is None
    card.get_by_label('Tanggal mulai acara', exact=True).fill('2026-10-10')
    card.get_by_label('Tanggal selesai acara', exact=True).fill('2026-10-14')
    name.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'event-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan acara', exact=True).click()
    expect(message).to_contain_text('Acara tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [(item['name'], item['from'], item['to'], item['excluded']) for item in saved] == [('Trip sintetis', '2026-10-10', '2026-10-14', [])], saved
    case.assert_unchanged()
    # The hotel from the bank and the meal in cash both count; the dollar souvenir has its own total.
    row = card.get_by_test_id('event-row')
    expect(row).to_contain_text('10 Okt 2026 sampai 14 Okt 2026 · 5 hari')
    lira = card.locator('[data-testid="event-currency"][data-currency="TRY"]')
    # MW-188b: the refund in the dates comes off the total as its own line.
    expect(lira.get_by_test_id('event-total')).to_have_attribute('data-amount', '19500')
    expect(card.locator('[data-testid="event-currency"][data-currency="USD"]').get_by_test_id('event-total')).to_have_attribute('data-amount', '2500')
    expect(lira.get_by_test_id('event-category')).to_have_count(4)
    # Taking the groceries out of the trip changes only the event.
    card.get_by_test_id('event-entries-toggle').click()
    groceries = card.get_by_test_id('event-entry').filter(has_text='trip-groceries')
    groceries.get_by_role('checkbox').uncheck()
    expect(message).to_contain_text('Transaksi dikeluarkan dari acara.')
    expect(groceries).to_have_attribute('data-included', 'false')
    assert json.loads(stored())[0]['excluded'] == ['trip-groceries'], stored()
    expect(lira.get_by_test_id('event-total')).to_have_attribute('data-amount', '16500')
    expect(lira.get_by_test_id('event-category')).to_have_count(3)
    expect(card.get_by_test_id('event-entry').filter(has_text='Pengembalian dana')).to_have_attribute('data-refund', 'true')
    # MW-188b: the ticket bought before the trip is offered and counts once added.
    nearby = card.get_by_test_id('event-nearby')
    ticket = nearby.get_by_test_id('event-entry').filter(has_text='Transportasi')
    expect(nearby.get_by_test_id('event-entry')).to_have_count(2)
    # Click, not check: once added the row leaves this list, so there is no box left to read back.
    ticket.get_by_role('checkbox').click()
    expect(message).to_contain_text('Transaksi dari luar tanggal masuk ke acara.')
    assert json.loads(stored())[0]['added'] == ['trip-ticket'], stored()
    expect(lira.get_by_test_id('event-total')).to_have_attribute('data-amount', '20500')
    expect(card.get_by_test_id('event-entries').get_by_test_id('event-entry').filter(has_text='Transportasi')).to_have_attribute('data-outside', 'true')
    expect(nearby.get_by_test_id('event-entry')).to_have_count(1)
    case.assert_unchanged()
    for target_box in [card, row]:
        area = target_box.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Kept after a reload; hidden amounts hide the event name, the notes and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(row).to_contain_text('Acara 1')
    assert 'Trip sintetis' not in card.inner_text()
    expect(lira.get_by_test_id('event-total')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah acara Trip sintetis', exact=True).click()
    card.get_by_role('button', name='Hapus acara', exact=True).click()
    expect(message).to_contain_text('Acara dihapus.')
    assert stored() is None
    expect(card.get_by_test_id('event-row')).to_have_count(0)
    case.assert_unchanged()


def round_up(case):
    """MW-197a: the month's purchases rounded up to a chosen step; nothing is stored and ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    before = page.evaluate('Object.keys(localStorage).sort()')
    card = page.get_by_test_id('round-up')
    result = card.get_by_test_id('round-up-result')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    # 23.50 and 12.10 round up to 25 and 15; November and the income are left out.
    expect(result).to_have_attribute('data-amount', '440')
    expect(result).to_have_attribute('data-count', '2')
    step = card.get_by_label('Bulatkan tiap belanja ke', exact=True)
    step.select_option(index=0)
    expect(result).to_have_attribute('data-amount', '140')
    step.select_option(index=2)
    expect(result).to_have_attribute('data-amount', '1440')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'round-up'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # MW-197b: "Catat ke tabungan" opens a filled transfer form; nothing is recorded until it is saved.
    card.get_by_test_id('round-up-record').click()
    dialog = page.get_by_role('dialog')
    expect(dialog.get_by_test_id('quick-entry-notice')).to_contain_text('Formulir transfer diisi dari Hitungan pembulatan')
    expect(dialog.get_by_label(re.compile('^Keterangan'))).to_have_value(re.compile('^Sisihkan hasil pembulatan ke '))
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    discard = page.get_by_role('button', name='Buang isian', exact=True)
    expect(discard.or_(page.locator('body:not(:has([role="dialog"]))'))).to_be_visible()
    if discard.is_visible():
        discard.click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'Round-up stored something'
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(result).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')


def kakeibo(case):
    """MW-205a: four monthly questions; answers and groups under their own key; reading and saving never change ledger bytes."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.reload(wait_until='networkidle')
    key = 'uangku:kakeibo:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('kakeibo')
    message = card.get_by_test_id('kakeibo-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(card.get_by_test_id('kakeibo-income')).to_have_attribute('data-amount', '200000')
    expect(card.get_by_test_id('kakeibo-expense')).to_have_attribute('data-amount', '42000')
    expect(card.locator('[data-group="none"]')).to_have_attribute('data-amount', '42000')
    expect(card.get_by_test_id('kakeibo-last')).to_have_count(0)

    # A bad target is refused in words and nothing is stored.
    card.get_by_role('button', name='Isi refleksi Desember 2026', exact=True).click()
    goal = card.get_by_label('Target menabung Desember 2026 (TRY)', exact=True)
    goal.fill('abc')
    card.get_by_role('button', name='Simpan refleksi', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('Target menabung harus angka lebih dari nol.')
    assert stored() is None
    goal.fill('1.800')
    card.get_by_label('Kelompok Makan', exact=True).select_option('kebutuhan')
    card.get_by_label('Kelompok Kopi', exact=True).select_option('keinginan')
    card.get_by_label('Apa yang mau kamu perbaiki bulan depan?', exact=True).fill('Bawa bekal sintetis')
    for target in [card, goal]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    card.get_by_role('button', name='Simpan refleksi', exact=True).click()
    expect(message).to_have_text('Refleksi Desember 2026 disimpan.')
    assert json.loads(stored()) == {
        'months': [{'month': '2026-12', 'currency': 'TRY', 'saveGoal': 180_000, 'improve': 'Bawa bekal sintetis'}],
        'groups': [{'category': 'Kopi', 'group': 'keinginan'}, {'category': 'Makan', 'group': 'kebutuhan'}],
    }
    save = card.get_by_test_id('kakeibo-save')
    expect(save).to_have_attribute('data-goal', '180000')
    expect(save).to_have_attribute('data-left', '158000')
    expect(card.locator('[data-group="kebutuhan"]')).to_have_attribute('data-amount', '30000')
    expect(card.locator('[data-group="keinginan"]')).to_have_attribute('data-amount', '12000')
    expect(card.locator('[data-group="none"]')).to_have_count(0)
    case.assert_unchanged()

    # Last month's answer shows at the top of the next month.
    case.month('2026-11')
    card.get_by_role('button', name='Isi refleksi November 2026', exact=True).click()
    card.get_by_label('Apa yang mau kamu perbaiki bulan depan?', exact=True).fill('Kurangi kopi sintetis')
    card.get_by_role('button', name='Simpan refleksi', exact=True).click()
    expect(message).to_have_text('Refleksi November 2026 disimpan.')
    case.month('2026-12')
    last = card.get_by_test_id('kakeibo-last')
    expect(last).to_have_text('Bulan lalu kamu menulis: “Kurangi kopi sintetis”')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    for kind, target in [('kakeibo-income', card.get_by_test_id('kakeibo-income')), ('kakeibo-last', last)]:
        target.scroll_into_view_if_needed()
        result = page.evaluate(TEXT_CONTRAST_JS)
        result['kind'] = kind
        case.contrasts.append(result)
        assert result['samples'] > 0, 'No visible contrast samples'
        assert not result['failures'], result['failures']

    # Hidden amounts hide the numbers and the written answers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('kakeibo-income')).not_to_have_attribute('data-amount', re.compile('.'))
    expect(card.get_by_test_id('kakeibo-last')).to_have_text('Jawabanmu bulan lalu disembunyikan.')
    assert 'Bawa bekal sintetis' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()

    # Removing this month's answers keeps last month and the groups.
    card.get_by_role('button', name='Ubah refleksi Desember 2026', exact=True).click()
    expect(card.get_by_label('Target menabung Desember 2026 (TRY)', exact=True)).to_have_value('1800')
    card.get_by_role('button', name='Hapus refleksi Desember 2026', exact=True).click()
    expect(message).to_have_text('Refleksi Desember 2026 dihapus.')
    assert json.loads(stored())['months'] == [{'month': '2026-11', 'currency': 'TRY', 'saveGoal': None, 'improve': 'Kurangi kopi sintetis'}]
    expect(card.get_by_test_id('kakeibo-improve')).to_contain_text('Belum dijawab.')
    case.assert_unchanged()


def pay_period(case):
    """MW-189a-c: the payday under its own key; the pay period's spending and limits, on its card, in the
    category list and in the expense form, never change ledger bytes."""
    page = case.page
    page.evaluate('(value) => localStorage.setItem("uangku:budgets:v1", value)', compact({'TRY': {'Makan': 5_000}}))
    page.evaluate('(value) => localStorage.setItem("uangku:budget-total:v1", value)', compact({'TRY': 10_000}))
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.reload(wait_until='networkidle')
    key = 'uangku:pay-period:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('pay-period')
    message = card.get_by_test_id('pay-period-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Atur tanggal gajian', exact=True).click()
    day = card.get_by_label('Tanggal gajian', exact=True)
    day.fill('32')
    card.get_by_role('button', name='Simpan tanggal gajian', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    expect(message).to_contain_text('Isi tanggal gajian dengan angka 1 sampai 31.')
    assert stored() is None
    day.fill('25')
    day.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'pay-period-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan tanggal gajian', exact=True).click()
    expect(message).to_contain_text('Periode gajian mulai tiap tanggal 25.')
    assert json.loads(stored()) == {'startDay': 25}, stored()
    case.assert_unchanged()
    # 25 November to 24 December: the meal of the 24th is in the period before, the two after payday are in this one.
    expect(card.get_by_test_id('pay-period-range')).to_have_text('25 Nov 2026 sampai 24 Des 2026')
    expect(card.get_by_test_id('pay-period-next')).to_contain_text('10 hari lagi')
    expect(card.get_by_test_id('pay-period-spent')).to_have_attribute('data-amount', '7000')
    expect(card.get_by_test_id('pay-period-total-left')).to_have_attribute('data-amount', '3000')
    budget = card.get_by_test_id('pay-period-budget')
    expect(budget).to_have_attribute('data-over', 'true')
    expect(budget).to_contain_text('Makan: lewat')
    # MW-189b: the category list and its limits on Ringkasan count the same pay period, and say so.
    panel = page.locator('.category-panel')
    expect(panel).to_contain_text('Periode gajian 25 Nov 2026–24 Des 2026')
    expect(panel.get_by_test_id('category-total')).to_have_attribute('data-amount', '7000')
    expect(panel.get_by_test_id('total-budget')).to_contain_text('Sisa')
    expect(panel.get_by_test_id('spending-pace-text')).to_contain_text('sampai 15 Des 2026')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # MW-189c: the expense form counts the same pay period: 6.000 for food against 5.000.
    page.evaluate('(value) => localStorage.setItem("uangku:categories:v1", value)',
                  compact({'version': 1, 'names': ['Belum dikategorikan', 'Makan', 'Hiburan'], 'rules': [], 'keywordPackVersion': 7}))
    page.reload(wait_until='networkidle')
    page.get_by_role('button', name='Catat transaksi', exact=True).first.click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label(re.compile('^Kategori')).select_option('Makan')
    expect(dialog.get_by_test_id('budget-remaining')).to_contain_text('Anggaran Makan periode gajian ini sudah lewat ₺10.')
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    discard = page.get_by_role('button', name='Buang isian', exact=True)
    page.wait_for_timeout(300)
    if discard.count():
        discard.click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    case.assert_unchanged()
    # Kept after a reload; hidden amounts hide the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('pay-period-spent')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah tanggal gajian', exact=True).click()
    card.get_by_label('Tanggal gajian', exact=True).fill('1')
    card.get_by_role('button', name='Simpan tanggal gajian', exact=True).click()
    expect(message).to_contain_text('Periode gajian kembali ke tanggal 1.')
    assert stored() is None
    expect(card.get_by_test_id('pay-period-range')).to_have_count(0)
    case.assert_unchanged()


def friend_splits(case):
    """MW-196a: bills shared with friends under their own key; who owes whom is netted, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:friend-splits:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('friend-splits')
    message = card.get_by_test_id('split-message')
    balances = card.get_by_test_id('split-balance')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    expect(card.get_by_test_id('split-row')).to_have_count(0)
    card.get_by_role('button', name='Tambah patungan', exact=True).click()
    card.get_by_label('Untuk apa', exact=True).fill('Makan malam')
    total = card.get_by_label('Total (TRY)', exact=True)
    total.fill('0')
    card.get_by_label('Teman yang ikut', exact=True).fill('Rina, Dodi')
    card.get_by_role('button', name='Simpan patungan', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    total.fill('300')
    total.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'split-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan patungan', exact=True).click()
    expect(message).to_contain_text('Patungan tersimpan di browser ini.')
    saved = json.loads(stored())
    assert [{k: v for k, v in item.items() if k != 'id'} for item in saved] == [{
        'title': 'Makan malam', 'date': '2026-12-15', 'currency': 'TRY', 'total': 30_000, 'payer': '',
        'shares': [{'name': '', 'amount': 10_000, 'settled': False}, {'name': 'Rina', 'amount': 10_000, 'settled': False},
                   {'name': 'Dodi', 'amount': 10_000, 'settled': False}]}], saved
    case.assert_unchanged()
    expect(balances).to_have_count(2)
    # Rina paid the tickets; the owner's own share of 50 is set by hand, and a total that does not add up is refused.
    card.get_by_role('button', name='Tambah patungan', exact=True).click()
    card.get_by_label('Untuk apa', exact=True).fill('Tiket')
    total.fill('80')
    card.get_by_label('Teman yang ikut', exact=True).fill('Rina')
    card.get_by_label('Yang bayar duluan', exact=True).select_option(label='Rina')
    card.get_by_label('Bagi rata', exact=True).uncheck()
    card.get_by_label('Bagian kamu', exact=True).fill('50')
    card.get_by_label('Bagian Rina', exact=True).fill('20')
    card.get_by_role('button', name='Simpan patungan', exact=True).click()
    expect(message).to_contain_text('belum sama dengan total')
    assert len(json.loads(stored())) == 1
    card.get_by_label('Bagian Rina', exact=True).fill('30')
    card.get_by_role('button', name='Simpan patungan', exact=True).click()
    expect(message).to_contain_text('Patungan tersimpan di browser ini.')
    # Dodi owes 100; Rina owes 100 less the 50 the owner owes her.
    expect(balances).to_have_count(2)
    expect(balances.nth(0)).to_contain_text('Dodi utang ke kamu')
    expect(balances.nth(0)).to_have_attribute('data-net', '10000')
    expect(balances.nth(1)).to_contain_text('Rina utang ke kamu')
    expect(balances.nth(1)).to_have_attribute('data-net', '5000')
    for target in [card, balances.nth(0)]:
        area = target.bounding_box()
        assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    card.get_by_test_id('split-list').scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'split-row'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    card.get_by_role('button', name='Tandai lunas Dodi ke kamu untuk Makan malam', exact=True).click()
    expect(message).to_contain_text('Ditandai lunas.')
    expect(balances).to_have_count(1)
    case.assert_unchanged()
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(balances).to_have_count(1)
    expect(balances.nth(0)).to_have_attribute('data-net', '5000')
    expect(card.get_by_role('button', name='Batal lunas Dodi ke kamu untuk Makan malam', exact=True)).to_be_visible()
    # MW-196b: a settled share opens a filled income form; nothing is recorded until it is saved.
    expect(card.get_by_role('button', name=re.compile('^Catat pelunasan'))).to_have_count(1)
    card.get_by_role('button', name='Catat pelunasan Dodi ke kamu untuk Makan malam', exact=True).click()
    dialog = page.get_by_role('dialog')
    expect(dialog.get_by_test_id('quick-entry-notice')).to_have_text(
        'Formulir diisi dari pelunasan patungan dengan tanggal hari ini. Pilih dompet dan kategori yang sesuai. Belum ada yang dicatat; periksa lalu simpan.')
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('100')
    expect(dialog.get_by_label(re.compile('^Keterangan'))).to_have_value('Pelunasan patungan Makan malam dari Dodi')
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    # A filled form may ask before it throws the filling away.
    discard = page.get_by_role('button', name='Buang isian', exact=True)
    expect(discard.or_(page.locator('body:not(:has([role="dialog"]))'))).to_be_visible()
    if discard.is_visible():
        discard.click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    case.assert_unchanged()
    # Hidden amounts hide the names, the titles and the numbers.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(balances.nth(0)).to_contain_text('Teman 1 utang ke kamu')
    text = card.inner_text()
    assert 'Rina' not in text and 'Dodi' not in text and 'Makan malam' not in text, text
    expect(balances.nth(0)).not_to_have_attribute('data-net', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    for title in ['Makan malam', 'Tiket']:
        card.get_by_role('button', name=f'Ubah patungan {title}', exact=True).click()
        card.get_by_role('button', name='Hapus patungan', exact=True).click()
        expect(message).to_contain_text('Patungan dihapus. Transaksinya tidak berubah.')
    assert stored() is None
    case.assert_unchanged()


def work_hours(case):
    """MW-199a/b: an hourly wage and this month's hours under their own key; spending shown as hours of work, the pay offered to the month-end estimate, ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:work-hours:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('work-hours')
    message = card.get_by_test_id('work-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Isi upah per jam', exact=True).click()
    wage = card.get_by_label('Upah per jam', exact=True)
    wage.fill('0')
    card.get_by_role('button', name='Simpan upah', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    wage.fill('50')
    wage.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'work-hours-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan upah', exact=True).click()
    expect(message).to_contain_text('Upah per jam tersimpan di browser ini.')
    assert json.loads(stored()) == {'currency': 'TRY', 'wage': 5000, 'months': []}, stored()
    card.get_by_role('button', name='Isi jam bulan ini', exact=True).click()
    hours = card.get_by_label('Jam kerja Desember 2026', exact=True)
    hours.fill('abc')
    card.get_by_role('button', name='Simpan jam', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    hours.fill('86,5')
    card.get_by_role('button', name='Simpan jam', exact=True).click()
    expect(message).to_contain_text('Jam kerja Desember 2026 tersimpan.')
    assert json.loads(stored()) == {'currency': 'TRY', 'wage': 5000, 'months': [{'month': '2026-12', 'minutes': 5190}]}, stored()
    # 86.5 hours at 50 an hour; 23.50 + 12.10 of December purchases is about 43 minutes of work.
    expect(card.get_by_test_id('work-pay')).to_have_attribute('data-amount', '432500')
    expect(card.get_by_test_id('work-spending')).to_contain_text('43 menit')
    expect(card.get_by_test_id('work-spending')).to_contain_text('dari 2 transaksi')
    # MW-199b: the month-end estimate offers this pay as planned income, unticked, and nothing is stored for it.
    panel = page.locator('.forecast-panel')
    panel.get_by_role('button', name=re.compile('^Perkiraan saldo akhir bulan')).click()
    total = panel.get_by_test_id('forecast-total')
    before = int(total.get_attribute('data-amount'))
    toggle = panel.get_by_test_id('forecast-pay-toggle')
    expect(toggle).not_to_be_checked()
    expect(panel.get_by_test_id('forecast-pay')).to_have_count(0)
    toggle.check()
    expect(panel.get_by_test_id('forecast-pay')).to_have_attribute('data-amount', '432500')
    expect(total).to_have_attribute('data-amount', str(before + 432500))
    toggle.uncheck()
    expect(total).to_have_attribute('data-amount', str(before))
    assert json.loads(stored()) == {'currency': 'TRY', 'wage': 5000, 'months': [{'month': '2026-12', 'minutes': 5190}]}, stored()
    card.scroll_into_view_if_needed()
    card.get_by_label('Harga barang (TRY)', exact=True).fill('700')
    expect(card.get_by_test_id('work-price-result')).to_contain_text('14 jam')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'work-hours'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # Kept after a reload; hidden amounts hide the pay and the hours that come from spending.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('work-month-hours')).to_contain_text('86,5 jam')
    expect(card.get_by_test_id('work-pay')).not_to_have_attribute('data-amount', re.compile('.'))
    assert '43 menit' not in card.inner_text()
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    # MW-337a: one expense's detail shows it as hours of work; 23.50 at 50 an hour is 28 minutes.
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    page.locator('tr[data-entry-id="buy-1"]').get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    detail = page.get_by_role('dialog', name='Rincian transaksi')
    expect(detail.get_by_test_id('entry-work')).to_have_text('28 menit')
    detail.get_by_role('button', name='Tutup rincian').click()
    page.locator('tr[data-entry-id="pay"]').get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    expect(detail.get_by_test_id('entry-work')).to_have_count(0)
    detail.get_by_role('button', name='Tutup rincian').click()
    nav(page, 'Ringkasan')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Hapus upah', exact=True).click()
    expect(message).to_contain_text('Upah dan jam kerja dihapus.')
    assert stored() is None
    case.assert_unchanged()


def emergency_fund(case):
    """MW-200a: months of the owner's own spending as a target, the chosen accounts as progress; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:emergency-fund:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('emergency-fund')
    message = card.get_by_test_id('emergency-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    card.get_by_role('button', name='Atur dana darurat', exact=True).click()
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    card.get_by_label('Target berapa bulan pengeluaran', exact=True).select_option(label='6 bulan')
    card.get_by_label('Synthetic savings', exact=True).check()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'emergency-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan target', exact=True).click()
    expect(message).to_contain_text('Target dana darurat tersimpan di browser ini.')
    assert json.loads(stored()) == {'TRY': {'months': 6, 'wallets': ['savings']}}, stored()
    # 500 a month for September to November: a target of 3000, with 1500 in the savings account.
    expect(card.get_by_test_id('emergency-summary')).to_have_attribute('data-percent', '50')
    expect(card.get_by_test_id('emergency-summary')).to_contain_text('Cukup untuk sekitar 3 bulan')
    expect(card.get_by_test_id('emergency-target')).to_have_attribute('data-amount', '300000')
    expect(card.get_by_test_id('emergency-saved')).to_have_attribute('data-amount', '150000')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'emergency-fund'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('emergency-summary')).to_have_attribute('data-percent', '50')
    expect(card.get_by_test_id('emergency-target')).not_to_have_attribute('data-amount', re.compile('.'))
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Ubah target', exact=True).click()
    card.get_by_role('button', name='Hapus target', exact=True).click()
    expect(message).to_contain_text('Target dana darurat dihapus.')
    assert stored() is None
    case.assert_unchanged()


def personal_inflation(case):
    """MW-202a: the owner's own price change from repeated places; the official rate under its own key; ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.reload(wait_until='networkidle')
    key = 'uangku:official-inflation:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    card = page.get_by_test_id('personal-inflation')
    message = card.get_by_test_id('inflation-message')
    card.scroll_into_view_if_needed()
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert stored() is None
    # Makan (+10%) weighs 8 of 10 in September to November 2025, Transport (+20%) 2 of 10: 12% a year.
    expect(card.get_by_test_id('inflation-annual')).to_have_attribute('data-basis', '1200')
    expect(card.get_by_test_id('inflation-window')).to_contain_text('dari September–November 2025 ke September–November 2026')
    expect(card.get_by_test_id('inflation-place')).to_have_count(3)
    expect(card.get_by_test_id('inflation-place').first).to_contain_text('Synthetic ride')
    card.get_by_role('button', name='Isi inflasi resmi', exact=True).click()
    rate = card.get_by_label('Inflasi resmi per tahun · TRY (%)', exact=True)
    rate.fill('abc')
    card.get_by_role('button', name='Simpan inflasi resmi', exact=True).click()
    expect(message).to_have_attribute('role', 'alert')
    assert stored() is None
    rate.fill('10')
    rate.scroll_into_view_if_needed()
    result = page.evaluate(CONTROL_CONTRAST_JS)
    result['kind'] = 'personal-inflation-input'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    card.get_by_role('button', name='Simpan inflasi resmi', exact=True).click()
    expect(message).to_contain_text('Inflasi resmi TRY disimpan: 10,0% per tahun.')
    assert json.loads(stored()) == {'TRY': 1000}, stored()
    expect(card.get_by_test_id('inflation-official-compare')).to_contain_text('Inflasimu lebih tinggi 2,0 poin.')
    case.assert_unchanged()
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'personal-inflation'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Hidden amounts hide the places and their prices, not the rate.
    page.evaluate('(key) => localStorage.setItem(key, "on")', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    expect(card.get_by_test_id('inflation-annual')).to_have_attribute('data-basis', '1200')
    expect(card).not_to_contain_text('Synthetic ride')
    page.evaluate('(key) => localStorage.removeItem(key)', 'uangku:privacy:v1')
    page.reload(wait_until='networkidle')
    card.scroll_into_view_if_needed()
    card.get_by_role('button', name='Hapus inflasi resmi', exact=True).click()
    expect(message).to_contain_text('Inflasi resmi dihapus.')
    assert stored() is None
    expect(card.get_by_test_id('inflation-official-compare')).to_have_count(0)
    case.assert_unchanged()
    # MW-202b: the financial-independence form can take the after-inflation return from this rate, on a press.
    investments = 'uangku:investments:v1'
    fi = page.get_by_role('region', name='Angka kebebasan finansial', exact=True).get_by_test_id('fi-investment')
    fi.scroll_into_view_if_needed()
    fi.get_by_role('button', name='Catat nilai investasi', exact=True).click()
    helper = fi.get_by_test_id('fi-real-return')
    expect(helper).to_have_attribute('data-inflation', '1200')
    nominal = fi.get_by_label('Imbal hasil sebelum inflasi (%)', exact=True)
    real = fi.get_by_label('Perkiraan imbal hasil per tahun setelah inflasi (%)', exact=True)
    fill = fi.get_by_role('button', name='Kurangi inflasi pribadi 12,0%', exact=True)
    fi_message = fi.get_by_test_id('fi-investment-message')
    expect(fill).to_be_disabled()
    nominal.fill('5')
    fill.click()
    expect(fi_message).to_have_attribute('role', 'alert')
    expect(fi_message).to_contain_text('di bawah 0%')
    expect(real).to_have_value('')
    nominal.fill('15')
    fill.click()
    expect(real).to_have_value('3')
    expect(fi_message).to_contain_text('Imbal hasil setelah inflasi diisi 3%: 15% dikurangi inflasi pribadi 12,0%. Periksa, lalu simpan.')
    # Filling is not saving.
    assert page.evaluate('(key) => localStorage.getItem(key)', investments) is None
    fi.get_by_label('Nilai investasi sekarang (TRY)', exact=True).fill('40000')
    fi.get_by_role('button', name='Simpan nilai', exact=True).click()
    expect(fi_message).to_contain_text('Nilai investasi tersimpan di browser ini.')
    assert json.loads(page.evaluate('(key) => localStorage.getItem(key)', investments))['TRY']['returnBp'] == 300
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    fi.get_by_role('button', name='Ubah nilai investasi', exact=True).click()
    fi.get_by_role('button', name='Hapus nilai', exact=True).click()
    expect(fi_message).to_contain_text('Nilai investasi dihapus dari browser ini.')
    assert page.evaluate('(key) => localStorage.getItem(key)', investments) is None
    case.assert_unchanged()


def history_range(case):
    """MW-208a: the amount and date range in Transaksi narrow the list across months; nothing is stored."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    before = page.evaluate('Object.keys(localStorage).sort()')
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    count = page.get_by_test_id('history-scope').locator('strong')
    expect(count).to_have_text('2 transaksi')
    box = page.get_by_test_id('history-range')
    box.locator('summary').click()
    box.get_by_label('Tanggal dari', exact=True).fill('2026-11-15')
    expect(count).to_have_text('3 transaksi')
    expect(page.get_by_test_id('history-range-on')).to_be_visible()
    box.get_by_label('Nominal dari', exact=True).fill('20')
    expect(count).to_have_text('2 transaksi')
    box.get_by_label('Nominal sampai', exact=True).fill('100')
    expect(count).to_have_text('1 transaksi')
    expect(page.locator('.transactions-table tbody tr').filter(has_text='Range middle')).to_have_count(1)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    area = box.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'history-range'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    box.screenshot(path=str(case.args.output / f'{case.name}.png'))
    page.get_by_role('button', name='Reset filter', exact=True).first.click()
    expect(count).to_have_text('2 transaksi')
    expect(box.get_by_label('Nominal dari', exact=True)).to_have_value('')
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'The range stored something'
    case.assert_unchanged()


def subcategories(case):
    """MW-233b: a sub-category typed in the form shows beside its category and narrows Transaksi; the ledger then uses v7."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    count = page.get_by_test_id('history-scope').locator('strong')
    expect(count).to_have_text('3 transaksi')
    for note, sub in [('Sub kopi', 'Kopi'), ('Sub siang', 'Siang')]:
        page.get_by_role('button', name=f'Ubah {note}', exact=True).click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_label('Sub-kategori', exact=True).fill(sub)
        dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
        expect(dialog).to_have_count(0)
    # Polish: changing the category says that the sub-category was cleared, and going back brings it back.
    page.get_by_role('button', name='Ubah Sub kopi', exact=True).click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Kategori', exact=True).select_option(label='Belanja')
    notice = dialog.get_by_test_id('subcategory-dropped')
    expect(notice).to_contain_text('Sub-kategori “Kopi” milik Makan & minum dilepas')
    field = dialog.get_by_label('Sub-kategori', exact=True)
    expect(field).to_have_value('')
    dialog.get_by_label('Kategori', exact=True).select_option(label='Makan & minum')
    expect(field).to_have_value('Kopi')
    expect(notice).to_have_count(0)
    dialog.get_by_label('Kategori', exact=True).select_option(label='Belanja')
    notice.get_by_role('button', name='Pakai juga di Belanja', exact=True).click()
    expect(field).to_have_value('Kopi')
    expect(notice).to_have_count(0)
    dialog.get_by_label('Kategori', exact=True).select_option(label='Makan & minum')
    expect(notice).to_contain_text('milik Belanja')
    field.fill('Kopi')
    expect(notice).to_have_count(0)
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(dialog).to_have_count(0)
    rows = page.locator('.transactions-table tbody tr')
    expect(rows.filter(has_text='Sub kopi').locator('.transaction-note').first).to_have_text('Makan & minum › Kopi')
    stored = page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', FINANCE)
    assert stored['codec'] == 'table-tuples-v7', stored.get('codec')
    page.get_by_label('Filter kategori', exact=True).select_option('Makan & minum')
    sub = page.get_by_label('Filter sub-kategori', exact=True)
    expect(sub.locator('option')).to_have_text(['Semua sub-kategori', 'Kopi', 'Siang', 'Tanpa sub-kategori'])
    sub.select_option(label='Kopi')
    expect(count).to_have_text('1 transaksi')
    sub.select_option(label='Tanpa sub-kategori')
    expect(count).to_have_text('1 transaksi')
    expect(rows.filter(has_text='Sub polos')).to_have_count(1)
    page.get_by_label('Filter kategori', exact=True).select_option('all')
    expect(page.get_by_label('Filter sub-kategori', exact=True)).to_have_count(0)
    page.get_by_label('Cari transaksi', exact=True).fill('siang')
    expect(rows.filter(has_text='Sub siang')).to_have_count(1)
    page.get_by_label('Cari transaksi', exact=True).fill('')
    # MW-233c: the history CSV gets its own sub-category column.
    with page.expect_download() as pending:
        page.get_by_role('button', name='Unduh CSV', exact=True).click()
    with pending.value.path().open(encoding='utf-8-sig', newline='') as downloaded:
        exported = {row['Keterangan']: row['Sub-kategori'] for row in csv.DictReader(downloaded)}
    assert exported == {'Sub kopi': 'Kopi', 'Sub siang': 'Siang', 'Sub polos': ''}, exported
    # MW-233c: Ringkasan lists the sub-categories under their category.
    nav(page, 'Ringkasan')
    page.get_by_label('Bulan laporan', exact=True).select_option('2026-12')
    case.unfold()
    totals = page.get_by_test_id('subcategory-totals')
    expect(totals.locator('.subcategory-name')).to_have_text(['Siang', 'Kopi', 'Tanpa sub-kategori'])
    expect(totals.locator('.subcategory-value')).to_have_count(3)
    assert [totals.locator('.subcategory-value').nth(i).get_attribute('data-amount') for i in range(3)] == ['9000', '3000', '4000']
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'subcategory-totals'
    case.contrasts.append(contrast)
    assert not contrast['failures'], contrast['failures']
    totals.screenshot(path=str(case.args.output / f'{case.name}.png'))
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    page.reload(wait_until='networkidle')
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    expect(page.locator('.transactions-table tbody tr').filter(has_text='Sub siang').locator('.transaction-note').first).to_have_text('Makan & minum › Siang')


def receipt_split(case):
    """MW-235a: one receipt shared out over two categories; the ledger stays byte for byte, the report counts each line."""
    page = case.page
    key = 'uangku:receipt-splits:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    assert stored() is None
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    rows = page.locator('.transactions-table tbody tr')
    rows.filter(has_text='Struk pasar').get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    detail = page.get_by_role('dialog', name='Rincian transaksi')
    detail.get_by_test_id('receipt-split-open').click()
    form = page.get_by_test_id('receipt-split')
    expect(form).to_be_visible()
    expect(form.get_by_role('combobox', name='Kategori baris 1', exact=True)).to_have_value('Belanja')
    first = form.get_by_label('Nominal baris 1', exact=True)
    whole = first.input_value()
    remainder = form.get_by_test_id('receipt-remainder')
    # MW-295: until line 1 is typed in, it keeps what the other lines leave.
    form.get_by_label('Nominal baris 2', exact=True).fill('80')
    expect(remainder).to_have_attribute('data-remainder', '0')
    expect(first).not_to_have_value(whole)
    form.get_by_label('Nominal baris 2', exact=True).fill('')
    expect(first).to_have_value(whole)
    form.get_by_role('combobox', name='Kategori baris 1', exact=True).select_option('Makan & minum')
    form.get_by_label('Nominal baris 1', exact=True).fill('300')
    expect(remainder).to_have_attribute('data-remainder', '8000')
    form.get_by_label('Nominal baris 2', exact=True).fill('90')
    expect(remainder).to_have_attribute('data-remainder', '-1000')
    save = page.get_by_role('button', name='Simpan pecahan', exact=True)
    expect(save).to_be_disabled()
    form.get_by_label('Nominal baris 2', exact=True).fill('80')
    form.get_by_role('combobox', name='Kategori baris 2', exact=True).select_option('Kesehatan')
    expect(remainder).to_have_attribute('data-remainder', '0')
    expect(save).to_be_enabled()
    page.evaluate("() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))")
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    area = form.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'receipt-split'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    form.screenshot(path=str(case.args.output / f'{case.name}.png'))
    save.click()
    expect(form).to_have_count(0)
    assert json.loads(stored()) == {'split-receipt': [{'category': 'Makan & minum', 'amount': 30_000}, {'category': 'Kesehatan', 'amount': 8_000}]}, stored()
    case.assert_unchanged()
    expect(rows.filter(has_text='Struk pasar').locator('.transaction-note').first).to_have_text('Dipecah: Makan & minum, Kesehatan')
    # The category report and its total count each line under its own category.
    nav(page, 'Ringkasan')
    page.get_by_label('Bulan laporan', exact=True).select_option('2026-12')
    case.unfold()
    panel = page.locator('.panel').filter(has=page.get_by_role('heading', name=re.compile('^Kategori pengeluaran terkonfirmasi')))
    total = panel.get_by_test_id('category-total')
    expect(total).to_have_attribute('data-amount', '38000')
    expect(total.locator('span')).to_have_text('Total pengeluaran · 2 kategori')
    expect(panel).to_contain_text('Kesehatan')
    # Kept after a reload; "Hapus pecahan" removes the key and the transaction counts under its own category again.
    page.reload(wait_until='networkidle')
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    rows.filter(has_text='Struk pasar').get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    detail = page.get_by_role('dialog', name='Rincian transaksi')
    expect(detail.get_by_test_id('receipt-split-list').locator('li')).to_have_count(2)
    detail.get_by_test_id('receipt-split-open').click()
    expect(page.get_by_test_id('receipt-split').get_by_label('Nominal baris 2', exact=True)).to_have_value(re.compile('^80'))
    page.get_by_role('button', name='Hapus pecahan', exact=True).click()
    expect(page.get_by_test_id('receipt-split')).to_have_count(0)
    assert stored() is None
    expect(rows.filter(has_text='Struk pasar').locator('.transaction-note').first).to_have_text('Belanja')
    case.assert_unchanged()


def report_exclusion(case):
    """MW-324a: a one-off purchase left out of the report; the ledger stays byte for byte, balances still count it."""
    page = case.page
    key = 'uangku:report-exclusions:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    assert stored() is None
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    rows = page.locator('.transactions-table tbody tr')
    rows.filter(has_text='Laptop contoh').get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    detail = page.get_by_role('dialog', name='Rincian transaksi')
    toggle = detail.get_by_test_id('report-exclude-toggle')
    expect(toggle).to_have_text('Kecualikan dari laporan')
    toggle.click()
    expect(toggle).to_have_text('Hitung lagi di laporan')
    expect(toggle).to_have_attribute('aria-pressed', 'true')
    expect(detail.get_by_test_id('report-excluded')).to_be_visible()
    assert json.loads(stored()) == ['laptop'], stored()
    case.assert_unchanged()
    detail.get_by_role('button', name='Tutup rincian', exact=True).click()
    expect(rows.filter(has_text='Laptop contoh').locator('.transaction-note').first).to_have_text('Elektronik · Tidak masuk laporan')
    expect(rows.filter(has_text='Makan contoh').locator('.transaction-note').first).to_have_text('Makan')
    # Ringkasan: the category total drops it, the note names it, and the account flow still counts it.
    nav(page, 'Ringkasan')
    page.get_by_label('Bulan laporan', exact=True).select_option('2026-12')
    case.unfold()
    panel = page.locator('.panel').filter(has=page.get_by_role('heading', name=re.compile('^Kategori pengeluaran terkonfirmasi')))
    expect(panel.get_by_test_id('category-total')).to_have_attribute('data-amount', '40000')
    note = page.get_by_test_id('purpose-excluded')
    expect(note).to_have_attribute('data-expense', '900000')
    expect(note).to_have_attribute('data-income', '0')
    expect(note).to_contain_text('Uang masuk, uang keluar, dan saldo tetap menghitungnya.')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    summary = page.get_by_test_id('purpose-summary')
    summary.scroll_into_view_if_needed()
    result = page.evaluate(TEXT_CONTRAST_JS)
    result['kind'] = 'report-exclusion'
    case.contrasts.append(result)
    assert result['samples'] > 0, 'No visible contrast samples'
    assert not result['failures'], result['failures']
    summary.screenshot(path=str(case.args.output / f'{case.name}.png'))
    # Kept after a reload; counting it again removes the key.
    page.reload(wait_until='networkidle')
    nav(page, 'Transaksi')
    page.get_by_label('Periode transaksi', exact=True).select_option('2026-12')
    rows.filter(has_text='Laptop contoh').get_by_role('button', name=re.compile('^Rincian transaksi')).click()
    detail = page.get_by_role('dialog', name='Rincian transaksi')
    detail.get_by_test_id('report-exclude-toggle').click()
    expect(detail.get_by_test_id('report-exclude-toggle')).to_have_text('Kecualikan dari laporan')
    assert stored() is None
    expect(detail.get_by_test_id('report-excluded')).to_have_count(0)
    case.assert_unchanged()


def tidy_check(case):
    """MW-210a: "Cek kerapian data" lists twins, future dates and minus balances; Ubah opens the row; nothing is stored."""
    page = case.page
    page.clock.set_system_time('2026-12-15T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    before = page.evaluate('Object.keys(localStorage).sort()')
    nav(page, 'Transaksi')
    box = page.get_by_test_id('tidy-check')
    expect(box).to_have_attribute('data-count', '3')
    box.locator('summary').click()
    expect(page.get_by_test_id('tidy-duplicates')).to_have_attribute('data-count', '1')
    expect(page.get_by_test_id('tidy-future')).to_have_attribute('data-count', '1')
    expect(page.get_by_test_id('tidy-negative')).to_have_attribute('data-count', '1')
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    area = box.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'tidy-check'
    case.contrasts.append(contrast)
    assert contrast['samples'] > 0, 'No visible contrast samples'
    assert not contrast['failures'], contrast['failures']
    box.screenshot(path=str(case.args.output / f'{case.name}.png'))
    page.get_by_test_id('tidy-future').get_by_role('button', name='Ubah', exact=True).click()
    expect(page.get_by_role('dialog')).to_be_visible()
    page.get_by_role('dialog').get_by_role('button', name='Batal', exact=True).click()
    assert page.evaluate('Object.keys(localStorage).sort()') == before, 'The check stored something'
    case.assert_unchanged()


def weekly_budget(case):
    """MW-213a: one limit per week, Monday to Sunday, under its own key; MW-344b moves the first day; the ledger bytes never change."""
    page = case.page
    page.clock.set_system_time('2026-12-16T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    key = 'uangku:weekly-budget:v1'
    stored = lambda: page.evaluate('(key) => localStorage.getItem(key)', key)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    card = page.get_by_test_id('weekly-budget')
    card.scroll_into_view_if_needed()
    assert stored() is None
    card.get_by_role('button', name='Atur batas mingguan', exact=True).click()
    card.get_by_label('Batas per minggu', exact=True).fill('500')
    card.get_by_role('button', name='Simpan batas mingguan', exact=True).click()
    expect(card.get_by_test_id('weekly-budget-message')).to_have_text('Anggaran mingguan tersimpan.')
    assert json.loads(stored()) == {'TRY': 50_000}
    # Monday 14 and Wednesday 16 December count; Sunday 13, Thursday 17 and the cash row do not.
    expect(card.get_by_test_id('weekly-budget-range')).to_have_text('14 Des 2026 sampai 20 Des 2026')
    expect(card.get_by_test_id('weekly-budget-spent')).to_have_attribute('data-amount', '20000')
    expect(card.get_by_test_id('weekly-budget-left')).to_have_attribute('data-amount', '30000')
    expect(card.get_by_role('progressbar', name='Pemakaian anggaran minggu ini')).to_have_attribute('aria-valuenow', '40')
    expect(card.get_by_test_id('weekly-budget-day')).to_contain_text('untuk 5 hari lagi, termasuk hari ini')
    area = card.bounding_box()
    assert area and area['x'] >= -1 and area['x'] + area['width'] <= case.width + 1, area
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Horizontal page overflow'
    contrast = page.evaluate(TEXT_CONTRAST_JS)
    contrast['kind'] = 'weekly-budget'
    case.contrasts.append(contrast)
    assert not contrast['failures'], contrast['failures']
    card.screenshot(path=str(case.args.output / f'{case.name}.png'))
    case.assert_unchanged()
    # MW-344b: a Saturday start moves the week to 12-18 December, so Sunday 13 counts too; Monday again removes the key.
    week_key = 'uangku:week-start:v1'
    card.get_by_label('Minggu mulai hari', exact=True).select_option('sabtu')
    expect(card.get_by_test_id('weekly-budget-message')).to_have_text('Minggu sekarang dihitung Sabtu sampai Jumat, juga di “Rekap mingguan”.')
    assert json.loads(page.evaluate('(key) => localStorage.getItem(key)', week_key)) == {'first': 'sabtu'}
    expect(card.get_by_test_id('weekly-budget-range')).to_have_text('12 Des 2026 sampai 18 Des 2026')
    expect(card.get_by_test_id('weekly-budget-spent')).to_have_attribute('data-amount', '29000')
    expect(page.get_by_test_id('weekly-recap').locator('.recap-day-name').first).to_have_text('Sab')
    case.assert_unchanged()
    card.get_by_label('Minggu mulai hari', exact=True).select_option('senin')
    expect(card.get_by_test_id('weekly-budget-range')).to_have_text('14 Des 2026 sampai 20 Des 2026')
    assert page.evaluate('(key) => localStorage.getItem(key)', week_key) is None
    # A smaller limit goes over; clearing the field removes the key.
    card.get_by_role('button', name='Ubah batas mingguan', exact=True).click()
    card.get_by_label('Batas per minggu', exact=True).fill('150')
    card.get_by_role('button', name='Simpan batas mingguan', exact=True).click()
    expect(card.get_by_test_id('weekly-budget-left')).to_have_attribute('data-over', 'true')
    expect(card.get_by_test_id('weekly-budget-day')).to_contain_text('sudah lewat batas')
    card.get_by_role('button', name='Ubah batas mingguan', exact=True).click()
    card.get_by_label('Batas per minggu', exact=True).fill('')
    card.get_by_role('button', name='Simpan batas mingguan', exact=True).click()
    expect(card.get_by_test_id('weekly-budget-message')).to_have_text('Anggaran mingguan TRY dihapus.')
    assert stored() is None
    case.assert_unchanged()


def monthly_age_fixture(outflow):
    wallets = [wallet(opening=0)]
    if outflow == 'legacy-cash':
        wallets.append(wallet('cash', 'Synthetic legacy cash', opening=0, kind='cash'))
    entries = []
    for month in range(1, 13):
        prefix = f'2026-{month:02d}'
        entries.append(entry(f'salary-{month}', 2_000, 'income', date=f'{prefix}-01'))
        if outflow == 'legacy-cash':
            entries.append(entry(f'withdrawal-{month}', 1_000, 'transfer', date=f'{prefix}-02',
                                 toWalletId='cash', toAmount=1_000))
        else:
            entries.append(entry(f'movement-{month}', -1_000, 'movement', date=f'{prefix}-02'))
        entries.extend(entry(f'purchase-{month}-{day}', 100, 'expense', date=f'{prefix}-{day:02d}',
                             category='Belanja') for day in range(3, 13))
    return document(entries, wallets)


def monthly_age_in_overview_and_recap(case):
    page = case.page
    page.clock.set_system_time('2026-12-31T12:00:00Z')
    page.evaluate('window.dispatchEvent(new Event("focus"))')
    recap = page.get_by_role('button', name='Rekap 2026', exact=True)
    expect(recap).to_be_visible()
    card = page.get_by_role('region', name='Umur uang', exact=True)
    overview_age = card.locator('.stat-value').inner_text()
    case.assert_unchanged()
    recap.click()
    dialog = page.get_by_role('dialog', name='Rekap 2026', exact=True)
    for _ in range(5):
        dialog.get_by_role('button', name='Berikutnya', exact=True).click()
    card = dialog.locator('.recap-card')
    expect(card.get_by_role('heading', name='Umur uang', exact=True)).to_be_visible()
    recap_age = card.locator('strong').inner_text()
    case.assert_unchanged()
    # All 2,000 units are used each month. The last ten purchases use December salary
    # aged 2 through 11 days, a mean of 6.5 that rounds to 7 on both surfaces.
    assert (overview_age, recap_age) == ('7 hari', '7 hari'), (overview_age, recap_age)


def recap_2026(case):
    page = case.page
    privacy = 'uangku:privacy:v1'
    button = page.get_by_role('button', name='Rekap 2026', exact=True)
    dialog = page.get_by_role('dialog', name='Rekap 2026', exact=True)
    card = dialog.locator('.recap-card')
    previous = dialog.get_by_role('button', name='Sebelumnya')
    following = dialog.get_by_role('button', name='Berikutnya')

    def set_day(day):
        page.clock.set_system_time(day + 'T12:00:00Z')
        page.evaluate('window.dispatchEvent(new Event("focus"))')

    def swipe(direction):
        box = card.bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + 40
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + direction * 70, y + 2, steps=6)
        page.mouse.up()

    def unchanged(value):
        case.assert_unchanged()
        assert page.evaluate('(key) => localStorage.getItem(key)', privacy) == value

    set_day('2026-11-30')
    expect(button).to_have_count(0)
    set_day('2026-12-01')
    expect(button).to_be_visible()
    # Supply an existing preference before opening the dialog. The app may only read it.
    page.evaluate('(key) => localStorage.setItem(key, "on")', privacy)
    # Capture even the first inserted card; checking just the settled DOM misses a flash.
    page.evaluate("""() => {
      window.firstRecapText = null;
      const observer = new MutationObserver(() => {
        const card = document.querySelector('.recap-card');
        if (card) { window.firstRecapText = card.textContent; observer.disconnect(); }
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }""")
    button.click()
    expect(dialog).to_contain_text('sampai 1 Des 2026')
    first_text = page.evaluate('window.firstRecapText')
    assert 'TRY •••••' in first_text
    secrets = ['12.345,67', '987,65', 'Kategori Sintetis', 'toko sintetis']
    assert all(secret.casefold() not in first_text.casefold() for secret in secrets)
    expect(page.locator('html')).to_have_attribute('data-theme', case.name.rsplit('-', 1)[1])
    titles = ['Arus uangmu', 'Kategori teratas', 'Merchant teratas', 'Pengeluaran tertinggi',
              'Hari tanpa pengeluaran tercatat', 'Umur uang']
    expect(previous).to_be_disabled()
    for i, title in enumerate(titles):
        expect(card.get_by_role('heading', name=title, exact=True)).to_be_visible()
        expect(dialog).to_contain_text(f'{i + 1} / 6')
        if i in (0, 3):
            expect(card.locator('dd')).to_have_text(['TRY •••••', 'TRY •••••'])
        if i in (1, 2):
            expect(card).to_contain_text('Rincian disamarkan.')
        if i == 4:
            expect(card).to_contain_text('30 hari berturut-turut')
            expect(card).to_contain_text('1 Nov 2026 – 30 Nov 2026')
        snapshot = card.aria_snapshot().casefold()
        assert all(secret.casefold() not in snapshot for secret in secrets)
        assert all(secret.casefold() not in card.inner_html().casefold() for secret in secrets)
        assert card.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        assert dialog.evaluate('el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1')
        if i == 0:
            dialog.screenshot(path=str(case.args.output / f'{case.name}-masked.png'))
        if i < 5:
            if i % 2 == 0:
                swipe(-1)
            else:
                following.click()
    expect(following).to_be_disabled()
    unchanged('on')

    # A same-origin second tab changes the setting while the recap stays open.
    other = case.context.new_page()
    try:
        other.goto(case.args.url.rstrip('/') + '/favicon.svg')
        other.evaluate('(key) => localStorage.setItem(key, "off")', privacy)
        for _ in range(3):
            previous.click()
        expect(card).to_contain_text('toko sintetis')
        expect(card).to_contain_text('987,65')
        swipe(1)
        expect(card).to_contain_text('Kategori Sintetis')
        previous.click()
        expect(card).to_contain_text('12.345,67')
        unchanged('off')
        other.evaluate('(key) => localStorage.setItem(key, "on")', privacy)
        expect(card.locator('dd')).to_have_text(['TRY •••••', 'TRY •••••'])
        expect(card).not_to_contain_text('12.345,67')
    finally:
        other.close()

    dialog.get_by_role('button', name='Tutup', exact=True).click()
    set_day('2027-01-31')
    button.click()
    expect(dialog).to_contain_text('sampai 31 Des 2026')
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    page.get_by_role('button', name=re.compile('USD.*Dolar AS')).click()
    button.click()
    following.click()
    expect(card).to_contain_text('Belum ada pengeluaran terkonfirmasi.')
    following.click()
    expect(card).to_contain_text('Belum ada merchant yang dikenali.')
    following.click()
    expect(card).to_contain_text('Belum ada pengeluaran terkonfirmasi.')
    following.click()
    expect(card).to_contain_text('Belum ada transaksi bertanggal untuk mata uang ini hingga batas rekap.')
    following.click()
    expect(card).to_contain_text('Belum cukup data')
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    set_day('2027-02-01')
    expect(button).to_have_count(0)
    unchanged('on')


def cases():
    # Signed pending postings cancel in the balance, but absolute flows exceed the safe integer limit.
    limit = 2**53 - 1
    overflow = document([entry('pending-in', limit), entry('pending-out', -limit),
        entry('confirmed-in', 100, 'income'), entry('confirmed-out', 100, 'expense', category='Pendidikan'),
        entry('dollar-out', 700, 'expense', wallet_id='usd', category='Pendidikan')],
        [wallet(opening=0), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=2_000)])
    dominant = document([entry('available', 25_000, 'income'),
        entry('transfer-away', -22_500, 'movement', category='Transfer',
              note='HAVALE SYNTHETIC OUTBOUND FIXTURE'),
        entry('spending', 1_000, 'expense', category='Pendidikan'),
        entry('still-pending', -500)], [wallet(opening=1_000)])
    period = ordinary_fixture()
    period['state']['entries'] += [entry('prior-in', 1_000, 'income', date='2026-09-20'),
        entry('prior-out', 300, 'expense', date='2026-09-21'),
        entry('future', 9_000, 'income', date='2026-11-01')]
    year_boundary = document([
        entry('december-first', 600, 'income', date='2025-12-01'),
        entry('december-last', 600, 'expense', date='2025-12-31'),
        entry('december-other', 400, 'expense', date='2025-12-20', wallet_id='other'),
        entry('december-pending', 300, 'unreviewed', date='2025-12-31', wallet_id='pending'),
        entry('january-first', 100, 'income', date='2026-01-01'),
    ], [wallet(), wallet('other', 'Synthetic other bank'), wallet('pending', 'Synthetic pending bank')])
    internal = document([entry('paired', 4_000, 'transfer', category='',
        toWalletId='digital', toAmount=4_000, fee=200)],
        [wallet(), wallet('digital', 'Synthetic ewallet', opening=5_000, kind='ewallet')],
        metadata([transfer_context('paired')]))
    split = copy.deepcopy(internal)
    split['state']['entries'][0]['date'] = '2026-09-30'
    split['metadata']['transfers'][0].update(sourceDate='2026-09-30', destinationDate='2026-10-02')
    activity = copy.deepcopy(split)
    activity['state']['entries'] += [
        entry('digital-september', 100, 'income', wallet_id='digital', date='2026-09-15'),
        entry('bank-october', 250, 'expense'),
    ]
    unknown = copy.deepcopy(internal)
    unknown['metadata']['transfers'][0]['sourceDate'] = None
    foreign = document([entry('fx', 4_000, 'transfer', category='',
        toWalletId='usd', toAmount=1_000, fee=200, rate=.25)],
        [wallet(), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=2_000)],
        metadata([transfer_context('fx')]))
    csv_transfers = document(internal['state']['entries'] + foreign['state']['entries'],
        internal['state']['wallets'] + [foreign['state']['wallets'][1]])
    future = ordinary_fixture()
    future['state']['entries'].append(entry('future', 9_000, 'income', date='2026-11-01'))
    archived_cash = document([entry('bank-in', 1_200, 'income'),
        entry('bank-out', 700, 'expense'),
        entry('archived-in', 100, 'income', wallet_id='archived-cash'),
        entry('archived-out', 300, 'expense', wallet_id='archived-cash')],
        [wallet(), wallet('archived-cash', 'Synthetic archived cash', opening=5_000, kind='cash')])
    multi_currency = document([
        entry('september', 1_200, 'income', date='2026-09-30'),
        entry('today', 329, 'expense', date='2026-10-31', wallet_id='digital'),
        entry('old-usd', 2_025, 'income', wallet_id='archived-usd'),
        entry('future', 999_999, 'income', date='2026-11-01', wallet_id='archived-usd'),
        entry('cash-used', 100, 'expense', wallet_id='legacy-cash')], [
        wallet(), wallet('digital', 'Synthetic e-wallet', opening=2_000, kind='ewallet'),
        wallet('archived-usd', 'Synthetic archived bank', currency='USD', opening=100),
        wallet('rupiah', 'Synthetic rupiah', currency='IDR', opening=93_400),
        wallet('legacy-cash', 'Synthetic cash', opening=80_000, kind='cash')],
        {**metadata(), 'walletArchives': [{'walletId': 'archived-usd', 'at': AT}]})
    result = [
        ('aggregate-generated-reference', {'data': reference_fixture()}, reference),
        ('pending-and-adjustment-separate', {}, pending_and_adjustment),
        ('category-report-overflow-with-budget', {'data': overflow}, category_report_overflow),
        ('category-report-overflow-phone-320-dark', {'data': overflow, 'width': 320, 'theme': 'dark'}, category_report_overflow),
        ('category-report-overflow-phone-390-light', {'data': overflow, 'width': 390, 'theme': 'light'}, category_report_overflow),
        ('history-overflow-desktop', {'data': overflow}, history_overflow),
        ('history-overflow-phone', {'data': overflow, 'width': 320, 'theme': 'dark'}, history_overflow),
        ('transfer-out-dominant-no-hidden-funds', {'data': dominant}, transfer_dominant),
        ('month-opening-cutoff-all-history', {'data': period}, period_cutoff),
        ('previous-purpose-year-boundary', {'data': year_boundary}, previous_purpose_year_boundary),
        ('paired-principal-fee-individual-scopes', {'data': internal}, internal_same_date),
        ('split-date-internal-net-bridge', {'data': split}, split_dates),
        ('dashboard-scoped-activity', {'data': activity}, scoped_activity),
        ('fx-currency-scoped-principal', {'data': foreign}, fx),
        ('history-transfer-csv-wallet-currency', {'data': csv_transfers}, transfer_csv),
        ('unknown-posting-date-incomplete', {'data': unknown}, unknown_dates),
        ('future-month-not-started', {'data': future}, future_month),
        ('cash-archive-excluded-preserved', {'data': archived_cash}, cash_archive),
        ('all-currency-balances-desktop', {'data': multi_currency}, all_currency_balances),
        ('all-currency-balances-mobile', {'data': multi_currency, 'width': 390}, all_currency_balances),
        ('reference-total-desktop', {'data': multi_currency}, reference_total),
        ('reference-total-phone-320-dark', {'data': multi_currency, 'width': 320, 'theme': 'dark'}, reference_total),
        ('immutable-source-backup-read-filter', {'data': source_fixture()}, source_read_and_backup),
    ]
    calendar_data = document([
        entry('book', 300, 'expense', date='2026-09-30', note='Buku sintetis', category='Pendidikan'),
        entry('transfer', 5000, 'transfer', date='2026-10-01', toWalletId='second', toAmount=5000, fee=150)],
        [wallet(), wallet('second')],
        metadata([transfer_context('transfer', source='2026-09-30', destination='2026-10-01')]))
    result.append(('spending-calendar-day-history', {'data': calendar_data}, spending_calendar))
    level_data = document([entry(f'level-{i}', i * 100, 'expense', date=f'2026-09-{26 + i}',
        category='Pendidikan', note='Buku terakhir' if i == 4 else f'Buku {i}') for i in range(1, 5)])
    for width in [390, 1440]:
        for theme in ['light', 'dark']:
            result.append((f'spending-calendar-controls-{width}-{theme}',
                {'width': width, 'theme': theme, 'data': level_data}, spending_calendar_controls))
    year_data = document([
        entry('year-old', 1_000, 'expense', date='2025-03-04', category='Pendidikan'),
        entry('year-end', 400, 'expense', date='2025-12-31', category='Pendidikan'),
        entry('year-new', 200, 'expense', date='2026-10-02', category='Pendidikan'),
    ])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'spending-calendar-year-{width}-{theme}', {'width': width, 'theme': theme, 'data': year_data}, spending_calendar_year))
    trend_data = document([
        entry('trend-pay', 100_000, 'income', date='2026-05-10', category='Pemasukan'),
        entry('trend-may', 25_000, 'expense', date='2026-05-31', category='Pendidikan'),
        entry('trend-before', 77_000, 'expense', date='2026-04-30', category='Pendidikan'),
        entry('trend-sep', 40_000, 'expense', date='2026-09-30', category='Makan', wallet_id='digital'),
        entry('trend-transfer', 5_000, 'transfer', date='2026-10-01', category='', toWalletId='digital', toAmount=5_000, fee=150),
        entry('trend-oct-in', 20_000, 'income', date='2026-10-01', category='Pemasukan'),
        entry('trend-oct', 50_000, 'expense', date='2026-10-31', category='Makan'),
        entry('trend-pending', 900_000, date='2026-10-20'),
        entry('trend-future', 700_000, 'expense', date='2026-11-01', category='Makan'),
        entry('trend-cash', 600_000, 'expense', date='2026-10-10', wallet_id='cash', category='Makan'),
        entry('trend-usd', 500_000, 'expense', date='2026-10-10', wallet_id='usd', category='Makan')],
        [wallet(opening=5_000_000), wallet('digital', 'Synthetic ewallet', opening=100_000, kind='ewallet'),
         wallet('cash', 'Synthetic cash', opening=900_000, kind='cash'),
         wallet('usd', 'Synthetic dollar bank', currency='USD', opening=900_000)],
        metadata([transfer_context('trend-transfer', source='2026-09-30', destination='2026-10-01')]))
    for width, theme in [(1440, 'light'), (1440, 'dark'), (390, 'light'), (320, 'dark')]:
        result.append((f'monthly-trend-{width}-{theme}', {'width': width, 'theme': theme, 'data': trend_data}, monthly_trend))
    result.append(('monthly-trend-empty-currency', {'data': document([entry('try-only', 300, 'expense', category='Makan')],
        [wallet(), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=0)]), 'currency': 'USD'}, monthly_trend_empty))
    recurring_data = document([
        *[entry(f'rent-{month}', 250_000, 'expense', date=f'2026-{month}-05', category='Tagihan', note='Sewa kamar sintetis') for month in ['08', '09', '10']],
        *[entry(f'music-{date}', amount, 'expense', date=f'2026-{date}', category='Tagihan', note='Langganan musik sintetis')
          for date, amount in [('07-28', 5_000), ('08-29', 5_100), ('09-27', 5_000)]],
        *[entry(f'pocket-{day}', 10_000, 'income', date=f'2026-10-{day}', category='Pemasukan', wallet_id='digital', note='Uang saku sintetis') for day in [10, 17, 24]],
        *[entry(f'cash-{month}', 30_000, 'expense', date=f'2026-{month}-07', category='Makan', wallet_id='cash', note='Iuran tunai sintetis') for month in ['08', '09', '10']],
        *[entry(f'usd-{month}', 40_000, 'expense', date=f'2026-{month}-09', category='Tagihan', wallet_id='usd', note='Tagihan dolar sintetis') for month in ['08', '09', '10']],
        *[entry(f'pending-{month}', 60_000, date=f'2026-{month}-11', note='Belum dicek sintetis') for month in ['08', '09', '10']],
        entry('once', 70_000, 'expense', date='2026-10-12', category='Makan', note='Sekali sintetis')],
        [wallet(opening=5_000_000), wallet('digital', 'Synthetic ewallet', opening=100_000, kind='ewallet'),
         wallet('cash', 'Synthetic cash', opening=900_000, kind='cash'),
         wallet('usd', 'Synthetic dollar bank', currency='USD', opening=900_000)])
    for width, theme in [(1440, 'light'), (1440, 'dark'), (390, 'light'), (320, 'dark')]:
        result.append((f'recurring-panel-{width}-{theme}', {'width': width, 'theme': theme, 'data': recurring_data}, recurring_panel))
    rise_data = document(
        [entry(f'rent-{month}', amount, 'expense', date=f'2026-{month}-05', category='Tagihan', note='Sewa kamar sintetis')
         for month, amount in [('08', 250_000), ('09', 250_000), ('10', 260_000)]],
        [wallet(opening=5_000_000)])
    for width, theme in [(1440, 'light'), (320, 'dark')]:
        result.append((f'recurring-price-rise-{width}-{theme}', {'width': width, 'theme': theme, 'data': rise_data}, recurring_price_rise))
    result.append(('recurring-panel-empty-currency', {'data': document([entry('try-only', 300, 'expense', category='Makan')],
        [wallet(), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=0)]), 'currency': 'USD'}, recurring_panel_empty))
    forecast_data = copy.deepcopy(recurring_data)
    forecast_data['state']['entries'] += [
        entry(f'internet-{date}', 40_000, 'expense', date=f'2026-{date}', category='Tagihan', note='Internet sintetis')
        for date in ['07-31', '08-31', '09-30']]
    for width, theme in [(1440, 'light'), (1440, 'dark'), (390, 'light'), (320, 'dark')]:
        result.append((f'forecast-card-{width}-{theme}', {'width': width, 'theme': theme, 'data': forecast_data}, forecast_card))
    result.append(('forecast-card-empty-currency', {'data': document([entry('try-only', 300, 'expense', category='Makan')],
        [wallet(), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=0)]), 'currency': 'USD'}, forecast_card_empty))
    export = ordinary_fixture()
    export['state']['wallets'] += [wallet('usd', currency='USD'), wallet('second-usd', currency='USD')]
    export['state']['entries'] += [
        entry('sept-usd', 725, 'expense', wallet_id='usd', date='2026-09-01', category='Tiket'),
        entry('other-usd', 800, 'income', wallet_id='second-usd', date='2026-09-01')]
    result.append(('sankey-copy-monthly-scope', {'data': export}, sankey_copy))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'ai-summary-copy-{width}-{theme}', {'data': export, 'width': width, 'theme': theme}, ai_summary_copy))
    aged = document([entry('income', 1_000, 'income', date='2026-09-25'),
        *[entry(f'buy-{i}', 100, 'expense', date='2026-10-09') for i in range(10)]],
        [wallet(opening=0), wallet('other', 'Synthetic second bank', opening=0),
         wallet('usd', 'Synthetic dollar bank', currency='USD', opening=0)])
    result.append(('age-of-money-currency', {'data': aged}, age_of_money))
    fi_data = document([
        entry('jul', 10_000, 'expense', date='2026-07-10', category='Makan'),
        entry('aug', 30_000, 'expense', date='2026-08-10', category='Makan'),
        entry('aug-fund', 500_000, 'expense', date='2026-08-11', category='Investasi'),
        entry('sep', 20_000, 'expense', date='2026-09-10', category='Makan'),
        entry('oct', 999_900, 'expense', date='2026-10-10', category='Makan'),
        entry('usd-aug', 700, 'expense', wallet_id='usd', date='2026-08-01', category='Tiket'),
        entry('usd-sep', 700, 'expense', wallet_id='usd', date='2026-09-01', category='Tiket')],
        [wallet(opening=2_000_000), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=0)])
    for width, theme in [(1440, 'light'), (1440, 'dark'), (390, 'light'), (320, 'dark')]:
        result.append((f'fi-target-{width}-{theme}', {'width': width, 'theme': theme, 'data': fi_data}, fi_target))
    contribution_data = document([
        *[entry(f'pay-{m}', 100_000, 'income', date=f'2026-{m}-01', category='Pemasukan') for m in ('07', '08', '09')],
        *fi_data['state']['entries'],
    ], [wallet(opening=2_000_000), wallet('usd', 'Synthetic dollar bank', currency='USD', opening=0)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'fi-contributions-{width}-{theme}', {'width': width, 'theme': theme, 'data': contribution_data}, fi_contributions))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'fi-investment-{width}-{theme}', {'width': width, 'theme': theme, 'data': fi_data}, fi_investment))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'fi-scenario-{width}-{theme}', {'width': width, 'theme': theme, 'data': fi_data}, fi_scenario))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'debts-{width}-{theme}', {'width': width, 'theme': theme, 'data': fi_data}, debts))
    safe_data = document([entry('pay', 1_000_000, 'income', date='2026-10-01')],
        [wallet(), wallet('cash', 'Synthetic cash', opening=500_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'safe-to-spend-{width}-{theme}', {'width': width, 'theme': theme, 'data': safe_data}, safe_to_spend))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'savings-goals-{width}-{theme}', {'width': width, 'theme': theme, 'data': safe_data}, savings_goals))
    card_data = document([
        entry('card-buy-1', 50_000, 'expense', wallet_id='card', date='2026-12-10', category='Belanja'),
        entry('card-buy-2', 15_000, 'expense', wallet_id='card', date='2026-12-18', category='Belanja'),
        entry('card-pay', 20_000, 'transfer', date='2026-12-19', toWalletId='card', toAmount=20_000),
    ], [wallet(opening=1_000_000), wallet('card', 'Synthetic card', opening=0)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'credit-cards-{width}-{theme}', {'width': width, 'theme': theme, 'data': card_data}, credit_cards))
    interest_data = document([
        entry('interest-1', 1_000, 'income', wallet_id='savings', date='2026-12-15', category='Bunga'),
    ], [wallet(opening=1_000_000), wallet('savings', 'Synthetic savings', opening=1_000_000), wallet('depo', 'Synthetic deposit', opening=500_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'wallet-interest-{width}-{theme}', {'width': width, 'theme': theme, 'data': interest_data}, wallet_interest))
    semester_data = document([
        entry('book-sept', 50_000, 'expense', date='2026-09-10', category='Buku'),
        entry('book-aug', 9_000, 'expense', date='2026-08-01', category='Buku'),
        entry('food-sept', 7_000, 'expense', date='2026-09-12', category='Makan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'semester-costs-{width}-{theme}', {'width': width, 'theme': theme, 'data': semester_data}, semester_costs))
    sources_data = document([
        entry('salary-oct', 80_000, 'income', date='2026-10-05', category='Gaji'),
        entry('salary-nov', 80_000, 'income', date='2026-11-05', category='Gaji'),
        entry('tip-oct', 10_000, 'income', date='2026-10-20', category='Tip'),
        entry('tip-nov', 30_000, 'income', date='2026-11-20', category='Tip'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'income-sources-{width}-{theme}', {'width': width, 'theme': theme, 'data': sources_data}, income_sources))
    reports_data = document([
        entry('rep-food', 30_000, 'expense', date='2026-11-03', category='Makan', note='Makan siang #kampus'),
        entry('rep-bus', 20_000, 'expense', date='2026-12-02', category='Transport', note='Bus'),
        entry('rep-pay', 90_000, 'income', date='2026-12-05', category='Gaji', note='Gaji'),
        entry('rep-old', 99_000, 'expense', date='2026-09-30', category='Makan', note='Lama'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'custom-reports-{width}-{theme}', {'width': width, 'theme': theme, 'data': reports_data}, custom_reports))
    scope_data = document([
        entry('scope-gift', 20_000, 'expense', date='2026-12-03', category='Belanja', note='Kado #pipit'),
        entry('scope-food', 15_000, 'expense', date='2026-12-05', category='Makan', wallet_id='ewallet', note='Makan #pipit'),
        entry('scope-bus', 5_000, 'expense', date='2026-12-06', category='Transport', wallet_id='ewallet', note='Bus'),
        entry('scope-old', 90_000, 'expense', date='2026-11-20', category='Belanja', note='Lama #pipit'),
    ], [wallet(opening=1_000_000), wallet('ewallet', 'Synthetic e-wallet', opening=500_000, kind='ewallet')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'scope-budgets-{width}-{theme}', {'width': width, 'theme': theme, 'data': scope_data}, scope_budgets))
    lock_data = document([
        entry('lock-oct', 40_000, 'expense', date='2026-10-12', category='Belanja', note='Buku Oktober sintetis'),
        entry('lock-nov', 25_000, 'expense', date='2026-11-10', category='Makan', note='Kopi November sintetis'),
        entry('lock-dec', 5_000, 'expense', date='2026-12-02', category='Makan', note='Roti Desember sintetis'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'month-locks-{width}-{theme}', {'width': width, 'theme': theme, 'data': lock_data}, month_locks))
    photo_data = document([entry('photo-coffee', 30_000, 'expense', date='2026-12-10', category='Makan', note='Kopi foto sintetis')], [wallet(opening=500_000)])
    for width, theme in [(1440, 'light'), (390, 'dark')]:
        result.append((f'photo-backup-{width}-{theme}', {'width': width, 'theme': theme, 'data': photo_data}, photo_backup))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'photo-attach-{width}-{theme}', {'width': width, 'theme': theme, 'data': photo_data}, photo_attach))
    place_data = document([entry(f'place-{n}', 25_000, 'expense', date=f'2026-12-0{n + 7}', category='Makan & minum', note='Kopi lokasi sintetis') for n in (1, 2)],
                          [wallet(opening=500_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'entry-places-{width}-{theme}', {'width': width, 'theme': theme, 'data': place_data}, entry_places))
    recap_data = document([
        entry('recap-oi', 500_000, 'income', date='2026-10-01', category='Gaji', note='Gaji Oktober sintetis'),
        entry('recap-o1', 150_000, 'expense', date='2026-10-05', category='Makan', note='Makan Oktober sintetis'),
        entry('recap-o2', 100_000, 'expense', date='2026-10-09', category='Transport', note='Transport Oktober sintetis'),
        entry('recap-ni', 550_000, 'income', date='2026-11-01', category='Gaji', note='Gaji November sintetis'),
        entry('recap-n1', 120_000, 'expense', date='2026-11-05', category='Makan', note='Makan November sintetis'),
        entry('recap-n2', 110_000, 'expense', date='2026-11-09', category='Transport', note='Transport November sintetis'),
        entry('recap-n3', 80_000, 'expense', date='2026-11-20', category='Hiburan', note='Hiburan November sintetis'),
        entry('recap-d1', 90_000, 'expense', date='2026-12-02', category='Makan', note='Makan Desember sintetis'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'monthly-recap-{width}-{theme}', {'width': width, 'theme': theme, 'data': recap_data}, monthly_recap))
    low_data = document([], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'low-point-{width}-{theme}', {'width': width, 'theme': theme, 'data': low_data}, low_point))
    worth_data = document([], [wallet(opening=1_000_000), wallet('cash', 'Synthetic cash', opening=50_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'net-worth-{width}-{theme}', {'width': width, 'theme': theme, 'data': worth_data}, net_worth))
    balance_data = document([
        entry('wb-in-1', 50_000, 'income', date='2026-08-10', category='Gaji'),
        entry('wb-out-1', 20_000, 'expense', date='2026-10-05', category='Belanja'),
        entry('wb-in-2', 30_000, 'income', date='2026-12-02', category='Gaji'),
    ], [wallet(opening=10_000), wallet('ewallet', 'Synthetic e-wallet', opening=5_000, kind='ewallet')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'wallet-balance-chart-{width}-{theme}', {'width': width, 'theme': theme, 'data': balance_data}, wallet_balance_chart))
    portfolio_data = document([], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'portfolio-{width}-{theme}', {'width': width, 'theme': theme, 'data': portfolio_data}, portfolio))
    # MW-214b: one purchase the form can fill from.
    use_data = document([entry('use-laptop', 450_000, 'expense', date='2026-11-20', category='Belanja')], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'cost-per-use-{width}-{theme}', {'width': width, 'theme': theme, 'data': use_data}, cost_per_use))
    spend_data = document([
        entry('snack-nov', 1_000, 'expense', date='2026-11-20', category='Makan & minum'),
        entry('snack', 2_000, 'expense', date='2026-12-02', category='Makan & minum'),
        entry('rent', 90_000, 'expense', date='2026-12-10', category='Rumah & sewa'),
        entry('shop', 5_000, 'expense', date='2026-12-14', category='Belanja'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'no-spend-{width}-{theme}', {'width': width, 'theme': theme, 'data': spend_data}, no_spend))
    due_data = document([], [wallet(opening=1_000_000), wallet('card', 'Synthetic card', opening=0)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'due-calendar-{width}-{theme}', {'width': width, 'theme': theme, 'data': due_data}, due_calendar))
    rate_data = document([
        entry('sr-in-11', 400_000, 'income', date='2026-11-01', category='Gaji'),
        entry('sr-out-11', 300_000, 'expense', date='2026-11-10', category='Belanja'),
        entry('sr-in-10', 200_000, 'income', date='2026-10-01', category='Gaji'),
        entry('sr-out-10', 250_000, 'expense', date='2026-10-10', category='Belanja'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'savings-rate-{width}-{theme}', {'width': width, 'theme': theme, 'data': rate_data}, savings_rate))
    icon_data = document([
        entry('shop-1', 2_350, 'expense', date='2026-12-03', category='Belanja'),
        entry('food-1', 1_210, 'expense', date='2026-12-08', category='Makan & minum'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'category-icons-{width}-{theme}', {'width': width, 'theme': theme, 'data': icon_data}, category_icons))
    trip_data = document([
        entry('trip-hotel', 15_000, 'expense', date='2026-10-10', category='Penginapan'),
        entry('trip-groceries', 3_000, 'expense', date='2026-10-11', category='Belanja'),
        entry('trip-meal', 2_000, 'expense', wallet_id='cash', date='2026-10-12', category='Makan'),
        entry('trip-souvenir', 2_500, 'expense', wallet_id='usd', date='2026-10-13', category='Oleh-oleh'),
        entry('trip-before', 1_000, 'expense', date='2026-10-09', category='Makan'),
        # MW-188b: a refund in the dates, and a ticket bought a few weeks before.
        entry('trip-refund', 500, 'income', date='2026-10-13', category='Pengembalian dana'),
        entry('trip-ticket', 4_000, 'expense', date='2026-09-20', category='Transportasi'),
        entry('trip-pay', 90_000, 'income', date='2026-10-11', category='Gaji'),
    ], [wallet(opening=1_000_000), wallet('cash', 'Synthetic cash', opening=50_000, kind='cash'),
        wallet('usd', 'Synthetic dollar bank', currency='USD', opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'events-trip-{width}-{theme}', {'width': width, 'theme': theme, 'data': trip_data}, events_trip))
    round_data = document([
        entry('buy-1', 2_350, 'expense', date='2026-12-03', category='Belanja'),
        entry('buy-2', 1_210, 'expense', date='2026-12-08', category='Belanja'),
        entry('old', 1_010, 'expense', date='2026-11-20', category='Belanja'),
        entry('pay', 1_234, 'income', date='2026-12-01'),
    ], [wallet(opening=1_000_000), wallet('saving', 'Synthetic savings', opening=0)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'round-up-{width}-{theme}', {'width': width, 'theme': theme, 'data': round_data}, round_up))
    pay_data = document([
        entry('pay-old', 9_000, 'expense', date='2026-11-24', category='Makan'),
        entry('pay-meal', 6_000, 'expense', date='2026-11-26', category='Makan'),
        entry('pay-fun', 1_000, 'expense', date='2026-12-10', category='Hiburan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'pay-period-{width}-{theme}', {'width': width, 'theme': theme, 'data': pay_data}, pay_period))
    same_day_data = document([
        entry('nov-early', 1_000, 'expense', date='2026-11-05', category='Makan'),
        entry('nov-pay', 6_000, 'income', date='2026-11-10', category='Gaji'),
        entry('nov-late', 4_000, 'expense', date='2026-11-20', category='Makan'),
        entry('dec-early', 2_000, 'expense', date='2026-12-03', category='Makan'),
    ], [wallet(opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark')]:
        result.append((f'same-day-last-month-{width}-{theme}', {'width': width, 'theme': theme, 'data': same_day_data}, same_day_last_month))
    split_data = document([
        entry('salary', 1_000_000, 'income', date='2026-12-01', category='Gaji'),
        entry('bonus', 300_000, 'income', date='2026-12-05', category='Bonus', note='Bonus sintetis'),
    ], [wallet(), wallet('cash', 'Synthetic cash', opening=50_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'pay-split-{width}-{theme}', {'width': width, 'theme': theme, 'data': split_data}, pay_split))
    rollover_data = document([
        entry('nov-food', 70_000, 'expense', date='2026-11-10', category='Makan'),
        entry('nov-ride', 65_000, 'expense', date='2026-11-12', category='Transport'),
        entry('dec-food', 20_000, 'expense', date='2026-12-03', category='Makan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'budget-rollover-{width}-{theme}', {'width': width, 'theme': theme, 'data': rollover_data}, budget_rollover))
    needs_data = document([
        entry('pay', 1_000_000, 'income', date='2026-12-01', category='Gaji'),
        entry('rent', 400_000, 'expense', date='2026-12-02', category='Sewa'),
        entry('food', 150_000, 'expense', date='2026-12-05', category='Makan'),
        entry('fun', 100_000, 'expense', date='2026-12-07', category='Hiburan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (820, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'needs-wants-{width}-{theme}', {'width': width, 'theme': theme, 'data': needs_data}, needs_wants))
    suggest_data = document([
        entry('sep-food', 30_000, 'expense', date='2026-09-10', category='Makan'),
        entry('oct-food', 60_000, 'expense', date='2026-10-10', category='Makan'),
        entry('nov-food', 90_000, 'expense', date='2026-11-10', category='Makan'),
        entry('nov-ride', 9_000, 'expense', date='2026-11-12', category='Transport'),
        entry('dec-food', 20_000, 'expense', date='2026-12-03', category='Makan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'budget-suggest-{width}-{theme}', {'width': width, 'theme': theme, 'data': suggest_data}, budget_suggest))
    last_year_data = document([
        entry('ly-pay', 10_000, 'income', date='2025-12-05', category='Pemasukan'),
        entry('ly-food', 2_000, 'expense', date='2025-12-10', category='Makan'),
        entry('ly-late', 5_000, 'expense', date='2025-12-20', category='Makan'),
        entry('now-pay', 12_000, 'income', date='2026-12-03', category='Pemasukan'),
        entry('now-food', 3_000, 'expense', date='2026-12-08', category='Makan')], [wallet(opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'last-year-purpose-{width}-{theme}', {'width': width, 'theme': theme, 'data': last_year_data}, last_year_purpose))
    unusual_data = document([
        *[entry(f'meal-{i}', amount, 'expense', date=date, category='Makan') for i, (date, amount) in enumerate(
            [('2026-10-01', 5_000), ('2026-10-15', 4_000), ('2026-11-01', 6_000), ('2026-11-10', 5_000), ('2026-11-20', 4_500)])],
        entry('big', 21_000, 'expense', date='2026-12-05', category='Makan', note='Restoran sintetis'),
        entry('fine', 14_000, 'expense', date='2026-12-06', category='Makan'),
        entry('later', 90_000, 'expense', date='2026-12-20', category='Makan')], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'unusual-{width}-{theme}', {'width': width, 'theme': theme, 'data': unusual_data}, unusual_spending))
    daily_data = document([
        entry('sep', 30_000, 'expense', date='2026-09-10', category='Makan'),
        entry('oct', 31_000, 'expense', date='2026-10-10', category='Makan'),
        entry('nov', 30_000, 'expense', date='2026-11-10', category='Makan'),
        entry('dec', 24_000, 'expense', date='2026-12-02', category='Makan'),
        entry('later', 99_000, 'expense', date='2026-12-20', category='Makan'),
        entry('pay', 50_000, 'income', date='2026-12-01', category='Pemasukan')], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'daily-cost-{width}-{theme}', {'width': width, 'theme': theme, 'data': daily_data}, daily_cost))
    income_data = document([
        entry('sal-sep', 30_000, 'income', date='2026-09-25', category='Pemasukan', note='Gaji Contoh'),
        entry('sal-oct', 30_000, 'income', date='2026-10-25', category='Pemasukan', note='Gaji Contoh'),
        entry('sal-nov', 30_000, 'income', date='2026-11-25', category='Pemasukan', note='Gaji Contoh'),
        entry('sale', 6_000, 'income', date='2026-11-03', category='Pemasukan', note='Jual barang bekas'),
        entry('spend', 12_000, 'expense', date='2026-12-02', category='Makan')], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'income-forecast-{width}-{theme}', {'width': width, 'theme': theme, 'data': income_data}, income_forecast))
    for width, height, theme in [(1180, 820, 'light'), (1440, 1000, 'dark'), (820, 1180, 'light'), (390, 844, 'dark')]:
        result.append((f'overview-two-columns-{width}-{theme}', {'width': width, 'height': height, 'theme': theme, 'data': recurring_data}, overview_two_columns))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'upcoming-{width}-{theme}', {'width': width, 'theme': theme, 'data': safe_data}, upcoming))
    watch_data = document([
        entry('canteen-bank', 15_000, 'expense', date='2026-12-02', category='Makan', note='Makan siang KANTIN sintetis'),
        entry('canteen-cash', 10_000, 'expense', wallet_id='cash', date='2026-12-09', category='Makan', note='kantin sintetis'),
        entry('canteen-old', 90_000, 'expense', date='2026-11-20', category='Makan', note='kantin sintetis'),
        entry('delivery', 40_000, 'expense', date='2026-12-10', category='Makan', note='GoFood sintetis'),
    ], [wallet(opening=1_000_000), wallet('cash', 'Synthetic cash', opening=50_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'merchant-watch-{width}-{theme}', {'width': width, 'theme': theme, 'data': watch_data}, merchant_watch))
    places_data = document([
        entry('canteen-old', 18_000, 'expense', date='2025-11-20', category='Makan', note='Kantin sintetis'),
        entry('canteen-now', 12_000, 'expense', wallet_id='cash', date='2026-12-09', category='Makan', note='kantin sintetis'),
        *[entry(f'place-{i}', 1_000 * (12 - i), 'expense', date='2026-12-01', category='Belanja', note=f'Toko sintetis {chr(65 + i)}')
          for i in range(11)],
        entry('unnamed', 500, 'expense', date='2026-12-02', category='Belanja', note='0000 1234'),
    ], [wallet(opening=1_000_000), wallet('cash', 'Synthetic cash', opening=50_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'top-merchants-{width}-{theme}', {'width': width, 'theme': theme, 'data': places_data}, top_merchants))
    minimum_data = document([
        entry('min-shop', 20_000, 'expense', date='2026-12-02', category='Belanja'),
    ], [wallet(opening=300_000), wallet('cash', 'Synthetic cash', opening=5_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'wallet-minimum-{width}-{theme}', {'width': width, 'theme': theme, 'data': minimum_data}, wallet_minimum))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'friend-splits-{width}-{theme}', {'width': width, 'theme': theme, 'data': safe_data}, friend_splits))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'work-hours-{width}-{theme}', {'width': width, 'theme': theme, 'data': round_data}, work_hours))
    fund_data = document([
        entry(f'spend-{month}', 50_000, 'expense', date=f'2026-{month}-10', category='Belanja') for month in ('09', '10', '11')
    ], [wallet(opening=1_000_000), wallet('savings', 'Synthetic savings', opening=150_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'emergency-fund-{width}-{theme}', {'width': width, 'theme': theme, 'data': fund_data}, emergency_fund))
    inflation_rows = []
    for place, category, before, after in [('Synthetic coffee', 'Makan', 3_000, 3_300), ('Synthetic bakery', 'Makan', 5_000, 5_500),
                                           ('Synthetic ride', 'Transport', 2_000, 2_400)]:
        slug = place.split()[1]
        inflation_rows.append({**entry(f'{slug}-2025', before, 'expense', date='2025-10-10', category=category), 'note': place})
        inflation_rows.append({**entry(f'{slug}-2026', after, 'expense', date='2026-10-10', category=category), 'note': place})
    inflation_data = document(inflation_rows, [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'personal-inflation-{width}-{theme}', {'width': width, 'theme': theme, 'data': inflation_data}, personal_inflation))
    weekly_data = document([
        entry('week-p1', 10_000, 'expense', date='2026-12-07', category='Makan', note='Synthetic cafe'),
        entry('week-p2', 10_000, 'expense', date='2026-12-08', category='Makan', note='Synthetic cafe'),
        entry('week-n1', 15_000, 'expense', date='2026-12-14', category='Makan', note='Synthetic cafe'),
        entry('week-n2', 9_000, 'expense', date='2026-12-15', category='Makan', note='Synthetic cafe'),
        entry('week-n3', 40_000, 'expense', date='2026-12-16', category='Belanja', note='Synthetic shop'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'weekly-recap-{width}-{theme}', {'width': width, 'theme': theme, 'data': weekly_data}, weekly_recap))
    kakeibo_data = document([
        entry('kak-nov', 5_000, 'expense', date='2026-11-20', category='Makan'),
        entry('kak-pay', 200_000, 'income', date='2026-12-01', category='Gaji'),
        entry('kak-meal', 30_000, 'expense', date='2026-12-03', category='Makan'),
        entry('kak-coffee', 12_000, 'expense', date='2026-12-05', category='Kopi'),
    ], [wallet(opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'kakeibo-{width}-{theme}', {'width': width, 'theme': theme, 'data': kakeibo_data}, kakeibo))
    rules_data = document([
        entry('coffee-old', 3_000, 'expense', date='2026-12-15', category='Kopi'),
        entry('coffee-1', 3_000, 'expense', date='2026-12-16', category='Kopi'),
        entry('coffee-2', 2_500, 'expense', date='2026-12-16', category='Kopi'),
        entry('meal', 9_000, 'expense', date='2026-12-16', category='Makan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'save-rules-{width}-{theme}', {'width': width, 'theme': theme, 'data': rules_data}, save_rules))
    challenge_data = document([entry('meal', 1_000, 'expense', date='2026-12-10', category='Makan')], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'challenge-52-{width}-{theme}', {'width': width, 'theme': theme, 'data': challenge_data}, challenge_52))
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'simple-overview-{width}-{theme}', {'width': width, 'theme': theme, 'data': challenge_data}, simple_overview))
    for width, theme in [(1440, 'light'), (390, 'dark')]:
        result.append((f'profiles-{width}-{theme}', {'width': width, 'theme': theme, 'data': challenge_data}, profiles))
    targets_data = document([
        entry('sep-meal', 30_000, 'expense', date='2026-09-12', category='Makan'),
        entry('oct-meal', 30_000, 'expense', date='2026-10-12', category='Makan'),
        entry('nov-meal', 30_000, 'expense', date='2026-11-12', category='Makan'),
        entry('nov-coffee', 2_000, 'expense', date='2026-11-13', category='Kopi'),
        entry('dec-meal', 13_000, 'expense', date='2026-12-10', category='Makan'),
    ], [wallet(opening=1_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'saving-targets-{width}-{theme}', {'width': width, 'theme': theme, 'data': targets_data}, saving_targets))
    range_data = document([
        entry('range-early', 1_500, 'expense', date='2026-11-20', category='Makan', note='Range early'),
        entry('range-middle', 4_000, 'expense', date='2026-12-03', category='Makan', note='Range middle'),
        entry('range-large', 12_000, 'expense', date='2026-12-10', category='Makan', note='Range large'),
    ], [wallet(opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'history-range-{width}-{theme}', {'width': width, 'theme': theme, 'data': range_data}, history_range))
    sub_data = document([
        entry('sub-kopi', 3_000, 'expense', date='2026-12-03', category='Makan & minum', note='Sub kopi'),
        entry('sub-siang', 9_000, 'expense', date='2026-12-05', category='Makan & minum', note='Sub siang'),
        entry('sub-polos', 4_000, 'expense', date='2026-12-07', category='Makan & minum', note='Sub polos'),
    ], [wallet(opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'subcategories-{width}-{theme}', {'width': width, 'theme': theme, 'data': sub_data}, subcategories))
    split_data = document([
        entry('split-receipt', 38_000, 'expense', date='2026-12-08', category='Belanja', note='Struk pasar'),
    ], [wallet(opening=100_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'receipt-split-{width}-{theme}', {'width': width, 'theme': theme, 'data': split_data}, receipt_split))
    exclusion_data = document([
        entry('laptop', 900_000, 'expense', date='2026-12-08', category='Elektronik', note='Laptop contoh'),
        entry('food', 40_000, 'expense', date='2026-12-09', category='Makan', note='Makan contoh'),
    ], [wallet(opening=2_000_000)])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'report-exclusion-{width}-{theme}', {'width': width, 'theme': theme, 'data': exclusion_data}, report_exclusion))
    tidy_data = document([
        entry('twin-a', 2_500, 'expense', date='2026-12-10', category='Makan', note='Kopi kembar'),
        entry('twin-b', 2_500, 'expense', date='2026-12-10', category='Makan', note='Kopi kembar'),
        entry('later', 1_000, 'expense', date='2027-12-01', category='Makan', note='Salah tahun'),
        entry('cash-out', 4_000, 'expense', date='2026-12-05', category='Makan', note='Belanja e-wallet', wallet_id='ewallet'),
    ], [wallet(opening=100_000), wallet('ewallet', 'Synthetic ewallet', opening=0, kind='ewallet')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'tidy-check-{width}-{theme}', {'width': width, 'theme': theme, 'data': tidy_data}, tidy_check))
    week_data = document([
        entry('week-sunday', 9_000, 'expense', date='2026-12-13', category='Makan'),
        entry('week-monday', 12_000, 'expense', date='2026-12-14', category='Makan'),
        entry('week-wednesday', 8_000, 'expense', date='2026-12-16', category='Transport'),
        entry('week-cash', 7_000, 'expense', date='2026-12-16', wallet_id='cash', category='Makan'),
        entry('week-thursday', 5_000, 'expense', date='2026-12-17', category='Makan'),
    ], [wallet(opening=100_000), wallet('cash', 'Synthetic cash', opening=50_000, kind='cash')])
    for width, theme in [(1440, 'light'), (390, 'dark'), (320, 'light')]:
        result.append((f'weekly-budget-{width}-{theme}', {'width': width, 'theme': theme, 'data': week_data}, weekly_budget))
    for outflow in ('movement', 'legacy-cash'):
        result.append((f'monthly-fifo-{outflow}', {'data': monthly_age_fixture(outflow)}, monthly_age_in_overview_and_recap))
    recap_data = document([
        entry('salary', 1_234_567, 'income', date='2026-11-01'),
        entry('buy', 98_765, 'expense', date='2026-12-01', category='Kategori Sintetis', note='Toko Sintetis'),
        entry('last', 10_000, 'expense', date='2026-12-31', note='Toko Lain'),
    ], [wallet(), wallet('usd', 'Synthetic dollar bank', currency='USD')])
    for width in [390, 1440]:
        for theme in ['light', 'dark']:
            result.append((f'recap-2026-{width}-{theme}', {'data': recap_data, 'width': width, 'theme': theme}, recap_2026))
    for width in [320, 390]:
        for theme in ['dark', 'light']:
            result.append((f'visual-{width}-{theme}', {'width': width, 'theme': theme}, visual))
    fold_data = document([entry('spend', 250, 'expense', wallet_id='second')],
        [wallet(), wallet('second', 'Synthetic second bank', opening=20_000)])
    for width, height, demo in [(320, 568, True), (390, 844, True), (375, 667, False)]:
        result.append((f'first-fold-{width}x{height}', {'width': width, 'height': height,
            'data': {**fold_data, 'demo': demo}}, first_fold))
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--url', default=os.environ.get('UANGKU_TEST_URL', 'http://127.0.0.1:4180'))
    parser.add_argument('--only', default='')
    args = parser.parse_args(); args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    build, results = assert_production_url(args.url), []
    with sync_playwright() as pw:
        browser = launch_browser(pw); version = browser.version
        try:
            for name, options, run in cases():
                if args.only and args.only not in name:
                    continue
                began, case = time.monotonic(), None
                result = {'name': name, 'status': 'failed'}
                try:
                    assert assert_production_url(args.url) == build, 'Build changed during suite'
                    case = Case(browser, args, name, **options); run(case)
                    assert not case.errors, case.errors
                    result['status'] = 'passed'
                except Exception as error:
                    result.update(error=str(error), traceback=traceback.format_exc())
                    if case:
                        result['events'] = recent_events(case.page)
                    if case:
                        try:
                            case.page.screenshot(path=str(args.output / f'{name}-failure.png'), full_page=True)
                        except Exception:
                            pass
                finally:
                    if case:
                        result.update(exact_financial_byte_comparisons=case.byte_checks,
                            source_semantic_invariance_checks=case.semantic_checks,
                            page_errors=case.errors, contrasts=case.contrasts)
                        case.context.close()
                result['seconds'] = round(time.monotonic() - began, 3)
                results.append(result)
                print(compact({key: value for key, value in result.items()
                               if key not in ['traceback', 'contrasts']}), flush=True)
        finally:
            browser.close()
    final = {'passed': False}
    try:
        final = {'passed': assert_production_url(args.url) == build}
    except Exception as error:
        final['error'] = str(error)
    report = {'synthetic_only': True, 'fresh_contexts': True,
        'browser_version': version, 'dist_sha256': build, 'url': args.url,
        'scope': 'Chromium automated desktop and mobile emulation; no physical device or manual screen reader claim',
        'contrast_scope': 'Visible solid foreground/background and selected control samples; gradients and disabled controls excluded',
        'final_build_identity': final, 'results': results,
        'passed': bool(results) and all(row['status'] == 'passed' for row in results) and final['passed']}
    (args.output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(compact({'passed': sum(row['status'] == 'passed' for row in results),
                   'failed': sum(row['status'] != 'passed' for row in results), 'dist_sha256': build}), flush=True)
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
