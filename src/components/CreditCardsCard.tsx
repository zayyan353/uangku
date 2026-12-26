import { useMemo, useState, type FormEvent } from 'react';
import { formatDate } from '../lib/finance';
import {
  applyCreditCardInput, creditCardInput, removeCreditCard,
  type CreditCardCycle, type CreditCardInput, type CreditCardSetting, type CycleState,
} from '../lib/creditCards';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useCreditCards } from '../hooks/useCreditCards';
import { useCardInstallments } from '../hooks/useCardInstallments';
import { useCardExtras } from '../hooks/useCardExtras';
import { cardExtraView } from '../lib/cardExtras';
import { cardCycle } from '../lib/cardInstallments';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import CardInstallments from './CardInstallments';
import CardExtrasForm from './CardExtrasForm';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; today: string; postings?: PostingContext }

/**
 * MW-183a "Kartu kredit": the statement and due day of a card whose spending is recorded in an ordinary wallet.
 * The bill of the last statement is told apart from the spending since. Read-only towards the ledger: nothing
 * here records, pays or moves anything.
 */
export default function CreditCardsCard({ demo, ...props }: Props) {
  return <section className="panel cards-card" aria-labelledby="cards-title" data-testid="credit-cards">
    <h2 className="stat-label" id="cards-title">Kartu kredit</h2>
    {demo
      ? <p className="stat-foot">Tagihan kartu kredit bisa diatur setelah kamu memakai data sendiri.</p>
      : <CardList {...props} />}
  </section>;
}

const STATE_TEXT: Record<CycleState, { text: string; badge: string }> = {
  none: { text: 'Tidak ada tagihan', badge: 'neutral' },
  paid: { text: 'Lunas', badge: 'neutral' },
  open: { text: 'Belum dibayar', badge: 'neutral' },
  overdue: { text: 'Terlambat', badge: 'unreviewed' },
};

type Form = { editing?: string; input: CreditCardInput };

