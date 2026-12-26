import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, makeId, parseMoney, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import {
  applyDebtInput, debtInput, debtStatus, debtTotals, extraPaymentPlan, markInstallment, remainingSchedule, removeDebt,
  type Debt, type DebtInput, type RemainingPoint,
} from '../lib/debts';
import { useDebts } from '../hooks/useDebts';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

/**
 * MW-178a "Utang dan cicilan": the owner's installment debts, typed by hand and kept apart from the ledger.
 * Nothing here records or changes a transaction; "Sudah bayar" only counts an installment.
 */
export default function DebtsCard({ demo, currency, currencies, today }: { demo: boolean; currency: Currency; currencies: readonly Currency[]; today: string }) {
  return <section className="panel debts-card" aria-labelledby="debts-title" data-testid="debts">
    <h2 className="stat-label" id="debts-title">Utang dan cicilan</h2>
    {demo
      ? <p className="stat-foot">Paylater, pinjaman online, dan cicilan lain bisa dicatat setelah kamu memakai data sendiri.</p>
      : <DebtList currency={currency} currencies={currencies} today={today} />}
  </section>;
}

type Form = { id: string; input: DebtInput; isNew: boolean };

function DebtList({ currency, currencies, today }: { currency: Currency; currencies: readonly Currency[]; today: string }) {
  const { hidden } = usePrivacyAmounts();
  const store = useDebts();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const totals = useMemo(() => { try { return debtTotals(store.debts); } catch { return []; } }, [store.debts]);
  // MW-397b: on a page of its own the total leads.
  const own = useOwnPage();
  const choices = useMemo(() => {
    const list = [...currencies];
    for (const debt of store.debts) if (!list.includes(debt.currency)) list.push(debt.currency);
    return list;
  }, [currencies, store.debts]);
  const label = (debt: Debt, index: number) => hidden ? `Utang ${index + 1}` : debt.name;

  async function persist(next: Debt[], done: string) {
    if (pending) return false;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      return true;
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Daftar utang belum tersimpan.', ok: false });
      return false;
    } finally { setPending(false); }
  }
  function apply(change: () => Debt[], done: string, after?: () => void) {
    let next: Debt[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, done).then(ok => { if (ok) after?.(); });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    apply(() => applyDebtInput(store.debts, form.id, form.input), form.isNew ? 'Utang tersimpan di browser ini.' : 'Perubahan utang tersimpan.', () => setForm(null));
  }
  function edit(debt?: Debt) {
    setForm(debt ? { id: debt.id, input: debtInput(debt, debt.currency), isNew: false } : { id: makeId().replace(/[^A-Za-z0-9_-]/g, ''), input: debtInput(undefined, currency), isNew: true });
    setMessage(null);
  }
  const set = (patch: Partial<DebtInput>) => { if (form) { setForm({ ...form, input: { ...form.input, ...patch } }); setMessage(null); } };

  return <div className="debts-body" data-testid="debts-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!store.debts.length && !form && !store.error && <PartStart><p className="stat-foot">Catat paylater, pinjaman online, atau cicilan lain untuk melihat sisa yang harus dibayar, jatuh tempo berikutnya, dan perkiraan tanggal lunas.</p></PartStart>}
    {totals.filter(row => row.open > 0).map(row => own
      ? <PlanHero key={row.currency} label="Sisa utang" testId="debts-left" amount={row.remaining} value={<PrivateAmount value={row.remaining} currency={row.currency} />}
        note={<><PrivateAmount value={row.monthly} currency={row.currency} />{` per bulan, ${row.open} utang`}</>} />
      : <dl className="forecast-steps" key={row.currency} data-testid="debts-total" data-currency={row.currency}>
      <div><dt>Sisa yang harus dibayar · {row.currency} · {row.open} utang</dt><dd data-amount={hidden ? undefined : row.remaining}><PrivateAmount value={row.remaining} currency={row.currency} /></dd></div>
      <div><dt>Cicilan per bulan sekarang</dt><dd data-amount={hidden ? undefined : row.monthly}><PrivateAmount value={row.monthly} currency={row.currency} /></dd></div>
    </dl>)}
    {store.debts.length > 0 && <ul className="routine-list debt-list">{store.debts.map((debt, index) => {
      const status = debtStatus(debt, today);
      const name = label(debt, index);
      return <li key={debt.id} data-testid="debt-row" data-paid-off={!status.left}>
        <span className="routine-name"><strong>{name}</strong>
          {status.left
            ? <span>Cicilan ke-{debt.paid + 1} dari {debt.total} · <PrivateAmount value={debt.installment} currency={debt.currency} />/bulan · jatuh tempo {formatDate(status.nextDueOn!)}</span>
            : <span>Lunas · {debt.total} cicilan</span>}
          {status.left > 0 && <span data-testid="debt-remaining" data-amount={hidden ? undefined : status.remaining}>Sisa <PrivateAmount value={status.remaining} currency={debt.currency} /> · perkiraan lunas {formatDate(status.lastDueOn)}</span>}
        </span>
        {status.overdue && <span className="badge unreviewed">{status.overdueCount > 1 ? `Terlambat ${status.overdueCount} cicilan` : 'Terlambat'}</span>}
        {!status.left && <span className="badge neutral">Lunas</span>}
        <span className="debt-actions">
          {status.left > 0 && <button type="button" className="button secondary small" disabled={pending || !!store.error} aria-label={`Sudah bayar cicilan ${name}`}
            onClick={() => apply(() => markInstallment(store.debts, debt.id, 1), `Cicilan ke-${debt.paid + 1} ${name} ditandai sudah dibayar. Transaksinya tetap dicatat sendiri.`)}>Sudah bayar</button>}
          <button type="button" className="button ghost small" disabled={pending || !!store.error} aria-label={`Ubah utang ${name}`} onClick={() => edit(debt)}>Ubah</button>
        </span>
      </li>;
    })}</ul>}
    {!hidden && totals.filter(row => row.open > 0).map(row => <DebtChart key={row.currency} points={remainingSchedule(store.debts, row.currency)} currency={row.currency} />)}
    {form ? <DebtForm form={form} choices={choices} pending={pending} onChange={set} onSubmit={submit}
      onCancel={() => { setForm(null); setMessage(null); }}
      onUndo={form.isNew ? undefined : () => apply(() => markInstallment(store.debts, form.id, -1), 'Satu cicilan dikembalikan ke belum dibayar.', () => setForm(null))}
      onRemove={form.isNew ? undefined : () => apply(() => removeDebt(store.debts, form.id), 'Utang dihapus dari daftar.', () => setForm(null))} />
      : !store.error && <button type="button" className="button secondary small" disabled={pending} onClick={() => edit()}>Tambah utang</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="debts-message">{message.text}</p>}
    {store.debts.some(debt => debt.paid < debt.total) && <ExtraPayment debts={store.debts} today={today} label={label} />}
  </div>;
}

