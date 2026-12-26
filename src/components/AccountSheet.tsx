import { BookOpen, ChevronRight, Download, FileCheck, FileText, History, Info, Lock, Share2, ShieldCheck, Undo2, Upload, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { NICKNAME_MAX } from '../lib/nickname';
import Modal from './Modal';
import More from './More';

export interface AccountRow { label: string; icon: LucideIcon; run: () => void; hint?: string; testId?: string }
const ICONS = { profiles: Users, import: Upload, share: Share2, restore: History, undo: Undo2, locked: Lock, check: FileCheck, plain: FileText, privacy: ShieldCheck, guide: BookOpen, note: Info };
export type AccountIcon = keyof typeof ICONS;

function Rows({ rows }: { rows: readonly (Omit<AccountRow, 'icon'> & { icon: AccountIcon })[] }) {
  if (!rows.length) return null;
  return <ul className="today-rows">{rows.map(({ label, icon, run, hint, testId }) => {
    const Icon = ICONS[icon];
    return <li key={label}><button type="button" className="today-row" data-testid={testId} onClick={run}><span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span>
      <span className="today-row-name"><strong>{label}</strong>{hint && <span>{hint}</span>}</span><ChevronRight size={18} aria-hidden="true" /></button></li>;
  })}</ul>;
}

/**
 * MW-406: the account in the new look. Saving a backup leads, since the records live in this browser only; the places
 * come next, and what is set once, such as the language, waits under its own line.
 */
export default function AccountSheet({ initial, profile, nickname, onNicknameChange, lastBackupText, onBackupAll, backup, moreBackup, places, settings, onClose }: {
  initial: string; profile: string; nickname: string; onNicknameChange: (name: string) => void;
  lastBackupText: string; onBackupAll: () => void;
  backup: Parameters<typeof Rows>[0]['rows']; moreBackup: Parameters<typeof Rows>[0]['rows']; places: Parameters<typeof Rows>[0]['rows'];
  /** The choices for how the app looks. */
  settings: ReactNode; onClose: () => void;
}) {
  return <Modal title="Akun" onClose={onClose}><div className="modal-body account-sheet" data-testid="account-sheet">
    <div className="account-who"><span className="avatar" aria-hidden="true">{initial}</span>
      <label><input className="field-input" aria-label="Nama panggilan" placeholder="Nama panggilan" maxLength={NICKNAME_MAX} autoComplete="off" value={nickname} onChange={event => onNicknameChange(event.target.value)} /><small data-testid="account-profile">{profile}</small></label></div>
    <button type="button" className="button primary account-backup" data-autofocus="" onClick={onBackupAll}><Download size={18} /> Cadangkan semuanya</button>
    <p className="account-last" data-testid="last-backup-menu">{lastBackupText}</p>
    <Rows rows={backup} />
    <More label="Cadangan lain"><Rows rows={moreBackup} /></More>
    <Rows rows={places} />
    <More label="Tampilan dan bahasa">{settings}</More>
  </div></Modal>;
}
