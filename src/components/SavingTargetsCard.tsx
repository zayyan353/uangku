import { useMemo, useState, type FormEvent } from 'react';
import { buildCashflowReport } from '../lib/cashflowReport';
import { UNCATEGORIZED } from '../lib/categorySettings';
import type { Currency } from '../lib/finance';
import { monthLabel, previousMonth } from '../lib/historyView';
import { putSavingTarget, removeSavingTarget, savingTargetProgress, SAVING_BASE_MONTHS, SAVING_PERCENT_MAX, SAVING_PERCENT_MIN,
  SAVING_TARGETS_MAX, type SavingTarget, type SavingTargetProgress } from '../lib/savingTargets';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { SourceDocument } from '../lib/sourceModel';
import { useSavingTargets } from '../hooks/useSavingTargets';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string }

/**
 * MW-232a “Target hemat”: spend a chosen percent less on one category than its average of the last three
 * months, and see this month's progress. Only sums; budgets, money and transactions are left as they are.
 */
export default function SavingTargetsCard({ demo, ...props }: Props) {
  return <section className="panel saving-targets" aria-labelledby="saving-targets-title" data-testid="saving-targets">
    <h2 className="stat-label" id="saving-targets-title">Target hemat · {props.currency}</h2>
    {demo
      ? <p className="stat-foot">Target hemat bisa diatur setelah kamu memakai data sendiri.</p>
      : <TargetsBody {...props} />}
  </section>;
}

const STATE_TEXT: Record<SavingTargetProgress['state'], string> = {
  ok: 'Sesuai rencana',
  fast: 'Lebih cepat dari jadwal',
  over: 'Lewat batas',
};

interface Model { earlier: Array<Array<[string, number]>>; current: Map<string, number>; categories: string[]; day: number; days: number }

function readMonths(data: SourceDocument, currency: Currency, today: string, splits?: ReceiptSplits): Model | null {
  const month = today.slice(0, 7);
  const report = buildCashflowReport(data, { currency, month, today, period: 'month', splits });
  if (report.notStarted) return null;
  const earlier: Array<Array<[string, number]>> = [];
  let cursor: string | null = month;
  for (let step = 0; step < SAVING_BASE_MONTHS && cursor; step += 1) {
    cursor = previousMonth(cursor);
    const past = cursor ? buildCashflowReport(data, { currency, month: cursor, today, period: 'month', splits }) : null;
    if (!past || past.notStarted) break;
    earlier.push(past.categoryTotals);
  }
  const names = new Set<string>();
  for (const totals of earlier) for (const [name, amount] of totals) if (amount > 0 && name !== UNCATEGORIZED) names.add(name);
  const [year, index] = month.split('-').map(Number);
  return {
    earlier, current: new Map(report.categoryTotals),
    categories: [...names].sort((a, b) => a.localeCompare(b, 'id-ID')),
    day: Number(today.slice(8, 10)), days: new Date(Date.UTC(year, index, 0)).getUTCDate(),
  };
}

