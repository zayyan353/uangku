"""Synthetic production-browser coverage for categories and local literal rules.

No personal statement or financial backup is read. Each case uses a fresh browser
context; source metadata is created through the real synthetic XLSX import UI.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import time
import traceback
from urllib.parse import urlsplit
from xml.sax.saxutils import escape
from zipfile import ZipFile, ZIP_DEFLATED

from browser_support import (assert_production_url, backup_action, install_playwright_path,
                             launch_browser, new_page, read_document, stored_document)
install_playwright_path()
from playwright.sync_api import sync_playwright, expect
from theme_browser import TEXT_CONTRAST_JS, CONTROL_CONTRAST_JS

FINANCE = 'uangku:v1'
SETTINGS = 'uangku:categories:v1'
BUDGETS = 'uangku:budgets:v1'
TOTALS = 'uangku:budget-total:v1'
UNCAT = 'Belum dikategorikan'


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def settings_fixture():
    return {'version': 1, 'keywordPackVersion': 4,
            'names': [UNCAT, 'Bahan makanan', 'Makan & minum', 'Transportasi',
                      'Kesehatan', 'Pendidikan', 'Kategori lama'],
            'rules': [
                {'id': 'bim', 'keyword': 'BİM', 'category': 'Bahan makanan', 'mode': 'auto'},
                {'id': 'eczane', 'keyword': 'ECZANESİ', 'category': 'Kesehatan', 'mode': 'auto'},
                {'id': 'uber', 'keyword': 'UBER', 'category': 'Transportasi', 'mode': 'suggest'},
                {'id': 'conflict-a', 'keyword': 'KEDAI', 'category': 'Makan & minum', 'mode': 'auto'},
                {'id': 'conflict-b', 'keyword': 'KEDAI ALPHA', 'category': 'Transportasi', 'mode': 'auto'},
                {'id': 'historical', 'keyword': 'WARISAN', 'category': 'Kategori lama', 'mode': 'auto'},
            ]}


def fixture(empty=False):
    def entry(id_, note, category=UNCAT, type_='expense', amount=2000, **extra):
        return {'id': id_, 'date': '2026-10-31', 'type': type_, 'walletId': 'bank',
                'amount': amount, 'category': category, 'note': note, **extra}
    entries = [] if empty else [
        entry('auto', 'POS BİM MARKET 123'),
        entry('pending', 'POS ECZANESİ HEALTH 456', type_='unreviewed', amount=-1000),
        entry('suggest', 'POS UBER TRIP 789'),
        entry('conflict', 'POS KEDAI ALPHA 987'),
        entry('unknown', 'POS UNKNOWN QRS 654'),
        entry('manual', 'POS MİGROS MANUAL', 'Pendidikan'),
        entry('historical', 'Historical category retained', 'Kategori lama'),
        entry('transfer', 'POS BİM transfer protected', '', 'transfer', 100,
              toWalletId='cash', toAmount=100),
        entry('adjustment', 'POS BİM adjustment protected', '', 'adjustment', 50),
    ]
    return {'app': 'uangku', 'version': 1, 'demo': False, 'state': {'version': 1,
            'wallets': [{'id': 'bank', 'name': 'Synthetic Ziraat', 'currency': 'TRY',
                         'kind': 'bank', 'openingBalance': 100_000 if not empty else 0},
                        {'id': 'cash', 'name': 'Synthetic second bank', 'currency': 'TRY',
                         'kind': 'bank', 'openingBalance': 0}], 'entries': entries}}


def nav(page, label):
    # MW-176: right after page.reload() neither navigation exists yet, and a bare is_visible() then picked the
    # mobile one on a desktop viewport (local WebKit, merchant-rule-capacity/-protected). Wait for one first.
    expect(page.locator('.sidebar:visible, .mobile-nav:visible').first).to_be_visible()
    scope = page.locator('.sidebar' if page.locator('.sidebar').is_visible() else '.mobile-nav')
    scope.get_by_role('button', name=re.compile('^' + re.escape(label) + r'(?:\s+\d+)?$')).click()


def without_categories(data):
    result = copy.deepcopy(data)
    for entry in result['state']['entries']:
        entry.pop('category', None)
    for annotation in result.get('metadata', {}).get('annotations', []):
        annotation.pop('category', None)
    return result


class Case:
    def __init__(self, browser, args, name, *, width=1440, theme='light', empty=False, initial=None):
        self.args, self.name, self.width = args, name, width
        self.errors, self.contrasts = [], []
        self.byte_comparisons, self.semantic_comparisons = 0, 0
        self.raw = compact(initial if initial is not None else fixture(empty))
        self.settings_raw = compact(settings_fixture())
        parts = urlsplit(args.url)
        self.context = browser.new_context(
            viewport={'width': width, 'height': 1000 if width > 600 else 844},
            is_mobile=width < 600, has_touch=width < 600, color_scheme=theme,
            timezone_id='Europe/Istanbul', accept_downloads=True,
            storage_state={'cookies': [], 'origins': [{'origin': f'{parts.scheme}://{parts.netloc}',
                'localStorage': [{'name': FINANCE, 'value': self.raw},
                    {'name': SETTINGS, 'value': self.settings_raw},
                    {'name': 'uangku:theme:v1', 'value': theme},
                    {'name': 'uangku:preferences:v1', 'value': compact({'currency': 'TRY', 'lastWallets': {'TRY': 'bank'}})}]}]})
        self.page = self.new_page()
        self.page.goto(args.url, wait_until='networkidle')
        expect(self.page.get_by_label('Tema tampilan', exact=True)).to_be_visible()
        self.before_preferences = self.page.evaluate("localStorage.getItem('uangku:preferences:v1')")
        nav(self.page, 'Transaksi')

    def new_page(self):
        page = new_page(self.context)
        page.set_default_timeout(12_000)
        page.on('pageerror', lambda error: self.errors.append(str(error)))
        return page

    def unchanged(self, raw=None):
        assert self.page.evaluate('(key)=>localStorage.getItem(key)', FINANCE) == (self.raw if raw is None else raw), 'Settings action changed financial storage'
        assert self.page.evaluate("localStorage.getItem('uangku:preferences:v1')") == self.before_preferences
        self.byte_comparisons += 1

    def manager(self, page=None):
        page = page or self.page
        page.get_by_role('button', name='Kelola kategori', exact=True).click()
        dialog = page.get_by_role('dialog', name='Kelola kategori', exact=True)
        expect(dialog).to_be_visible()
        return dialog

    def add_name(self, dialog, name):
        dialog.get_by_role('tab', name=re.compile('^Kategori')).click()
        dialog.get_by_label('Nama kategori baru', exact=True).fill(name)
        dialog.get_by_role('button', name='Tambah kategori', exact=True).click()
        expect(dialog.locator('.category-manager-names li').filter(has_text=name)).to_have_count(1)

    def add_rule(self, dialog, keyword, category, mode='auto'):
        dialog.get_by_role('tab', name=re.compile('^Aturan')).click()
        dialog.get_by_label('Kata kunci aturan baru', exact=True).fill(keyword)
        dialog.get_by_label('Kategori aturan baru', exact=True).select_option(category)
        dialog.get_by_label('Mode aturan baru', exact=True).select_option(mode)
        dialog.get_by_role('button', name='Tambah aturan', exact=True).click()

    def save_manager(self, dialog):
        dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
        expect(dialog).to_have_count(0)

    def capture(self, state):
        page = self.page
        page.evaluate('''async()=>{await Promise.all(document.getAnimations().filter(a=>
            a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));}''')
        body = page.locator('[role=dialog] .modal-body')
        extent = body.evaluate('(el)=>Math.max(0,el.scrollHeight-el.clientHeight)')
        for offset in sorted(set([0, round(extent / 2), extent])):
            body.evaluate('(el,y)=>el.scrollTop=y', offset)
            for kind, script in [('text', TEXT_CONTRAST_JS), ('controls', CONTROL_CONTRAST_JS)]:
                report = page.evaluate(script)
                report.update({'state': state, 'kind': kind, 'scroll_offset': offset})
                self.contrasts.append(report)
                assert not report['failures'], report['failures'][:10]
        body.evaluate('(el)=>el.scrollTop=0')
        assert not page.evaluate('document.documentElement.scrollWidth>innerWidth+1'), state + ': page overflow'
        assert not page.get_by_role('dialog').evaluate('(el)=>el.scrollWidth>el.clientWidth+1'), state + ': dialog overflow'
        page.screenshot(path=str(self.args.output / f'{self.name}-{state}.png'))


def category_unload(case):
    """A field awaiting Tambah or Terapkan survives in this form only."""
    dialog = case.manager()

    def warns():
        return case.page.evaluate("() => !window.dispatchEvent(new Event('beforeunload', {cancelable: true}))")

    name = dialog.get_by_label('Nama kategori baru', exact=True)
    name.fill('Synthetic pending name')
    assert warns(), 'Unapplied category name did not warn'
    name.fill('')
    dialog.get_by_role('button', name='Ganti nama kategori Transportasi', exact=True).click()
    rename = dialog.get_by_label('Nama baru untuk kategori Transportasi', exact=True)
    assert not warns(), 'Untouched rename warned'
    rename.fill('Synthetic pending rename')
    assert warns(), 'Unapplied rename did not warn'
    rename.press('Escape')
    dialog.get_by_role('tab', name=re.compile('^Aturan')).click()
    dialog.get_by_label('Cari aturan', exact=True).fill('Synthetic search')
    assert not warns(), 'Rule search warned'
    keyword = dialog.get_by_label('Kata kunci aturan baru', exact=True)
    keyword.fill('Synthetic pending keyword')
    assert warns(), 'Unapplied keyword did not warn'
    keyword.fill('')
    assert not warns(), 'Cleared input still warned'
    case.unchanged()


def download_link_lifetime(case, *, settings):
    page = case.page
    if settings:
        dialog = case.manager()
        dialog.get_by_role('tab', name='Berkas', exact=True).click()
        button = dialog.get_by_role('button', name='Ekspor pengaturan kategori', exact=True)
    else:
        button = backup_action(page, 'Cadangkan semuanya')
    # Freeze time before clicking so browser scheduling cannot move either boundary.
    page.clock.pause_at('2026-10-31T12:10:00Z')
    with page.expect_download() as pending:
        button.evaluate('(button) => button.click()')
    download = pending.value
    path = case.args.output / download.suggested_filename
    download.save_as(path)
    read_blob = """async url => {
      try { return await (await fetch(url)).text(); } catch { return null; }
    }"""
    page.clock.fast_forward(59_999)
    assert page.evaluate(read_blob, download.url) == path.read_text(encoding='utf-8'), 'Download link expired before 60 seconds'
    page.clock.fast_forward(1)
    assert page.evaluate(read_blob, download.url) is None, 'Download link still available after 60 seconds'
    case.unchanged()


SHARE_STUB = """(() => {
  // Synthetic share sheet: accepts one JSON file, records what it was given, and fails on request.
  window.__uangkuShares = [];
  const canShare = data => !!data && Array.isArray(data.files) && data.files.length === 1
    && data.files[0].type === 'application/json' && data.files[0].name.endsWith('.json');
  const share = async data => {
    const mode = sessionStorage.getItem('synthetic-share-mode') || 'ok';
    if (mode === 'gesture') sessionStorage.setItem('synthetic-share-mode', 'ok');
    if (mode !== 'ok') throw new DOMException('synthetic', mode === 'gesture' ? 'NotAllowedError' : mode === 'cancel' ? 'AbortError' : 'DataError');
    const file = data.files[0];
    window.__uangkuShares.push({ name: file.name, type: file.type, text: await file.text() });
  };
  for (const [name, value] of [['canShare', canShare], ['share', share]])
    Object.defineProperty(Navigator.prototype, name, { configurable: true, writable: true, value });
})()"""


def share_backup(case):
    """MW-105c: where the browser can share a JSON file, the account menu offers the full backup to the share sheet."""
    page = case.page
    label, marker = 'Bagikan / simpan ke Files', "localStorage.getItem('uangku:last-backup:v1')"
    menu = page.get_by_role('button', name='Menu akun', exact=True)
    offer = page.get_by_role('button', name=label, exact=True)
    toast = page.locator('.toast')
    downloads = []
    page.on('download', lambda item: downloads.append(item))

    def choose(mode):
        page.evaluate("mode => sessionStorage.setItem('synthetic-share-mode', mode)", mode)
        menu.click()
        offer.click()
        expect(offer).to_have_count(0)

    if not page.evaluate("typeof navigator.canShare === 'function' && typeof navigator.share === 'function'"):
        menu.click()
        expect(page.get_by_role('button', name='Cadangkan semuanya', exact=True).last).to_be_visible()
        expect(offer).to_have_count(0)
        page.keyboard.press('Escape')
    case.context.add_init_script(SHARE_STUB)
    page.reload(wait_until='networkidle')
    expect(page.get_by_label('Tema tampilan', exact=True)).to_be_visible()
    assert page.evaluate(marker) is None

    choose('cancel')
    expect(toast).to_contain_text('Berbagi dibatalkan')
    assert page.evaluate(marker) is None, 'A cancelled share was recorded as a backup'
    choose('refuse')
    expect(toast).to_contain_text('Cadangan belum dapat dibagikan dari browser ini.')
    assert page.evaluate(marker) is None, 'A refused share was recorded as a backup'
    assert page.evaluate('window.__uangkuShares.length') == 0

    # The first tap is used up: the toast offers the same file again from a fresh tap.
    choose('gesture')
    expect(toast).to_contain_text('Cadangan siap dibagikan.')
    assert page.evaluate(marker) is None
    again = toast.get_by_role('button', name='Bagikan sekarang', exact=True)
    box, viewport = again.bounding_box(), page.viewport_size
    assert box and box['x'] >= 0 and box['x'] + box['width'] <= viewport['width'], 'Share button leaves the screen'
    again.click()
    expect(toast).to_contain_text(re.compile(r'Cadangan lengkap dibagikan sebagai uangku-lengkap-\d{4}-\d{2}-\d{2}-\d{4}\.json\.'))
    shares = page.evaluate('window.__uangkuShares')
    assert len(shares) == 1 and shares[0]['type'] == 'application/json'
    assert re.fullmatch(r'uangku-lengkap-\d{4}-\d{2}-\d{2}-\d{4}\.json', shares[0]['name'])
    shared = json.loads(shares[0]['text'])
    assert shared['app'] == 'uangku-full-backup' and shared['version'] == 1
    assert json.loads(page.evaluate(marker))['fingerprint']
    menu.click()
    expect(page.get_by_test_id('last-backup-menu')).not_to_have_text('Cadangan terakhir: belum ada')
    page.keyboard.press('Escape')
    assert not downloads, 'Sharing also started a download'

    # The ordinary download is still there and carries the same file.
    with page.expect_download() as pending:
        backup_action(page, 'Cadangkan semuanya').click()
    path = case.args.output / f'{case.name}-{pending.value.suggested_filename}'
    pending.value.save_as(path)
    assert path.read_text(encoding='utf-8') == shares[0]['text'], 'Shared backup differs from the downloaded one'
    assert page.evaluate('window.__uangkuShares.length') == 1
    case.unchanged()


def check_backup_file(case):
    """MW-105d: "Uji file cadangan" reads a saved backup, reports on it and writes nothing."""
    page = case.page
    menu = page.get_by_role('button', name='Menu akun', exact=True)
    result = page.get_by_test_id('backup-check')
    dialog = page.get_by_role('dialog', name='Hasil uji file cadangan', exact=True)
    snapshot = "JSON.stringify(Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)]))"

    def download(name):
        with page.expect_download() as pending:
            backup_action(page, name).click()
        path = case.args.output / f'{case.name}-{pending.value.suggested_filename}'
        pending.value.save_as(path)
        return path

    def check(path, expected, state):
        before = page.evaluate(snapshot)
        menu.click()
        with page.expect_file_chooser() as chooser:
            page.get_by_role('button', name='Uji file cadangan', exact=True).click()
        chooser.value.set_files(str(path))
        expect(dialog).to_be_visible()
        expect(result).to_have_attribute('data-result', expected)
        expect(page.get_by_test_id('backup-check-file')).to_have_text(Path(path).name)
        expect(result).to_contain_text('File hanya dibaca')
        case.capture(state)
        text = result.inner_text()
        dialog.get_by_role('button', name='Tutup', exact=True).last.click()
        expect(dialog).to_have_count(0)
        assert page.evaluate(snapshot) == before, state + ': checking a file changed browser storage'
        case.unchanged()
        return text

    full = download('Cadangkan semuanya')
    text = check(full, 'identical', 'check-identical')
    assert 'File ini terbaca dan bisa dipakai untuk memulihkan.' in text and 'sama persis dengan catatan dan pengaturan' in text, text
    assert not result.count()

    ledger_only = download('Cadangkan transaksi saja')
    text = check(ledger_only, 'identical', 'check-ledger-only')
    assert 'Cadangan transaksi saja' in text and 'Pengaturan kategori tidak ada di file ini.' in text, text

    # The same records with other category settings: present on both sides, but not the same content.
    edited = json.loads(full.read_text(encoding='utf-8'))
    edited['categorySettings']['names'].append('Tambahan uji sintetis')
    other = case.args.output / f'{case.name}-pengaturan-berbeda-nama-file-yang-sangat-panjang-tanpa-spasi-supaya-teruji.json'
    other.write_text(compact(edited), encoding='utf-8')
    text = check(other, 'different', 'check-different')
    assert 'tidak sama persis' in text, text
    expect(page.locator('.toast')).to_have_count(0)

    broken = case.args.output / f'{case.name}-rusak.json'
    broken.write_text(full.read_text(encoding='utf-8')[:-25], encoding='utf-8')
    text = check(broken, 'unreadable', 'check-unreadable')
    assert 'File ini tidak lolos uji.' in text and 'bukan cadangan Uangku yang bisa dibaca' in text, text

    # Nothing was restored: the restore dialog never opened and the page still shows the same records.
    expect(page.get_by_role('dialog')).to_have_count(0)
    case.unchanged()


def manager_lifecycle(case):
    p = case.page
    dialog = case.manager()
    assert dialog.get_by_role('button', name='Hapus kategori ' + UNCAT, exact=True).count() == 0
    case.add_name(dialog, 'Kopi pribadi')
    case.add_rule(dialog, 'TEHPRIBADI', 'Kopi pribadi', 'auto')
    count = dialog.locator('.category-manager-rules li').count()
    expect(dialog.get_by_label(f'Mode aturan {count}', exact=True)).to_have_value('auto')
    dialog.get_by_role('tab', name=re.compile('^Aturan')).click()
    dialog.get_by_label(f'Mode aturan {count}', exact=True).select_option('suggest')
    dialog.get_by_role('tab', name=re.compile('^Kategori')).click()
    dialog.get_by_role('button', name='Hapus kategori Kategori lama', exact=True).click()
    dialog.get_by_role('tab', name=re.compile('^Aturan')).click()
    expect(dialog.get_by_text('Kategori tidak aktif.', exact=False)).to_be_visible()
    case.unchanged()
    export_path = case.args.output / f'{case.name}-settings.json'
    with p.expect_download() as download:
        dialog.get_by_role('tab', name=re.compile('^Berkas')).click()
        dialog.get_by_role('button', name='Ekspor pengaturan kategori', exact=True).click()
    download.value.save_as(export_path)
    wrapper = json.loads(export_path.read_text(encoding='utf-8'))
    assert set(wrapper) == {'app', 'version', 'settings'} and wrapper['app'] == 'uangku-category-settings'
    assert wrapper['settings']['rules'][-1]['mode'] == 'suggest'
    case.save_manager(dialog)
    saved = p.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', SETTINGS)
    assert saved == wrapper['settings'] and 'Kategori lama' not in saved['names']
    case.unchanged()
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Ubah Historical category retained', exact=True).click()
    edit = p.get_by_role('dialog')
    expect(edit.get_by_label(re.compile('^Kategori'))).to_have_value('Kategori lama')
    edit.get_by_role('button', name='Batal', exact=True).click()
    case.unchanged()
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Kategori')).click()
    dialog.get_by_role('button', name='Hapus kategori Kopi pribadi', exact=True).click()
    dialog.get_by_role('tab', name=re.compile('^Aturan')).click()
    dialog.get_by_role('button', name=f'Hapus aturan {len(saved["rules"])}: TEHPRIBADI', exact=True).click()
    case.save_manager(dialog)
    assert not any(rule['keyword'] == 'TEHPRIBADI' for rule in p.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).rules', SETTINGS))
    dialog = case.manager()
    dialog.get_by_label('File pengaturan kategori', exact=True).set_input_files(export_path)
    expect(dialog.get_by_role('status')).to_contain_text('Belum mengganti pengaturan tersimpan')
    assert 'Kopi pribadi' not in p.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).names', SETTINGS)
    invalid = case.args.output / f'{case.name}-invalid-settings.json'
    invalid.write_bytes(compact({**wrapper, 'instruction': 'untrusted extra field'}).encode('utf-8'))
    dialog.get_by_label('File pengaturan kategori', exact=True).set_input_files(invalid)
    expect(dialog.get_by_role('alert')).to_be_visible()
    oversized = case.args.output / f'{case.name}-oversized-settings.json'
    oversized.write_bytes(b' ' * (128 * 1024 + 1))
    dialog.get_by_label('File pengaturan kategori', exact=True).set_input_files(oversized)
    expect(dialog.get_by_role('alert')).to_contain_text('128 KiB')
    expect(dialog.locator('.category-manager-names li').filter(has_text='Kopi pribadi')).to_have_count(1)
    case.save_manager(dialog)
    assert p.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', SETTINGS) == saved
    case.unchanged()


def rename_category(case):
    """Kerangka 3.12.1: renaming a category; the user chooses whether existing records follow."""
    p = case.page
    before = stored_document(p)
    old = lambda data: sorted(row['id'] for row in data['state']['entries'] if row['category'] == 'Kategori lama')
    assert old(before) == ['historical']
    # First: rename without touching existing records. Only the settings change.
    dialog = case.manager()
    dialog.get_by_role('button', name='Ganti nama kategori Kategori lama', exact=True).click()
    box = dialog.get_by_test_id('category-rename')
    field = box.get_by_label('Nama baru untuk kategori Kategori lama', exact=True)
    field.fill('Pendidikan')  # Already taken.
    box.get_by_role('button', name='Terapkan nama', exact=True).click()
    expect(dialog.get_by_role('alert')).to_contain_text('sudah ada')
    field.fill('Kategori anyar')
    follow = box.get_by_label('Ganti juga di catatan lama', exact=True)
    expect(follow).to_be_checked()
    expect(box).to_contain_text('1 catatan lama')
    follow.uncheck()
    box.get_by_role('button', name='Terapkan nama', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('tetap memakai nama')
    case.unchanged()  # Nothing is written until the settings are saved.
    case.save_manager(dialog)
    settings = p.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', SETTINGS)
    assert 'Kategori anyar' in settings['names'] and 'Kategori lama' not in settings['names']
    assert next(rule for rule in settings['rules'] if rule['id'] == 'historical')['category'] == 'Kategori anyar'
    case.unchanged()  # The record keeps its old name: the ledger bytes are identical.
    # Second: put the old name back as a category, then rename it with the records following.
    dialog = case.manager()
    case.add_name(dialog, 'Kategori lama')
    dialog.get_by_role('button', name='Ganti nama kategori Kategori lama', exact=True).click()
    box = dialog.get_by_test_id('category-rename')
    box.get_by_label('Nama baru untuk kategori Kategori lama', exact=True).fill('Kategori pindah')
    expect(box.get_by_label('Ganti juga di catatan lama', exact=True)).to_be_checked()
    box.get_by_role('button', name='Terapkan nama', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('1 catatan lama ikut diganti')
    case.unchanged()
    case.save_manager(dialog)
    expect(p.get_by_text('1 catatan lama ikut berganti nama kategori', exact=False)).to_be_visible()
    after = stored_document(p)
    assert old(after) == []
    moved = next(row for row in after['state']['entries'] if row['id'] == 'historical')
    assert moved['category'] == 'Kategori pindah'
    strip = lambda data: [{k: v for k, v in row.items() if k != 'category'} for row in data['state']['entries']]
    assert strip(after) == strip(before), 'Rename changed something other than the category'
    assert [row['category'] for row in after['state']['entries'] if row['id'] != 'historical'] == [row['category'] for row in before['state']['entries'] if row['id'] != 'historical']
    assert after['state']['wallets'] == before['state']['wallets']
    raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    p.reload(wait_until='networkidle')
    assert p.evaluate('(key)=>localStorage.getItem(key)', FINANCE) == raw
    assert 'Kategori pindah' in p.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).names', SETTINGS)


def category_pack(case):
    """MW-338a (idea 105): a ready-made pack adds only the missing names, and only after Simpan pengaturan."""
    p = case.page
    dialog = case.manager()
    pack = dialog.get_by_test_id('category-pack')
    pack.get_by_label('Paket kategori siap pakai', exact=True).select_option('perantau')
    expect(dialog.get_by_test_id('category-pack-names')).to_contain_text('Izin tinggal, Tiket pulang')
    pack.get_by_role('button', name='Tambahkan paket', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('6 kategori dari paket Perantau ditambahkan ke formulir.')
    case.unchanged()  # Nothing is written until the settings are saved.
    before = p.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', SETTINGS)
    pack.get_by_role('button', name='Tambahkan paket', exact=True).click()
    expect(dialog.get_by_role('status')).to_contain_text('Semua kategori paket Perantau sudah ada.')
    assert not p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), 'page overflow'
    case.save_manager(dialog)
    after = p.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', SETTINGS)
    added = ['Izin tinggal', 'Tiket pulang', 'Kirim uang ke keluarga', 'Biaya kirim uang', 'Kartu SIM & roaming', 'Kiriman keluarga']
    assert after['names'][-6:] == added, after['names']
    if before:
        assert after['names'][:-6] == before['names'] and after['rules'] == before['rules']
    case.unchanged()


def budget_field(dialog, name):
    """The Anggaran tab lists only categories that have a limit; others are added from "Tambah anggaran"."""
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    field = dialog.get_by_label(f'Anggaran {name} (TRY)', exact=True)
    if not field.count():
        dialog.get_by_label('Tambah anggaran untuk kategori', exact=True).select_option(name)
    expect(field).to_be_visible()
    return field


def budget_limits(case):
    """MW-12b: monthly limits per category are edited in Kelola kategori."""
    p = case.page
    stored = lambda: p.evaluate('(key)=>localStorage.getItem(key)', BUDGETS)
    settings_before = p.evaluate('(key)=>localStorage.getItem(key)', SETTINGS)
    assert stored() is None
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    # Nothing has a limit yet, so no field is offered until a category is picked.
    expect(dialog.get_by_test_id('budget-empty')).to_be_visible()
    expect(dialog.get_by_label('Anggaran Makan & minum (TRY)', exact=True)).to_have_count(0)
    assert UNCAT not in dialog.get_by_label('Tambah anggaran untuk kategori', exact=True).locator('option').all_inner_texts()
    limit = budget_field(dialog, 'Makan & minum')
    expect(limit).to_have_value('')
    expect(dialog.get_by_label(f'Anggaran {UNCAT} (TRY)', exact=True)).to_have_count(0)
    limit.fill('-5')
    dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    expect(dialog.get_by_role('alert')).to_contain_text('nominal positif')
    assert stored() is None, 'Rejected budget input was written'
    limit.fill('1.500,50')
    budget_field(dialog, 'Transportasi').fill('750')
    case.save_manager(dialog)
    expect(p.get_by_text('anggaran berhasil disimpan', exact=False)).to_be_visible()
    assert json.loads(stored()) == {'TRY': {'Makan & minum': 150050, 'Transportasi': 75000}}
    assert p.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) != settings_before
    case.unchanged()
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    dialog = case.manager()
    expect(dialog.get_by_label('Anggaran Makan & minum (TRY)', exact=True)).to_have_value('1500,50')
    expect(dialog.get_by_label('Anggaran Transportasi (TRY)', exact=True)).to_have_value('750')
    # Removing a category keeps its stored limit instead of dropping it silently.
    dialog.get_by_role('tab', name=re.compile('^Kategori')).click()
    dialog.get_by_role('button', name='Hapus kategori Transportasi', exact=True).click()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    expect(dialog.get_by_text('1 anggaran TRY untuk kategori yang tidak aktif', exact=False)).to_be_visible()
    budget_field(dialog, 'Makan & minum').fill('')
    case.save_manager(dialog)
    assert json.loads(stored()) == {'TRY': {'Transportasi': 75000}}
    dialog = case.manager()
    case.add_name(dialog, 'Transportasi')
    expect(dialog.get_by_label('Anggaran Transportasi (TRY)', exact=True)).to_have_value('750')
    budget_field(dialog, 'Transportasi').fill('')
    case.save_manager(dialog)
    assert stored() is None, 'Clearing every limit should remove the key'
    # A stale tab must not overwrite budgets saved elsewhere.
    dialog = case.manager()
    budget_field(dialog, 'Kesehatan').fill('100')
    other = compact({'TRY': {'Pendidikan': 900}})
    p.evaluate('([key,value])=>localStorage.setItem(key,value)', [BUDGETS, other])
    dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    expect(dialog.get_by_role('alert')).to_be_visible()
    expect(p.get_by_text('Anggaran berubah di tab lain', exact=False)).to_be_visible()
    expect(dialog.get_by_label('Anggaran Kesehatan (TRY)', exact=True)).to_have_value('100')
    assert stored() == other
    dialog.get_by_role('button', name='Batal', exact=True).click()
    # Unreadable budgets lock the section and survive a settings save untouched.
    p.evaluate('(key)=>localStorage.setItem(key,"{broken")', BUDGETS)
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    expect(dialog.get_by_text('Anggaran tersimpan tidak dapat dibaca', exact=False)).to_be_visible()
    expect(dialog.get_by_label('Anggaran Kesehatan (TRY)', exact=True)).to_have_count(0)
    case.add_name(dialog, 'Kopi anggaran')
    case.save_manager(dialog)
    assert stored() == '{broken'
    case.unchanged()


def budget_progress(case):
    """MW-12c: monthly budget progress in the confirmed-category summary."""
    p = case.page
    p.evaluate('([key,value])=>localStorage.setItem(key,value)',
               [BUDGETS, compact({'TRY': {'Kesehatan': 5000, 'Pendidikan': 1500}})])
    p.reload(wait_until='networkidle')
    nav(p, 'Ringkasan')
    panel = p.locator('.category-panel')
    over = panel.get_by_role('progressbar', name='Anggaran Pendidikan', exact=True)
    expect(over).to_have_attribute('aria-valuenow', '100')
    row = panel.locator('.category-row').filter(has_text='Pendidikan')
    expect(row).to_have_class(re.compile('over-budget'))
    expect(row).to_contain_text('Lewat')
    expect(row.locator('.category-value')).to_contain_text('/')
    # Budgeted categories show up even with no spending this month.
    spare = panel.locator('.category-row').filter(has_text='Kesehatan')
    expect(spare).to_contain_text('Sisa')
    expect(panel.get_by_role('progressbar', name='Anggaran Kesehatan', exact=True)).to_have_attribute('aria-valuenow', '0')
    unbudgeted = panel.locator('.category-row').filter(has_text='Kategori lama')
    expect(unbudgeted).to_have_count(1)
    assert unbudgeted.get_by_role('progressbar').count() == 0
    for kind, script in [('text', TEXT_CONTRAST_JS), ('controls', CONTROL_CONTRAST_JS)]:
        report = p.evaluate(script)
        report.update({'state': 'budget-progress', 'kind': kind})
        case.contrasts.append(report)
        assert not report['failures'], report['failures'][:10]
    assert not p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), 'page overflow'
    panel.screenshot(path=str(case.args.output / f'{case.name}-panel.png'))
    # Monthly limits are not compared with all-time totals.
    p.get_by_label('Bulan laporan', exact=True).select_option('all')
    expect(panel.get_by_role('progressbar')).to_have_count(0)
    expect(panel.get_by_text('Anggaran bulanan tampil saat periode bulanan', exact=False)).to_be_visible()
    case.unchanged()


def budget_form(case):
    """MW-130c: the expense form shows what is left of the chosen category's monthly limit."""
    p = case.page
    limits = compact({'TRY': {'Pendidikan': 5000, 'Kategori lama': 1500}})
    p.evaluate('([key,value]) => localStorage.setItem(key,value)', [BUDGETS, limits])
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    left = dialog.get_by_test_id('budget-remaining')
    category = dialog.get_by_label(re.compile('^Kategori'))
    expect(category).to_have_value(UNCAT)
    expect(left).to_have_count(0)
    # Confirmed spending in October is ₺20 of the ₺50 limit.
    category.select_option('Pendidikan')
    expect(left).to_contain_text('Sisa anggaran Pendidikan bulan ini: ₺30.')
    expect(left).to_contain_text('semua rekening TRY')
    expect(left).not_to_contain_text('Setelah transaksi ini')
    expect(category).to_have_attribute('aria-describedby', 'transaction-budget-remaining')
    amount = dialog.get_by_label('Nominal', exact=True)
    amount.fill('10')
    expect(left).to_contain_text('Setelah transaksi ini: sisa ₺20.')
    amount.fill('45')
    expect(left).to_contain_text('Setelah transaksi ini: lewat ₺15.')
    # Already over: ₺20 spent of ₺15.
    category.select_option('Kategori lama')
    expect(left).to_contain_text('Anggaran Kategori lama bulan ini sudah lewat ₺5.')
    expect(left).to_contain_text('Setelah transaksi ini: lewat ₺50.')
    for kind, script in [('text', TEXT_CONTRAST_JS), ('controls', CONTROL_CONTRAST_JS)]:
        report = p.evaluate(script)
        report.update({'state': 'budget-form', 'kind': kind})
        case.contrasts.append(report)
        assert not report['failures'], report['failures'][:10]
    assert not p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), 'page overflow'
    left.screenshot(path=str(case.args.output / f'{case.name}-line.png'))
    # Another month is named and compared with that month's spending; a month that has not begun shows nothing.
    category.select_option('Pendidikan')
    dialog.locator('input[type=date]').fill('2026-09-15')
    expect(left).to_contain_text('Sisa anggaran Pendidikan September 2026: ₺50.')
    dialog.locator('input[type=date]').fill('2026-11-01')
    expect(left).to_have_count(0)
    dialog.locator('input[type=date]').fill('2026-10-31')
    expect(left).to_contain_text('bulan ini')
    # Categories without a limit and income say nothing.
    category.select_option('Transportasi')
    expect(left).to_have_count(0)
    category.select_option('Pendidikan')
    expect(left).to_have_count(1)
    dialog.get_by_role('button', name='Pemasukan', exact=True).click()
    expect(left).to_have_count(0)
    assert p.evaluate('(key) => localStorage.getItem(key)', BUDGETS) == limits
    case.unchanged()  # The line only reads.
    dialog.get_by_role('button', name='Batal', exact=True).click()
    dialog.get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    # A saved expense in the same category and month is already counted.
    p.get_by_role('button', name='Ubah Historical category retained', exact=True).click()
    dialog = p.get_by_role('dialog')
    left = dialog.get_by_test_id('budget-remaining')
    expect(left).to_contain_text('Anggaran Kategori lama bulan ini sudah lewat ₺5.')
    expect(left).to_contain_text('Sudah termasuk transaksi ini.')
    expect(left).not_to_contain_text('Setelah transaksi ini')
    assert p.evaluate('(key) => localStorage.getItem(key)', BUDGETS) == limits
    case.unchanged()


