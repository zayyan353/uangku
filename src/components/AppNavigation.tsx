import { ArrowLeftRight, BookOpen, CalendarDays, ChevronRight, Download, FileCheck, Flag, History, Info, LayoutDashboard, Leaf, Lock, Plus, Share2, ShieldCheck, Undo2, Upload, Users, Wallet as WalletIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NICKNAME_MAX } from '../lib/nickname';
import type { OverviewMode } from '../lib/viewMode';
import { useReadability } from '../hooks/useReadability';
import AccountSheet from './AccountSheet';
import LanguageSetting from './LanguageSetting';
import ReadabilitySettings from './ReadabilitySettings';
import { buildLabel, servedFromCache } from '../lib/offlineMode';

export type Page = 'today' | 'overview' | 'wallets' | 'transactions' | 'import' | 'guide';

/** MW-230: Panduan is reached from the sidebar and the account menu, not from the four main tabs. */
export const GUIDE_LABEL = 'Panduan';

const LOOK_LABELS: [boolean, string][] = [[false, 'Lama'], [true, 'Baru']];
const OVERVIEW_MODE_LABELS: [OverviewMode, string][] = [['lengkap', 'Lengkap'], ['sederhana', 'Sederhana']];

interface NavigationItem { page: Page; label: string; icon: typeof WalletIcon }
const NAVIGATION: NavigationItem[] = [{ page: 'overview', label: 'Ringkasan', icon: LayoutDashboard }, { page: 'wallets', label: 'Dompet', icon: WalletIcon }, { page: 'transactions', label: 'Transaksi', icon: ArrowLeftRight }, { page: 'import', label: 'Impor mutasi', icon: Upload }];

/** MW-364: the four places of the new look. “Rencana” holds the old Ringkasan cards; importing moves to the account menu. */
const NEW_NAVIGATION: NavigationItem[] = [{ page: 'today', label: 'Hari ini', icon: CalendarDays }, { page: 'wallets', label: 'Dompet', icon: WalletIcon }, { page: 'transactions', label: 'Transaksi', icon: ArrowLeftRight }, { page: 'overview', label: 'Rencana', icon: Flag }];

/** The name of a page as the navigation shows it. */
export function pageLabel(page: Page, newLook = false): string {
  if (page === 'guide') return GUIDE_LABEL;
  const items = newLook ? NEW_NAVIGATION : NAVIGATION;
  return (items.find(item => item.page === page) ?? NAVIGATION.find(item => item.page === page))?.label ?? '';
}

interface BackupActions {
  /** Ready-made "Cadangan terakhir: …" text. */
  lastBackupText: string;
  onBackupAll: () => void;
  onBackupCurrent: () => void;
  onRestore: () => void;
}

/** Desktop sidebar: brand, page navigation and backup tools. */
export function AppSidebar({ page, newLook = false, pendingCount, lastBackupText, initial, onNavigate, onBackupAll, onBackupCurrent, onRestore }: BackupActions & {
  page: Page;
  newLook?: boolean;
  /** Avatar letter from the nickname. */
  initial: string;
  pendingCount: number;
  onNavigate: (page: Page) => void;
}) {
  return <aside className="sidebar"><a className="brand" href="#" onClick={e => { e.preventDefault(); onNavigate(newLook ? 'today' : 'overview'); }} aria-label="Uangku beranda"><span className="brand-mark">u<span /></span><span className="brand-copy">uangku<span>uangmu, lebih rapi.</span></span></a><span className="nav-caption">Ruang uangmu</span><nav>{(newLook ? NEW_NAVIGATION : NAVIGATION).map(({ page: p, label, icon: Icon }) => <button key={p} className={`nav-item ${page === p ? 'active' : ''}`} onClick={() => onNavigate(p)} aria-current={page === p ? 'page' : undefined} {...(p === 'transactions' && pendingCount > 0 ? { title: `${pendingCount} catatan perlu dirapikan`, 'aria-description': `${pendingCount} catatan perlu dirapikan` } : {})}><Icon size={18} /><span>{label}</span>{p === 'transactions' && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}{page === p && <ChevronRight className="nav-chevron" size={16} />}</button>)}{newLook && <button className={`nav-item nav-guide ${page === 'import' ? 'active' : ''}`} onClick={() => onNavigate('import')} aria-current={page === 'import' ? 'page' : undefined}><Upload size={18} /><span>Impor mutasi</span>{page === 'import' && <ChevronRight className="nav-chevron" size={16} />}</button>}<button className={`nav-item nav-guide ${page === 'guide' ? 'active' : ''}`} onClick={() => onNavigate('guide')} aria-current={page === 'guide' ? 'page' : undefined}><BookOpen size={18} /><span>{GUIDE_LABEL}</span>{page === 'guide' && <ChevronRight className="nav-chevron" size={16} />}</button></nav>
    <div className="sidebar-bottom"><div className="sidebar-tip"><Leaf size={18} /><strong>Nggak harus sempurna</strong><p>Satu catatan hari ini lebih baik daripada menunggu lengkap.</p></div><div className="backup-tools"><button onClick={onBackupAll}><Download size={16} /> Cadangkan semuanya</button><button onClick={onRestore}><History size={16} /> Pulihkan cadangan</button><p className="backup-last" data-testid="last-backup">{lastBackupText}</p><button className="backup-secondary" title="Hanya dompet dan transaksi, tanpa pengaturan kategori. Tidak dihitung sebagai cadangan terakhir." onClick={onBackupCurrent}>Cadangkan transaksi saja</button></div><div className="sidebar-user"><span className="avatar">{initial}</span><div><strong>Ruang pribadi</strong><span>Data di browser ini</span></div><ShieldCheck size={18} /></div></div>
  </aside>;
}

