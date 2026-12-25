import { useContext, useMemo, useRef, useState } from 'react';
import { Delete } from 'lucide-react';
import { categoryIconMap } from '../lib/categoryIcons';
import { UNCATEGORIZED } from '../lib/categorySettings';
import { validateEntry, makeId, type Entry, type State, type Wallet } from '../lib/finance';
import { QUICK_ENTRY_ID, type QuickEntry } from '../lib/quickEntry';
import { amountKeys, amountText, BACKSPACE, pressAmountKey, quickCategories, typedAmount } from '../lib/quickSheet';
import { deviceDay } from '../lib/today';
import type { TransactionTemplate } from '../lib/transactionTemplates';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { CategorySettingsContext } from '../hooks/useCategorySettings';
import { categoryIcon } from './entryIcon';
import Modal from './Modal';
import { usePrivacyAmounts } from './PrivacyAmounts';

/**
 * MW-370 “Catat”: one expense of today in three presses: the amount, a category, Simpan. Wallet and category start on
 * the ones used most. Everything else (income, another day, a note, a transfer) is in the full form, which “Lengkapi”
 * opens with what was typed. It closes only once the record is stored. When the browser refuses to store it, the app
 * keeps the record as unsaved work, so the button then tries that same record again instead of adding a second one.
 */
export default function QuickSheet({ state, wallets, initialWallet, templates, disabled, unsaved, onSave, onRetry, onMore, onTransfer, onImport, onTemplate, onClose }: {
  state: State;
  /** The wallets a record can go to. */
  wallets: readonly Wallet[]; initialWallet?: string; disabled: boolean;
  /** MW-371: the other things + is for. A template opens the filled form, as it does there. */
  templates: readonly TransactionTemplate[]; onTransfer?: () => void; onImport: () => void; onTemplate: (template: TransactionTemplate) => void;
  /** The app holds work the browser refused to store. */
  unsaved: boolean;
  onSave: (entry: Entry) => Promise<boolean>; onRetry: (entry: Entry) => Promise<void>; onMore: (walletId: string, quick?: QuickEntry) => void; onClose: () => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const settings = useContext(CategorySettingsContext);
  const icons = useCategoryIcons().icons;
  const emojis = useMemo(() => categoryIconMap(icons), [icons]);
  const [walletId, setWalletId] = useState(() => wallets.find(wallet => wallet.id === initialWallet)?.id ?? wallets[0].id);
  const wallet = wallets.find(item => item.id === walletId) ?? wallets[0], { currency } = wallet;
  const choices = useMemo(() => {
    const same = new Set(state.wallets.filter(item => item.currency === currency).map(item => item.id));
    return quickCategories(settings.names, state.entries.filter(entry => same.has(entry.walletId)), deviceDay());
  }, [state, currency, settings.names]);
  const [picked, setPicked] = useState<string | null>(null);
  const category = picked !== null && choices.includes(picked) ? picked : choices[0] ?? UNCATEGORIZED;
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const saving = useRef(false);
  const [refused, setRefused] = useState<Entry | null>(null);
  const held = unsaved ? refused : null;
  const amount = typedAmount(text, currency);
  const press = (key: string) => { if (held) return; setProblem(''); setText(value => pressAmountKey(value, key, currency)); };

  async function save() {
    if (amount === null || saving.current || disabled) return;
    if (held) {
      saving.current = true;
      try { await onRetry(held); } finally { saving.current = false; }
      return;
    }
    const entry: Entry = { id: makeId(), type: 'expense', walletId: wallet.id, amount, date: deviceDay(), category, note: '' };
    const invalid = validateEntry(state, entry);
    if (invalid) { setProblem(invalid); return; }
    saving.current = true;
    try { setRefused(await onSave(entry) ? null : entry); } finally { saving.current = false; }
  }
  function more() {
    onMore(wallet.id, amount === null && picked === null ? undefined : {
      template: { id: QUICK_ENTRY_ID, name: '', type: 'expense', walletId: wallet.id, currency, category, ...(amount === null ? {} : { amount }), note: '' },
      warnings: [], notice: 'Isian dari Catat ikut pindah ke sini.',
    });
  }

  return <Modal title="Catat" onClose={onClose}>
    <div className="quick-sheet" data-testid="quick-sheet" onKeyDown={event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLSelectElement) return;
      const key = event.key === 'Backspace' ? BACKSPACE : event.key === '.' ? ',' : event.key;
      if (key !== BACKSPACE && !/^[\d,]$/.test(key)) return;
      event.preventDefault();
      press(key);
    }}>
      <div className="quick-sheet-top">
        <label className="quick-wallet">Dari <select aria-label="Dari dompet" value={wallet.id} disabled={!!held} onChange={event => { setText(''); setProblem(''); setWalletId(event.target.value); }}>
          {wallets.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}
        </select></label>
        {!held && <button type="button" className="text-link" onClick={more}>Lengkapi</button>}
      </div>
      <output className="quick-amount" data-testid="quick-amount" data-amount={amount ?? 0} data-autofocus="" tabIndex={-1} aria-label="Nominal">{amountText(text, currency)}</output>
      <div className="quick-categories" role="group" aria-label="Kategori">{choices.map(name => {
        const Icon = categoryIcon(name), emoji = emojis.get(name);
        return <button key={name} type="button" aria-pressed={name === (held?.category ?? category)} disabled={!!held} onClick={() => setPicked(name)}>
          {emoji ? <span className="transaction-emoji" aria-hidden="true">{emoji}</span> : <Icon size={18} aria-hidden="true" />}<span>{name}</span></button>;
      })}</div>
      <div className="quick-keys" role="group" aria-label="Angka">{amountKeys(currency).map(key =>
        <button key={key} type="button" aria-label={key === BACKSPACE ? 'Hapus angka terakhir' : key === ',' ? 'Koma' : undefined} disabled={!!held} onClick={() => press(key)}>{key === BACKSPACE ? <Delete size={18} aria-hidden="true" /> : key}</button>)}</div>
      {held ? <p className="notice warning" role="alert">Browser belum bisa menyimpannya. Catatan ini masih dijaga selama halaman ini terbuka.</p>
        : problem && <p className="notice error" role="alert">{problem}</p>}
      <button type="button" className="quick-save" disabled={amount === null || disabled} onClick={() => void save()}>{held ? 'Coba simpan lagi' : 'Simpan'}</button>
      {!held && <div className="quick-more" role="group" aria-label="Lainnya">
        {onTransfer && <button type="button" onClick={onTransfer}>Pindah uang</button>}
        <button type="button" onClick={onImport}>Impor mutasi</button>
        {templates.map((template, index) => <button key={template.id} type="button" className="is-template" aria-label={`Isi dari template ${hidden ? index + 1 : template.name}`} onClick={() => onTemplate(template)}>{hidden ? `Template ${index + 1}` : template.name}</button>)}
      </div>}
    </div>
  </Modal>;
}