def budget_warning(case):
    p = case.page
    limits = compact({'TRY': {'Pendidikan': 1500, 'Kategori lama': 2500, 'Kesehatan': 1}})
    p.evaluate('([key,value]) => localStorage.setItem(key,value)', [BUDGETS, limits])
    p.reload(wait_until='networkidle')
    nav(p, 'Ringkasan')
    warning = p.get_by_test_id('budget-warning')
    backup = p.get_by_test_id('backup-reminder')
    expect(backup).to_be_visible()
    expect(warning).to_have_count(0)
    with p.expect_download():
        backup.get_by_role('button', name='Cadangkan sekarang').click()
    expect(warning).to_be_visible()
    expect(warning).to_contain_text('Pendidikan')
    expect(warning).to_contain_text('melewati batas')
    expect(warning).to_contain_text('1 kategori lain')
    expect(warning).not_to_contain_text('Kesehatan')
    p.get_by_label('Dompet', exact=True).select_option('cash')
    expect(warning).to_contain_text('Pendidikan')
    p.get_by_label('Bulan laporan', exact=True).select_option('all')
    expect(warning).to_contain_text('Oktober 2026')
    expect(warning).to_contain_text('semua rekening TRY')
    assert p.evaluate('(key) => localStorage.getItem(key)', BUDGETS) == limits
    for limit, message in [(2501, None), (2500, 'hampir habis'), (2000, 'habis.')]:
        value = compact({'TRY': {'Pendidikan': limit}})
        p.evaluate('([key,value]) => localStorage.setItem(key,value)', [BUDGETS, value])
        p.reload(wait_until='networkidle')
        if message is None:
            expect(warning).to_have_count(0)
        else:
            expect(warning.locator('strong')).to_have_text('Anggaran Pendidikan ' + message.rstrip('.') + '.')
        assert p.evaluate('(key) => localStorage.getItem(key)', BUDGETS) == value
    warning.get_by_role('button', name='Nanti saja').click()
    expect(warning).to_have_count(0)
    case.unchanged()