/** Mobile footer note. Backup and privacy live in the account menu. */
export function MobileFooter({ onBackupAll }: { onBackupAll?: () => void }) {
  const build = typeof __UANGKU_BUILD__ === 'string' ? __UANGKU_BUILD__ : 'lokal';
  const offline = servedFromCache(typeof document === 'undefined' ? undefined : document);
  return <footer className="bottom-note"><span><Leaf size={16} /> Nggak harus rapi sekaligus. Yang penting mulai.</span><span className="bottom-note-end">{onBackupAll ? <button type="button" className="text-link" title="Unduh cadangan lengkap sekarang" onClick={onBackupAll}>Cadangkan secara berkala</button> : 'Cadangkan secara berkala'}<a className="text-link" href="tentang.html">Tentang Uangku</a><span className="build-version" data-testid="build-version" data-offline={offline || undefined} title={offline ? 'Dibuka dari salinan terakhir di perangkat ini karena jaringan tidak tersedia' : 'Versi build ini'}>{buildLabel(build, offline)}</span></span></footer>;
}

/** Avatar button in the topbar that opens backup, restore and privacy actions. */
export function AccountMenu({ newLook = false, onNewLookChange, onImport, lastBackupText, nickname, initial, onNicknameChange, overviewMode = 'lengkap', onOverviewModeChange, onGuide, onBackupAll, onShareBackup, onBackupLocked, onBackupCurrent, onRestore, undoStep, onCheckBackup, onPrivacy, onProfiles, profileName, persistenceNote = null, autoBackupNote = null }: BackupActions & { newLook?: boolean; /** MW-364: switches this device between the old and the new look. */ onNewLookChange?: (on: boolean) => void; /** In the new look importing has no tab of its own. */ onImport?: () => void; /** MW-329b: opens the profiles of this browser. */ onProfiles?: () => void; /** Shown only when the browser holds more than one profile. */ profileName?: string; /** MW-331a: takes the last restore or import back, from the copy kept before it; absent when there is none. */ undoStep?: { reason: 'restore' | 'import'; detail: string; run: () => void }; /** Present only where the browser can share a backup file (MW-105c). */ onShareBackup?: () => void; /** MW-108: the full backup locked with a passphrase; absent for sample data or an unreadable store. */ onBackupLocked?: () => void; /** Reads a saved backup file and reports on it; writes nothing (MW-105d). */ onCheckBackup: () => void; onPrivacy: () => void; /** MW-230: opens the Panduan page. */ onGuide?: () => void; nickname: string; initial: string; onNicknameChange: (value: string) => void; /** MW-234a: how much Ringkasan shows. */ overviewMode?: OverviewMode; onOverviewModeChange?: (mode: OverviewMode) => void; persistenceNote?: { full: string; hint: string } | null; /** MW-100d: shown only while the automatic backup file is not being written. */ autoBackupNote?: { full: string; hint: string } | null }) {
  const [open, setOpen] = useState(false);
  const readability = useReadability();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open || newLook) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open, newLook]);
  const run = (action: () => void) => () => { setOpen(false); action(); };
  const lookChoice = onNewLookChange && <div className="account-view-mode" role="group" aria-label="Tampilan aplikasi"><span>Tampilan aplikasi</span><div className="tab-group">{LOOK_LABELS.map(([on, label]) => <button key={label} type="button" className={newLook === on ? 'active' : undefined} aria-pressed={newLook === on} data-testid={`look-${on ? 'baru' : 'lama'}`} onClick={() => { if (newLook !== on) { setOpen(false); onNewLookChange(on); } }}>{label}</button>)}</div><small>{newLook ? 'Masih dikerjakan bertahap. Kamu bisa kembali ke yang lama kapan saja.' : 'Coba menu dan layar yang baru. Datamu tidak berubah.'}</small></div>;
  const sheet = newLook && open && <AccountSheet initial={initial} profile={profileName ? `Profil ${profileName}` : 'Data di browser ini'} nickname={nickname} onNicknameChange={onNicknameChange}
    lastBackupText={lastBackupText} onBackupAll={run(onBackupAll)} onClose={() => setOpen(false)}
    backup={[...onShareBackup ? [{ label: 'Bagikan / simpan ke Files', icon: 'share' as const, run: run(onShareBackup) }] : [],
      { label: 'Pulihkan cadangan', icon: 'restore', run: run(onRestore) },
      ...undoStep ? [{ label: undoStep.reason === 'restore' ? 'Balikin ke sebelum pemulihan' : 'Balikin ke sebelum impor', hint: undoStep.detail, icon: 'undo' as const, testId: 'undo-step', run: run(undoStep.run) }] : []]}
    moreBackup={[...onBackupLocked ? [{ label: 'Cadangkan dengan frasa sandi', hint: 'Frasa sandi yang terlupa tidak bisa dipulihkan.', icon: 'locked' as const, run: run(onBackupLocked) }] : [],
      { label: 'Uji file cadangan', hint: 'File hanya dibaca; catatanmu tidak diubah.', icon: 'check', run: run(onCheckBackup) },
      { label: 'Cadangkan transaksi saja', hint: 'Tanpa pengaturan kategori, dan tidak dihitung sebagai cadangan terakhir.', icon: 'plain', run: run(onBackupCurrent) }]}
    places={[...onImport ? [{ label: 'Impor mutasi', icon: 'import' as const, run: run(onImport) }] : [], ...onProfiles ? [{ label: 'Profil', icon: 'profiles' as const, run: run(onProfiles) }] : [],
      ...onGuide ? [{ label: GUIDE_LABEL, icon: 'guide' as const, run: run(onGuide) }] : [], { label: 'Privasi', icon: 'privacy', run: run(onPrivacy) },
      ...persistenceNote ? [{ label: persistenceNote.full, icon: 'note' as const, testId: 'persistence-menu', run: run(onPrivacy) }] : [], ...autoBackupNote ? [{ label: autoBackupNote.full, icon: 'note' as const, testId: 'auto-backup-menu', run: run(onPrivacy) }] : []]}
    settings={<>{lookChoice}<LanguageSetting /><ReadabilitySettings value={readability.value} onChange={readability.choose} /></>} />;
  return <div className="account-menu" ref={root}>
    <button ref={trigger} type="button" className="avatar small account-trigger" aria-label="Menu akun" aria-expanded={open} aria-controls={newLook ? undefined : panelId} aria-haspopup={newLook ? 'dialog' : undefined} onClick={() => setOpen(value => !value)}>{initial}</button>
    {sheet && createPortal(sheet, document.body)}
    {open && !newLook && <div className="account-panel" id={panelId}>
      <p className="account-heading"><strong>Ruang pribadi</strong><span data-testid="account-profile">{profileName ? `Profil ${profileName}` : 'Data di browser ini'}</span></p>
      <label className="account-nickname"><span>Nama panggilan</span><input className="field-input" aria-label="Nama panggilan" placeholder="Belum diisi" maxLength={NICKNAME_MAX} autoComplete="off" value={nickname} onChange={event => onNicknameChange(event.target.value)} /><small>Untuk sapaan di Ringkasan. Hanya tersimpan di browser ini.</small></label>
      {lookChoice}
      {onOverviewModeChange && <div className="account-view-mode" role="group" aria-label="Tampilan Ringkasan"><span>Tampilan Ringkasan</span><div className="tab-group">{OVERVIEW_MODE_LABELS.map(([mode, label]) => <button key={mode} type="button" className={overviewMode === mode ? 'active' : undefined} aria-pressed={overviewMode === mode} data-testid={`overview-mode-${mode}`} onClick={() => onOverviewModeChange(mode)}>{label}</button>)}</div><small>{overviewMode === 'sederhana' ? 'Saldo, arus uang, aman dibelanjakan, tagihan, kategori dan transaksi terbaru.' : 'Semua kartu tampil.'}</small></div>}
      <LanguageSetting />
      <ReadabilitySettings value={readability.value} onChange={readability.choose} />
      {onProfiles && <button type="button" title="Pisahkan catatan, misalnya Pribadi dan Usaha, di browser yang sama." onClick={run(onProfiles)}><Users size={16} /> Profil</button>}
      {onImport && <button type="button" onClick={run(onImport)}><Upload size={16} /> Impor mutasi</button>}
      <button type="button" onClick={run(onBackupAll)}><Download size={16} /> Cadangkan semuanya</button>
      {onShareBackup && <button type="button" title="Cadangan lengkap yang sama, lewat menu Bagikan perangkat. Pilih “Simpan ke File” atau aplikasi pribadi." onClick={run(onShareBackup)}><Share2 size={16} /> Bagikan / simpan ke Files</button>}
      {onBackupLocked && <button type="button" title="Cadangan lengkap yang sama, dikunci dengan frasa sandi. Frasa sandi yang terlupa tidak bisa dipulihkan." onClick={run(onBackupLocked)}><Lock size={16} /> Cadangkan dengan frasa sandi</button>}
      <button type="button" onClick={run(onRestore)}><History size={16} /> Pulihkan cadangan</button>
      {undoStep && <><button type="button" data-testid="undo-step" onClick={run(undoStep.run)}><Undo2 size={16} /> {undoStep.reason === 'restore' ? 'Balikin ke sebelum pemulihan' : 'Balikin ke sebelum impor'}</button><p className="account-hint" data-testid="undo-step-detail">{undoStep.detail}</p></>}
      <button type="button" title="Pilih file cadangan yang sudah disimpan untuk diperiksa. File hanya dibaca; catatan di browser ini tidak diubah." onClick={run(onCheckBackup)}><FileCheck size={16} /> Uji file cadangan</button>
      <button type="button" onClick={run(onPrivacy)}><ShieldCheck size={16} /> Privasi</button>
      {onGuide && <button type="button" onClick={run(onGuide)}><BookOpen size={16} /> {GUIDE_LABEL}</button>}
      {persistenceNote && <button type="button" title={persistenceNote.hint} data-testid="persistence-menu" onClick={run(onPrivacy)}><Info size={16} /> {persistenceNote.full}</button>}
      {autoBackupNote && <button type="button" title={autoBackupNote.hint} data-testid="auto-backup-menu" onClick={run(onPrivacy)}><Info size={16} /> {autoBackupNote.full}</button>}
      <p className="backup-last" data-testid="last-backup-menu">{lastBackupText}</p>
      <button type="button" className="account-secondary" onClick={run(onBackupCurrent)}>Cadangkan transaksi saja</button>
      <p className="account-hint">Tanpa pengaturan kategori, dan tidak dihitung sebagai cadangan terakhir. Untuk cadangan rutin pakai “Cadangkan semuanya”.</p>
    </div>}
  </div>;
}

