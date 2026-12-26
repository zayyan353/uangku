import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, makeId, type Currency } from '../lib/finance';
import { applySplitInput, friendBalances, friendNames, ME, owedShare, removeFriendSplit, setShareSettled, settlementFor, splitInput, type FriendBalance, type Settlement, type SplitBill, type SplitInput } from '../lib/friendSplits';
import { useFriendSplits } from '../hooks/useFriendSplits';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props {
  demo: boolean; currency: Currency; currencies: readonly Currency[]; today: string;
  /** MW-196b: opens a new transaction form for a settled share. Nothing is recorded until the form is saved. */
  onRecord?: (settlement: Settlement) => void;
}

/**
 * MW-196a “Patungan dan utang teman”: shared bills with friends and who still owes whom.
 * Only the bills are typed here; nothing is recorded in the ledger and no money is moved.
 */
export default function FriendSplitsCard({ demo, ...props }: Props) {
  return <section className="panel splits-card" aria-labelledby="splits-title" data-testid="friend-splits">
    <h2 className="stat-label" id="splits-title">Patungan dan utang teman</h2>
    {demo
      ? <p className="stat-foot">Patungan dengan teman bisa dicatat setelah kamu memakai data sendiri.</p>
      : <SplitsBody {...props} />}
  </section>;
}

type Form = { id: string; isNew: boolean; input: SplitInput };