def budget_total(case):
    """MW-130d: one optional monthly limit for all confirmed spending, kept under its own key."""
    p = case.page
    put = '([key,value])=>localStorage.setItem(key,value)'
    stored = lambda: p.evaluate('(key)=>localStorage.getItem(key)', TOTALS)
    assert stored() is None
    nav(p, 'Ringkasan')
    panel = p.locator('.category-panel')
    row = panel.get_by_test_id('total-budget')
    bar = panel.get_by_role('progressbar', name='Batas seluruh pengeluaran', exact=True)
    spent = int(panel.get_by_test_id('category-total').get_attribute('data-amount'))
    assert spent > 100 and spent % 100 == 0, spent
    # Nothing is shown and no key exists until a limit is saved.
    expect(row).to_have_count(0)
    nav(p, 'Transaksi')
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    field = dialog.get_by_label('Batas seluruh pengeluaran (TRY)', exact=True)
    expect(field).to_have_value('')
    field.fill('-5')
    dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    expect(dialog.get_by_role('alert')).to_contain_text('nominal positif')
    assert stored() is None, 'Rejected overall limit was written'
    # Exactly the month's spending: used up, not passed.
    field.fill(str(spent // 100))
    case.capture('budget-total')
    case.save_manager(dialog)
    expect(p.get_by_text('anggaran berhasil disimpan', exact=False)).to_be_visible()
    assert stored() == compact({'TRY': spent})
    assert p.evaluate('(key)=>localStorage.getItem(key)', BUDGETS) is None, 'The overall limit leaked into category limits'
    case.unchanged()
    p.reload(wait_until='networkidle')
    nav(p, 'Ringkasan')
    expect(row).to_contain_text('Sisa')
    expect(row).not_to_have_class(re.compile('over-budget'))
    expect(bar).to_have_attribute('aria-valuenow', '100')
    # MW-186a: the pace line sits under the overall limit and stores nothing new.
    pace = row.get_by_test_id('spending-pace')
    expect(pace).to_have_count(1)
    expect(pace.locator('svg polyline')).to_have_count(1)
    expect(row.get_by_test_id('spending-pace-text')).to_contain_text('laju anggaran')
    warning = p.get_by_test_id('budget-warning')
    backup = p.get_by_test_id('backup-reminder')
    expect(backup).to_be_visible()
    expect(warning).to_have_count(0)
    with p.expect_download():
        backup.get_by_role('button', name='Cadangkan sekarang').click()
    expect(warning.locator('strong')).to_have_text('Batas seluruh pengeluaran habis.')
    expect(warning).to_contain_text('semua rekening TRY')
    # One minor unit below the spending is passed; a category at 80% is counted beside it.
    p.evaluate(put, [TOTALS, compact({'TRY': spent - 1})])
    p.evaluate(put, [BUDGETS, compact({'TRY': {'Pendidikan': 2500}})])
    p.reload(wait_until='networkidle')
    expect(warning.locator('strong')).to_have_text('Batas seluruh pengeluaran melewati batas.')
    expect(warning).to_contain_text('Ada 1 anggaran kategori yang juga')
    expect(row).to_have_class(re.compile('over-budget'))
    expect(row).to_contain_text('Lewat')
    expect(bar).to_have_attribute('aria-valuenow', '100')
    expect(panel.get_by_role('progressbar', name='Anggaran Pendidikan', exact=True)).to_have_count(1)
    # MW-186b: a smaller pace line under the category that has its own budget, and none for the others.
    category_pace = panel.get_by_test_id('category-pace')
    expect(category_pace).to_have_count(1)
    expect(category_pace).to_have_attribute('data-category', 'Pendidikan')
    expect(category_pace.locator('svg polyline')).to_have_count(1)
    expect(category_pace.get_by_test_id('category-pace-text')).to_contain_text('laju anggaran')
    assert 0 < category_pace.locator('svg').bounding_box()['height'] < row.get_by_test_id('spending-pace').locator('svg').bounding_box()['height']
    for kind, script in [('text', TEXT_CONTRAST_JS), ('controls', CONTROL_CONTRAST_JS)]:
        report = p.evaluate(script)
        report.update({'state': 'budget-total', 'kind': kind})
        case.contrasts.append(report)
        assert not report['failures'], report['failures'][:10]
    assert not p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), 'page overflow'
    panel.screenshot(path=str(case.args.output / f'{case.name}-panel.png'))
    # A monthly limit is not compared with all-time totals.
    p.get_by_label('Bulan laporan', exact=True).select_option('all')
    expect(row).to_have_count(0)
    expect(panel.get_by_text('Anggaran bulanan tampil saat periode bulanan', exact=False)).to_be_visible()
    p.evaluate('(key)=>localStorage.removeItem(key)', BUDGETS)
    # A stale form must not overwrite a limit saved elsewhere.
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    field = dialog.get_by_label('Batas seluruh pengeluaran (TRY)', exact=True)
    expect(field).not_to_have_value('')
    field.fill('999')
    other = compact({'TRY': 4200})
    p.evaluate(put, [TOTALS, other])
    dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    expect(dialog.get_by_role('alert')).to_be_visible()
    expect(p.get_by_text('Batas seluruh pengeluaran berubah di tab lain', exact=False)).to_be_visible()
    expect(field).to_have_value('999')
    assert stored() == other
    dialog.get_by_role('button', name='Batal', exact=True).click()
    # Clearing the field removes the key instead of storing an empty map.
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    field = dialog.get_by_label('Batas seluruh pengeluaran (TRY)', exact=True)
    expect(field).to_have_value('42')
    field.fill('')
    case.save_manager(dialog)
    assert stored() is None, 'Clearing the overall limit should remove the key'
    # An unreadable value locks the field and survives a settings save untouched.
    p.evaluate('(key)=>localStorage.setItem(key,"{broken")', TOTALS)
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    dialog = case.manager()
    dialog.get_by_role('tab', name=re.compile('^Anggaran')).click()
    expect(dialog.get_by_text('Batas seluruh pengeluaran tersimpan tidak dapat dibaca', exact=False)).to_be_visible()
    expect(dialog.get_by_label('Batas seluruh pengeluaran (TRY)', exact=True)).to_have_count(0)
    case.add_name(dialog, 'Kopi batas')
    case.save_manager(dialog)
    assert stored() == '{broken'
    nav(p, 'Ringkasan')
    expect(panel.get_by_test_id('category-total')).to_be_visible()
    expect(row).to_have_count(0)
    case.unchanged()


def history_automation(case):
    p = case.page
    before = stored_document(p)
    p.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    dialog = p.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    rows = dialog.locator('.category-automation-row')
    expect(rows).to_have_count(4)
    expected = [('POS BİM MARKET 123', 'Bahan makanan'),
                ('POS ECZANESİ HEALTH 456', 'Kesehatan'),
                ('POS UBER TRIP 789', 'Transportasi'),
                ('POS KEDAI ALPHA 987', 'Makan & minum')]
    for note, category in expected:
        row = rows.filter(has_text=note)
        expect(row).to_have_count(1)
        expect(row.get_by_role('combobox')).to_have_value('Bahan makanan' if note == expected[0][0] else '')
        row.get_by_role('combobox').select_option(category)
    assert rows.filter(has_text='POS UNKNOWN QRS 654').count() == 0
    assert rows.filter(has_text='POS MİGROS MANUAL').count() == 0
    assert rows.filter(has_text='protected').count() == 0
    dialog.get_by_role('button', name='Terapkan 4 kategori', exact=True).click()
    expect(dialog).to_have_count(0)
    after = stored_document(p)
    assert without_categories(after) == without_categories(before)
    entries = {row['id']: row for row in after['state']['entries']}
    assert entries['auto']['category'] == 'Bahan makanan'
    assert entries['pending']['category'] == 'Kesehatan' and entries['pending']['type'] == 'unreviewed' and entries['pending']['amount'] == -1000
    assert entries['suggest']['category'] == 'Transportasi' and entries['conflict']['category'] == 'Makan & minum'
    assert entries['manual']['category'] == 'Pendidikan' and entries['unknown']['category'] == UNCAT
    p.reload(wait_until='networkidle')
    assert stored_document(p) == after
    case.semantic_comparisons += 2



def merchant_history_fixture(merchant='Warung Contoh'):
    data = fixture(empty=True)
    for index in range(5):
        data['state']['entries'].append({
            'id': f'warung-{index}', 'date': f'2026-10-{20 + index}', 'type': 'expense',
            'walletId': 'bank', 'amount': 2000, 'note': f'{merchant} #F-{index:010d}',
            'category': 'Makan & minum' if index < 3 else UNCAT,
        })
    return data


def merchant_history(case):
    page = case.page
    before = stored_document(page)
    launch = page.get_by_role('button', name='Isi kategori otomatis', exact=True)
    dialog = page.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    launch.click()
    rows = dialog.locator('.category-automation-row')
    expect(rows).to_have_count(2)
    for row in rows.all():
        expect(row.get_by_text('Saran dari riwayat', exact=False)).to_be_visible()
        expect(row).to_contain_text('3 dari 3 transaksi terakhir')
        expect(row.get_by_role('combobox')).to_have_value('')
        expect(row.locator('option:checked')).to_have_text('Lewati')
    expect(dialog.get_by_role('button', name='Terapkan 0 kategori')).to_be_disabled()
    case.unchanged()
    chosen = rows.filter(has_text='Warung Contoh #F-0000000003').get_by_role('combobox')
    chosen.select_option('Makan & minum')
    dialog.get_by_role('button', name='Batal', exact=True).click()
    case.unchanged()
    launch.click()
    expect(chosen).to_have_value('')
    chosen.select_option('Makan & minum')
    case.unchanged()
    dialog.get_by_role('button', name='Terapkan 1 kategori', exact=True).click()
    expect(dialog).to_have_count(0)
    expected = copy.deepcopy(before)
    next(row for row in expected['state']['entries'] if row['id'] == 'warung-3')['category'] = 'Makan & minum'
    assert stored_document(page) == expected
    case.semantic_comparisons += 1


def open_merchant_preview(page):
    page.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    preview = page.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    rows = preview.locator('.category-automation-row')
    source, other = rows.first, rows.last
    expect(source.get_by_role('combobox')).to_have_value('')
    other.get_by_role('combobox').select_option('Pendidikan')
    return preview, source, other


def open_merchant_rule(page, source):
    create = source.get_by_role('button', name='Jadikan aturan', exact=True)
    expect(create).to_be_visible()
    create.click()
    editor = page.get_by_role('dialog', name='Jadikan aturan', exact=True)
    keyword = editor.get_by_role('textbox', name='Kata kunci')
    selected_keyword = keyword.input_value()
    assert selected_keyword
    save = editor.get_by_role('button', name='Simpan aturan saran', exact=True)
    return editor, keyword, selected_keyword, save


def merchant_rule(case):
    page = case.page
    preview, source, other = open_merchant_preview(page)
    editor, keyword, selected_keyword, save = open_merchant_rule(page, source)
    keyword.fill('UBER')
    save.click()
    expect(editor.get_by_role('alert')).to_contain_text('sudah')
    keyword.fill('frasa yang tidak ada')
    save.click()
    expect(editor.get_by_role('alert')).to_contain_text('keterangan')
    assert page.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == case.settings_raw
    keyword.fill(selected_keyword)
    save.click()
    expect(editor).to_have_count(0)
    expect(preview.get_by_role('status')).to_contain_text('tersimpan')
    expect(source.get_by_role('combobox')).to_be_focused()
    expect(source).to_contain_text('Saran, pilih sendiri')
    expect(source.get_by_role('combobox')).to_have_value('')
    expect(other.get_by_role('combobox')).to_have_value('Pendidikan')
    expect(preview.get_by_role('button', name='Terapkan 1 kategori')).to_be_enabled()
    settings = page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', SETTINGS)
    saved = [rule for rule in settings['rules'] if rule['keyword'] == selected_keyword]
    assert len(saved) == 1 and saved[0]['mode'] == 'suggest' and saved[0]['category'] == 'Makan & minum'
    assert all(rule in settings['rules'] for rule in settings_fixture()['rules'])
    case.unchanged()
    preview.get_by_role('button', name='Batal', exact=True).click()
    page.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    expect(preview.get_by_text('Saran, pilih sendiri', exact=False)).to_have_count(2)
    expect(preview.get_by_role('button', name='Jadikan aturan')).to_have_count(0)
    expect(preview.get_by_role('button', name='Terapkan 0 kategori')).to_be_disabled()
    case.unchanged()


def merchant_rule_quota(case):
    page = case.page
    preview, source, other = open_merchant_preview(page)
    editor, keyword, selected_keyword, save = open_merchant_rule(page, source)
    page.evaluate("""()=>{const set=Storage.prototype.setItem;window.rejectCategorySave=true;
        Storage.prototype.setItem=function(key,value){if(key==='uangku:categories:v1'&&window.rejectCategorySave)
        throw new DOMException('Synthetic quota','QuotaExceededError');return set.call(this,key,value);};}""")
    save.click()
    expect(editor.get_by_role('alert')).to_be_visible()
    expect(keyword).to_have_value(selected_keyword)
    assert page.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == case.settings_raw
    case.unchanged()
    page.evaluate('window.rejectCategorySave=false')
    save.click()
    expect(editor).to_have_count(0)
    expect(preview.get_by_role('status')).to_contain_text('tersimpan')
    expect(other.get_by_role('combobox')).to_have_value('Pendidikan')
    case.unchanged()


# MW-176: the peer below writes the way every app writer of the settings key does (useCategorySettings.save,
# a restore, the rollback of an interrupted restore): under the category lock, claiming the bytes it displaces
# (metadataClaims.ts, storageClaimName) and keeping that claim. A bare setItem without the claim is not an app
# write. After one, WebKit can let this tab read the old bytes for a moment even inside the lock, and the old
# test then saw "Aturan saran tersimpan" (run 47136750754): a race in the test, not in the app.
PEER_CLAIMED_WRITE = """async ([key, value]) => {
  const hex = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const claim = `${key}:base:${await hex(localStorage.getItem(key))}`;
  navigator.locks.request('uangku:category-settings', async () => {
    const held = await new Promise(resolve => navigator.locks.request(claim, { ifAvailable: true }, lock =>
      lock ? new Promise(free => { window.releaseClaim = free; resolve(true); }) : resolve(false)));
    window.lockReady = held;
    await new Promise(resolve => window.releaseLock = resolve);
    localStorage.setItem(key, value);
  });
}"""


def merchant_rule_conflict(case):
    page = case.page
    _, source, other = open_merchant_preview(page)
    editor, keyword, selected_keyword, save = open_merchant_rule(page, source)
    peer = case.new_page()
    peer.goto(case.args.url)
    changed = settings_fixture()
    changed['names'].append('Kategori tab kedua')
    changed_raw = compact(changed)
    peer.evaluate(PEER_CLAIMED_WRITE, [SETTINGS, changed_raw])
    peer.wait_for_function('() => window.lockReady !== undefined')
    assert peer.evaluate('window.lockReady'), 'Peer could not claim the settings it replaces'
    save.click()
    expect(save).to_be_disabled()
    peer.evaluate('window.releaseLock()')
    expect(editor.get_by_role('alert')).to_contain_text('berubah')
    expect(keyword).to_have_value(selected_keyword)
    assert peer.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == changed_raw
    # This tab's own view may trail the peer's write for a moment in WebKit: wait for that condition, no sleep.
    page.wait_for_function('([k,v])=>localStorage.getItem(k)===v', arg=[SETTINGS, changed_raw])
    editor.get_by_role('button', name='Batal', exact=True).click()
    expect(other.get_by_role('combobox')).to_have_value('Pendidikan')
    case.unchanged()


def merchant_rule_conflict_stale_view(case):
    """MW-176: a real second tab saves the settings while this tab keeps reading the text it opened the rule with.

    The trailing view is forced (STALE_VIEW), so the outcome does not depend on how fast WebKit delivers the other
    tab's write: the read comparison under the lock passes, and only the peer's claim on the displaced bytes stops
    the save. Without that claim the rule would be stored over the peer's new category.
    """
    from recovery_browser import STALE_VIEW
    page = case.page
    _, source, other = open_merchant_preview(page)
    editor, keyword, selected_keyword, save = open_merchant_rule(page, source)
    page.evaluate(STALE_VIEW, SETTINGS)
    peer = case.new_page()
    peer.goto(case.args.url, wait_until='networkidle')
    nav(peer, 'Transaksi')
    manager = case.manager(peer)
    case.add_name(manager, 'Kategori tab kedua')
    case.save_manager(manager)
    peer_raw = peer.evaluate('(key)=>localStorage.getItem(key)', SETTINGS)
    assert peer_raw != case.settings_raw and 'Kategori tab kedua' in json.loads(peer_raw)['names']
    page.bring_to_front()
    save.click()
    expect(editor.get_by_role('alert')).to_contain_text('Pengaturan berubah di tab lain')
    expect(keyword).to_have_value(selected_keyword)
    assert page.evaluate('window.__staleReads') > 0, 'The forced trailing view was not used'
    assert peer.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == peer_raw, "The rule replaced the other tab's settings"
    page.evaluate("""(key) => { window.__catchUpLedger(); window.dispatchEvent(new StorageEvent('storage', { key })); }""", SETTINGS)
    expect(editor.get_by_role('button', name='Simpan aturan saran', exact=True)).to_be_disabled()
    expect(page.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
           .get_by_text('Pengaturan kategori berubah.', exact=False)).to_be_visible()
    page.wait_for_function('([k,v])=>localStorage.getItem(k)===v', arg=[SETTINGS, peer_raw])
    editor.get_by_role('button', name='Batal', exact=True).click()
    expect(other.get_by_role('combobox')).to_have_value('Pendidikan')
    case.unchanged()


def merchant_rule_recovery(case):
    page = case.page
    preview, _, other = open_merchant_preview(page)
    peer = case.new_page()
    peer.goto(case.args.url)
    # MW-104 sets an unreadable journal aside as soon as a tab sees it. With the copy refused in both tabs the
    # journal stays, and so does the pending state this case is about.
    for tab in (page, peer):
        tab.evaluate("""() => { const write = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) {
            if (String(key).startsWith('uangku:full-restore-unreadable:')) throw new DOMException('Synthetic quota', 'QuotaExceededError');
            return write.call(this, key, value); }; }""")
    peer.evaluate("localStorage.setItem('uangku:full-restore:v1', '{')")
    expect(preview.get_by_role('button', name='Terapkan 1 kategori')).to_be_disabled()
    expect(preview.get_by_text('Pengaturan kategori berubah.', exact=False)).to_be_visible()
    expect(other.get_by_role('combobox')).to_have_value('Pendidikan')
    assert page.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == case.settings_raw
    assert page.evaluate("localStorage.getItem('uangku:full-restore:v1')") == '{'
    case.unchanged()


def merchant_rule_capacity(case):
    page = case.page
    full = settings_fixture()
    full['keywordPackVersion'] = 7
    full['rules'] = [{'id': str(i), 'keyword': f'Toko sintetis {i}', 'category': 'Pendidikan',
                      'mode': 'suggest'} for i in range(200)]
    full_raw = compact(full)
    page.evaluate('([k,v])=>localStorage.setItem(k,v)', [SETTINGS, full_raw])
    page.reload()
    nav(page, 'Transaksi')
    _, source, _ = open_merchant_preview(page)
    editor, keyword, selected_keyword, save = open_merchant_rule(page, source)
    save.click()
    expect(editor.get_by_role('alert')).to_contain_text('200 aturan')
    expect(keyword).to_have_value(selected_keyword)
    assert page.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == full_raw
    case.unchanged()


def protected_merchant_rule(case):
    page = case.page
    for raw in ['{', compact({**settings_fixture(), 'version': 999})]:
        page.evaluate('([k,v])=>localStorage.setItem(k,v)', [SETTINGS, raw])
        page.reload()
        nav(page, 'Transaksi')
        page.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
        preview = page.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
        expect(preview.get_by_role('button', name='Jadikan aturan').first).to_be_disabled()
        preview.get_by_role('button', name='Batal', exact=True).click()
        assert page.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == raw
        case.unchanged()


def write_statement(path):
    rows = [['Synthetic only'], ['Currency', 'TL'], *[[] for _ in range(9)],
            ['Tarih', 'Fiş No', 'Açıklama', 'İşlem Tutarı', 'Bakiye'],
            ['31.10.2026', 'SYNTH-A', 'POS BİM MARKET', -20, 80],
            ['31.10.2026', 'SYNTH-B', 'POS UNKNOWN QRS', -5, 75],
            ['31.10.2026', 'SYNTH-C', 'FAST GELEN SYNTHETIC', 10, 85],
            ['31.10.2026', 'SYNTH-D', 'POS UBER TRIP', -3, 82]]
    xml = ''.join('<row>' + ''.join(f'<c t="{"n" if isinstance(value, (int, float)) else "str"}"><v>{escape(str(value))}</v></c>' for value in row) + '</row>' for row in rows)
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    with ZipFile(path, 'w', ZIP_DEFLATED) as archive:
        archive.writestr('xl/workbook.xml', f'<workbook {ns}><workbookPr date1904="0"/></workbook>')
        archive.writestr('xl/worksheets/sheet1.xml', f'<worksheet {ns}><sheetData>{xml}</sheetData></worksheet>')


def source_import(case):
    p = case.page
    path = case.args.output / f'{case.name}-synthetic.xlsx'
    write_statement(path)
    nav(p, 'Impor mutasi')
    p.get_by_label('Dompet impor', exact=True).select_option('bank')
    p.get_by_label('File mutasi Ziraat', exact=True).set_input_files(path)
    expect(p.get_by_role('heading', name='Periksa sebelum disimpan', exact=True)).to_be_visible()
    rows = p.locator('.import-table tbody tr')
    bim = rows.filter(has_text='POS BİM MARKET')
    unknown = rows.filter(has_text='POS UNKNOWN QRS')
    uber = rows.filter(has_text='POS UBER TRIP')
    pending = rows.filter(has_text='FAST GELEN SYNTHETIC')
    expect(bim.locator('.import-row-category')).to_have_value('Bahan makanan')
    expect(unknown.locator('.import-row-category')).to_have_value(UNCAT)
    expect(uber.locator('.import-row-category')).to_have_value(UNCAT)
    expect(pending.locator('select').first).to_have_value('movement')
    bim.locator('.import-row-category').select_option('Pendidikan')
    p.get_by_role('button', name='Simpan 4 transaksi', exact=True).click()
    expect(p.get_by_role('heading', name='Periksa sebelum disimpan', exact=True)).to_have_count(0)
    before = stored_document(p)
    assert before['metadata']['facts'] and len(before['state']['entries']) == 4
    entries = {row['note']: row for row in before['state']['entries']}
    assert entries['POS BİM MARKET']['category'] == 'Pendidikan'
    assert entries['POS UNKNOWN QRS']['category'] == UNCAT
    assert entries['FAST GELEN SYNTHETIC']['type'] == 'movement'
    # Adding a new rule never silently mutates already stored history.
    raw_before = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    dialog = case.manager()
    case.add_rule(dialog, 'UNKNOWN QRS', 'Kesehatan', 'auto')
    case.save_manager(dialog)
    case.unchanged(raw_before)
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    dialog = p.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    auto_rows = dialog.locator('.category-automation-row')
    expect(auto_rows).to_have_count(2)
    expect(auto_rows.filter(has_text='POS UNKNOWN QRS').get_by_role('combobox')).to_have_value('Kesehatan')
    expect(auto_rows.filter(has_text='POS UBER TRIP').get_by_role('combobox')).to_have_value('')
    dialog.get_by_role('button', name='Terapkan 1 kategori', exact=True).click()
    expect(dialog).to_have_count(0)
    after = stored_document(p)
    assert without_categories(after) == without_categories(before), 'Category batch changed bank facts, financial values or other annotation fields'
    assert after['metadata']['facts'] == before['metadata']['facts']
    entry = next(row for row in after['state']['entries'] if row['note'] == 'POS UNKNOWN QRS')
    source_id = next(link['source'] for link in after['metadata']['links'] if link['entryId'] == entry['id'])
    assert entry['category'] == 'Kesehatan'
    assert next(row for row in after['metadata']['annotations'] if row['sourceId'] == source_id)['category'] == 'Kesehatan'
    assert next(row for row in after['state']['entries'] if row['note'] == 'POS BİM MARKET')['category'] == 'Pendidikan'
    assert next(row for row in after['state']['entries'] if row['note'] == 'FAST GELEN SYNTHETIC')['type'] == 'movement'
    assert json.loads(p.evaluate('(key)=>localStorage.getItem(key)', FINANCE))['version'] == 2
    case.semantic_comparisons += 2
    # Known-source reimport cannot reapply rules over the user's prior category.
    nav(p, 'Impor mutasi')
    p.get_by_label('File mutasi Ziraat', exact=True).set_input_files(path)
    expect(p.get_by_role('button', name='Simpan 0 transaksi', exact=True)).to_be_disabled()
    assert stored_document(p) == after


def import_history_fixture():
    data = fixture(empty=True)
    for index in range(3):
        data['state']['entries'].append({
            'id': f'warung-{index}', 'date': f'2026-10-{20 + index}', 'type': 'expense', 'walletId': 'bank',
            'amount': 2000, 'note': 'POS WARUNG CONTOH', 'category': 'Makan & minum'})
    # MW-177d: five of five agreeing entries fill the category when the file is read.
    for index in range(5):
        data['state']['entries'].append({
            'id': f'kantin-{index}', 'date': f'2026-10-{23 + index}', 'type': 'expense', 'walletId': 'bank',
            'amount': 1500, 'note': 'POS KANTIN CONTOH', 'category': 'Makan & minum'})
    return data


def write_history_statement(path):
    rows = [['Synthetic only'], ['Currency', 'TL'], *[[] for _ in range(9)],
            ['Tarih', 'Fiş No', 'Açıklama', 'İşlem Tutarı', 'Bakiye'],
            ['31.10.2026', 'SYNTH-W', 'POS WARUNG CONTOH', -7, 93],
            ['31.10.2026', 'SYNTH-U', 'POS UNKNOWN QRS', -5, 88],
            ['31.10.2026', 'SYNTH-K', 'POS KANTIN CONTOH', -4, 84]]
    xml = ''.join('<row>' + ''.join(f'<c t="{"n" if isinstance(value, (int, float)) else "str"}"><v>{escape(str(value))}</v></c>' for value in row) + '</row>' for row in rows)
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    with ZipFile(path, 'w', ZIP_DEFLATED) as archive:
        archive.writestr('xl/workbook.xml', f'<workbook {ns}><workbookPr date1904="0"/></workbook>')
        archive.writestr('xl/worksheets/sheet1.xml', f'<worksheet {ns}><sheetData>{xml}</sheetData></worksheet>')


def import_history(case):
    """MW-177b/d: the preview offers a category learned from saved history (3 of 3) and fills a strong one (5 of 5)."""
    p = case.page
    path = case.args.output / f'{case.name}-synthetic.xlsx'
    write_history_statement(path)
    nav(p, 'Impor mutasi')
    p.get_by_label('Dompet impor', exact=True).select_option('bank')
    raw_before = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    p.get_by_label('File mutasi Ziraat', exact=True).set_input_files(path)
    expect(p.get_by_role('heading', name='Periksa sebelum disimpan', exact=True)).to_be_visible()
    rows = p.locator('.import-table tbody tr')
    warung = rows.filter(has_text='POS WARUNG CONTOH')
    unknown = rows.filter(has_text='POS UNKNOWN QRS')
    kantin = rows.filter(has_text='POS KANTIN CONTOH')
    suggestion = warung.get_by_test_id('import-history-suggestion')
    expect(warung.locator('.import-row-category')).to_have_value(UNCAT)
    expect(suggestion).to_contain_text('Saran dari riwayat')
    expect(suggestion).to_contain_text('3 dari 3 transaksi terakhir')
    expect(unknown.get_by_test_id('import-history-suggestion')).to_have_count(0)
    expect(p.locator('.category-import-summary')).to_contain_text('1 mutasi punya saran dari riwayat')
    expect(p.locator('.category-import-summary')).to_contain_text('1 kategori diisi dari riwayat')
    expect(kantin.locator('.import-row-category')).to_have_value('Makan & minum')
    expect(kantin.get_by_test_id('import-history-suggestion')).to_have_count(0)
    expect(kantin.get_by_test_id('import-history-filled')).to_contain_text('Riwayat saat dibaca')
    expect(unknown.get_by_test_id('import-history-filled')).to_have_count(0)
    expect(warung.get_by_test_id('import-history-filled')).to_have_count(0)
    assert p.evaluate('(key)=>localStorage.getItem(key)', FINANCE) == raw_before, 'Preview changed financial storage'
    case.byte_comparisons += 1
    suggestion.get_by_role('button', name='Makan & minum', exact=True).click()
    expect(warung.locator('.import-row-category')).to_have_value('Makan & minum')
    expect(suggestion).to_have_count(0)
    p.get_by_role('button', name='Simpan 3 transaksi', exact=True).click()
    expect(p.get_by_role('heading', name='Periksa sebelum disimpan', exact=True)).to_have_count(0)
    saved = stored_document(p)
    imported = [row for row in saved['state']['entries'] if not row['id'].startswith(('warung-', 'kantin-'))]
    assert {row['note']: row['category'] for row in imported} == {'POS WARUNG CONTOH': 'Makan & minum', 'POS UNKNOWN QRS': UNCAT, 'POS KANTIN CONTOH': 'Makan & minum'}, imported
    case.semantic_comparisons += 1
    # MW-177c: one saved record still has no category, so the result panel offers the existing dialog.
    autofill = p.get_by_test_id('import-result').get_by_test_id('import-result-autofill')
    expect(autofill).to_have_text('Isi kategori otomatis')
    raw_saved = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    autofill.click()
    dialog = p.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    expect(dialog).to_be_visible()
    dialog.locator('.modal-footer').get_by_role('button', name=re.compile(r'^(Batal|Tutup)$')).click()
    expect(dialog).to_have_count(0)
    assert p.evaluate('(key)=>localStorage.getItem(key)', FINANCE) == raw_saved, 'Opening the dialog changed financial storage'
    case.byte_comparisons += 1


def stale_settings(case, *, delayed_reads=False):
    p = case.page
    second = case.new_page()
    second.goto(case.args.url, wait_until='networkidle')
    nav(second, 'Transaksi')
    a, b = case.manager(), case.manager(second)
    case.add_name(a, 'Kategori tab pertama')
    case.add_name(b, 'Kategori tab usang')
    if delayed_reads:
        # MW-164c: the new storage event may reach tab B after it has acquired the category lock.
        from recovery_browser import STALE_VIEW
        second.evaluate(STALE_VIEW, SETTINGS)
    case.save_manager(a)
    saved_raw = p.evaluate('(key) => localStorage.getItem(key)', SETTINGS)
    b.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    second.wait_for_function("""() => !document.querySelector('[role=dialog]')
      || document.querySelector('[role=dialog] [role=alert]')""")
    reader = case.new_page()
    reader.goto(case.args.url, wait_until='networkidle')
    raw = reader.evaluate('(key) => localStorage.getItem(key)', SETTINGS)
    assert raw == saved_raw, "Tab B replaced tab A's saved categories"
    expect(b.get_by_role('alert')).to_be_visible()
    expect(second.locator('.toast')).to_contain_text('Pengaturan berubah di tab lain')
    expect(b.locator('.category-manager-names li').filter(has_text='Kategori tab usang')).to_have_count(1)
    saved = json.loads(raw)
    assert 'Kategori tab pertama' in saved['names'] and 'Kategori tab usang' not in saved['names']
    if delayed_reads:
        assert second.evaluate('window.__staleReads') > 0
        second.evaluate("""() => { window.__catchUpLedger();
          window.dispatchEvent(new StorageEvent('storage', { key: 'uangku:categories:v1' })); }""")
    b.get_by_role('button', name='Batal', exact=True).click()
    b.get_by_role('button', name='Buang perubahan', exact=True).click()  # Unsaved draft: the window asks first.
    b = case.manager(second)
    expect(b.locator('.category-manager-names li').filter(has_text='Kategori tab pertama')).to_have_count(1)
    assert b.locator('.category-manager-names li').filter(has_text='Kategori tab usang').count() == 0
    case.unchanged()


def settings_quota(case):
    p = case.page
    p.evaluate('''()=>{const set=Storage.prototype.setItem;window.rejectCategorySave=true;
        Storage.prototype.setItem=function(key,value){if(key==='uangku:categories:v1'&&window.rejectCategorySave)
        throw new DOMException('Synthetic settings quota','QuotaExceededError');return set.call(this,key,value);};}''')
    dialog = case.manager()
    case.add_name(dialog, 'Kategori draf kuota')
    dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    expect(dialog.get_by_role('alert')).to_be_visible()
    expect(dialog.locator('.category-manager-names li').filter(has_text='Kategori draf kuota')).to_have_count(1)
    assert p.evaluate('(key)=>localStorage.getItem(key)', SETTINGS) == case.settings_raw
    case.unchanged()
    p.evaluate('window.rejectCategorySave=false')
    case.save_manager(dialog)
    assert 'Kategori draf kuota' in p.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).names', SETTINGS)
    case.unchanged()


