import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import Modal from './Modal';
import More from './More';
import HowCounted from './HowCounted';
import { categoryIcon } from './entryIcon';
import { categoryIconMap } from '../lib/categoryIcons';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { useNewLook } from '../hooks/useNewLook';
import { usePrivacyAmounts } from './PrivacyAmounts';
import MoneyEcho from './MoneyEcho';
import { makeId } from '../lib/finance';
import { CATEGORY_SETTINGS_LIMIT, KEYWORD_PACK_VERSION, categorySettingsExport, parseCategorySettingsExport, validateCategorySettings, type CategorySettings } from '../lib/categorySettings';
import type { CategoryRule } from '../lib/categorization';
import { downloadText } from '../lib/downloadText';
import { mergeCurrentCategoryKeywordPack } from '../lib/categoryConfirmedMappings';
import { mergeCurrentAutomaticBankMappings } from '../lib/bankAutoMappings';
import { applyBudgetInputs, applyTotalBudgetInput, budgetInputs, totalBudgetInput, type BudgetMap, type TotalBudgets } from '../lib/budgets';
import { currencyInfo, type Currency } from '../lib/finance';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { renameCategoryInBudgets, renameCategoryInSettings, type CategoryRename } from '../lib/categoryRename';
import { unreadableCategorySettingsFileName } from '../lib/categorySettingsRescue';
import { formatMoneyInput } from '../lib/moneyFormatting';
import type { BudgetSuggestion, BudgetSuggestions } from '../lib/budgetSuggest';
import { addCategoryPack, CATEGORY_PACKS, type CategoryPackId } from '../lib/categoryPacks';

const UNCATEGORIZED = 'Belum dikategorikan';
type ManagerTab = 'names' | 'budgets' | 'rules' | 'files';
const TABS: Array<{ id: ManagerTab; label: string }> = [{ id: 'names', label: 'Kategori' }, { id: 'budgets', label: 'Anggaran' }, { id: 'rules', label: 'Aturan' }, { id: 'files', label: 'Berkas' }];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Pengaturan belum dapat diproses.';
}

function CategoryMark({ name, emoji }: { name: string; emoji?: string }) {
  const Icon = categoryIcon(name);
  return <span className="today-row-icon" aria-hidden="true">{emoji ? <span className="transaction-emoji">{emoji}</span> : <Icon size={18} />}</span>;
}

