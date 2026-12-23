import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveReportExclusions } from '../lib/reportExclusionsStore';
import { REPORT_EXCLUSIONS_KEY, parseStoredReportExclusions, type ReportExclusions } from '../lib/reportExclusions';

/** Same-tab signal: every view that reads the list reloads it after a save. */
const EXCLUSIONS_SAVED = 'uangku:report-exclusions-saved';
const unreadable = 'Daftar transaksi dikecualikan tidak dapat dibaca. Laporan menghitung semua transaksi, dan daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; exclusions: ReportExclusions | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(REPORT_EXCLUSIONS_KEY);
    const exclusions = parseStoredReportExclusions(raw);
    return { raw, exclusions: exclusions.size ? exclusions : null, error: '' };
  } catch { return { raw, exclusions: null, error: unreadable }; }
}

/** MW-324a: transactions left out of the report, under their own key outside the ledger. Saving is refused while the stored text is unreadable. */
export function useReportExclusions() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === REPORT_EXCLUSIONS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(EXCLUSIONS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(EXCLUSIONS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the detail view, leaving storage as it was. */
  async function save(next: ReportExclusions): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveReportExclusions(localStorage, locks, next, snapshot.raw);
      setSnapshot({ raw: saved.raw, exclusions: saved.exclusions.size ? saved.exclusions : null, error: '' });
      window.dispatchEvent(new Event(EXCLUSIONS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
