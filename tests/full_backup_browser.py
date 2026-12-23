"""Browser round-trip of a generated full backup across two isolated profiles."""
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
import copy
import json
import re

from browser_support import backup_action, new_page, semantic_document, stored_document
from playwright.sync_api import expect

FINANCE = 'uangku:v1'
CATEGORIES = 'uangku:categories:v1'
# MW-174: values kept beside the ledger that "Cadangkan semuanya" now carries, as stored keys and file sections.
EXTRAS = {
    'uangku:budget-total:v1': ('totalBudgets', {'TRY': 99_999_999_900}),
    'uangku:reference-rates:v1': ('referenceRates', {'base': 'TRY', 'rates': {'IDR': '0.002'}}),
    'uangku:investments:v1': ('investmentValues', {'TRY': {'value': 9_000_000, 'returnBp': 300, 'asOf': '2026-12-01'}}),
    # MW-178c: the debt list (sample data only).
    'uangku:debts:v1': ('debts', [{'id': 'd1', 'name': 'Paylater sintetis', 'currency': 'TRY', 'installment': 50_000,
                                   'total': 6, 'paid': 2, 'dueDay': 20, 'firstMonth': '2026-10'}]),
    # MW-182a: the savings goals (sample data only).
    'uangku:savings-goals:v1': ('savingsGoals', [{'id': 'g1', 'name': 'Tiket sintetis', 'currency': 'TRY', 'target': 500_000,
                                                  'saved': 10_000, 'startMonth': '2026-07', 'dueOn': '2027-06-01'}]),
    # MW-183a: the credit card settings (sample data only).
    'uangku:credit-cards:v1': ('creditCards', [{'walletId': 'bank', 'statementDay': 15, 'dueDay': 5}]),
    # MW-184a: the other assets (sample data only).
    'uangku:assets:v1': ('assets', [{'id': 'a1', 'name': 'Emas sintetis', 'currency': 'TRY', 'value': 250_000, 'asOf': '2026-12-01'}]),
    # MW-198a: the category icons (sample data only).
    'uangku:category-icons:v1': ('categoryIcons', [{'name': 'Belanja', 'icon': '🛒'}]),
    # MW-188a: the events (sample data only).
    'uangku:events:v1': ('events', [{'id': 'trip', 'name': 'Trip sintetis', 'from': '2026-10-10', 'to': '2026-10-14', 'excluded': ['e1']}]),
    # MW-189a: the payday (sample data only).
    'uangku:pay-period:v1': ('payPeriod', {'startDay': 25}),
    # MW-192a: the budget rollover setting (sample data only).
    'uangku:budget-rollover:v1': ('budgetRollover', ['TRY']),
    # MW-195a: the watched places (sample data only).
    'uangku:merchant-watch:v1': ('merchantWatches', [{'id': 'm1', 'name': 'Kantin sintetis', 'keyword': 'kantin', 'currency': 'TRY', 'limit': 30_000}]),
    # MW-196a: the shared bills (sample data only).
    'uangku:friend-splits:v1': ('friendSplits', [{'id': 'b1', 'title': 'Makan sintetis', 'date': '2026-12-10', 'currency': 'TRY', 'total': 3_000, 'payer': '', 'shares': [{'name': '', 'amount': 1_500, 'settled': False}, {'name': 'Teman sintetis', 'amount': 1_500, 'settled': False}]}]),
    # MW-199a: the hourly wage and hours worked (sample data only).
    'uangku:work-hours:v1': ('workHours', {'currency': 'TRY', 'wage': 5000, 'months': [{'month': '2026-12', 'minutes': 5190}]}),
    # MW-200a: the emergency fund target (sample data only).
    'uangku:emergency-fund:v1': ('emergencyFund', {'TRY': {'months': 6, 'wallets': ['bank']}}),
    # MW-202a: the official inflation rates (sample data only).
    'uangku:official-inflation:v1': ('officialInflation', {'TRY': 3110}),
    'uangku:portfolio:v1': ('portfolio', [{'id': 'c1', 'name': 'Koin sintetis', 'currency': 'TRY', 'price': 15_000, 'priceAsOf': '2026-12-10', 'trades': [{'id': 't1', 'date': '2026-12-01', 'side': 'buy', 'units': 100_000_000, 'amount': 12_000}]}]),
    # MW-205a: the monthly reflection (sample data only).
    'uangku:kakeibo:v1': ('kakeibo', {'months': [{'month': '2026-11', 'currency': 'TRY', 'saveGoal': 50000, 'improve': 'Masak sintetis'}], 'groups': [{'category': 'Makan', 'group': 'kebutuhan'}]}),
    'uangku:save-rules:v1': ('saveRules', [{'id': 'r1', 'kind': 'habit', 'goalId': 'g1', 'match': 'category', 'value': 'Kopi', 'amount': 1_000, 'markedThrough': '2026-12-01'}]),
    'uangku:challenge-52:v1': ('challenge52', {'currency': 'TRY', 'unit': 1_000, 'start': '2026-11-30', 'done': 2}),
    'uangku:saving-targets:v1': ('savingTargets', [{'currency': 'TRY', 'category': 'Makan', 'percent': 20}]),
    # MW-213a: the weekly budgets (sample data only).
    'uangku:weekly-budget:v1': ('weeklyBudgets', {'TRY': 50_000}),
    # MW-234a: the Ringkasan view mode.
    'uangku:view-mode:v1': ('viewMode', {'overview': 'sederhana'}),
    # MW-214a: the cost-per-use items (sample data only).
    'uangku:cost-per-use:v1': ('costPerUse', [{'id': 'laptop', 'name': 'Laptop sintetis', 'currency': 'TRY', 'price': 3_000_000, 'bought': '2026-10-01', 'uses': 12}]),
    'uangku:receipt-splits:v1': ('receiptSplits', {'synthetic-split': [{'category': 'Makan', 'amount': 3_000}, {'category': 'Belanja', 'amount': 1_000}]}),
    # MW-215a: the no-spend categories (sample data only).
    'uangku:no-spend:v1': ('noSpend', ['Jajan sintetis']),
    # MW-220a: the 50/30/20 marks (sample data only).
    'uangku:needs-wants:v1': ('needsWants', [{'name': 'Belanja', 'kind': 'need'}]),
    # MW-227a: the wallet minimums (sample data only).
    'uangku:wallet-minimum:v1': ('walletMinimums', [{'walletId': 'bank', 'minimum': 50_000}]),
    # MW-252: the balance check dates (sample data only).
    'uangku:balance-checks:v1': ('balanceChecks', {'bank': '2026-12-01'}),
    # MW-187b: the subscription marks (sample data only).
    'uangku:subscription-marks:v1': ('subscriptionMarks', [{'walletId': 'bank', 'merchant': 'langganan musik sintetis'}]),
    # MW-184b: the value history (sample data only). An old month, so the card's own entry for this month is added after it.
    'uangku:value-history:v1': ('valueHistory', [{'currency': 'TRY', 'month': '2026-01', 'date': '2026-01-10', 'investments': 1_000, 'assets': 2_000, 'portfolio': 0, 'portfolioCost': 0, 'debts': 500}]),
}