def pending_settings(case):
    p = case.page
    holder = case.new_page()
    holder.goto(case.args.url, wait_until='networkidle')
    holder.evaluate('''()=>{window.categoryLockReady=false;navigator.locks.request('uangku:category-settings',
        async()=>{window.categoryLockReady=true;await new Promise(resolve=>window.releaseCategoryLock=resolve);});}''')
    holder.wait_for_function('() => window.categoryLockReady===true')
    dialog = case.manager()
    case.add_name(dialog, 'Kategori simpan tertunda')
    dialog.get_by_role('button', name='Simpan pengaturan', exact=True).click()
    expect(dialog.locator('.category-manager')).to_have_attribute('aria-busy', 'true')
    expect(dialog.get_by_label('Nama kategori baru', exact=True)).to_be_disabled()
    p.keyboard.press('Escape')
    expect(dialog).to_be_visible()
    dialog.get_by_role('button', name='Tutup', exact=True).click()
    expect(dialog).to_be_visible()
    case.unchanged()
    holder.evaluate('window.releaseCategoryLock()')
    expect(dialog).to_have_count(0)
    assert 'Kategori simpan tertunda' in p.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).names', SETTINGS)
    case.unchanged()


def financial_quota(case):
    p = case.page
    before = stored_document(p)
    p.evaluate('''()=>{const set=Storage.prototype.setItem;window.rejectFinancialSave=true;
        Storage.prototype.setItem=function(key,value){if(key==='uangku:v1'&&window.rejectFinancialSave)
        throw new DOMException('Synthetic ledger quota','QuotaExceededError');return set.call(this,key,value);};}''')
    p.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    dialog = p.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    dialog.get_by_role('button', name='Terapkan 1 kategori', exact=True).click()
    expect(dialog.get_by_role('alert')).to_be_visible()
    expect(dialog.locator('.category-automation-row').filter(has_text='POS BİM MARKET 123').get_by_role('combobox')).to_have_value('Bahan makanan')
    case.unchanged()
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(p.get_by_test_id('save-status')).to_contain_text(re.compile('belum tersimpan', re.I))
    # MW-88a: with unsaved work a restore is refused in its own words, not as an unreadable file.
    from full_backup_browser import pick_backup
    pick_backup(p, 'synthetic-any.json', b'{"halo":"dunia"}')
    refusal = p.locator('.toast.error')
    expect(refusal).to_have_text('Selesaikan penyimpanan atau unduh pekerjaan yang belum tersimpan sebelum memulihkan cadangan.')
    expect(refusal.locator('details')).to_have_count(0)
    refusal.get_by_role('button', name='Tutup pemberitahuan').click()
    draft_path = case.args.output / f'{case.name}-draft.json'
    with p.expect_download() as download:
        p.get_by_role('button', name='Unduh pekerjaan yang belum tersimpan', exact=True).click()
    download.value.save_as(draft_path)
    draft = read_document(draft_path)
    assert without_categories(draft) == without_categories(before)
    assert next(row for row in draft['state']['entries'] if row['id'] == 'auto')['category'] == 'Bahan makanan'
    assert len(draft['state']['entries']) == len(before['state']['entries'])
    p.evaluate('window.rejectFinancialSave=false')
    p.get_by_role('button', name='Coba simpan lagi', exact=True).click()
    expect(p.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
    assert stored_document(p) == draft
    assert len({row['id'] for row in stored_document(p)['state']['entries']}) == len(before['state']['entries'])
    p.reload(wait_until='networkidle')
    assert stored_document(p) == draft
    case.semantic_comparisons += 3


def financial_conflict(case):
    p = case.page
    before = stored_document(p)
    p.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    dialog = p.get_by_role('dialog', name='Isi kategori otomatis', exact=True)
    second = case.new_page()
    second.goto(case.args.url, wait_until='networkidle')
    nav(second, 'Transaksi')
    second.get_by_role('button', name='Ubah POS BİM MARKET 123', exact=True).click()
    edit = second.get_by_role('dialog')
    edit.get_by_label(re.compile('^Kategori')).select_option('Pendidikan')
    edit.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(edit).to_have_count(0)
    remote = stored_document(second)
    assert next(row for row in remote['state']['entries'] if row['id'] == 'auto')['category'] == 'Pendidikan'
    remote_raw = second.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    assert without_categories(remote) == without_categories(before)
    dialog.get_by_role('button', name='Terapkan 1 kategori', exact=True).click()
    expect(dialog.get_by_role('alert')).to_be_visible()
    case.unchanged(remote_raw)
    def check_conflict(scope):
        problem = scope.get_by_test_id('save-status')
        expect(problem).to_contain_text(re.compile('konflik', re.I))
        expect(problem.get_by_role('button', name='Coba simpan lagi', exact=True)).to_have_count(0)
        expect(problem).to_contain_text('Untuk menerapkan perubahanmu, buka kembali formulir dari catatan terbaru.')
    check_conflict(dialog)
    dialog.get_by_role('button', name='Batal', exact=True).click()
    check_conflict(p)
    case.unchanged(remote_raw)
    p.get_by_role('button', name='Muat catatan terbaru', exact=True).click()
    confirm = p.get_by_role('dialog', name='Muat catatan terbaru?', exact=True)
    confirm.get_by_role('button', name='Muat catatan terbaru', exact=True).click()
    expect(confirm).to_have_count(0)
    expect(p.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
    assert stored_document(p) == remote
    case.semantic_comparisons += 2


TEMPLATES = 'uangku:templates:v1'


def stale_template_add(case):
    """MW-164c: a stale tab keeps its template draft and can retry after catching up."""
    from recovery_browser import STALE_VIEW

    def prepare(page, name):
        page.get_by_role('button', name='Catat transaksi', exact=True).click()
        dialog = page.get_by_role('dialog')
        dialog.get_by_role('button', name='Simpan sebagai template', exact=True).click()
        dialog.get_by_label('Nama template', exact=True).fill(name)
        return dialog

    second = case.new_page()
    second.goto(case.args.url, wait_until='networkidle')
    nav(second, 'Transaksi')
    second.evaluate(STALE_VIEW, TEMPLATES)
    first_draft = prepare(case.page, 'Template A')
    second_draft = prepare(second, 'Template B')
    first_draft.get_by_role('button', name='Simpan template', exact=True).click()
    expect(first_draft.get_by_role('status').filter(has_text='Template “Template A” tersimpan')).to_be_visible()
    saved = case.page.evaluate('(key) => localStorage.getItem(key)', TEMPLATES)
    assert [row['name'] for row in json.loads(saved)] == ['Template A']

    save = second_draft.get_by_role('button', name='Simpan template', exact=True)
    success = second_draft.get_by_role('status').filter(has_text='Template “Template B” tersimpan')
    error = second_draft.get_by_role('alert')
    save.click()
    expect(success.or_(error)).to_be_visible()
    reader = case.new_page()
    reader.goto(case.args.url, wait_until='networkidle')
    raw = reader.evaluate('(key) => localStorage.getItem(key)', TEMPLATES)
    assert raw == saved, f'Tab B replaced the saved list; a fresh tab reads {raw}'
    expect(error).to_contain_text('Template berubah di tab lain')
    expect(success).to_have_count(0)
    expect(second_draft.get_by_label('Nama template', exact=True)).to_have_value('Template B')
    assert second.evaluate('window.__staleReads') > 0

    second.evaluate('window.__catchUpLedger()')
    second.wait_for_function('([key, saved]) => localStorage.getItem(key) === saved', arg=[TEMPLATES, saved])
    save.click()
    expect(success).to_be_visible()
    reader.reload(wait_until='networkidle')
    rows = reader.evaluate('(key) => JSON.parse(localStorage.getItem(key))', TEMPLATES)
    assert [row['name'] for row in rows] == ['Template A', 'Template B']
    assert rows[0] == json.loads(saved)[0]
    case.unchanged()


def transaction_templates(case):
    """MW-13a: save a transaction form as a template without recording it."""
    p = case.page
    stored = lambda: p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES)
    assert stored() is None
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    dialog.get_by_label('Dompet', exact=True).select_option('bank')
    dialog.get_by_label('Nominal', exact=True).fill('45')
    dialog.get_by_label(re.compile('^Kategori')).select_option('Makan & minum')
    dialog.get_by_label(re.compile('^Keterangan')).fill('Kopi pagi')
    dialog.get_by_role('button', name='Simpan sebagai template', exact=True).click()
    expect(dialog.get_by_label('Nama template', exact=True)).to_have_value('Kopi pagi')
    dialog.get_by_role('button', name='Simpan template', exact=True).click()
    expect(dialog.get_by_role('status').filter(has_text='Template “Kopi pagi” tersimpan')).to_be_visible()
    saved = json.loads(stored())
    assert len(saved) == 1 and {k: v for k, v in saved[0].items() if k != 'id'} == {
        'name': 'Kopi pagi', 'type': 'expense', 'walletId': 'bank', 'currency': 'TRY',
        'category': 'Makan & minum', 'note': 'Kopi pagi', 'amount': 4500}, saved
    case.unchanged()
    # The same name is refused and leaves the stored list untouched.
    before = stored()
    dialog.get_by_role('button', name='Simpan sebagai template', exact=True).click()
    dialog.get_by_role('button', name='Simpan template', exact=True).click()
    expect(dialog.get_by_role('alert')).to_contain_text('sudah dipakai')
    assert stored() == before
    dialog.get_by_label('Nominal', exact=True).fill('-3')
    dialog.get_by_label('Nama template', exact=True).fill('Nominal salah')
    dialog.get_by_role('button', name='Simpan template', exact=True).click()
    expect(dialog.get_by_role('alert')).to_contain_text('lebih besar dari nol')
    assert stored() == before
    # Blank amount is allowed; Enter in the name saves the template, not the transaction.
    dialog.get_by_label('Nominal', exact=True).fill('')
    dialog.get_by_label('Nama template', exact=True).fill('Belanja variabel')
    dialog.get_by_label('Nama template', exact=True).press('Enter')
    expect(dialog.get_by_role('status').filter(has_text='Belanja variabel')).to_be_visible()
    second = json.loads(stored())[1]
    assert second['name'] == 'Belanja variabel' and 'amount' not in second
    case.unchanged()
    dialog.get_by_role('button', name='Batal', exact=True).click()
    dialog.get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    # MW-133c: a new transfer offers the template button too; edits of existing entries offer none.
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    dialog.get_by_role('button', name='Transfer', exact=True).click()
    expect(dialog.get_by_role('button', name='Simpan sebagai template', exact=True)).to_have_count(1)
    dialog.get_by_role('button', name='Batal', exact=True).click()
    if p.get_by_role('button', name='Buang isian', exact=True).count():
        p.get_by_role('button', name='Buang isian', exact=True).click()
    p.get_by_role('button', name='Ubah Historical category retained', exact=True).click()
    expect(p.get_by_role('dialog').get_by_role('button', name='Simpan sebagai template', exact=True)).to_have_count(0)
    p.get_by_role('dialog').get_by_role('button', name='Batal', exact=True).click()
    # An unreadable stored list is never replaced.
    p.evaluate('(key)=>localStorage.setItem(key,"{broken")', TEMPLATES)
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    dialog.get_by_role('button', name='Simpan sebagai template', exact=True).click()
    dialog.get_by_role('button', name='Simpan template', exact=True).click()
    expect(dialog.get_by_role('alert')).to_contain_text('tidak dapat dibaca')
    assert stored() == '{broken'
    case.unchanged()


def template_quick_fill(case):
    """MW-13b: a saved template fills a new transaction form, dated today."""
    p = case.page
    templates = [
        {'id': 'kopi', 'name': 'Kopi pagi', 'type': 'expense', 'walletId': 'bank', 'currency': 'TRY',
         'category': 'Makan & minum', 'amount': 4500, 'note': 'Kopi dekat kampus'},
        {'id': 'gaji', 'name': 'Gaji bulanan', 'type': 'income', 'walletId': 'bank', 'currency': 'TRY',
         'category': 'Gaji', 'note': 'Gaji'},
        {'id': 'lama', 'name': 'Dompet lama', 'type': 'expense', 'walletId': 'gone', 'currency': 'TRY',
         'category': 'Transportasi', 'amount': 100, 'note': ''},
    ]
    raw = compact(templates)
    p.evaluate('([key,value])=>localStorage.setItem(key,value)', [TEMPLATES, raw])
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    expect(quick.get_by_role('button', name=re.compile('^Isi dari template '))).to_have_count(3)
    dialog.locator('input[type=date]').fill('2026-10-01')
    quick.get_by_role('button', name='Isi dari template Kopi pagi', exact=True).click()
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('45')
    expect(dialog.get_by_label(re.compile('^Kategori'))).to_have_value('Makan & minum')
    expect(dialog.get_by_label(re.compile('^Keterangan'))).to_have_value('Kopi dekat kampus')
    expect(dialog.locator('input[type=date]')).to_have_value('2026-10-31')
    expect(quick.get_by_role('status')).to_contain_text('Kopi pagi')
    case.unchanged()  # Filling the form is not a write.
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    document = stored_document(p)
    added = [entry for entry in document['state']['entries'] if entry['note'] == 'Kopi dekat kampus']
    assert len(added) == 1, added
    assert {k: added[0][k] for k in ['type', 'walletId', 'amount', 'category', 'date']} == {
        'type': 'expense', 'walletId': 'bank', 'amount': 4500, 'category': 'Makan & minum', 'date': '2026-10-31'}, added
    assert p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES) == raw
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # Income template without amount and with a category that is not active here.
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    quick.get_by_role('button', name='Isi dari template Gaji bulanan', exact=True).click()
    expect(dialog.get_by_role('button', name='Pemasukan', exact=True)).to_have_class(re.compile('active'))
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('')
    expect(dialog.get_by_label(re.compile('^Kategori'))).to_have_value(UNCAT)
    expect(quick.get_by_role('status')).to_contain_text('sudah tidak aktif')
    # A template whose wallet no longer exists leaves wallet and amount for the user.
    quick.get_by_role('button', name='Isi dari template Dompet lama', exact=True).click()
    expect(quick.get_by_role('status')).to_contain_text('Dompet template sudah tidak aktif')
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('')
    dialog.get_by_role('button', name='Batal', exact=True).click()
    dialog.get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    # Editing an existing entry offers no template list.
    p.get_by_role('button', name='Ubah Historical category retained', exact=True).click()
    expect(p.get_by_role('dialog').get_by_role('group', name='Template transaksi')).to_have_count(0)
    p.get_by_role('dialog').get_by_role('button', name='Batal', exact=True).click()
    case.unchanged()
    # Kerangka 3.7.3: templates can be renamed and removed; neither touches the ledger.
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    quick.get_by_role('button', name='Kelola template', exact=True).click()
    quick.get_by_role('button', name='Ganti nama template Kopi pagi', exact=True).click()
    rename = quick.get_by_label('Nama baru untuk template Kopi pagi', exact=True)
    rename.fill('gaji BULANAN')  # Another template already uses this name.
    quick.get_by_role('button', name='Simpan nama', exact=True).click()
    expect(quick.get_by_role('alert')).to_contain_text('sudah dipakai')
    assert p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES) == raw, 'Refused rename was written'
    rename.fill('Kopi sore')
    rename.press('Enter')
    expect(quick.get_by_role('button', name='Ganti nama template Kopi sore', exact=True)).to_be_visible()
    renamed = json.loads(p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES))
    before = json.loads(raw)
    assert [row['name'] for row in renamed] == ['Kopi sore' if row['name'] == 'Kopi pagi' else row['name'] for row in before]
    assert [{k: v for k, v in row.items() if k != 'name'} for row in renamed] == [{k: v for k, v in row.items() if k != 'name'} for row in before]
    quick.get_by_role('button', name='Hapus template Dompet lama', exact=True).click()
    expect(quick.get_by_role('button', name='Hapus template Dompet lama', exact=True)).to_have_count(0)
    assert [row['name'] for row in json.loads(p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES))] == [row['name'] for row in renamed if row['name'] != 'Dompet lama']
    quick.get_by_role('button', name='Selesai', exact=True).click()
    expect(quick.get_by_role('button', name=re.compile('^Isi dari template '))).to_have_count(2)
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)  # Template upkeep is not an unsaved transaction.
    case.unchanged()


