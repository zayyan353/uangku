/** MW-100d: wires the optional automatic backup file to the saved state. Does not touch the ledger keys. */
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { AutoBackupFile, autoBackupOff, autoBackupSupported, browserHandleStore, pickAutoBackupFile, profileHandleKey, type AutoBackupProblem } from '../lib/autoBackupFile';
import { BACKUP_EXTRAS_SAVED, browserLocks } from '../lib/fullRestoreStorage';
import { openProfileId } from '../lib/profileSwitch';

function browserAutoBackup(): AutoBackupFile | null {
  const locks = browserLocks();
  if (!locks || !autoBackupSupported()) return null;
  return new AutoBackupFile({ store: browserHandleStore(globalThis.indexedDB, profileHandleKey(openProfileId())), pick: () => pickAutoBackupFile(), runExclusive: locks.runExclusive });
}
const RETRY_MS = 2000;
const noSubscription = () => () => undefined;

export interface AutoBackupInput {
  /** True only while the user's own records are stored and readable, with nothing unsaved. */
  eligible: boolean;
  /** The stored texts the backup is made of; a change in any of them means a save succeeded. */
  ledgerRaw: string | null;
  settingsRaw: string | null;
  budgetsRaw: string | null;
  templatesRaw: string | null;
  /** MW-174: the overall spending limit. The reference rates and investment values are followed through BACKUP_EXTRAS_SAVED. */
  totalsRaw: string | null;
  /** Full backup text of what is stored now, read through the persistence controller. */
  produce: () => Promise<string>;
  /** Called once when the file stops being written. */
  onProblem: (problem: AutoBackupProblem) => void;
}

export function useAutoBackupFile(input: AutoBackupInput) {
  const [controller] = useState(browserAutoBackup);
  const state = useSyncExternalStore(controller?.subscribe ?? noSubscription, controller?.getSnapshot ?? autoBackupOff, autoBackupOff);
  const latest = useRef(input);
  useEffect(() => { latest.current = input; });
  useEffect(() => {
    if (!controller) return;
    // Another tab may have picked or ended the file; reading the choice never writes.
    const refresh = () => void controller.refresh();
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [controller]);
  // A save of the rates or investment values in this tab; their forms keep their own stored text.
  const [extrasSaved, bumpExtras] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    window.addEventListener(BACKUP_EXTRAS_SAVED, bumpExtras);
    return () => window.removeEventListener(BACKUP_EXTRAS_SAVED, bumpExtras);
  }, []);
  const active = state.status !== 'off';
  useEffect(() => {
    if (!controller || !active || !input.eligible) return;
    const produce = () => latest.current.produce(), report = (problem: AutoBackupProblem) => latest.current.onProblem(problem);
    let again: ReturnType<typeof setTimeout> | undefined, current = true;
    // The export refuses while a save in another tab is still settling. One later try; a second refusal is reported.
    void controller.request(produce, report).then(outcome => {
      if (outcome === 'skipped' && current) again = setTimeout(() => void controller.request(produce, report, { strict: true }), RETRY_MS);
    });
    return () => { current = false; clearTimeout(again); };
  }, [controller, active, input.eligible, input.ledgerRaw, input.settingsRaw, input.budgetsRaw, input.templatesRaw, input.totalsRaw, extrasSaved]);
  if (!controller) return null;
  const write = () => { if (latest.current.eligible) void controller.request(() => latest.current.produce(), problem => latest.current.onProblem(problem)); };
  return {
    state,
    eligible: input.eligible,
    /** Resolves true when a file was picked; rejects with a message for the user when the browser refused. */
    choose: async () => {
      const picked = await controller.choose();
      if (picked) write();
      return picked;
    },
    /** Must run inside a click. Resolves true when the browser granted write access again. */
    allow: async () => {
      const granted = await controller.allow();
      if (granted) write();
      return granted;
    },
    stop: () => controller.stop(),
    retry: () => controller.request(() => latest.current.produce(), undefined, { force: true, strict: true }),
  };
}
