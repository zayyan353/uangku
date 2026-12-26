import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, parseMoney, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import type { SourceDocument } from '../lib/sourceModel';
import { estimatedPay, formatWork, hoursInput, monthMinutes, monthSpending, parseHours, setMonthMinutes, setWage, workMinutes, type WorkHours, type WorkSpending } from '../lib/workHours';
import { useWorkHours } from '../hooks/useWorkHours';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, PrivateValue, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; currencies: readonly Currency[]; today: string }

/**
 * MW-199a “Harga dalam jam kerja”: an hourly wage, the hours worked this month and the estimated pay, with this
 * month's spending and any price shown as hours of work. Only sums; nothing is recorded in the ledger.
 */
export default function WorkHoursCard({ demo, ...props }: Props) {
  return <section className="panel work-hours-card" aria-labelledby="work-hours-title" data-testid="work-hours">
    <h2 className="stat-label" id="work-hours-title">Harga dalam jam kerja</h2>
    {demo
      ? <p className="stat-foot">Upah per jam bisa diisi setelah kamu memakai data sendiri.</p>
      : <WorkBody {...props} />}
  </section>;
}

function WorkBody({ data, currency, currencies, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useWorkHours();
  const value = store.value;
  const month = today.slice(0, 7);
  const monthName = monthLabel(month);
  const choices = currencies.length ? currencies : [currency];
  const [wageForm, setWageForm] = useState<{ currency: Currency; amount: string } | null>(null);
  const [hoursText, setHoursText] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const minutes = value ? monthMinutes(value, month) : 0;
  const spending = useMemo((): WorkSpending | null => {
    if (!value) return null;
    try { return monthSpending(data, value.currency, month); } catch { return null; }
  }, [data, value, month]);

  async function persist(next: WorkHours | null, done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      setWageForm(null);
      setHoursText(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Jam kerja belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submitWage(event: FormEvent) {
    event.preventDefault();
    if (!wageForm) return;
    const wage = parseMoney(wageForm.amount, wageForm.currency);
    if (wage === null || !Number.isSafeInteger(wage) || wage <= 0) { setMessage({ text: 'Isi upah per jam lebih dari nol.', ok: false }); return; }
    let next: WorkHours;
    try { next = setWage(value, wageForm.currency, wage); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Upah belum dapat dibaca.', ok: false }); return; }
    void persist(next, 'Upah per jam tersimpan di browser ini.');
  }
  function submitHours(event: FormEvent) {
    event.preventDefault();
    if (!value || hoursText === null) return;
    const typed = hoursText.trim() === '' ? 0 : parseHours(hoursText);
    if (typed === null) { setMessage({ text: 'Isi jam kerja dengan angka, misalnya 86 atau 86,5.', ok: false }); return; }
    void persist(setMonthMinutes(value, month, typed), typed ? `Jam kerja ${monthName} tersimpan.` : `Jam kerja ${monthName} dikosongkan.`);
  }
  const openWage = () => {
    setWageForm({ currency: value?.currency ?? currency, amount: '' });
    setMessage(null);
  };
  const work = (amount: number) => value ? formatWork(workMinutes(amount, value.wage)) : '';
  const priceMinor = value ? parseMoney(price, value.currency) : null;
  const priceWork = value && priceMinor !== null && Number.isSafeInteger(priceMinor) && priceMinor > 0 ? work(priceMinor) : '';

  // MW-397b: on a page of its own the figure leads.
  const own = useOwnPage();
  return <div className="work-hours-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!value && !wageForm && <PartStart><p className="stat-foot">Isi upah per jam dari shift kamu. Uangku lalu menghitung perkiraan gaji bulan ini dan menampilkan belanja sebagai jam kerja.</p></PartStart>}
    {own && value && !wageForm && spending && spending.count > 0 && <PlanHero label={`Belanja ${monthName} setara`} testId="work-spending" value={<PrivateValue text={work(spending.total)} currency={value.currency} />}
      note={`kerja, dari ${spending.count} transaksi`} />}
    {value && !wageForm && <dl className="work-hours-facts">
      <div><dt>Upah per jam</dt><dd data-testid="work-wage"><PrivateAmount value={value.wage} currency={value.currency} /></dd></div>
      <div><dt>Jam kerja {monthName}</dt><dd data-testid="work-month-hours">{minutes ? `${hoursInput(minutes)} jam` : 'belum diisi'}</dd></div>
      {minutes > 0 && <div><dt>Perkiraan gaji</dt><dd data-testid="work-pay" data-amount={hidden ? undefined : estimatedPay(value.wage, minutes)}><PrivateAmount value={estimatedPay(value.wage, minutes)} currency={value.currency} /></dd></div>}
    </dl>}
    {value && !wageForm && spending && (spending.count === 0
      ? <p className="stat-foot" data-testid="work-spending">Belum ada belanja {value.currency} di {monthName}.</p>
      : <>
        {!own && <p className="work-spending" data-testid="work-spending">Belanja {monthName} setara <strong><PrivateValue text={work(spending.total)} currency={value.currency} /></strong> kerja, dari {spending.count} transaksi.</p>}
        <ul className="routine-list work-largest" data-testid="work-largest">{spending.largest.map(row =>
          <li key={row.id} className="work-row">
            <span className="routine-name"><strong>{hidden ? row.category || 'Belanja' : row.note || row.category || 'Belanja'}</strong><span>{formatDate(row.date)}</span></span>
            <span className="work-amount"><PrivateValue text={work(row.amount)} currency={value.currency} /></span>
          </li>)}</ul>
      </>)}
    {value && !wageForm && <div className="field work-price">
      <label htmlFor="work-price">Harga barang ({value.currency})</label>
      <input id="work-price" className="field-input" inputMode="decimal" autoComplete="off" value={price} onChange={event => setPrice(event.target.value)} placeholder="Misalnya 3.500.000" />
      <MoneyEcho text={price} currency={value.currency} />
      {priceWork && <p className="work-price-result" data-testid="work-price-result">Setara <strong><PrivateValue text={priceWork} currency={value.currency} /></strong> kerja.</p>}
    </div>}
    {wageForm && <form className="work-wage-form" onSubmit={submitWage}>
      <div className="field">
        <label htmlFor="work-currency">Mata uang upah</label>
        <select id="work-currency" className="field-input" value={wageForm.currency} onChange={event => setWageForm({ ...wageForm, currency: event.target.value as Currency })}>
          {choices.map(code => <option key={code} value={code}>{code}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="work-wage">Upah per jam</label>
        <input id="work-wage" className="field-input" inputMode="decimal" autoComplete="off" value={wageForm.amount} onChange={event => setWageForm({ ...wageForm, amount: event.target.value })} />
        <MoneyEcho text={wageForm.amount} currency={wageForm.currency} />
        {value && value.currency !== wageForm.currency && value.months.length > 0 && <span className="field-help">Mengganti mata uang mengosongkan jam kerja yang sudah dicatat.</span>}
      </div>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan upah</button>
        <button type="button" className="button ghost small" onClick={() => { setWageForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form>}
    {value && hoursText !== null && !wageForm && <form className="work-hours-form" onSubmit={submitHours}>
      <div className="field">
        <label htmlFor="work-hours-input">Jam kerja {monthName}</label>
        <input id="work-hours-input" className="field-input" inputMode="decimal" autoComplete="off" value={hoursText} onChange={event => setHoursText(event.target.value)} placeholder="Misalnya 86,5" />
        <span className="field-help">Kosongkan untuk menghapus jam bulan ini.</span>
      </div>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan jam</button>
        <button type="button" className="button ghost small" onClick={() => { setHoursText(null); setMessage(null); }}>Batal</button>
      </div>
    </form>}
    {!wageForm && hoursText === null && !store.error && <div className="fi-investment-actions">
      <button type="button" className="button secondary small" onClick={openWage}>{value ? 'Ubah upah' : 'Isi upah per jam'}</button>
      {value && <button type="button" className="button ghost small" onClick={() => { setHoursText(minutes ? hoursInput(minutes) : ''); setMessage(null); }}>Isi jam bulan ini</button>}
      {value && <button type="button" className="button ghost small" disabled={pending} onClick={() => void persist(null, 'Upah dan jam kerja dihapus.')}>Hapus upah</button>}
    </div>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="work-message">{message.text}</p>}
  </div>;
}