def monthly_routines(case):
    """MW-133b: a template with a due day is listed under "Rutin bulan ini"; Catat only fills the form."""
    p = case.page
    templates = [
        {'id': 'sewa', 'name': 'Sewa kamar', 'type': 'expense', 'walletId': 'bank', 'currency': 'TRY',
         'category': 'Makan & minum', 'amount': 4500, 'note': 'Sewa kamar bulanan'},
        {'id': 'kopi', 'name': 'Kopi pagi', 'type': 'expense', 'walletId': 'bank', 'currency': 'TRY',
         'category': 'Makan & minum', 'amount': 300, 'note': 'Kopi tanpa jadwal'},
    ]
    raw = compact(templates)
    stored = lambda: p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES)
    p.evaluate('([key,value])=>localStorage.setItem(key,value)', [TEMPLATES, raw])
    p.reload(wait_until='networkidle')
    panel = p.get_by_test_id('monthly-routines')
    # No template has a due day yet: the overview shows no routine panel.
    nav(p, 'Ringkasan')
    expect(p.locator('.dashboard-columns')).to_have_count(1)
    expect(panel).to_have_count(0)
    # The due day is set in Kelola template; only that template changes and the ledger is untouched.
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    quick.get_by_role('button', name='Kelola template', exact=True).click()
    due = quick.get_by_label('Jatuh tempo bulanan template Sewa kamar', exact=True)
    expect(due).to_have_value('')
    due.select_option('5')
    p.wait_for_function('([key, before]) => localStorage.getItem(key) !== before', arg=[TEMPLATES, raw])
    expect(due).to_have_value('5')
    with_due = json.loads(stored())
    assert with_due == [{**templates[0], 'dueDay': 5}, templates[1]], with_due
    assert not page_overflows(dialog), 'Template list overflows the dialog'
    quick.get_by_role('button', name='Selesai', exact=True).click()
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    # The fixed test clock is 31 Oct 2026, so a routine due on the 5th is late.
    nav(p, 'Ringkasan')
    expect(panel).to_be_visible()
    expect(panel.get_by_role('heading', name='Rutin bulan ini')).to_be_visible()
    expect(panel.locator('.routine-list li')).to_have_count(1)
    expect(panel).to_contain_text('1 belum dicatat')
    expect(panel).to_contain_text('Jatuh tempo 5 Okt')
    expect(panel).to_contain_text('Terlambat')
    expect(panel).not_to_contain_text('Kopi pagi')
    assert not page_overflows(panel), 'Routine panel overflows'
    panel.scroll_into_view_if_needed()
    p.screenshot(path=str(case.args.output / f'{case.name}-routine-due.png'))
    # Catat opens the filled form and writes nothing; leaving it keeps the routine unrecorded.
    record = panel.get_by_role('button', name='Catat rutin Sewa kamar', exact=True)
    record.click()
    dialog = p.get_by_role('dialog')
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('45')
    expect(dialog.get_by_label(re.compile('^Keterangan'))).to_have_value('Sewa kamar bulanan')
    expect(dialog.locator('input[type=date]')).to_have_value('2026-10-31')
    expect(dialog.get_by_role('group', name='Template transaksi', exact=True).get_by_role('status')).to_contain_text('Sewa kamar')
    case.unchanged()
    assert json.loads(stored()) == with_due
    dialog.get_by_role('button', name='Batal', exact=True).click()
    dialog.get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    assert json.loads(stored()) == with_due
    expect(record).to_be_visible()
    # MW-291: "Sudah dicatat" marks a bill recorded another way without touching the ledger, and Urungkan puts it back.
    panel.get_by_role('button', name='Tandai Sewa kamar sudah dicatat', exact=True).click()
    p.wait_for_function('(key) => JSON.parse(localStorage.getItem(key)).some(row => row.lastRecordedOn)', arg=TEMPLATES)
    assert json.loads(stored()) == [{**templates[0], 'dueDay': 5, 'lastRecordedOn': '2026-10-31'}, templates[1]]
    expect(panel).to_contain_text('Semua sudah dicatat')
    case.unchanged()
    p.get_by_role('button', name='Urungkan', exact=True).click()
    p.wait_for_function('(key) => !JSON.parse(localStorage.getItem(key)).some(row => row.lastRecordedOn)', arg=TEMPLATES)
    assert json.loads(stored()) == with_due
    expect(panel).to_contain_text('1 belum dicatat')
    case.unchanged()
    # Saving the transaction is what marks the routine.
    record.click()
    dialog = p.get_by_role('dialog')
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('45')
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    document = stored_document(p)
    added = [entry for entry in document['state']['entries'] if entry['note'] == 'Sewa kamar bulanan']
    assert len(added) == 1, added
    assert {k: added[0][k] for k in ['type', 'walletId', 'amount', 'category', 'date']} == {
        'type': 'expense', 'walletId': 'bank', 'amount': 4500, 'category': 'Makan & minum', 'date': '2026-10-31'}, added
    p.wait_for_function('(key) => JSON.parse(localStorage.getItem(key)).some(row => row.lastRecordedOn)', arg=TEMPLATES)
    marked = json.loads(stored())
    assert marked == [{**templates[0], 'dueDay': 5, 'lastRecordedOn': '2026-10-31'}, templates[1]], marked
    expect(panel).to_contain_text('Semua sudah dicatat')
    expect(panel).to_contain_text('Sudah dicatat')
    expect(panel).not_to_contain_text('Terlambat')
    expect(panel.get_by_role('button', name=re.compile('^Catat rutin '))).to_have_count(0)
    panel.scroll_into_view_if_needed()
    p.screenshot(path=str(case.args.output / f'{case.name}-routine-recorded.png'))
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # A template without a due day is never written to when a transaction is filled from it.
    marked_raw = stored()
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    dialog.get_by_role('group', name='Template transaksi', exact=True).get_by_role(
        'button', name='Isi dari template Kopi pagi', exact=True).click()
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('3')
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    document = stored_document(p)
    assert len([entry for entry in document['state']['entries'] if entry['note'] == 'Kopi tanpa jadwal']) == 1
    assert stored() == marked_raw, 'A template without a due day was written to'
    # Clearing the due day removes the panel and both routine fields: the list holds only old-format fields again.
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    quick.get_by_role('button', name='Kelola template', exact=True).click()
    due = quick.get_by_label('Jatuh tempo bulanan template Sewa kamar', exact=True)
    expect(due).to_have_value('5')
    due.select_option('')
    p.wait_for_function('([key, before]) => localStorage.getItem(key) !== before', arg=[TEMPLATES, marked_raw])
    assert json.loads(stored()) == templates, stored()
    quick.get_by_role('button', name='Selesai', exact=True).click()
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    nav(p, 'Ringkasan')
    expect(p.locator('.dashboard-columns')).to_have_count(1)
    expect(panel).to_have_count(0)