function CardList({ data, today, postings }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useCreditCards();
  const installments = useCardInstallments();
  const extras = useCardExtras();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const accounts = useMemo(() => data.state.wallets.filter(wallet => wallet.kind !== 'cash'), [data.state.wallets]);
  const walletIds = useMemo(() => new Set(accounts.map(wallet => wallet.id)), [accounts]);
  const free = accounts.filter(wallet => !store.cards.some(card => card.walletId === wallet.id));
  const label = (card: CreditCardSetting, index: number) => {
    if (hidden) return `Kartu ${index + 1}`;
    return data.state.wallets.find(wallet => wallet.id === card.walletId)?.name ?? 'Dompet yang sudah dihapus';
  };

  async function persist(next: CreditCardSetting[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Kartu kredit belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function apply(change: () => CreditCardSetting[], done: string) {
    let next: CreditCardSetting[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applyCreditCardInput(store.cards, form.editing, form.input, walletIds),
      form.editing === undefined ? 'Kartu kredit tersimpan di browser ini.' : 'Perubahan kartu tersimpan.');
  }
  const set = (patch: Partial<CreditCardInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };
  const formWallets = form ? accounts.filter(wallet => wallet.id === form.editing || !store.cards.some(card => card.walletId === wallet.id)) : [];

  return <div className="cards-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {installments.error && <p className="notice warning" role="alert">{installments.error}</p>}
    {extras.error && <p className="notice warning" role="alert">{extras.error}</p>}
    {store.cards.length === 0 && !form && <PartStart><p className="stat-foot">Catat belanja kartu sebagai pengeluaran dari satu dompet, dan pembayaran tagihan sebagai transfer ke dompet itu. Lalu isi tanggal cetak tagihan dan jatuh temponya di sini.</p></PartStart>}
    {store.cards.length > 0 && <ul className="goal-list" data-testid="card-list">{store.cards.map((card, index) => {
      const name = label(card, index);
      let cycle: CreditCardCycle | null = null, problem = '';
      try { cycle = cardCycle(data.state, card, installments.plans, today, postings); }
      catch (error) { problem = error instanceof Error ? error.message : 'Tagihan kartu ini belum dapat dihitung.'; }
      const currency = data.state.wallets.find(wallet => wallet.id === card.walletId)?.currency;
      const state = cycle ? STATE_TEXT[cycle.state] : null;
      const amount = (value: number) => currency ? <PrivateAmount value={value} currency={currency} /> : null;
      const shown = (value: number) => hidden ? undefined : value;
      let extra = cardExtraView(undefined, 0);
      try { if (cycle) extra = cardExtraView(extras.rows.find(row => row.walletId === card.walletId), cycle.owed); }
      catch (error) { problem = error instanceof Error ? error.message : 'Nilai poin kartu ini belum dapat dihitung.'; }
      return <li key={card.walletId} data-testid="card-row" data-state={cycle?.state}>
        <span className="routine-name"><strong>{name}</strong>
          <span>Cetak tagihan tiap tanggal {card.statementDay} · jatuh tempo tiap tanggal {card.dueDay}</span>
          {problem && <span role="status">{problem}</span>}
        </span>
        {state && <span className={`badge ${state.badge}`} data-testid="card-state">{state.text}</span>}
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah kartu ${name}`}
            onClick={() => { setForm({ editing: card.walletId, input: creditCardInput(card, card.walletId) }); setMessage(null); }}>Ubah</button>
        </span>
        {cycle && <dl className="forecast-steps card-cycle">
          <div><dt>Tagihan dicetak {formatDate(cycle.statementOn)}</dt><dd data-testid="card-billed" data-amount={shown(cycle.billed)}>{amount(cycle.billed)}</dd></div>
          {cycle.paidSince > 0 && <div><dt>− Sudah dibayar sejak tanggal cetak</dt><dd data-testid="card-paid" data-amount={shown(cycle.paidSince)}>{amount(cycle.paidSince)}</dd></div>}
          <div><dt>Sisa tagihan · jatuh tempo {formatDate(cycle.dueOn)}</dt><dd data-testid="card-due" data-amount={shown(cycle.due)}>{amount(cycle.due)}</dd></div>
          <div><dt>Belanja berjalan · masuk tagihan {formatDate(cycle.nextStatementOn)}</dt><dd data-testid="card-current" data-amount={shown(cycle.current)}>{amount(cycle.current)}</dd></div>
          {cycle.later > 0 && <div><dt>Sisa cicilan sesudah tagihan itu</dt><dd data-testid="card-later" data-amount={shown(cycle.later)}>{amount(cycle.later)}</dd></div>}
          {extra.limitLeft !== null && <div><dt>{extra.limitLeft < 0 ? 'Lewat dari limit' : 'Sisa limit'}{extra.usedPercent !== null ? ` · ${extra.usedPercent}% terpakai` : ''}</dt>
            <dd data-testid="card-limit-left" data-amount={shown(extra.limitLeft)}>{amount(Math.abs(extra.limitLeft))}</dd></div>}
          {extra.rewards !== null && <div><dt>Nilai poin dan cashback</dt><dd data-testid="card-rewards" data-amount={shown(extra.rewards)}>{amount(extra.rewards)}</dd></div>}
        </dl>}
        {currency && <CardExtrasForm walletId={card.walletId} cardName={name} currency={currency} rows={extras.rows} locked={!!extras.error} onSave={extras.save} />}
        {currency && <CardInstallments state={data.state} card={card} cardName={name} currency={currency} plans={installments.plans} today={today}
          locked={!!installments.error} onSave={installments.save} />}
      </li>;
    })}</ul>}
    {form ? <CardForm form={form} wallets={formWallets} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onRemove={form.editing === undefined ? undefined : () => apply(() => removeCreditCard(store.cards, form.editing!), 'Kartu dihapus dari daftar. Dompet dan transaksinya tetap ada.')} />
      : !store.error && free.length > 0 && <button type="button" className="button secondary small" disabled={pending}
        onClick={() => { setForm({ input: creditCardInput(undefined, free[0].id) }); setMessage(null); }}>Tambah kartu kredit</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="cards-message">{message.text}</p>}
  </div>;
}

function CardForm({ form, wallets, pending, onChange, onSubmit, onCancel, onRemove }: {
  form: Form; wallets: readonly { id: string; name: string; currency: string }[]; pending: boolean;
  onChange: (patch: Partial<CreditCardInput>) => void; onSubmit: (event: FormEvent) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form goal-form" onSubmit={onSubmit} noValidate data-testid="card-form">
    <h3 className="forecast-heading">{form.editing === undefined ? 'Tambah kartu kredit' : 'Ubah kartu kredit'}</h3>
    <label className="field"><span className="field-label">Dompet kartu</span>
      <select className="field-input" aria-label="Dompet kartu" value={input.walletId} disabled={pending} onChange={event => onChange({ walletId: event.target.value })}>
        {wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name} · {wallet.currency}</option>)}
      </select></label>
    <label className="field"><span className="field-label">Tanggal cetak tagihan</span>
      <input className="field-input" aria-label="Tanggal cetak tagihan" inputMode="numeric" autoComplete="off" maxLength={2} placeholder="Contoh: 15" value={input.statementDay} disabled={pending}
        onChange={event => onChange({ statementDay: event.target.value })} /></label>
    <label className="field"><span className="field-label">Tanggal jatuh tempo</span>
      <input className="field-input" aria-label="Tanggal jatuh tempo kartu" inputMode="numeric" autoComplete="off" maxLength={2} placeholder="Contoh: 5" value={input.dueDay} disabled={pending}
        onChange={event => onChange({ dueDay: event.target.value })} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Isi angka tanggalnya saja (1 sampai 31); bulan yang lebih pendek memakai tanggal terakhirnya. Uangku tidak membayar atau mencatat apa pun di sini. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan kartu</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus kartu</button>}
    </div>
  </form>;
}