function DebtForm({ form, choices, pending, onChange, onSubmit, onCancel, onUndo, onRemove }: {
  form: Form; choices: readonly Currency[]; pending: boolean; onChange: (patch: Partial<DebtInput>) => void; onSubmit: (event: FormEvent) => void;
  onCancel: () => void; onUndo?: () => void; onRemove?: () => void;
}) {
  const { input } = form;
  return <form className="fi-investment-form debt-form" onSubmit={onSubmit} noValidate data-testid="debt-form">
    <h3 className="forecast-heading">{form.isNew ? 'Tambah utang' : 'Ubah utang'}</h3>
    <label className="field"><span className="field-label">Nama</span>
      <input className="field-input" aria-label="Nama utang" autoComplete="off" maxLength={60} placeholder="Contoh: Paylater toko" value={input.name} disabled={pending}
        onChange={event => onChange({ name: event.target.value })} /></label>
    {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
      <select className="field-input" aria-label="Mata uang utang" value={input.currency} disabled={pending} onChange={event => onChange({ currency: event.target.value as Currency })}>
        {choices.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>}
    <label className="field"><span className="field-label">Cicilan per bulan ({input.currency})</span>
      <input className="field-input" aria-label={`Cicilan per bulan (${input.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 500.000" value={input.installment} disabled={pending}
        onChange={event => onChange({ installment: event.target.value })} />
      <MoneyEcho text={input.installment} currency={input.currency} /></label>
    <div className="debt-form-row">
      <label className="field"><span className="field-label">Jumlah cicilan</span>
        <input className="field-input" aria-label="Jumlah cicilan" inputMode="numeric" autoComplete="off" maxLength={3} placeholder="Contoh: 6" value={input.total} disabled={pending}
          onChange={event => onChange({ total: event.target.value })} /></label>
      <label className="field"><span className="field-label">Sudah dibayar</span>
        <input className="field-input" aria-label="Cicilan yang sudah dibayar" inputMode="numeric" autoComplete="off" maxLength={3} value={input.paid} disabled={pending}
          onChange={event => onChange({ paid: event.target.value })} /></label>
    </div>
    <label className="field"><span className="field-label">Jatuh tempo cicilan berikutnya</span>
      <input className="field-input" type="date" aria-label="Jatuh tempo cicilan berikutnya" value={input.nextDueOn} disabled={pending}
        onChange={event => onChange({ nextDueOn: event.target.value })} /></label>
    <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Tersimpan di browser ini, terpisah dari catatan transaksi, dan ikut file “Cadangkan semuanya”. Uangku tidak menghubungi aplikasi pinjaman; angka dan tanggal diambil dari yang kamu ketik. Bunga tidak dihitung terpisah: sisa = cicilan × cicilan yang belum dibayar.</p></HowCounted>
    <div className="fi-investment-actions">
      <button type="submit" className="button primary small" disabled={pending}>Simpan utang</button>
      <button type="button" className="button ghost small" disabled={pending} onClick={onCancel}>Batal</button>
      {onUndo && Number(input.paid) > 0 && <button type="button" className="button ghost small" disabled={pending} onClick={onUndo}>Batalkan satu bayar</button>}
      {onRemove && <button type="button" className="button ghost small" disabled={pending} onClick={onRemove}>Hapus utang</button>}
    </div>
  </form>;
}

function ExtraPayment({ debts, today, label }: { debts: readonly Debt[]; today: string; label: (debt: Debt, index: number) => string }) {
  const open = debts.map((debt, index) => ({ debt, index })).filter(({ debt }) => debt.paid < debt.total);
  const [chosen, setChosen] = useState(open[0].debt.id);
  const [extraText, setExtraText] = useState('');
  const picked = open.find(({ debt }) => debt.id === chosen) ?? open[0];
  const { debt } = picked;
  const extra = extraText.trim() ? parseMoney(extraText, debt.currency) : null;
  const plan = extra !== null ? extraPaymentPlan(debt, extra) : null;
  const status = debtStatus(debt, today);
  return <div className="fi-investment debt-extra" data-testid="debt-extra">
    <h3 className="forecast-heading">Kalau bayar lebih tiap bulan, lunas kapan?</h3>
    <div className="fi-investment-form">
      {open.length > 1 && <label className="field"><span className="field-label">Utang</span>
        <select className="field-input" aria-label="Utang yang dihitung" value={debt.id} onChange={event => setChosen(event.target.value)}>
          {open.map(({ debt: item, index }) => <option key={item.id} value={item.id}>{label(item, index)}</option>)}
        </select></label>}
      <label className="field"><span className="field-label">Tambahan per bulan ({debt.currency})</span>
        <input className="field-input" aria-label={`Tambahan per bulan (${debt.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 100.000" value={extraText}
          onChange={event => setExtraText(event.target.value)} />
        <MoneyEcho text={extraText} currency={debt.currency} /></label>
    </div>
    <p className="stat-foot" data-testid="debt-extra-result" data-months={plan?.months}>{!extraText.trim()
      ? `Tanpa tambahan: ${status.left} cicilan lagi, lunas ${formatDate(status.lastDueOn)}.`
      : !plan
        ? 'Isi tambahan per bulan dengan nominal positif, misalnya 100.000.'
        : plan.monthsSaved > 0
          ? `Lunas dalam ${plan.months} bulan (sekitar ${formatDate(plan.lastDueOn)}), ${plan.monthsSaved} bulan lebih cepat dari ${formatDate(status.lastDueOn)}.`
          : `Tambahan ini belum memajukan bulan lunas: tetap ${plan.months} bulan, sekitar ${formatDate(plan.lastDueOn)}.`}</p>
    <HowCounted note="Perkiraan kasar."><p className="stat-foot">Perkiraan kasar: sisa dibagi cicilan plus tambahan. Potongan bunga bila melunasi lebih cepat tidak dihitung; cek aturan pemberi pinjaman.</p></HowCounted>
  </div>;
}

const CHART_W = 320, CHART_H = 100;

function DebtChart({ points, currency }: { points: readonly RemainingPoint[]; currency: Currency }) {
  if (points.length < 2) return null;
  const top = Math.max(points[0].remaining, 1);
  const last = points.length - 1;
  const x = (index: number) => index / last * CHART_W;
  const y = (amount: number) => CHART_H - amount / top * CHART_H;
  // Steps: the amount stays level through a month and drops when that month's installments are paid.
  const line = points.flatMap((point, index) => index === 0
    ? [`0,${y(point.remaining).toFixed(1)}`]
    : [`${x(index).toFixed(1)},${y(points[index - 1].remaining).toFixed(1)}`, `${x(index).toFixed(1)},${y(point.remaining).toFixed(1)}`]).join(' ');
  const end = points[last].month;
  return <figure className="fi-chart debt-chart" data-testid="debt-chart" data-currency={currency} data-months={last}>
    <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" role="img" aria-label={`Grafik sisa utang ${currency}: turun ke nol dalam ${last} bulan bila semua cicilan dibayar tepat waktu, lunas sebelum ${monthLabel(end)}.`}>
      <polyline className="fi-chart-income" points={line} vectorEffect="non-scaling-stroke" />
    </svg>
    <figcaption className="fi-chart-axis"><span>{monthLabel(points[0].month)}</span><span>Lunas · {monthLabel(points[last - 1].month)}</span></figcaption>
  </figure>;
}