function SplitsBody({ currency, currencies, today, onRecord }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useFriendSplits();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const result = useMemo((): { balances: FriendBalance[]; problem: string } => {
    try { return { balances: friendBalances(store.bills), problem: '' }; }
    catch (error) { return { balances: [], problem: error instanceof Error ? error.message : 'Saldo patungan belum dapat dihitung.' }; }
  }, [store.bills]);
  // In hidden mode every friend is “Teman N”, numbered in the order they first appear.
  const aliases = useMemo(() => {
    const map = new Map<string, string>();
    for (const bill of store.bills) for (const name of [bill.payer, ...bill.shares.map(share => share.name)]) {
      const key = name.toLocaleLowerCase('id-ID');
      if (name !== ME && !map.has(key)) map.set(key, `Teman ${map.size + 1}`);
    }
    return map;
  }, [store.bills]);
  const who = (name: string) => name === ME ? 'Kamu' : hidden ? aliases.get(name.toLocaleLowerCase('id-ID')) ?? 'Teman' : name;
  const choices = currencies.length ? currencies : [currency];
  const bills = [...store.bills].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'id-ID'));

  async function persist(next: SplitBill[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Patungan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => SplitBill[], done: string) {
    let next: SplitBill[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applySplitInput(store.bills, form.id, form.input), form.isNew ? 'Patungan tersimpan di browser ini.' : 'Patungan diperbarui.');
  }
  const open = (bill?: SplitBill) => {
    setForm(bill ? { id: bill.id, isNew: false, input: splitInput(bill, bill.currency, today) }
      : { id: makeId().replace(/[^A-Za-z0-9_-]/g, ''), isNew: true, input: splitInput(undefined, currency, today) });
    setMessage(null);
  };
  const set = (patch: Partial<SplitInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };

  return <div className="splits-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {result.problem && <p className="notice warning" role="alert">{result.problem}</p>}
    {bills.length === 0 && !form && !store.error && <PartStart><p className="stat-foot">Catat makan bareng, tiket, atau kos yang dibagi dengan teman. Uangku menghitung siapa masih utang ke siapa; transaksimu sendiri tetap dicatat seperti biasa.</p></PartStart>}
    {bills.length > 0 && (result.balances.length
      ? <ul className="routine-list splits-balances" data-testid="split-balances">{result.balances.map(row =>
        <li key={`${row.currency}:${row.name}`} className="split-balance" data-testid="split-balance" data-net={hidden ? undefined : row.net}>
          <span className="routine-name"><strong>{row.net > 0 ? `${who(row.name)} utang ke kamu` : `Kamu utang ke ${who(row.name)}`}</strong><span>{row.open} bagian belum lunas</span></span>
          <span className="split-amount"><PrivateAmount value={Math.abs(row.net)} currency={row.currency} /></span>
        </li>)}</ul>
      : <p className="stat-foot" data-testid="split-settled">Semua patungan sudah lunas.</p>)}
    {bills.length > 0 && <ul className="routine-list splits-list" data-testid="split-list">{bills.map(bill => {
      const title = hidden ? 'Patungan' : bill.title;
      const owed = bill.shares.filter(share => owedShare(bill, share));
      return <li key={bill.id} className="split-row" data-testid="split-row">
        <span className="routine-name"><strong>{title}</strong><span>{formatDate(bill.date)} · {who(bill.payer)} bayar duluan · {bill.shares.length} orang</span></span>
        <span className="split-amount"><PrivateAmount value={bill.total} currency={bill.currency} /></span>
        <ul className="split-shares">{owed.map(share => {
          const label = bill.payer === ME ? `${who(share.name)} ke kamu` : `Kamu ke ${who(bill.payer)}`;
          return <li key={share.name} className={share.settled ? 'split-share settled' : 'split-share'} data-testid="split-share" data-settled={share.settled ? 'true' : undefined}>
            <span>{label}: <PrivateAmount value={share.amount} currency={bill.currency} />{share.settled ? ' · lunas' : ''}</span>
            <button type="button" className="button ghost small" disabled={pending || !!store.error}
              aria-label={`${share.settled ? 'Batal lunas' : 'Tandai lunas'} ${label} untuk ${title}`}
              onClick={() => apply(() => setShareSettled(store.bills, bill.id, share.name, !share.settled), share.settled ? 'Tanda lunas dibatalkan.' : onRecord ? 'Ditandai lunas. Pilih “Catat” bila uang yang diterima atau dikirim mau dicatat sebagai transaksi.' : 'Ditandai lunas. Catat juga uang yang diterima atau dikirim bila perlu.')}>
              {share.settled ? 'Batal lunas' : 'Tandai lunas'}</button>
            {share.settled && onRecord && <button type="button" className="button secondary small" disabled={pending}
              aria-label={`Catat pelunasan ${label} untuk ${title}`}
              onClick={() => {
                try { onRecord(settlementFor(bill, share.name)); }
                catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Pelunasan belum dapat dicatat.', ok: false }); }
              }}>Catat</button>}
          </li>;
        })}</ul>
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah patungan ${title}`} onClick={() => open(bill)}>Ubah</button>
        </span>
      </li>;
    })}</ul>}
    {form ? <SplitForm form={form} choices={choices} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.isNew ? undefined : () => apply(() => removeFriendSplit(store.bills, form.id), 'Patungan dihapus. Transaksinya tidak berubah.')} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah patungan</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="split-message">{message.text}</p>}
  </div>;
}

function typedFriends(text: string): string[] {
  try { return friendNames(text); } catch { return []; }
}

function SplitForm({ form, choices, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; choices: readonly Currency[]; pending: boolean; onChange: (patch: Partial<SplitInput>) => void; onSubmit: (event: FormEvent) => void;
  onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  const friends = typedFriends(input.friends);
  const people = [...(input.meIncluded ? [ME] : []), ...friends];
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="split-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah patungan' : 'Ubah patungan'}</h3>
    <label className="field"><span className="field-label">Untuk apa</span>
      <input className="field-input" aria-label="Untuk apa" autoComplete="off" maxLength={60} placeholder="Contoh: Makan malam" value={input.title} disabled={pending}
        onChange={event => onChange({ title: event.target.value })} /></label>
    <label className="field"><span className="field-label">Tanggal</span>
      <input className="field-input" type="date" aria-label="Tanggal patungan" value={input.date} disabled={pending} onChange={event => onChange({ date: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang patungan" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Total ({input.currency})</span>
      <input className="field-input" aria-label={`Total (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 240.000" value={input.total} disabled={pending}
        onChange={event => onChange({ total: event.target.value })} />
      <MoneyEcho text={input.total} currency={input.currency} /></label>
    <label className="field"><span className="field-label">Teman yang ikut</span>
      <input className="field-input" aria-label="Teman yang ikut" autoComplete="off" maxLength={400} placeholder="Pisahkan dengan koma, misalnya Rina, Dodi" value={input.friends} disabled={pending}
        onChange={event => onChange({ friends: event.target.value })} /></label>
    <label className="checkbox-row"><input type="checkbox" aria-label="Aku ikut patungan" checked={input.meIncluded} disabled={pending}
      onChange={event => onChange({ meIncluded: event.target.checked })} /><span>Aku ikut patungan</span></label>
    <label className="field"><span className="field-label">Yang bayar duluan</span>
      <select className="field-input" aria-label="Yang bayar duluan" value={friends.includes(input.payer) ? input.payer : ME} disabled={pending} onChange={event => onChange({ payer: event.target.value })}>
        <option value={ME}>Aku</option>
        {friends.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>
    <label className="checkbox-row"><input type="checkbox" aria-label="Bagi rata" checked={input.even} disabled={pending}
      onChange={event => onChange({ even: event.target.checked })} /><span>Bagi rata</span></label>
    {!input.even && people.map(name => {
      const label = name === ME ? 'Bagian kamu' : `Bagian ${name}`;
      return <label className="field" key={name || 'me'}><span className="field-label">{label} ({input.currency})</span>
        <input className="field-input" aria-label={label} inputMode="decimal" autoComplete="off" maxLength={24} value={input.amounts[name] ?? ''} disabled={pending}
          onChange={event => onChange({ amounts: { ...input.amounts, [name]: event.target.value } })} />
        <MoneyEcho text={input.amounts[name] ?? ''} currency={input.currency} /></label>;
    })}
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Uangku hanya menghitung siapa utang ke siapa; tidak ada transaksi yang dibuat. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan patungan</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus patungan</button>}
    </div>
  </form>;
}