export default function CategoryManager({ newerVersion = false, unreadableRaw, settings, budgets = {}, budgetsError = '', totals = {}, totalsError = '', currencies = [], currency, usage = {}, incomeOnly = [], suggestBudgets, onSave, onClose, notice }: {
  settings: CategorySettings;
  /** Stored monthly limits; budgets are edited per currency and saved with the settings. */
  budgets?: BudgetMap;
  budgetsError?: string;
  /** Stored overall monthly limits per currency (MW-130d); edited in the budget tab and saved with the settings. */
  totals?: TotalBudgets;
  totalsError?: string;
  currencies?: readonly Currency[];
  currency?: Currency;
  /** MW-193b: limits suggested from earlier spending in a currency, filled into the Anggaran tab without saving. */
  suggestBudgets?: (currency: Currency) => BudgetSuggestions | null;
  /** Editable records per category name, shown when a category is renamed. */
  usage?: Readonly<Record<string, number>>;
  /** MW-297: categories used only for income; the budget picker lists them last under their own heading. */
  incomeOnly?: readonly string[];
  /** nextBudgets is passed only when a limit was edited or moved by a rename; renames list every rename made in this form, in order. nextTotals is passed only when an overall limit was edited. */
  onSave: (next: CategorySettings, nextBudgets?: BudgetMap, renames?: CategoryRename[], nextTotals?: TotalBudgets) => Promise<boolean>;
  onClose: () => void;
  notice?: string;
  newerVersion?: boolean;
  /** Stored settings text that could not be read. Saving stays off until it has been downloaded from this form. */
  unreadableRaw?: string;
}) {
  const newLook = useNewLook(), icons = useCategoryIcons().icons, emojis = useMemo(() => categoryIconMap(icons), [icons]);
  const [draft, setDraft] = useState(() => structuredClone(settings));
  const budgetCurrencies = [...new Set([...(currency ? [currency] : []), ...currencies])];
  const [budgetCurrency, setBudgetCurrency] = useState<Currency | undefined>(budgetCurrencies[0]);
  // Edited text per currency; untouched currencies keep their stored limits.
  const [budgetDraft, setBudgetDraft] = useState<Partial<Record<Currency, Record<string, string>>>>({});
  // Edited overall-limit text per currency; untouched currencies keep their stored limit.
  const [totalDraft, setTotalDraft] = useState<Partial<Record<Currency, string>>>({});
  const [tab, setTab] = useState<ManagerTab>('names');
  /** Categories given a budget field in this form before any amount is typed, per currency. */
  const [budgetAdded, setBudgetAdded] = useState<Partial<Record<Currency, string[]>>>({});
  const [ruleQuery, setRuleQuery] = useState('');
  const [renames, setRenames] = useState<CategoryRename[]>([]);
  const [renaming, setRenaming] = useState<{ from: string; to: string; updateEntries: boolean } | null>(null);
  const [newName, setNewName] = useState('');
  const [packId, setPackId] = useState<CategoryPackId>('pelajar');
  const { hidden } = usePrivacyAmounts();
  const [keyword, setKeyword] = useState('');
  const [ruleCategory, setRuleCategory] = useState(settings.names.find(name => name !== UNCATEGORIZED) ?? '');
  const [ruleMode, setRuleMode] = useState<CategoryRule['mode']>('auto');
  const [pending, setPending] = useState<'read' | 'save' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [rawDownloaded, setRawDownloaded] = useState(false);
  const rawNeeded = unreadableRaw !== undefined && !rawDownloaded;
  const busyRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const ruleNames = draft.names.filter(name => name !== UNCATEGORIZED);
  const budgetLocked = Boolean(budgetsError) || !budgetCurrency;
  const totalText = budgetCurrency ? totalDraft[budgetCurrency] ?? totalBudgetInput(totals, budgetCurrency) : '';
  const budgetTexts = budgetCurrency ? { ...budgetInputs(budgets, budgetCurrency, ruleNames), ...budgetDraft[budgetCurrency] } : {};
  // Only categories that have, or are being given, a limit get a field; the rest wait in "Tambah anggaran".
  const budgetShown = budgetCurrency ? ruleNames.filter(name => Object.hasOwn(budgets[budgetCurrency] ?? {}, name) || Object.hasOwn(budgetDraft[budgetCurrency] ?? {}, name) || budgetAdded[budgetCurrency]?.includes(name)) : [];
  const budgetAvailable = ruleNames.filter(name => !budgetShown.includes(name));
  const budgetForSpending = budgetAvailable.filter(name => !incomeOnly.includes(name));
  const budgetForIncome = budgetAvailable.filter(name => incomeOnly.includes(name));
  const ruleNeedle = ruleQuery.trim().toLocaleLowerCase('id-ID');
  const ruleMatches = (rule: CategoryRule) => !ruleNeedle || rule.keyword.toLocaleLowerCase('id-ID').includes(ruleNeedle) || rule.category.toLocaleLowerCase('id-ID').includes(ruleNeedle);
  const shownRuleCount = ruleNeedle ? draft.rules.filter(ruleMatches).length : draft.rules.length;
  const hiddenBudgets = budgetCurrency ? Object.keys(budgets[budgetCurrency] ?? {}).filter(name => !ruleNames.includes(name)).length : 0;

  useEffect(() => {
    if (!ruleNames.includes(ruleCategory)) setRuleCategory(ruleNames[0] ?? '');
  }, [draft.names, ruleCategory]);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings), [draft, settings]) || Object.keys(budgetDraft).length > 0 || Object.keys(totalDraft).length > 0 || renames.length > 0;
  const unappliedInput = !!newName.trim() || !!keyword.trim() || (renaming !== null && renaming.to !== renaming.from);
  const guard = useDiscardGuard(dirty, onClose, pending !== null, unappliedInput);
  const close = guard.request;
  function update(next: CategorySettings, notice = ''): boolean {
    if (busyRef.current) return false;
    try {
      setDraft(validateCategorySettings(next));
      setError(''); setMessage(notice);
      return true;
    } catch (reason) { setError(errorMessage(reason)); return false; }
  }
  function addName() {
    const name = newName.trim();
    if (update({ ...draft, names: [...draft.names, name] }, 'Kategori ditambahkan ke formulir. Klik Simpan pengaturan untuk menyimpannya.')) setNewName('');
  }
  /** Records that currently carry this (possibly already renamed) name: follow earlier renames back to the stored name. */
  function recordsNamed(name: string): number {
    let count = usage[name] ?? 0;
    for (const item of renames) if (item.to === name && item.updateEntries) count += recordsNamed(item.from);
    return renames.some(item => item.from === name && item.updateEntries) ? 0 : count;
  }
  function applyRename() {
    if (!renaming || busyRef.current) return;
    try {
      const next = renameCategoryInSettings(draft, renaming.from, renaming.to), to = renaming.to.trim().normalize('NFC');
      const affected = recordsNamed(renaming.from), follow = renaming.updateEntries && affected > 0;
      setDraft(next); setError('');
      setRenames(current => [...current, { from: renaming.from, to, updateEntries: follow }]);
      // Limits typed in this form move with the name, like the stored ones do on save.
      setBudgetDraft(current => Object.fromEntries(Object.entries(current).map(([code, inputs]) => [code, Object.fromEntries(Object.entries(inputs ?? {}).map(([name, text]) => [name === renaming.from ? to : name, text]))])));
      setBudgetAdded(current => Object.fromEntries(Object.entries(current).map(([code, names]) => [code, (names ?? []).map(name => name === renaming.from ? to : name)])));
      setMessage(`“${renaming.from}” menjadi “${to}” di formulir. ${affected === 0 ? 'Belum ada catatan yang memakai nama lama.' : follow ? `${affected} catatan lama ikut diganti saat disimpan.` : `${affected} catatan lama tetap memakai nama “${renaming.from}”.`} Klik Simpan pengaturan untuk menyimpannya.`);
      setRenaming(null);
    } catch (reason) { setError(errorMessage(reason)); }
  }
  function removeName(name: string) {
    if (name === UNCATEGORIZED) return;
    update({ ...draft, names: draft.names.filter(item => item !== name) },
      `Kategori “${name}” dihapus dari pilihan. Catatan lama tetap utuh; aturan ke kategori ini tidak dijalankan.`);
  }
  function addRule() {
    const rule: CategoryRule = { id: makeId(), keyword: keyword.trim(), category: ruleCategory, mode: ruleMode };
    if (update({ ...draft, rules: [...draft.rules, rule] }, 'Aturan ditambahkan ke formulir. Klik Simpan pengaturan untuk menyimpannya.')) setKeyword('');
  }
  function changeRule(id: string, change: Partial<Pick<CategoryRule, 'keyword' | 'category' | 'mode'>>) {
    if (busyRef.current) return;
    // Keep partial keyword edits in this draft; full validation runs on save.
    setDraft(current => ({ ...current, rules: current.rules.map(rule => rule.id === id ? { ...rule, ...change } : rule) }));
    setError(''); setMessage('');
  }
  function addPack() {
    if (busyRef.current) return;
    try {
      const { settings: next, added, label } = addCategoryPack(validateCategorySettings(draft), packId);
      update(next, added ? `${added} kategori dari paket ${label} ditambahkan ke formulir. Klik Simpan pengaturan untuk menyimpannya.` : `Semua kategori paket ${label} sudah ada.`);
    } catch (reason) { setError(errorMessage(reason)); }
  }
  function addBundledKeywords() {
    if (busyRef.current) return;
    try {
      const merged = mergeCurrentCategoryKeywordPack(validateCategorySettings(draft));
      const bank = mergeCurrentAutomaticBankMappings(merged.settings);
      update({ ...bank.settings, keywordPackVersion: KEYWORD_PACK_VERSION }, `${merged.added + bank.added} kata kunci ditambahkan dan ${merged.updated + bank.updated} pemetaan bawaan disesuaikan di formulir. Aturan pribadi dipertahankan. Klik Simpan pengaturan untuk menyimpan.`);
    } catch (error) { setError(errorMessage(error)); }
  }
  function addBudget(name: string) {
    if (busyRef.current || budgetLocked || !budgetCurrency || !name) return;
    setBudgetAdded(current => ({ ...current, [budgetCurrency]: [...current[budgetCurrency] ?? [], name] }));
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`.category-budget-list input[data-budget="${CSS.escape(name)}"]`)?.focus());
  }
  const suggestions = useMemo(() => budgetCurrency && suggestBudgets && !budgetLocked ? suggestBudgets(budgetCurrency) : null, [budgetCurrency, suggestBudgets, budgetLocked]);
  function fillBudgets(basis: BudgetSuggestion) {
    if (busyRef.current || budgetLocked || !budgetCurrency) return;
    const filled = Object.entries(basis.limits).filter(([name]) => ruleNames.includes(name) && name !== UNCATEGORIZED);
    if (!filled.length) return;
    setBudgetDraft(current => ({ ...current, [budgetCurrency]: { ...current[budgetCurrency], ...Object.fromEntries(filled.map(([name, limit]) => [name, formatMoneyInput(limit, budgetCurrency)])) } }));
    setError('');
    setMessage(`${filled.length} kolom anggaran ${budgetCurrency} diisi dari ${basis.label.toLowerCase()}, dibulatkan ke atas. Kategori lain tetap. Klik Simpan pengaturan untuk menyimpannya.`);
  }
  function changeBudget(name: string, text: string) {
    if (busyRef.current || budgetLocked || !budgetCurrency) return;
    setBudgetDraft(current => ({ ...current, [budgetCurrency]: { ...current[budgetCurrency], [name]: text } }));
    setError(''); setMessage('');
  }
  function changeTotal(text: string) {
    if (busyRef.current || totalsError || !budgetCurrency) return;
    setTotalDraft(current => ({ ...current, [budgetCurrency]: text }));
    setError(''); setMessage('');
  }
  /** Undefined when nothing was edited or the edits leave the stored limits as they are. */
  function nextTotals(): TotalBudgets | undefined {
    if (totalsError) return undefined;
    const edited = Object.entries(totalDraft) as [Currency, string][];
    if (!edited.length) return undefined;
    const next = edited.reduce((map, [code, text]) => applyTotalBudgetInput(map, code, text), totals);
    return JSON.stringify(next) === JSON.stringify(totals) ? undefined : next;
  }
  function nextBudgets(): BudgetMap | undefined {
    if (budgetLocked) return undefined;
    const edited = Object.entries(budgetDraft) as [Currency, Record<string, string>][];
    if (!edited.length) return undefined;
    return edited.reduce((map, [code, inputs]) => applyBudgetInputs(map, code, inputs), budgets);
  }
  async function save() {
    if (busyRef.current || rawNeeded) return;
    let checked: CategorySettings;
    let limits: BudgetMap | undefined;
    let overall: TotalBudgets | undefined;
    try {
      checked = validateCategorySettings(draft); limits = nextBudgets(); overall = nextTotals();
      // A rename carries the stored monthly limit to the new name, also when no limit was edited here.
      if (renames.length && !budgetLocked) {
        const moved = renames.reduce((map, item) => renameCategoryInBudgets(map, item.from, item.to), limits ?? budgets);
        if (JSON.stringify(moved) !== JSON.stringify(budgets)) limits = moved;
      }
    }
    catch (reason) { setError(errorMessage(reason)); return; }
    busyRef.current = true; setPending('save'); setError(''); setMessage('');
    let saved = false;
    try {
      saved = overall ? await onSave(checked, limits, renames, overall) : renames.length ? await onSave(checked, limits, renames) : limits ? await onSave(checked, limits) : await onSave(checked);
      if (!saved) setError('Pengaturan belum tersimpan. Formulir ini tetap dipertahankan; periksa pesan penyimpanan lalu coba lagi.');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { busyRef.current = false; setPending(null); }
    if (saved) onClose();
  }
  function downloadUnreadable() {
    if (busyRef.current || unreadableRaw === undefined) return;
    try {
      downloadText(unreadableRaw, unreadableCategorySettingsFileName(), 'text/plain;charset=utf-8');
      setRawDownloaded(true); setError('');
      setMessage('Pengaturan lama diunduh apa adanya. Simpan file itu; Simpan pengaturan sekarang bisa dipakai dan akan mengganti pengaturan lama.');
    } catch (reason) { setError(errorMessage(reason)); }
  }
  function exportSettings() {
    if (busyRef.current) return;
    try {
      const text = categorySettingsExport(draft);
      if (new TextEncoder().encode(text).byteLength > CATEGORY_SETTINGS_LIMIT) throw new Error('Ekspor pengaturan maksimal 128 KiB.');
      downloadText(text, `uangku-pengaturan-kategori-${new Date().toISOString().slice(0, 10)}.json`);
      setError(''); setMessage('Pengaturan dalam formulir diunduh. File ini terpisah dari cadangan transaksi.');
    } catch (reason) { setError(errorMessage(reason)); }
  }
  async function importSettings(file?: File) {
    if (!file || busyRef.current) return;
    busyRef.current = true; setPending('read'); setError(''); setMessage('');
    try {
      if (file.size > CATEGORY_SETTINGS_LIMIT) throw new Error('File pengaturan maksimal 128 KiB.');
      const raw = await file.text();
      const checked = parseCategorySettingsExport(raw);
      setDraft(checked); setNewName(''); setKeyword(''); setRenames([]); setRenaming(null);
      setMessage('Pengaturan dimuat ke formulir. Belum mengganti pengaturan tersimpan; tinjau lalu klik Simpan pengaturan.');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { busyRef.current = false; setPending(null); if (fileRef.current) fileRef.current.value = ''; }
  }

  if (newerVersion) return <Modal title="Kelola kategori" onClose={close}>
    <div className="modal-body"><p className="notice warning" role="alert">{notice}</p></div>
    {guard.prompt}
  </Modal>;

  // MW-404: the same fields in both looks. The new one folds the explanations and what is seldom used.
  const intro = <p className="category-manager-intro">Pengaturan ini mengatur pilihan kategori dan pencocokan keterangan. Nominal, tanggal, jenis transaksi, dan data bank tidak diubah di sini.</p>;
  const namesHelp = <p className="field-help">Ganti nama dengan ikon pensil; kamu memilih apakah catatan lama ikut berganti nama. Ikon, kelompok, tanda kebutuhan/keinginan, target hemat, dan aturan nabung kategori itu selalu ikut nama baru. Hapus untuk mengurangi pilihan: nama pada catatan lama tetap disimpan, dan menambahkan nama yang sama mengaktifkannya kembali.</p>;
  const pack = <>
    <div className="category-manager-add category-pack" data-testid="category-pack">
      <label className="field"><span className="field-label">Paket kategori siap pakai</span><select className="select-input" aria-label="Paket kategori siap pakai" value={packId} onChange={event => setPackId(event.target.value as CategoryPackId)}>{CATEGORY_PACKS.map(pack => <option key={pack.id} value={pack.id}>{pack.label}</option>)}</select></label>
      <button type="button" className="button secondary" onClick={addPack}><Plus size={16} /> Tambahkan paket</button>
    </div>
    <p className="field-help category-pack-names" data-testid="category-pack-names">Isinya: {CATEGORY_PACKS.find(pack => pack.id === packId)?.names.join(', ')}. Yang sudah ada tidak ditambah dua kali.</p>
  </>;
  const budgetsHelp = <p className="field-help">Batas pengeluaran per bulan untuk kategori yang kamu pilih, per mata uang. Kosongkan kolomnya untuk menghapus batas. Anggaran disimpan bersama pengaturan ini dan ikut Cadangkan semuanya; transaksi tidak diubah.</p>;
  const totalHelp = <span className="field-help" id="category-budget-total-help">Satu batas per bulan untuk semua pengeluaran terkonfirmasi {budgetCurrency}, termasuk kategori tanpa anggaran sendiri. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</span>;
  const fillHelp = suggestions && <span className="field-help">Mengisi kolom dari pengeluaran terkonfirmasi {budgetCurrency} ({suggestions.average.label.toLowerCase()} atau {suggestions.lastMonth.label.toLowerCase()}). Belum disimpan sampai kamu klik Simpan pengaturan.</span>;
  const rulesHelp = <p className="field-help">Aturan memakai kata atau frasa, bukan kode. Mode Otomatis boleh mengisi kategori jika cocok dengan jelas; kecocokan yang bertentangan tetap menjadi saran. Pilihan kategori manual dipertahankan.</p>;
  const bundledButton = <button type="button" className="button secondary small" onClick={addBundledKeywords}>Tambahkan kata kunci bawaan</button>;
  const createRule = <div className="category-rule-create">
      <label className="field"><span className="field-label">Kata kunci baru</span><input className="field-input" aria-label="Kata kunci aturan baru" value={keyword} maxLength={100} placeholder="Contoh: nama toko" onChange={event => setKeyword(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addRule(); } }} /><span className="field-help">3–100 karakter.</span></label>
      <label className="field"><span className="field-label">Kategori tujuan</span><select className="select-input" aria-label="Kategori aturan baru" value={ruleCategory} onChange={event => setRuleCategory(event.target.value)}>{ruleNames.map(name => <option key={name}>{name}</option>)}</select></label>
      <label className="field"><span className="field-label">Cara menerapkan</span><select className="select-input" aria-label="Mode aturan baru" value={ruleMode} onChange={event => setRuleMode(event.target.value as CategoryRule['mode'])}><option value="auto">Otomatis jika cocok jelas</option><option value="suggest">Saran saja</option></select></label>
      <button type="button" className="button secondary" disabled={draft.rules.length >= 200 || keyword.trim().length < 3 || !ruleCategory} onClick={addRule}><Plus size={16} /> Tambah aturan</button>
    </div>;
  const filesHelp = <p className="field-help">Pilih Cadangkan semuanya di menu utama untuk menyimpan transaksi, semua pilihan kategori, dan aturan yang sudah disimpan dalam satu file. Tombol di bawah mengekspor pengaturan dalam formulir ini saja.</p>;
  const importHelp = <p className="field-help">Impor maksimal 128 KiB; hanya mengganti formulir sampai kamu menyimpan.</p>;
  return <Modal title="Kelola kategori" subtitle={newLook ? undefined : 'Kategori dan aturan milikmu, tersimpan di browser ini.'} onClose={close}>
    <div className={newLook ? 'category-manager tx-form' : 'category-manager'} aria-busy={pending !== null}>
      <div className="modal-body">
        {!newLook && intro}
        {notice && <p className="notice warning">{notice}</p>}
        {unreadableRaw !== undefined && <div className="category-unreadable" data-testid="category-unreadable">
          <p className="field-help" id="category-unreadable-help">Formulir ini berisi kategori bawaan, bukan pengaturan lamamu. Unduh dulu pengaturan lama apa adanya supaya tidak hilang saat diganti; <strong>Simpan pengaturan</strong> aktif sesudah tombol ini dipakai.</p>
          <button type="button" className="button secondary small" disabled={pending !== null} onClick={downloadUnreadable}><Download size={16} /> Unduh pengaturan lama (mentah)</button>
        </div>}
        {message && <p className="notice success" role="status">{message}</p>}
        <div className={newLook ? 'tab-group tx-types' : 'tab-group category-manager-tabs'} role="tablist" aria-label="Bagian pengaturan kategori">{TABS.map(item => <button key={item.id} type="button" role="tab" id={`category-tab-${item.id}`} aria-selected={tab === item.id} data-autofocus={newLook && tab === item.id ? '' : undefined} aria-controls={`category-panel-${item.id}`} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}{newLook ? null : item.id === 'names' ? <span>{draft.names.length}</span> : item.id === 'rules' ? <span>{draft.rules.length}</span> : null}</button>)}</div>
        <fieldset disabled={pending !== null}>
          <section className="category-manager-section" role="tabpanel" id="category-panel-names" aria-labelledby="category-tab-names" hidden={tab !== 'names'} aria-label="Daftar kategori">
            {!newLook && <><h3>Kategori aktif <span>{draft.names.length}/100</span></h3>
            {namesHelp}</>}
            <div className="category-manager-add">
              <label className="field"><span className="field-label">Nama kategori baru</span><input className="field-input" aria-label="Nama kategori baru" maxLength={80} value={newName} placeholder="Contoh: Belanja kebutuhan harian" onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addName(); } }} /></label>
              <button type="button" className="button secondary" disabled={draft.names.length >= 100 || !newName.trim()} aria-label="Tambah kategori" onClick={addName}><Plus size={16} /> {newLook ? 'Tambah' : 'Tambah kategori'}</button>
            </div>
            {newLook ? <More label="Paket kategori siap pakai">{pack}</More> : pack}
            <ul className="category-manager-names">{draft.names.map(name => renaming?.from === name ? <li key={name} className="category-rename" data-testid="category-rename">
              <label className="field"><span className="field-label">Nama baru untuk “{name}”</span><input className="field-input" aria-label={`Nama baru untuk kategori ${name}`} maxLength={80} autoFocus value={renaming.to} onChange={event => { setRenaming({ ...renaming, to: event.target.value }); setError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); applyRename(); } else if (event.key === 'Escape') { event.stopPropagation(); setRenaming(null); } }} /></label>
              {recordsNamed(name) > 0 ? <label className="checkbox-row"><input type="checkbox" aria-label="Ganti juga di catatan lama" checked={renaming.updateEntries} onChange={event => setRenaming({ ...renaming, updateEntries: event.target.checked })} /><span>Ganti juga di {recordsNamed(name)} catatan lama. Tanpa centang, catatan itu tetap bernama “{name}”.</span></label> : <span className="field-help">Belum ada catatan yang memakai nama ini.</span>}
              <span className="field-help">Aturan, anggaran, dan template yang memakai nama ini ikut pindah. Nominal, tanggal, dan jenis catatan tidak berubah.</span>
              <div className="category-rename-actions"><button type="button" className="button secondary small" onClick={() => setRenaming(null)}>Batal</button><button type="button" className="button primary small" disabled={!renaming.to.trim() || renaming.to.trim() === name} onClick={applyRename}>Terapkan nama</button></div>
            </li> : <li key={name}>{newLook && <CategoryMark name={name} emoji={emojis.get(name)} />}<span>{name}</span>{name === UNCATEGORIZED ? <small>Kategori dasar</small> : <span className="category-name-actions"><button type="button" className="icon-button" aria-label={`Ganti nama kategori ${name}`} title="Ganti nama" onClick={() => { setRenaming({ from: name, to: name, updateEntries: true }); setError(''); setMessage(''); }}><Pencil size={16} /></button><button type="button" className="icon-button" aria-label={`Hapus kategori ${name}`} title="Hapus dari pilihan; catatan lama tetap disimpan" onClick={() => removeName(name)}><Trash2 size={16} /></button></span>}</li>)}</ul>
            {newLook && <HowCounted label="Cara kerjanya">{intro}{namesHelp}</HowCounted>}
          </section>
          <section className="category-manager-section" role="tabpanel" id="category-panel-budgets" hidden={tab !== 'budgets'} aria-label="Anggaran bulanan">
            {!newLook && <><h3>Anggaran bulanan</h3>
            {budgetsHelp}</>}
            {budgetCurrencies.length > 1 && <label className="field category-budget-currency"><span className="field-label">Mata uang anggaran</span><select className="select-input" aria-label="Mata uang anggaran" value={budgetCurrency} onChange={event => setBudgetCurrency(event.target.value as Currency)}>{budgetCurrencies.map(code => <option key={code} value={code}>{code} · {currencyInfo(code).label}</option>)}</select></label>}
            {totalsError ? <p className="notice warning">{totalsError}</p> : budgetCurrency && <label className="field category-budget-total"><span className="field-label">Batas seluruh pengeluaran <span className="optional">opsional</span></span><input className="field-input" aria-label={`Batas seluruh pengeluaran (${budgetCurrency})`} aria-describedby="category-budget-total-help" inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Tanpa batas" value={totalText} onChange={event => changeTotal(event.target.value)} /><MoneyEcho text={totalText} currency={budgetCurrency} />{!newLook && totalHelp}</label>}
            {budgetsError ? <p className="notice warning">{budgetsError}</p> : !budgetCurrency ? <p className="field-help">Tambahkan mata uang lebih dulu untuk mengatur anggaran.</p> : <>
              {budgetShown.length === 0 && <p className="field-help" data-testid="budget-empty">Belum ada anggaran {budgetCurrency}. Pilih kategori di bawah untuk memberinya batas.</p>}
              <ul className="category-budget-list">{budgetShown.map(name => <li key={name}><label className="field"><span className="field-label">{name}</span><input className="field-input" data-budget={name} aria-label={`Anggaran ${name} (${budgetCurrency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Tanpa batas" value={budgetTexts[name] ?? ''} onChange={event => changeBudget(name, event.target.value)} /><MoneyEcho text={budgetTexts[name] ?? ''} currency={budgetCurrency} /></label></li>)}</ul>
              {suggestions && <div className="category-budget-history" role="group" aria-label="Isi anggaran dari riwayat" data-testid="manager-budget-suggest">
                <span className="field-label">Isi dari riwayat</span>
                <div className="category-budget-history-actions">{([suggestions.average, suggestions.lastMonth] as const).map((basis, index) =>
                  <button key={index} type="button" className="button secondary small" disabled={!Object.keys(basis.limits).length} onClick={() => fillBudgets(basis)}>{index === 0 ? 'Rata-rata 3 bulan' : 'Bulan lalu'}</button>)}</div>
                {!newLook && fillHelp}
              </div>}
              {budgetAvailable.length > 0 && <label className="field category-budget-add"><span className="field-label">Tambah anggaran</span><select className="select-input" aria-label="Tambah anggaran untuk kategori" value="" onChange={event => addBudget(event.target.value)}><option value="">Pilih kategori…</option>{budgetForSpending.map(name => <option key={name}>{name}</option>)}{budgetForIncome.length > 0 && <optgroup label="Biasanya untuk pemasukan">{budgetForIncome.map(name => <option key={name}>{name}</option>)}</optgroup>}</select></label>}
              {hiddenBudgets > 0 && <p className="field-help">{hiddenBudgets} anggaran {budgetCurrency} untuk kategori yang tidak aktif tetap disimpan dan aktif kembali bila kategorinya ditambahkan lagi.</p>}
            </>}
            {newLook && <HowCounted label="Cara kerjanya">{budgetsHelp}{budgetCurrency && !totalsError && totalHelp}{suggestions && fillHelp}</HowCounted>}
          </section>
          <section className="category-manager-section" role="tabpanel" id="category-panel-rules" hidden={tab !== 'rules'} aria-label="Aturan kategori">
            {!newLook && <><h3>Aturan kata kunci <span>{draft.rules.length}/200</span></h3>
            {bundledButton}
            {rulesHelp}</>}
            {newLook ? <More label="Tambah aturan" open={!draft.rules.length}>{createRule}{bundledButton}</More> : createRule}
            {draft.rules.length > 0 && <div className="category-rule-search"><label className="search-input"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Cari aturan" placeholder="Cari kata kunci atau kategori" value={ruleQuery} onChange={event => setRuleQuery(event.target.value)} /></label>{ruleNeedle && <span className="field-help" role="status">{shownRuleCount} dari {draft.rules.length} aturan</span>}</div>}
            {draft.rules.length > 0 && shownRuleCount === 0 && <p className="field-help">Tidak ada aturan yang cocok dengan pencarian ini.</p>}
            {draft.rules.length ? <ol className="category-manager-rules">{draft.rules.map((rule, index) => {
              const inactive = !draft.names.includes(rule.category);
              if (!ruleMatches(rule)) return null;
              const fields = <>
                <label className="field"><span className="field-label">Kata kunci {index + 1}</span><input className="field-input" aria-label={`Kata kunci aturan ${index + 1}`} maxLength={100} value={rule.keyword} onChange={event => changeRule(rule.id, { keyword: event.target.value })} /></label>
                <label className="field"><span className="field-label">Kategori</span><select className="select-input" aria-label={`Kategori aturan ${index + 1}`} value={rule.category} onChange={event => changeRule(rule.id, { category: event.target.value })}>{inactive && <option value={rule.category}>{rule.category} (tidak aktif)</option>}{ruleNames.map(name => <option key={name}>{name}</option>)}</select></label>
                <label className="field"><span className="field-label">Mode</span><select className="select-input" aria-label={`Mode aturan ${index + 1}`} value={rule.mode} onChange={event => changeRule(rule.id, { mode: event.target.value as CategoryRule['mode'] })}><option value="auto">Otomatis jika cocok jelas</option><option value="suggest">Saran saja</option></select></label>
                <button type="button" className="button danger small category-rule-delete" aria-label={hidden ? `Hapus aturan ${index + 1}` : `Hapus aturan ${index + 1}: ${rule.keyword}`} title="Hapus aturan" onClick={() => update({ ...draft, rules: draft.rules.filter(item => item.id !== rule.id) })}><Trash2 size={16} /> <span className="category-rule-delete-text">Hapus aturan</span></button>
                {inactive && <p className="field-help category-rule-inactive">Kategori tidak aktif. Aturan ini diabaikan sampai kategori diaktifkan kembali atau tujuan aturan diganti.</p>}
              </>;
              return <li key={rule.id}>{newLook ? <details className="rule-row"><summary><strong>{rule.keyword}</strong><span>{rule.category}</span><ChevronDown size={18} aria-hidden="true" /></summary><div>{fields}</div></details> : fields}</li>;
            })}</ol> : <p className="field-help">Belum ada aturan. Tambahkan kata kunci dan kategori tujuan untuk mengaktifkan pencocokan.</p>}
            {newLook && <HowCounted label="Cara kerjanya">{rulesHelp}</HowCounted>}
          </section>
          <section className="category-manager-section" role="tabpanel" id="category-panel-files" hidden={tab !== 'files'} aria-label="Cadangan pengaturan kategori">
            {!newLook && <><h3>Simpan pengaturan terpisah</h3>
            {filesHelp}</>}
            <div className="category-manager-files"><button type="button" className="button secondary" onClick={exportSettings}><Download size={16} /> Ekspor pengaturan kategori</button><button type="button" className="button secondary" onClick={() => fileRef.current?.click()}><Upload size={16} /> Impor pengaturan kategori</button></div>
            <input ref={fileRef} type="file" accept=".json,application/json" className="category-settings-file" aria-label="File pengaturan kategori" onChange={event => void importSettings(event.target.files?.[0])} />
            {newLook ? <HowCounted label="Cara kerjanya">{filesHelp}{importHelp}</HowCounted> : importHelp}
          </section>
        </fieldset>
        {pending && <p className="notice" role="status">{pending === 'save' ? 'Sedang menyimpan pengaturan…' : 'Sedang membaca pengaturan…'}</p>}
        {error && <div ref={errorRef} tabIndex={-1} className="notice error" role="alert">{error}</div>}
      </div>
      {guard.prompt}
      <div className="modal-footer"><button type="button" className="button secondary" disabled={pending !== null} onClick={close}>Batal</button><button type="button" className="button primary" disabled={pending !== null || rawNeeded} aria-describedby={rawNeeded ? 'category-unreadable-help' : undefined} onClick={() => void save()}><Check size={16} /> Simpan pengaturan</button></div>
    </div>
  </Modal>;
}