def stored_extras(page):
    return page.evaluate('keys => keys.map(key => localStorage.getItem(key))', list(EXTRAS))


def personal_settings():
    return {
        'version': 1, 'keywordPackVersion': 7,
        'names': ['Belum dikategorikan', 'Pendidikan', 'Unused QA label'],
        'rules': [
            {'id': 'z-qa', 'keyword': 'SYNTHETIC Z', 'category': 'Unused QA label', 'mode': 'suggest'},
            {'id': 'a-qa', 'keyword': 'SYNTHETIC A', 'category': 'Pendidikan', 'mode': 'auto'},
        ],
    }


@contextmanager
def synthetic_page(browser, url, width, ledger, settings, *, route=None, verify=None, extras=None):
    parts = urlsplit(url)
    # Without a ledger the profile is untouched and opens on the built-in sample data.
    stored = [] if ledger is None else [
        {'name': FINANCE, 'value': json.dumps(ledger)},
        {'name': CATEGORIES, 'value': json.dumps(settings)},
    ] + [{'name': key, 'value': json.dumps(value)} for key, value in (extras or {}).items()]
    context = browser.new_context(
        viewport={'width': width, 'height': 844 if width < 600 else 900},
        is_mobile=width < 600, has_touch=width < 600, accept_downloads=True,
        timezone_id='Europe/Istanbul', service_workers='block',
        storage_state={'cookies': [], 'origins': [{
            'origin': f'{parts.scheme}://{parts.netloc}',
            'localStorage': stored,
        }]},
    )
    try:
        if route:
            route(context)
        page = new_page(context)
        page.set_default_timeout(10_000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        response = page.goto(url, wait_until='domcontentloaded')
        assert response and response.status == 200
        if verify:
            verify(response)
        expect(page.get_by_label('Tema tampilan', exact=True)).to_be_visible()
        yield page
        assert not errors, errors
    finally:
        context.close()


def raw_pair(page):
    return page.evaluate('keys => keys.map(key => localStorage.getItem(key))', [FINANCE, CATEGORIES])


def pick_backup(page, filename, value, *, button=None):
    # Choosing a JSON file uses the local backup reader; it does not upload a statement.
    with page.expect_file_chooser() as pending:
        (button if button is not None else backup_action(page, 'Pulihkan cadangan')).click()
    pending.value.set_files({'name': filename, 'mimeType': 'application/json', 'buffer': value})


def expect_comparison(dialog, browser, file, only_here, restore_label):
    """MW-93: both sides in numbers, what only this browser has, and which button is put forward."""
    def side(count, day):
        return rf'{count} transaksi, terbaru {day} \S+ 2026\.'
    sides = rf'Di browser ini: {side(*browser)} Di file: {side(*file)}'
    # What would be lost is said first. With nothing missing the text claims only what was checked:
    # presence, not edits to a record both sides have.
    text = (rf'^{only_here} catatan di browser ini tidak ada di file\. {sides}$' if only_here else
            rf'^{sides} Tidak ada catatan yang hanya ada di browser ini\. Perubahan pada catatan yang sama tidak dibandingkan\.$')
    box = dialog.get_by_test_id('restore-comparison')
    expect(box).to_have_text(re.compile(text))
    expect(box).to_have_class(re.compile(r'\bwarning\b') if only_here else re.compile(r'^notice$'))
    expect_buttons(dialog, restore_label, only_here)


def expect_buttons(dialog, restore_label, backup_forward):
    """The restore button is always the dangerous one; "Cadangkan dulu" is primary and focused only when put forward."""
    footer = dialog.locator('.modal-footer')
    backup = footer.get_by_role('button', name='Cadangkan dulu', exact=True)
    expect(footer.get_by_role('button', name=restore_label, exact=True)).to_have_class(re.compile(r'\bdanger\b'))
    expect(backup).to_have_class(re.compile(r'\bprimary\b' if backup_forward else r'\bsecondary\b'))
    expect(footer.locator('.button.primary')).to_have_count(1 if backup_forward else 0)
    if backup_forward:
        expect(backup).to_be_focused()
    else:
        expect(backup).not_to_be_focused()


def expect_no_comparison(dialog, text, backup_forward):
    """Nothing of the user's can be compared: the dialog says why. Only an unreadable store puts the backup forward."""
    expect(dialog.get_by_test_id('restore-comparison')).to_have_text(
        re.compile(rf'^{text} Di file: 2 transaksi, terbaru 15 \S+ 2026\.$'))
    expect_buttons(dialog, 'Pulihkan semuanya', backup_forward)


def close_toast(page):
    toast = page.locator('.toast')
    if toast.is_visible():
        toast.get_by_role('button', name='Tutup pemberitahuan').click()


def round_trip(destination, url, width, *, route=None, verify=None):
    from cashflow_browser import source_fixture
    from category_browser import nav

    ledger = source_fixture()
    settings = personal_settings()
    dest_before = raw_pair(destination)
    assert all(dest_before) and stored_document(destination) != ledger
    assert json.loads(dest_before[1]) != settings
    extras_before = stored_extras(destination)
    assert extras_before == [None] * len(EXTRAS), extras_before
    browser = destination.context.browser
    extras = {key: value for key, (_, value) in EXTRAS.items()}
    with synthetic_page(browser, url, width, ledger, settings, route=route, verify=verify, extras=extras) as source:
        before = raw_pair(source)
        assert stored_document(source) == ledger and json.loads(before[1]) == settings
        downloads = []
        source.on('download', lambda item: downloads.append(item))
        with source.expect_download() as pending:
            backup_action(source, 'Cadangkan semuanya').click()
        with TemporaryDirectory(prefix='uangku-full-qa-') as temp:
            path = Path(temp) / 'synthetic.json'
            pending.value.save_as(path)
            file_bytes = path.read_bytes()
        assert len(downloads) == 1
        assert raw_pair(source) == before, 'Export changed the source profile'
        locked_bytes = locked_backup(source)
        assert raw_pair(source) == before, 'Locked export changed the source profile'

    full = json.loads(file_bytes)
    assert full['app'] == 'uangku-full-backup' and full['version'] == 1
    assert semantic_document(full['ledger']) == ledger
    assert full['categorySettings'] == settings
    # MW-174: the overall limit, the reference rates and the investment values ride along, after the earlier sections.
    for name, value in EXTRAS.values():
        assert full[name] == value, name
    assert list(full)[-len(EXTRAS):] == [name for name, _ in EXTRAS.values()], list(full)

    def full_preview():
        pick_backup(destination, 'synthetic-full.json', file_bytes)
        dialog = destination.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)
        expect(dialog).to_be_visible()
        for count, label in [(2, 'dompet'), (2, 'transaksi'), (3, 'kategori'), (2, 'aturan')]:
            expect(dialog).to_contain_text(re.compile(rf'\b{count}\s+{label}\b'))
        expect(dialog).to_contain_text('menggantikan')
        # MW-313: the dialog names three and counts the rest; the full list is folded under it.
        expect(dialog).to_contain_text('31 jenis isian lain dari file, misalnya batas seluruh pengeluaran, kurs acuan, dan nilai investasi, juga menggantikan isian di browser ini.')
        expect(dialog.get_by_test_id('restore-extras')).to_contain_text('Batas seluruh pengeluaran, kurs acuan, nilai investasi, daftar utang, target tabungan, kartu kredit, aset lain, ikon kategori, acara, tanggal gajian, anggaran berlanjut, pantauan tempat belanja, patungan, jam kerja, dana darurat, inflasi resmi, portofolio, refleksi bulanan, aturan nabung, tantangan 52 minggu, target hemat, anggaran mingguan, mode tampilan, harga per pakai, pecahan struk, hari tanpa jajan, pembagian 50/30/20, saldo minimum dompet, tanggal cek saldo, tanda langganan, dan riwayat nilai.')
        # The fixture's nine hand-typed records are not in the file, so the backup is put forward.
        expect_comparison(dialog, (9, 31), (2, 15), 9, 'Pulihkan semuanya')
        assert raw_pair(destination) == dest_before, 'Preview committed data'
        return dialog

    def open_categories(page):
        nav(page, 'Transaksi')
        page.get_by_role('button', name='Kelola kategori', exact=True).click()
        return page.get_by_role('dialog', name='Kelola kategori', exact=True)

    full_preview().get_by_role('button', name='Batal', exact=True).click()
    expect(destination.get_by_role('dialog')).to_have_count(0)
    assert raw_pair(destination) == dest_before

    # Both sides must validate before either can replace existing data.
    for invalid_key in ['ledger', 'categorySettings']:
        toast = destination.locator('.toast')
        if toast.is_visible():
            toast.get_by_role('button', name='Tutup pemberitahuan').click()
        invalid = {**full, invalid_key: {'version': 999}}
        pick_backup(destination, 'synthetic-malformed.json', json.dumps(invalid).encode())
        expect(toast).to_be_visible()
        expect(destination.get_by_role('dialog')).to_have_count(0)
        assert raw_pair(destination) == dest_before, f'Invalid {invalid_key} caused a partial restore'

    # MW-88a: a file that is not a readable Uangku backup gets one plain sentence. The parser's or the
    # validator's own wording stays available, closed, under "Detail teknis".
    unreadable = ('File ini bukan cadangan Uangku yang bisa dibaca. '
                  'Pilih file uangku-lengkap-….json atau uangku-cadangan-….json.')
    for name, value in [('not-json.json', b'Ini bukan cadangan'), ('cut-off.json', file_bytes[:len(file_bytes) // 2]),
                        ('other-json.json', b'{"halo":"dunia"}'),
                        ('invalid-ledger.json', json.dumps({**full, 'ledger': {'version': 999}}).encode())]:
        close_toast(destination)
        pick_backup(destination, f'synthetic-{name}', value)
        toast = destination.locator('.toast.error')
        expect(toast).to_be_visible()
        detail = toast.locator('details')
        expect(detail).to_have_count(1)
        expect(detail).not_to_have_attribute('open', '')
        technical = detail.locator('span').text_content()  # not rendered while closed, so read from the DOM
        assert technical.strip(), f'{name}: no technical detail kept'
        shown = toast.inner_text()
        assert unreadable in shown and technical.strip() not in shown, f'{name}: {shown!r}'
        detail.locator('summary').click()
        expect(detail.locator('span')).to_be_visible()
        expect(toast).to_contain_text(technical.strip())
        expect(destination.get_by_role('dialog')).to_have_count(0)
        assert raw_pair(destination) == dest_before, f'{name} changed stored data'
    # The toast was left up with its detail open. The next refused file starts closed again, and the
    # previous refusal does not stay behind as if it were the answer.
    pick_backup(destination, 'synthetic-second.json', b'[1, 2, 3]')
    toast = destination.locator('.toast.error')
    expect(toast).to_contain_text(unreadable)
    expect(toast.locator('details')).not_to_have_attribute('open', '')
    expect(toast.locator('details span')).to_be_hidden()
    # A backup written by a newer Uangku is not "not a backup": its own refusal is shown, with nothing to open.
    refusal = 'Data ini dibuat oleh Uangku versi lebih baru. Muat ulang halaman.'
    for name, value in [
            ('newer-file.json', {**full, 'version': 2}),
            ('newer-codec.json', {'app': 'uangku', 'version': 2, 'codec': 'table-tuples-v8'}),
            ('newer-keywords.json', {**full, 'categorySettings': {**full['categorySettings'], 'keywordPackVersion': 999}})]:
        pick_backup(destination, f'synthetic-{name}', json.dumps(value).encode())
        toast = destination.locator('.toast.error')
        expect(toast).to_have_text(refusal)
        expect(toast.locator('details')).to_have_count(0)
        expect(destination.get_by_role('dialog')).to_have_count(0)
        assert raw_pair(destination) == dest_before, f'{name} changed stored data'
    # MW-174: a damaged extra section refuses the whole file in its own words; nothing is written.
    for name, value in [('totalBudgets', {'TRY': -1}), ('referenceRates', {'base': 'TRY', 'rates': {'TRY': '1'}}),
                        ('investmentValues', {'TRY': {'value': 1, 'returnBp': 300, 'asOf': '2026-12-01', 'extra': 1}}),
                        ('debts', [{'id': 'd1'}]), ('savingsGoals', [{'id': 'g1'}]),
                        ('creditCards', [{'walletId': 'bank', 'statementDay': 5, 'dueDay': 5}]),
                        ('assets', [{'id': 'a1'}]), ('categoryIcons', [{'name': 'Belanja'}]),
                        ('events', [{'id': 'trip', 'name': 'Trip', 'from': '2026-10-10', 'to': '2026-10-01', 'excluded': []}]),
                        ('payPeriod', {'startDay': 1}),
                        ('budgetRollover', ['XXX']), ('merchantWatches', [{'id': 'm1'}]), ('friendSplits', [{'id': 'b1'}]),
                        ('workHours', {'currency': 'TRY', 'wage': 0, 'months': []}),
                        ('emergencyFund', {'TRY': {'months': 0, 'wallets': []}}), ('officialInflation', {'TRY': 1.5}), ('portfolio', {}),
                        ('kakeibo', {}), ('saveRules', [{'id': 'r1'}]), ('challenge52', {'currency': 'TRY', 'unit': 1_000, 'start': '2026-12-01', 'done': 0}), ('savingTargets', [{'currency': 'TRY', 'category': 'Makan', 'percent': 0}]),
                        ('weeklyBudgets', {'TRY': 0}), ('viewMode', {'overview': 'mini'}), ('costPerUse', [{'id': 'laptop'}]), ('receiptSplits', {'synthetic-split': [{'category': 'Makan', 'amount': 1}]}), ('noSpend', ['Jajan', 'Jajan']), ('needsWants', [{'name': 'Belanja', 'kind': 'lain'}]), ('walletMinimums', [{'walletId': 'bank'}]), ('balanceChecks', {'bank': 'kemarin'}), ('subscriptionMarks', [{'walletId': 'bank'}]), ('valueHistory', [{'currency': 'TRY'}])]:
        close_toast(destination)
        pick_backup(destination, f'synthetic-bad-{name}.json', json.dumps({**full, name: value}).encode())
        toast = destination.locator('.toast.error')
        expect(toast).to_contain_text(re.compile(r'^Bagian .+ di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan\. Isi browser tidak diubah\.'))
        expect(destination.get_by_role('dialog')).to_have_count(0)
        assert raw_pair(destination) == dest_before and stored_extras(destination) == extras_before, f'Bad {name} changed stored data'
    # Choosing a good file clears the refusal before the dialog opens.
    pick_backup(destination, 'synthetic-full.json', file_bytes)
    dialog = destination.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)
    expect(dialog).to_be_visible()
    expect(destination.locator('.toast')).to_have_count(0)
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(destination.get_by_role('dialog')).to_have_count(0)
    assert raw_pair(destination) == dest_before

    # MW-108: a locked file asks for its passphrase. A wrong one keeps the dialog open and changes nothing;
    # the right one leads to the same restore preview as the plain file.
    pick_backup(destination, 'synthetic-locked.json', locked_bytes)
    ask = destination.get_by_role('dialog', name='Buka cadangan berfrasa sandi', exact=True)
    expect(ask).to_be_visible()
    expect(ask).to_contain_text('synthetic-locked.json')
    ask.get_by_label('Frasa sandi', exact=True).fill('frasa sintetis salah')
    ask.get_by_role('button', name='Buka file', exact=True).click()
    expect(ask.get_by_test_id('passphrase-error')).to_contain_text('Frasa sandi tidak cocok', timeout=30_000)
    expect(destination.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)).to_have_count(0)
    assert raw_pair(destination) == dest_before, 'Wrong passphrase changed stored data'
    ask.get_by_label('Frasa sandi', exact=True).fill(LOCKED_PASSPHRASE)
    ask.get_by_role('button', name='Buka file', exact=True).click()
    dialog = destination.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)
    expect(dialog).to_be_visible(timeout=30_000)
    expect(ask).to_have_count(0)
    for count, label in [(2, 'dompet'), (2, 'transaksi'), (3, 'kategori'), (2, 'aturan')]:
        expect(dialog).to_contain_text(re.compile(rf'\b{count}\s+{label}\b'))
    expect_comparison(dialog, (9, 31), (2, 15), 9, 'Pulihkan semuanya')
    dialog.get_by_role('button', name='Batal', exact=True).click()
    expect(destination.get_by_role('dialog')).to_have_count(0)
    assert raw_pair(destination) == dest_before, 'Locked preview committed data'
    # Cancelling the question leaves everything as it was.
    pick_backup(destination, 'synthetic-locked.json', locked_bytes)
    ask.get_by_role('button', name='Batal', exact=True).click()
    expect(destination.get_by_role('dialog')).to_have_count(0)
    assert raw_pair(destination) == dest_before

    # A regular category edit after the preview prevents that stale restore.
    stale = full_preview()
    peer = new_page(destination.context)
    try:
        response = peer.goto(url, wait_until='domcontentloaded')
        if verify:
            verify(response)
        manager = open_categories(peer)
        manager.get_by_role('tab', name=re.compile('^Kategori')).click()
        manager.get_by_label('Nama kategori baru', exact=True).fill('Peer edit QA')
        manager.get_by_role('button', name='Tambah kategori', exact=True).click()
        manager.get_by_role('button', name='Simpan pengaturan', exact=True).click()
        expect(manager).to_have_count(0)
        changed = raw_pair(peer)
        assert changed[0] == dest_before[0] and 'Peer edit QA' in json.loads(changed[1])['names']
        stale.get_by_role('button', name='Pulihkan semuanya', exact=True).click()
        expect(stale).to_have_count(0)
        conflict = destination.locator('[data-testid="save-status"], .toast').filter(
            has_text=re.compile(r'berubah|tab lain|konflik', re.I))
        expect(conflict.first).to_be_visible()
        assert raw_pair(destination) == changed, 'Stale full restore overwrote a newer edit or ledger'
        dest_before = changed
    finally:
        peer.close()
    response = destination.reload(wait_until='domcontentloaded')
    if verify:
        verify(response)

    full_preview().get_by_role('button', name='Pulihkan semuanya', exact=True).click()
    destination.wait_for_function('([key, expected]) => JSON.parse(localStorage.getItem(key))?.rules?.[0]?.id === expected',
                                  arg=[CATEGORIES, 'z-qa'])
    assert stored_document(destination) == ledger, 'Restored ledger or source metadata changed'
    assert json.loads(raw_pair(destination)[1]) == settings
    destination.wait_for_function('key => localStorage.getItem(key) !== null', arg='uangku:savings-goals:v1')
    restored = [json.loads(raw) if raw else None for raw in stored_extras(destination)]
    for (key, (name, value)), got in zip(EXTRAS.items(), restored):
        # MW-184b: the net worth card may add this month's values after the restored history; the file's months come first.
        if name == 'valueHistory':
            assert got[:len(value)] == value, f'MW-174 {name} not restored'
        else:
            assert got == value, f'MW-174 {name} not restored'
    manager = open_categories(destination)
    expect(manager.locator('.category-manager-names').get_by_text('Unused QA label', exact=True)).to_be_visible()
    for i, rule in enumerate(settings['rules'], start=1):
        expect(manager.get_by_label(f'Kata kunci aturan {i}', exact=True)).to_have_value(rule['keyword'])
        expect(manager.get_by_label(f'Kategori aturan {i}', exact=True)).to_have_value(rule['category'])
        expect(manager.get_by_label(f'Mode aturan {i}', exact=True)).to_have_value(rule['mode'])
    manager.get_by_role('button', name='Batal', exact=True).click()
    destination.get_by_role('button', name='TL Lira Turki', exact=True).click()
    destination.get_by_label('Periode transaksi', exact=True).select_option('all')
    expect(destination.get_by_text('Synthetic flow source-out', exact=True)).to_be_visible()
    response = destination.reload(wait_until='domcontentloaded')
    if verify:
        verify(response)
    expect(destination.get_by_label('Tema tampilan', exact=True)).to_be_visible()
    assert stored_document(destination) == ledger
    assert json.loads(raw_pair(destination)[1]) == settings

    # MW-331a (idea 115): what the browser held just before the restore was kept in IndexedDB, and the account
    # menu offers it back through the usual restore preview. Cancelling that preview changes nothing.
    snapshot = destination.evaluate('''() => new Promise((resolve, reject) => {
      const open = indexedDB.open('uangku-salinan');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const read = open.result.transaction('salinan').objectStore('salinan').get('sebelum');
        read.onsuccess = () => { open.result.close(); resolve(read.result ?? null); };
        read.onerror = () => reject(read.error);
      };
    })''')
    assert snapshot and snapshot['reason'] == 'restore' and snapshot['entries'] == 9, 'MW-331a: no copy before the restore'
    assert json.loads(snapshot['text'])['app'] == 'uangku-full-backup'
    destination.get_by_role('button', name='Menu akun', exact=True).click()
    expect(destination.get_by_test_id('undo-step')).to_have_text('Balikin ke sebelum pemulihan')
    expect(destination.get_by_test_id('undo-step-detail')).to_contain_text(re.compile(r'\d+ dompet, 9 transaksi\.'))
    destination.get_by_test_id('undo-step').click()
    back = destination.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)
    expect(back).to_be_visible()
    expect(back).to_contain_text(re.compile(r'\b9\s+transaksi\b'))
    back.get_by_role('button', name='Batal', exact=True).click()
    expect(destination.get_by_role('dialog')).to_have_count(0)
    assert stored_document(destination) == ledger

    def ledger_preview(name, value):
        pick_backup(destination, name, json.dumps(value).encode())
        dialog = destination.get_by_role('dialog', name='Pulihkan cadangan?', exact=True)
        expect(dialog).to_be_visible()
        return dialog

    def cancel(dialog, unchanged):
        dialog.get_by_role('button', name='Batal', exact=True).click()
        expect(destination.get_by_role('dialog')).to_have_count(0)
        assert raw_pair(destination) == unchanged, 'Preview committed data'

    # MW-93. The browser now holds the two bank rows. The same statement imported on another device has
    # other entry and fact ids but the same bank fingerprints; comparing ids alone would report both.
    restored = raw_pair(destination)
    other = copy.deepcopy(ledger)
    for row in other['state']['entries']:
        row['id'] = 'other-device-' + row['id']
    for fact in other['metadata']['facts']:
        fact['id'] = 'other-device-' + fact['id']
    for link in other['metadata']['links']:
        link.update(entryId='other-device-' + link['entryId'], source='other-device-' + link['source'])
    other['metadata']['statements'][0]['rowIds'] = [fact['id'] for fact in other['metadata']['facts']]
    assert not {row['id'] for row in other['state']['entries']} & {row['id'] for row in ledger['state']['entries']}
    dialog = ledger_preview('synthetic-other-device.json', other)
    expect_comparison(dialog, (2, 15), (2, 15), 0, 'Pulihkan data')
    cancel(dialog, restored)
    # The file kept the bank data of the second row but has no record for it.
    del other['state']['entries'][1], other['metadata']['links'][1]
    dialog = ledger_preview('synthetic-other-device-partial.json', other)
    expect_comparison(dialog, (2, 15), (1, 15), 1, 'Pulihkan data')
    cancel(dialog, restored)

    # A legacy finance-only backup replaces the ledger and preserves the current personal rules.
    saved_categories = raw_pair(destination)[1]
    backup_record = destination.evaluate("localStorage.getItem('uangku:last-backup:v1')")
    legacy = json.loads(dest_before[0])
    dialog = ledger_preview('synthetic-legacy.json', legacy)
    expect(dialog).to_contain_text('Pengaturan kategori dan aturan pribadi tetap dipakai')
    expect_comparison(dialog, (2, 15), (9, 31), 2, 'Pulihkan data')
    dialog.get_by_role('button', name='Pulihkan data', exact=True).click()
    expect(dialog).to_have_count(0)
    expect(destination.locator('.toast')).to_contain_text('Cadangan berhasil dipulihkan')
    assert stored_document(destination) == semantic_document(legacy)
    assert raw_pair(destination)[1] == saved_categories
    assert destination.evaluate("localStorage.getItem('uangku:last-backup:v1')") == backup_record

    # MW-93, the reviewed case: the same number of records on both sides, one of them only in this browser.
    close_toast(destination)
    current = raw_pair(destination)
    swapped = copy.deepcopy(legacy)
    swapped['state']['entries'][4]['id'] = 'only-in-file'
    dialog = ledger_preview('synthetic-swapped.json', swapped)
    expect_comparison(dialog, (9, 31), (9, 31), 1, 'Pulihkan data')
    # "Cadangkan dulu" saves what this browser holds, not the file, and leaves the choice open.
    with destination.expect_download() as pending:
        dialog.get_by_role('button', name='Cadangkan dulu', exact=True).click()
    assert pending.value.suggested_filename.startswith('uangku-lengkap-')
    with TemporaryDirectory(prefix='uangku-full-qa-') as temp:
        path = Path(temp) / 'current.json'
        pending.value.save_as(path)
        saved = json.loads(path.read_bytes())
    assert semantic_document(saved['ledger']) == semantic_document(legacy)
    assert saved['categorySettings'] == settings
    expect(destination.locator('.toast')).to_contain_text('Cadangan lengkap diunduh')
    expect(dialog).to_be_visible()
    close_toast(destination)
    cancel(dialog, current)
    # The file this browser was just restored from has every record: the buttons stay as they were.
    dialog = ledger_preview('synthetic-legacy.json', legacy)
    expect_comparison(dialog, (9, 31), (9, 31), 0, 'Pulihkan data')
    cancel(dialog, current)

    # MW-134: the third way out adds only the file's typed records this browser lacks, through one guarded save.
    # Nothing is ticked at first; Batal and an empty choice write nothing; bank data and balance checks are not offered.
    merge_file = copy.deepcopy(legacy)
    merge_file['state']['entries'] += [
        {'id': 'merge-from-file', 'date': '2026-10-20', 'type': 'expense', 'walletId': 'bank', 'amount': 3300,
         'category': 'Belum dikategorikan', 'note': 'Catatan perangkat lain sintetis'},
        {'id': 'merge-check', 'date': '2026-10-21', 'type': 'adjustment', 'walletId': 'bank', 'amount': 10,
         'category': '', 'note': 'Cek saldo perangkat lain sintetis'},
    ]

    def open_merge(unchanged):
        dialog = ledger_preview('synthetic-merge.json', merge_file)
        offer = dialog.locator('.manual-merge-offer')
        expect(offer).to_contain_text('Mencatat di dua perangkat?')
        offer.get_by_role('button', name='Gabungkan catatan manual…', exact=True).click()
        merge = destination.get_by_role('dialog', name='Gabungkan catatan manual', exact=True)
        expect(merge).to_be_visible()
        expect(destination.get_by_role('dialog')).to_have_count(1)
        assert raw_pair(destination) == unchanged, 'Opening the merge list wrote data'
        return merge

    merge = open_merge(current)
    expect(merge).to_contain_text('synthetic-merge.json')
    rows = merge.get_by_test_id('manual-merge-list').locator('input[type="checkbox"]')
    expect(rows).to_have_count(1)
    expect(rows.first).not_to_be_checked()
    expect(merge.get_by_test_id('manual-merge-list')).to_contain_text('Pengeluaran')
    expect(merge.get_by_test_id('manual-merge-skipped')).to_have_text(
        'Tidak ditawarkan: 9 sudah ada di browser ini. 1 bukan pemasukan, pengeluaran, atau transfer (misalnya cek saldo).')
    add = merge.get_by_role('button', name=re.compile(r'^Tambahkan'))
    expect(add).to_be_disabled()
    merge.get_by_role('button', name='Batal', exact=True).click()
    expect(destination.get_by_role('dialog')).to_have_count(0)
    assert raw_pair(destination) == current, 'Cancelled merge wrote data'

    merge = open_merge(current)
    merge.get_by_test_id('manual-merge-list').locator('input[type="checkbox"]').first.check()
    merge.get_by_role('button', name='Tambahkan 1 catatan', exact=True).click()
    expect(merge).to_have_count(0)
    expect(destination.locator('.toast')).to_contain_text('1 catatan manual ditambahkan dari file.')
    merged = stored_document(destination)
    before_merge = semantic_document(legacy)
    assert merged['state']['wallets'] == before_merge['state']['wallets']
    assert merged['state']['entries'][:-1] == before_merge['state']['entries'], 'Merge changed a record already in the browser'
    assert merged['state']['entries'][-1] == merge_file['state']['entries'][-2]
    assert raw_pair(destination)[1] == current[1], 'Merge changed category settings'
    close_toast(destination)
    # The same file again: nothing left to add, and nothing written.
    after_merge = raw_pair(destination)
    merge = open_merge(after_merge)
    expect(merge.get_by_test_id('manual-merge-empty')).to_be_visible()
    expect(merge.get_by_role('button', name=re.compile(r'^Tambahkan'))).to_have_count(0)
    merge.get_by_role('button', name='Batal', exact=True).click()
    assert raw_pair(destination) == after_merge

    # MW-93: a profile with only the sample data, and one whose stored data cannot be read. Neither has
    # records of the user's to count. The sample profile keeps the usual buttons; for unreadable data the
    # loss cannot be told and the restore would replace the only copy, so the backup is put forward.
    unreadable = (r'Catatan yang tersimpan di browser ini tidak dapat dibaca, jadi tidak bisa dibandingkan dengan file\. '
                  r'Cadangkan dulu: sesudah dipulihkan, data yang tersimpan sekarang tidak bisa diambil lagi\.')
    for stored, reason in [(None, r'Di browser ini hanya ada data contoh\.'), ({'app': 'uangku', 'version': 1, 'state': None}, unreadable)]:
        with synthetic_page(browser, url, width, stored, settings, route=route, verify=verify) as other_profile:
            before_other = raw_pair(other_profile)
            banner = other_profile.locator('.demo-banner')
            expect(banner.get_by_text('Punya file cadangan?', exact=True)).to_be_visible()
            restore = banner.get_by_role('button', name='Pulihkan cadangan', exact=True)
            expect(restore).to_be_visible()
            pick_backup(other_profile, 'synthetic-full.json', file_bytes, button=restore)
            dialog = other_profile.get_by_role('dialog', name='Pulihkan cadangan lengkap?', exact=True)
            expect_no_comparison(dialog, reason, backup_forward=stored is not None)
            if stored is not None:
                # "Cadangkan dulu" hands over the unreadable text exactly as stored and changes nothing.
                with other_profile.expect_download() as pending:
                    dialog.get_by_role('button', name='Cadangkan dulu', exact=True).click()
                assert pending.value.suggested_filename.startswith('uangku-data-asli-')
                with TemporaryDirectory(prefix='uangku-full-qa-') as temp:
                    path = Path(temp) / 'raw.json'
                    pending.value.save_as(path)
                    assert json.loads(path.read_bytes()) == stored
                expect(dialog).to_be_visible()
                close_toast(other_profile)
                assert raw_pair(other_profile) == before_other
            dialog.get_by_role('button', name='Batal', exact=True).click()
            expect(other_profile.get_by_role('dialog')).to_have_count(0)
            assert raw_pair(other_profile) == before_other
            if stored is None:
                pick_backup(other_profile, 'synthetic-full.json', file_bytes, button=restore)
                other_profile.get_by_role('dialog').get_by_role('button', name='Pulihkan semuanya', exact=True).click()
                expect(banner).to_have_count(0)
                expect(other_profile.get_by_test_id('backup-reminder')).to_have_count(0)
                label = other_profile.get_by_test_id('last-backup')
                expect(label).not_to_have_text('Cadangan terakhir: belum ada')
                marker = other_profile.evaluate("localStorage.getItem('uangku:last-backup:v1')")
                assert json.loads(marker)['fingerprint']
                other_profile.reload(wait_until='domcontentloaded')
                expect(label).not_to_have_text('Cadangan terakhir: belum ada')
                expect(other_profile.get_by_test_id('backup-reminder')).to_have_count(0)
                assert stored_document(other_profile) == semantic_document(json.loads(file_bytes)['ledger'])
    # MW-104: a restore journal that cannot be read is set aside on the next load instead of protecting the
    # profile for good. The stored pair is untouched, the notice says so, and "Cadangkan semuanya" works again.
    journal_key, aside_key = 'uangku:full-restore:v1', 'uangku:full-restore-unreadable:v1:1'
    with synthetic_page(browser, url, width, ledger, settings, route=route, verify=verify) as journal_profile:
        before_journal = raw_pair(journal_profile)
        journal_profile.evaluate("key => localStorage.setItem(key, '{')", journal_key)
        journal_profile.reload(wait_until='networkidle')
        notice = journal_profile.get_by_test_id('restore-journal-set-aside')
        expect(notice).to_contain_text('Catatan pemulihan yang tidak terbaca telah disisihkan.')
        expect(notice).to_contain_text('Data tersimpan tidak diubah.')
        expect(journal_profile.get_by_test_id('save-status')).to_have_text('Tersimpan di browser')
        expect(journal_profile.locator('.save-problem')).to_have_count(0)
        assert journal_profile.evaluate('keys => keys.map(key => localStorage.getItem(key))', [journal_key, aside_key]) == [None, '{']
        assert raw_pair(journal_profile) == before_journal
        notice.get_by_role('button', name='Mengerti', exact=True).click()
        expect(notice).to_have_count(0)
        journal_profile.wait_for_function("() => localStorage.getItem('uangku:full-restore-unreadable:v1:seen') === '1'")
        with journal_profile.expect_download() as pending:
            backup_action(journal_profile, 'Cadangkan semuanya').click()
        assert pending.value.suggested_filename.startswith('uangku-lengkap-')
        expect(journal_profile.locator('.toast.error')).to_have_count(0)
        assert raw_pair(journal_profile) == before_journal
        # The acknowledgement holds over a reload, and the set-aside text is still there.
        journal_profile.reload(wait_until='networkidle')
        expect(journal_profile.get_by_label('Tema tampilan', exact=True)).to_be_visible()
        expect(notice).to_have_count(0)
        expect(journal_profile.get_by_test_id('save-status')).to_have_text('Tersimpan di browser')
        expect(journal_profile.locator('.save-problem')).to_have_count(0)
        assert journal_profile.evaluate('keys => keys.map(key => localStorage.getItem(key))', [journal_key, aside_key]) == [None, '{']
    with synthetic_page(browser, url, width, ledger, {**settings, 'keywordPackVersion': 8, 'futureField': True}, route=route, verify=verify) as future:
        before = raw_pair(future)
        expect(future.get_by_text(refusal, exact=True)).to_be_visible()
        future.get_by_role('button', name='Kelola kategori', exact=True).click()
        dialog = future.get_by_role('dialog', name='Kelola kategori', exact=True)
        expect(dialog).to_contain_text(refusal)
        expect(dialog.get_by_role('button', name='Simpan pengaturan')).to_have_count(0)
        dialog.get_by_role('button', name='Tutup', exact=True).last.click()
        pick_backup(future, 'synthetic-full.json', file_bytes)
        expect(future.get_by_role('dialog')).to_have_count(0)
        expect(future.locator('.toast.error')).to_have_text(refusal)
        assert raw_pair(future) == before
    return {'downloads': 1, 'restored_wallets': 2, 'restored_entries': 2, 'restored_bank_facts': 2,
            'unused_category_restored': True, 'locked_backup_wrong_passphrase_refused_then_previewed': True, 'ordered_rules': 2, 'malformed_sections_rejected': 2, 'unreadable_files_explained': 4, 'newer_version_refusals_shown_plainly': 3, 'stale_refusal_cleared': True, 'unreadable_journal_set_aside_and_backup_works': True,
            'preview_and_cancel_unchanged': True, 'stale_preview_preserved_peer_edit': True,
            'same_tab_refreshed_before_reload': True, 'legacy_preserved_category_settings': True,
            'restore_comparisons': {'full_file_missing_records': 9, 'bank_rows_matched_by_fingerprint': 2,
                                    'bank_row_without_record_in_file': 1, 'legacy_file_missing_records': 2,
                                    'equal_counts_one_only_in_browser': 1, 'identical_file': 0},
            'backup_first_saved_browser_ledger_and_kept_dialog': True,
            'manual_merge_added_one_typed_record_and_skipped_ten': True,
            'sample_only_and_unreadable_profiles_not_compared': 2, 'unreadable_profile_backup_put_forward_and_raw_saved': True}