function TargetsBody({ data, currency, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useSavingTargets();
  const [form, setForm] = useState<{ category: string; percent: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const model = useMemo(() => { try { return readMonths(data, currency, today, splits); } catch { return null; } }, [data, currency, today, splits]);
  const targets = store.targets.filter(item => item.currency === currency);
  const free = model ? model.categories.filter(name => !targets.some(item => item.category === name)) : [];

  async function persist(next: SavingTarget[], done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Target hemat belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const percent = Number(form.percent.trim());
    if (!form.category) { setMessage({ text: 'Pilih kategorinya dulu.', ok: false }); return; }
    if (!/^\d{1,2}$/.test(form.percent.trim()) || percent < SAVING_PERCENT_MIN || percent > SAVING_PERCENT_MAX) {
      setMessage({ text: `Isi potongan ${SAVING_PERCENT_MIN} sampai ${SAVING_PERCENT_MAX} persen, tanpa koma.`, ok: false }); return;
    }
    let next: SavingTarget[];
    try { next = putSavingTarget(store.targets, { currency, category: form.category, percent }); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    void persist(next, `Target hemat ${form.category} tersimpan di browser ini.`);
  }
  const open = (target?: SavingTarget) => {
    setForm({ category: target?.category ?? free[0] ?? '', percent: String(target?.percent ?? 20) });
    setMessage(null);
  };
  const full = store.targets.length >= SAVING_TARGETS_MAX;

  return <div className="saving-targets-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!model && <p className="stat-foot">Target hemat dihitung dari pengeluaran rekening {currency} bulan ini dan {SAVING_BASE_MONTHS} bulan sebelumnya.</p>}
    {model && !targets.length && !form && <p className="stat-foot">Pilih satu kategori dan berapa persen mau dikurangi dari biasanya, misalnya Makan 20% lebih hemat dari rata-rata {SAVING_BASE_MONTHS} bulan terakhir. Kartu ini menunjukkan kemajuannya bulan {monthLabel(today.slice(0, 7))}.</p>}
    {model && targets.length > 0 && <ul className="saving-target-list">
      {targets.map(target => {
        let progress: SavingTargetProgress | null = null;
        try { progress = savingTargetProgress(model.earlier, model.current.get(target.category) ?? 0, target, model.day, model.days); } catch { progress = null; }
        return <li key={target.category} className="saving-target" data-testid="saving-target" data-category={target.category} data-state={progress?.state ?? 'none'}>
          <div className="saving-target-head">
            <strong>{target.category}</strong>
            <span>{target.percent}% lebih hemat</span>
          </div>
          {!progress
            ? <p className="field-help">Belum ada pengeluaran {target.category} di {SAVING_BASE_MONTHS} bulan sebelumnya, jadi belum ada angka biasa untuk dihemat.</p>
            : <>
              <progress className="saving-target-bar" max={progress.limit} value={Math.min(progress.spent, progress.limit)} aria-label={`Pemakaian batas hemat ${target.category}`} />
              <p className="saving-target-state" data-testid="saving-target-state">{STATE_TEXT[progress.state]} · {hidden ? `${progress.used}% dari batas` : <>
                <PrivateAmount value={progress.spent} currency={currency} /> dari batas <PrivateAmount value={progress.limit} currency={currency} /></>}</p>
              <dl className="saving-target-facts">
                <div><dt>Biasanya</dt><dd data-testid="saving-target-usual" data-amount={hidden ? undefined : progress.usual}><PrivateAmount value={progress.usual} currency={currency} /></dd></div>
                <div><dt>{progress.left >= 0 ? 'Sisa bulan ini' : 'Lewat'}</dt><dd data-testid="saving-target-left" data-amount={hidden ? undefined : progress.left}><PrivateAmount value={Math.abs(progress.left)} currency={currency} /></dd></div>
              </dl>
              {progress.months < SAVING_BASE_MONTHS && <p className="field-help">Rata-rata baru dari {progress.months} bulan karena catatan sebelumnya belum ada.</p>}
            </>}
          {!store.error && !form && <div className="fi-investment-actions">
            <button type="button" className="button ghost small" disabled={pending} onClick={() => open(target)} aria-label={`Ubah target hemat ${target.category}`}>Ubah</button>
            <button type="button" className="button ghost small" disabled={pending} aria-label={`Hapus target hemat ${target.category}`}
              onClick={() => void persist(removeSavingTarget(store.targets, currency, target.category), `Target hemat ${target.category} dihapus.`)}>Hapus</button>
          </div>}
        </li>;
      })}
    </ul>}
    {model && targets.length > 0 && <p className="field-help" data-testid="saving-target-rounding">Batas = biasanya dikurangi persen potongannya. “Biasanya” dibulatkan ke atas dan batasnya ke bawah, jadi batas tidak pernah lebih longgar dari potongan yang kamu pilih.</p>}
    {form && <form className="fi-investment-form saving-target-form" onSubmit={submit} noValidate data-testid="saving-target-form">
      <label className="field"><span className="field-label">Kategori</span>
        <select className="field-input" aria-label="Kategori target hemat" value={form.category} disabled={pending} onChange={event => { setForm({ ...form, category: event.target.value }); setMessage(null); }}>
          {[...new Set([form.category, ...free].filter(Boolean))].map(name => <option key={name} value={name}>{name}</option>)}
        </select></label>
      <label className="field"><span className="field-label">Kurangi berapa persen dari biasanya</span>
        <input className="field-input" aria-label="Potongan persen" inputMode="numeric" autoComplete="off" maxLength={2} value={form.percent} disabled={pending}
          onChange={event => { setForm({ ...form, percent: event.target.value }); setMessage(null); }} /></label>
      <p className="field-help">Biasanya dihitung dari rata-rata pengeluaran kategori ini di {SAVING_BASE_MONTHS} bulan sebelumnya. Anggaran tidak diubah. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan target</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form>}
    {model && !form && !store.error && (free.length > 0 && !full
      ? <button type="button" className="button secondary small" disabled={pending} onClick={() => open()}>Tambah target hemat</button>
      : !targets.length && <p className="field-help">Belum ada pengeluaran berkategori di {SAVING_BASE_MONTHS} bulan sebelumnya.</p>)}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="saving-target-message">{message.text}</p>}
  </div>;
}