def transfer_template(case):
    """MW-133c: a transfer saved as a template fills both wallets, amount and fee; only saving writes."""
    p = case.page
    stored = lambda: p.evaluate('(key)=>localStorage.getItem(key)', TEMPLATES)
    assert stored() is None
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    dialog.get_by_role('button', name='Transfer', exact=True).click()
    dialog.get_by_label('Dari dompet', exact=True).select_option('bank')
    dialog.get_by_label('Ke dompet', exact=True).select_option('cash')
    dialog.get_by_label('Nominal yang keluar', exact=True).fill('120')
    dialog.get_by_label(re.compile('^Biaya tambahan')).fill('5')
    dialog.get_by_label(re.compile('^Keterangan')).fill('Tabungan sintetis')
    dialog.get_by_role('button', name='Simpan sebagai template', exact=True).click()
    expect(dialog.get_by_label('Nama template', exact=True)).to_have_value('Tabungan sintetis')
    expect(dialog.locator('.template-save-panel')).to_contain_text('Kurs dan tanggal tidak disimpan')
    dialog.get_by_role('button', name='Simpan template', exact=True).click()
    expect(dialog.get_by_role('status').filter(has_text='Template “Tabungan sintetis” tersimpan')).to_be_visible()
    saved = json.loads(stored())
    assert len(saved) == 1 and {k: v for k, v in saved[0].items() if k != 'id'} == {
        'name': 'Tabungan sintetis', 'type': 'transfer', 'walletId': 'bank', 'toWalletId': 'cash', 'currency': 'TRY',
        'category': '', 'note': 'Tabungan sintetis', 'amount': 12000, 'fee': 500}, saved
    case.unchanged()  # Saving a template records nothing.
    dialog.get_by_role('button', name='Batal', exact=True).click()
    dialog.get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    raw = stored()
    # The quick fill switches an expense form to a transfer dated today, with both wallets, amount and fee.
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    template_button = quick.get_by_role('button', name='Isi dari template Tabungan sintetis', exact=True)
    expect(template_button).to_have_attribute('title', re.compile('^Transfer ke Synthetic second bank'))
    template_button.click()
    expect(dialog.get_by_role('button', name='Transfer', exact=True)).to_have_class(re.compile('active'))
    expect(dialog.get_by_label('Dari dompet', exact=True)).to_have_value('bank')
    expect(dialog.get_by_label('Ke dompet', exact=True)).to_have_value('cash')
    expect(dialog.get_by_label('Nominal yang keluar', exact=True)).to_have_value('120')
    expect(dialog.get_by_label(re.compile('^Biaya tambahan'))).to_have_value('5')
    expect(dialog.get_by_label(re.compile('^Keterangan'))).to_have_value('Tabungan sintetis')
    expect(dialog.locator('input[type=date]')).to_have_count(1)
    expect(dialog.locator('input[type=date]')).to_have_value('2026-10-31')
    expect(quick.get_by_role('status')).to_contain_text('Tabungan sintetis')
    assert not page_overflows(dialog), 'Transfer template form overflows the dialog'
    p.screenshot(path=str(case.args.output / f'{case.name}-filled.png'))
    case.unchanged()  # Filling the form is not a write.
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    added = [entry for entry in stored_document(p)['state']['entries'] if entry['note'] == 'Tabungan sintetis']
    assert len(added) == 1, added
    assert {k: added[0].get(k) for k in ['type', 'walletId', 'toWalletId', 'amount', 'toAmount', 'fee', 'category', 'date']} == {
        'type': 'transfer', 'walletId': 'bank', 'toWalletId': 'cash', 'amount': 12000, 'toAmount': 12000, 'fee': 500,
        'category': '', 'date': '2026-10-31'}, added
    assert stored() == raw, 'A template without a due day was written to'
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # A transfer template can be a monthly routine; Catat opens the transfer form and saving marks it.
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    quick.get_by_role('button', name='Kelola template', exact=True).click()
    expect(quick).to_contain_text('Transfer ke Synthetic second bank')
    quick.get_by_label('Jatuh tempo bulanan template Tabungan sintetis', exact=True).select_option('25')
    p.wait_for_function('([key, before]) => localStorage.getItem(key) !== before', arg=[TEMPLATES, raw])
    assert json.loads(stored()) == [{**saved[0], 'dueDay': 25}], stored()
    # MW-323: the routine can end; with this month as its last it still shows, marked as the last month.
    raw = stored()
    end = quick.get_by_label('Rutin template Tabungan sintetis berakhir', exact=True)
    expect(end).to_have_value('')
    end.select_option(label='Berakhir bulan ini')
    p.wait_for_function('([key, before]) => localStorage.getItem(key) !== before', arg=[TEMPLATES, raw])
    assert json.loads(stored()) == [{**saved[0], 'dueDay': 25, 'endMonth': '2026-10'}], stored()
    quick.get_by_role('button', name='Selesai', exact=True).click()
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    nav(p, 'Ringkasan')
    panel = p.get_by_test_id('monthly-routines')
    expect(panel).to_contain_text('Transfer')
    expect(panel).to_contain_text('Terlambat')
    expect(panel).to_contain_text('Bulan terakhir')
    assert not page_overflows(panel), 'Routine panel overflows'
    panel.get_by_role('button', name='Catat rutin Tabungan sintetis', exact=True).click()
    dialog = p.get_by_role('dialog')
    expect(dialog.get_by_label('Ke dompet', exact=True)).to_have_value('cash')
    expect(dialog.get_by_label('Nominal yang keluar', exact=True)).to_have_value('120')
    case.unchanged()
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    p.wait_for_function('(key) => JSON.parse(localStorage.getItem(key)).some(row => row.lastRecordedOn)', arg=TEMPLATES)
    assert json.loads(stored()) == [{**saved[0], 'dueDay': 25, 'endMonth': '2026-10', 'lastRecordedOn': '2026-10-31'}], stored()
    expect(panel).to_contain_text('Semua sudah dicatat')
    assert len([entry for entry in stored_document(p)['state']['entries'] if entry['note'] == 'Tabungan sintetis']) == 2
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # A destination that no longer exists is left for the user, with a warning, instead of being guessed.
    gone = compact([{**saved[0], 'toWalletId': 'hilang'}])
    p.evaluate('([key,value])=>localStorage.setItem(key,value)', [TEMPLATES, gone])
    p.reload(wait_until='networkidle')
    nav(p, 'Transaksi')
    p.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = p.get_by_role('dialog')
    quick = dialog.get_by_role('group', name='Template transaksi', exact=True)
    quick.get_by_role('button', name='Isi dari template Tabungan sintetis', exact=True).click()
    expect(quick.get_by_role('status')).to_contain_text('Dompet tujuan template sudah tidak aktif')
    destination = dialog.get_by_label('Ke dompet', exact=True)
    expect(destination).to_have_value('')
    expect(destination.locator('option:checked')).to_have_text('Pilih dompet tujuan')
    # The required destination blocks saving until the user picks one.
    assert destination.evaluate('(el) => el.validity.valueMissing') is True
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_be_visible()
    case.unchanged()
    assert stored() == gone
    dialog.get_by_role('button', name='Batal', exact=True).click()
    dialog.get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()