/** Bottom tab bar on small screens: two pages, the record button, two pages. */
export function MobileNav({ page, newLook = false, pendingCount = 0, onNavigate, onRecord }: { page: Page; newLook?: boolean; pendingCount?: number; onNavigate: (page: Page) => void; onRecord?: () => void }) {
  const items = newLook ? NEW_NAVIGATION : NAVIGATION;
  const tab = ({ page: p, label, icon: Icon }: NavigationItem) => <button key={p} className={page === p ? 'active' : ''} aria-current={page === p ? 'page' : undefined} onClick={() => onNavigate(p)} {...(p === 'transactions' && pendingCount > 0 ? { 'aria-description': `${pendingCount} catatan perlu dirapikan` } : {})}><Icon size={18} /><span>{label}</span>{p === 'transactions' && pendingCount > 0 && <span className="nav-count">{pendingCount > 99 ? '99+' : pendingCount}</span>}</button>;
  return <nav className={`mobile-nav${onRecord ? ' with-record' : ''}`} aria-label="Navigasi seluler">{items.slice(0, 2).map(tab)}{onRecord && <button type="button" className="mobile-record" aria-label="Catat cepat" title="Catat transaksi" onClick={onRecord}><Plus size={24} /></button>}{items.slice(2).map(tab)}</nav>;
}