LOCKED_PASSPHRASE = 'kuda sintetis 77'


def locked_backup(page):
    """MW-108: "Cadangkan dengan frasa sandi" asks twice, refuses a mismatch, and downloads an envelope with no readable record."""
    backup_action(page, 'Cadangkan dengan frasa sandi').click()
    ask = page.get_by_role('dialog', name='Cadangkan dengan frasa sandi', exact=True)
    expect(ask).to_be_visible()
    expect(ask).to_contain_text('Frasa sandi yang terlupa tidak bisa dipulihkan')
    ask.get_by_label('Frasa sandi', exact=True).fill(LOCKED_PASSPHRASE)
    ask.get_by_label('Ulangi frasa sandi', exact=True).fill(LOCKED_PASSPHRASE + 'x')
    ask.get_by_role('button', name='Kunci dan unduh', exact=True).click()
    expect(ask.get_by_test_id('passphrase-error')).to_have_text('Kedua frasa sandi belum sama.')
    ask.get_by_label('Ulangi frasa sandi', exact=True).fill(LOCKED_PASSPHRASE)
    with page.expect_download(timeout=30_000) as pending:
        ask.get_by_role('button', name='Kunci dan unduh', exact=True).click()
    assert pending.value.suggested_filename.startswith('uangku-lengkap-berfrasa-sandi-')
    with TemporaryDirectory(prefix='uangku-full-qa-') as temp:
        path = Path(temp) / 'locked.json'
        pending.value.save_as(path)
        locked = path.read_bytes()
    expect(ask).to_have_count(0)
    expect(page.locator('.toast')).to_contain_text('Cadangan berfrasa sandi diunduh')
    envelope = json.loads(locked)
    assert envelope['app'] == 'uangku-cadangan-terenkripsi' and envelope['version'] == 1
    assert envelope['iterations'] == 600_000 and envelope['kdf'] == 'PBKDF2-SHA-256'
    for readable in [b'Pendidikan', b'SYNTHETIC', b'Synthetic', b'uangku-full-backup']:
        assert readable not in locked, f'{readable!r} readable in the locked file'
    close_toast(page)
    return locked


def category_suite_case(case):
    return round_trip(case.page, case.args.url, case.width)