def repeat_entry_fixture():
    """MW-133d: two synthetic entries dated before the fixed test day, so "dated today" is observable."""
    data = fixture()
    data['state']['entries'] += [
        {'id': 'ulang', 'date': '2026-10-12', 'type': 'expense', 'walletId': 'bank', 'amount': 7500,
         'category': 'Pendidikan', 'note': 'Fotokopi diktat sintetis'},
        {'id': 'pindah', 'date': '2026-10-14', 'type': 'transfer', 'walletId': 'bank', 'amount': 1200,
         'category': '', 'note': 'Pindah tabungan sintetis', 'toWalletId': 'cash', 'toAmount': 1200, 'fee': 500},
    ]
    return data


def repeat_entry(case):
    """MW-133d: "Catat lagi seperti ini" opens a new form filled from an entry; only saving writes."""
    p = case.page

    def open_detail(entry_id):
        p.locator(f'tr[data-entry-id="{entry_id}"] .transaction-open').click()
        return p.get_by_role('dialog', name='Rincian transaksi', exact=True)

    def entries(note):
        return [entry for entry in stored_document(p)['state']['entries'] if entry['note'] == note]

    def facts(entry):
        # The stored codec may change on the first save; the money facts of an entry may not.
        return {k: entry.get(k) for k in ['id', 'date', 'type', 'walletId', 'toWalletId', 'amount', 'toAmount', 'fee', 'category', 'note']}

    original = entries('Fotokopi diktat sintetis')
    assert len(original) == 1, original
    detail = open_detail('ulang')
    again = detail.get_by_role('button', name='Catat lagi seperti ini', exact=True)
    expect(again).to_be_visible()
    expect(detail.get_by_role('button', name='Ubah', exact=True)).to_be_visible()
    assert not page_overflows(detail), 'Detail dialog overflows with three buttons'
    p.screenshot(path=str(case.args.output / f'{case.name}-repeat-detail.png'))
    # The button only opens a filled form dated today; nothing is written and leaving discards it.
    again.click()
    dialog = p.get_by_role('dialog', name='Catat transaksi', exact=True)
    expect(dialog.get_by_role('button', name='Pengeluaran', exact=True)).to_have_class(re.compile('active'))
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('75')
    expect(dialog.get_by_label(re.compile('^Kategori'))).to_have_value('Pendidikan')
    expect(dialog.get_by_label(re.compile('^Keterangan'))).to_have_value('Fotokopi diktat sintetis')
    expect(dialog.locator('input[type=date]')).to_have_value('2026-10-31')
    expect(dialog.get_by_test_id('repeat-notice')).to_contain_text('Belum ada yang dicatat')
    assert not page_overflows(dialog), 'Filled form overflows'
    p.screenshot(path=str(case.args.output / f'{case.name}-repeat-form.png'))
    case.unchanged()
    dialog.get_by_role('button', name='Batal', exact=True).click()
    p.get_by_role('dialog').get_by_role('button', name='Buang isian', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()
    # Saving adds one new entry dated today; the entry it was copied from stays exactly as it was.
    open_detail('ulang').get_by_role('button', name='Catat lagi seperti ini', exact=True).click()
    dialog = p.get_by_role('dialog', name='Catat transaksi', exact=True)
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('75')
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    both = entries('Fotokopi diktat sintetis')
    assert len(both) == 2, both
    assert [facts(entry) for entry in both if entry['id'] == 'ulang'] == [facts(entry) for entry in original], both
    added = [entry for entry in both if entry['id'] != 'ulang'][0]
    assert {k: added[k] for k in ['type', 'walletId', 'amount', 'category', 'date']} == {
        'type': 'expense', 'walletId': 'bank', 'amount': 7500, 'category': 'Pendidikan', 'date': '2026-10-31'}, added
    assert not added.get('sourceKey') and not added.get('importBatch'), added
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # "Simpan & catat lagi" saves the copy and empties the form; the notice that nothing is recorded yet must go.
    open_detail('ulang').get_by_role('button', name='Catat lagi seperti ini', exact=True).click()
    dialog = p.get_by_role('dialog', name='Catat transaksi', exact=True)
    expect(dialog.get_by_test_id('repeat-notice')).to_have_count(1)
    dialog.get_by_role('button', name='Simpan & catat lagi', exact=True).click()
    expect(dialog.get_by_label('Nominal', exact=True)).to_have_value('')
    expect(dialog.get_by_test_id('repeat-notice')).to_have_count(0)
    assert len(entries('Fotokopi diktat sintetis')) == 3
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # A transfer keeps both wallets, the amount and the fee.
    before_transfer = entries('Pindah tabungan sintetis')
    open_detail('pindah').get_by_role('button', name='Catat lagi seperti ini', exact=True).click()
    dialog = p.get_by_role('dialog', name='Pindah uang', exact=True)
    expect(dialog.get_by_role('button', name='Transfer', exact=True)).to_have_class(re.compile('active'))
    expect(dialog.get_by_label('Dari dompet', exact=True)).to_have_value('bank')
    expect(dialog.get_by_label('Ke dompet', exact=True)).to_have_value('cash')
    expect(dialog.get_by_label('Nominal yang keluar', exact=True)).to_have_value('12')
    expect(dialog.get_by_label(re.compile('^Biaya tambahan'))).to_have_value('5')
    expect(dialog.locator('input[type=date]')).to_have_value('2026-10-31')
    case.unchanged()
    dialog.get_by_role('button', name='Simpan transaksi', exact=True).click()
    expect(p.get_by_role('dialog')).to_have_count(0)
    transfers = entries('Pindah tabungan sintetis')
    assert len(transfers) == 2, transfers
    assert [facts(entry) for entry in transfers if entry['id'] == 'pindah'] == [facts(entry) for entry in before_transfer], transfers
    added = [entry for entry in transfers if entry['id'] != 'pindah'][0]
    assert {k: added[k] for k in ['type', 'walletId', 'toWalletId', 'amount', 'toAmount', 'fee', 'date']} == {
        'type': 'transfer', 'walletId': 'bank', 'toWalletId': 'cash', 'amount': 1200, 'toAmount': 1200,
        'fee': 500, 'date': '2026-10-31'}, added
    case.raw = p.evaluate('(key)=>localStorage.getItem(key)', FINANCE)
    # A balance check and a bank row still waiting for review are never offered for copying.
    for entry_id in ['adjustment', 'pending']:
        detail = open_detail(entry_id)
        expect(detail.get_by_role('button', name='Tutup rincian', exact=True)).to_be_visible()
        expect(detail.get_by_role('button', name='Catat lagi seperti ini', exact=True)).to_have_count(0)
        detail.get_by_role('button', name='Tutup rincian', exact=True).click()
        expect(p.get_by_role('dialog')).to_have_count(0)
    case.unchanged()


def page_overflows(locator):
    return locator.evaluate('(el)=>el.scrollWidth>el.clientWidth+1')


def visuals(case):
    dialog = case.manager()
    case.capture('manager')
    dialog.get_by_role('button', name='Batal', exact=True).click()
    case.page.get_by_role('button', name='Isi kategori otomatis', exact=True).click()
    case.capture('automation')
    case.unchanged()


def main():
    from full_backup_browser import category_suite_case
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--url', default=os.environ.get('UANGKU_TEST_URL', 'http://127.0.0.1:4180'))
    parser.add_argument('--only', default='')
    args = parser.parse_args()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    build = assert_production_url(args.url)
    results = []
    cases = [('manager-desktop-light', {}, manager_lifecycle),
             ('download-link-full', {'width': 390}, lambda c: download_link_lifetime(c, settings=False)),
             ('download-link-settings', {'width': 390}, lambda c: download_link_lifetime(c, settings=True)),
             ('share-backup-mobile', {'width': 390}, share_backup),
             ('share-backup-desktop-dark', {'theme': 'dark'}, share_backup),
             ('check-backup-file-mobile', {'width': 390}, check_backup_file),
             ('check-backup-file-desktop-dark', {'theme': 'dark'}, check_backup_file),
             ('category-unload-unapplied-fields', {}, category_unload),
             ('rename-category-desktop', {}, rename_category),
             ('rename-category-mobile-dark', {'width': 390, 'theme': 'dark'}, rename_category),
             ('category-pack-desktop', {}, category_pack),
             ('category-pack-mobile-dark', {'width': 390, 'theme': 'dark'}, category_pack),
             ('manager-mobile-dark', {'width': 390, 'theme': 'dark'}, manager_lifecycle),
             ('full-backup-desktop', {}, category_suite_case),
             ('full-backup-mobile', {'width': 390, 'theme': 'dark'}, category_suite_case),
             ('budget-limits-desktop', {}, budget_limits),
             ('budget-limits-mobile-dark', {'width': 390, 'theme': 'dark'}, budget_limits),
             ('budget-warning-desktop', {}, budget_warning),
             ('budget-warning-mobile-dark', {'width': 390, 'theme': 'dark'}, budget_warning),
             ('budget-form-desktop', {}, budget_form),
             ('budget-form-mobile-dark', {'width': 390, 'theme': 'dark'}, budget_form),
             ('budget-progress-desktop', {}, budget_progress),
             ('budget-progress-mobile-dark', {'width': 390, 'theme': 'dark'}, budget_progress),
             ('budget-total-desktop', {}, budget_total),
             ('budget-total-mobile-dark', {'width': 390, 'theme': 'dark'}, budget_total),
             ('history-auto-suggest-conflict-pending', {}, history_automation),
             ('merchant-history-suggestions', {'initial': merchant_history_fixture()}, merchant_history),
             ('merchant-rule-simple', {'initial': merchant_history_fixture()}, merchant_rule),
             ('merchant-rule-gofood', {'initial': merchant_history_fixture(
                 'Pembayaran dengan Jago Pay · GoPay · 004 - GO-FOODWarung Contoh, Malang')}, merchant_rule),
             ('merchant-rule-quota', {'initial': merchant_history_fixture()}, merchant_rule_quota),
             ('merchant-rule-conflict', {'initial': merchant_history_fixture()}, merchant_rule_conflict),
             ('merchant-rule-conflict-stale-view', {'initial': merchant_history_fixture()}, merchant_rule_conflict_stale_view),
             ('merchant-rule-recovery', {'initial': merchant_history_fixture()}, merchant_rule_recovery),
             ('merchant-rule-capacity', {'initial': merchant_history_fixture()}, merchant_rule_capacity),
             ('merchant-rule-protected', {'initial': merchant_history_fixture()}, protected_merchant_rule),
             ('source-import-desktop', {'empty': True}, source_import),
             ('source-import-mobile-dark', {'empty': True, 'width': 390, 'theme': 'dark'}, source_import),
             ('import-history-desktop', {'initial': import_history_fixture()}, import_history),
             ('import-history-mobile-dark', {'initial': import_history_fixture(), 'width': 390, 'theme': 'dark'}, import_history),
             ('settings-stale-tab-CAS', {}, stale_settings),
             ('settings-delayed-storage-CAS', {}, lambda case: stale_settings(case, delayed_reads=True)),
             ('settings-quota-retains-draft', {}, settings_quota),
             ('settings-pending-close-guard', {}, pending_settings),
             ('financial-quota-draft-and-retry', {}, financial_quota),
             ('financial-stale-category-conflict', {}, financial_conflict),
             ('template-stale-add-retry', {}, stale_template_add),
             ('transaction-templates-desktop', {}, transaction_templates),
             ('transaction-templates-mobile-dark', {'width': 390, 'theme': 'dark'}, transaction_templates),
             ('template-quick-fill-desktop', {}, template_quick_fill),
             ('template-quick-fill-mobile-dark', {'width': 390, 'theme': 'dark'}, template_quick_fill),
             ('monthly-routines-desktop', {}, monthly_routines),
             ('monthly-routines-mobile-dark', {'width': 390, 'theme': 'dark'}, monthly_routines),
             ('transfer-template-desktop', {}, transfer_template),
             ('transfer-template-mobile-dark', {'width': 390, 'theme': 'dark'}, transfer_template),
             ('repeat-entry-desktop', {'initial': repeat_entry_fixture()}, repeat_entry),
             ('repeat-entry-mobile-dark', {'initial': repeat_entry_fixture(), 'width': 390, 'theme': 'dark'}, repeat_entry)]
    for width, theme in [(1440, 'light'), (1440, 'dark'), (390, 'light'), (390, 'dark'), (320, 'dark')]:
        cases.append((f'visual-{width}-{theme}', {'width': width, 'theme': theme}, visuals))
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        version = browser.version
        try:
            for name, options, run in cases:
                if args.only and args.only not in name:
                    continue
                began, case = time.monotonic(), None
                result = {'name': name, 'status': 'failed'}
                try:
                    assert assert_production_url(args.url) == build, 'Production build changed during suite'
                    case = Case(browser, args, name, **options)
                    evidence = run(case)
                    if evidence:
                        result['checks'] = evidence
                    assert not case.errors, case.errors
                    result['status'] = 'passed'
                except Exception as error:
                    result.update({'error': str(error), 'traceback': traceback.format_exc()})
                    if case:
                        try:
                            case.page.screenshot(path=str(args.output / f'{name}-failure.png'), full_page=True)
                        except Exception:
                            pass
                finally:
                    if case:
                        result.update({'exact_financial_byte_comparisons': case.byte_comparisons,
                                       'financial_semantic_invariance_checks': case.semantic_comparisons,
                                       'page_errors': case.errors, 'contrasts': case.contrasts})
                        case.context.close()
                result['seconds'] = round(time.monotonic() - began, 3)
                results.append(result)
                print(compact({key: value for key, value in result.items() if key not in ['contrasts', 'traceback']}), flush=True)
        finally:
            browser.close()
    final_identity = {'passed': False}
    try:
        final_identity = {'passed': assert_production_url(args.url) == build}
    except Exception as error:
        final_identity['error'] = str(error)
    report = {'synthetic_only': True, 'fresh_contexts': True, 'browser_version': version,
              'dist_sha256': build, 'url': args.url, 'final_build_identity': final_identity,
              'scope': 'Chromium desktop and mobile emulation; no physical-device or manual screen-reader claim',
              'contrast_scope': 'Visible steady-state solid text/control/placeholder samples at modal scroll positions; gradients and disabled controls excluded',
              'results': results, 'passed': bool(results) and all(row['status'] == 'passed' for row in results) and final_identity['passed']}
    (args.output / 'summary.json').write_bytes((json.dumps(report, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
    print(compact({'passed': sum(row['status'] == 'passed' for row in results),
                   'failed': sum(row['status'] != 'passed' for row in results), 'dist_sha256': build}), flush=True)
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
