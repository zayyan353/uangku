import { useMemo, useState, type FormEvent } from 'react';
import { formatDate, formatMoney, type Currency } from '../lib/finance';
import { CHALLENGE_WEEKS, challengeStatus, startChallenge52, tickChallenge52, untickChallenge52, type Challenge52, type ChallengeWeek } from '../lib/challenge52';
import { useChallenge52 } from '../hooks/useChallenge52';
import { exampleAmount, fixedAmountText } from '../lib/exampleAmount';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import PlanHero, { PlanBar } from './PlanHero';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props { demo: boolean; currency: Currency; currencies: readonly Currency[]; today: string }

/**
 * MW-207a "Tantangan 52 minggu": week n sets n parts aside, with a tick for each week. A missed week carries over
 * into the next tick. Only a tracker: nothing here moves money or records a transaction.
 */
export default function Challenge52Card({ demo, ...props }: Props) {
  return <section className="panel challenge-card" aria-labelledby="challenge-title" data-testid="challenge-52">
    <h2 className="stat-label" id="challenge-title">Tantangan 52 minggu</h2>
    {demo
      ? <p className="stat-foot">Tantangan 52 minggu bisa dimulai setelah kamu memakai data sendiri.</p>
      : <ChallengeBody {...props} />}
  </section>;
}

/**
 * MW-277: the worked example names its currency, with a part that fits it (Rp 10.000, or 10 of anything else).
 * MW-283: privacy mode drops the currency sign, as for every other amount on screen.
 */
export function exampleText(currency: Currency, hidden = false): string {
  const part = exampleAmount(currency);
  return `Dengan ${fixedAmountText(part, currency, hidden)} per bagian, totalnya ${fixedAmountText(part * 1378, currency, hidden)} setahun.`;
}

const STATE_TEXT: Record<ChallengeWeek['state'], string> = { done: 'sudah', missed: 'kelewat', current: 'minggu ini', later: 'nanti' };

function ChallengeBody({ currency, currencies, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const store = useChallenge52();
  const [form, setForm] = useState<{ unit: string; currency: Currency; start: string } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const challenge = store.setting;
  const status = useMemo(() => { try { return challenge ? challengeStatus(challenge, today) : null; } catch { return null; } }, [challenge, today]);

  async function persist(change: () => Challenge52 | null, done: string, after?: () => void) {
    if (pending) return;
    let next: Challenge52 | null;
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
      after?.();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Tantangan belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    void persist(() => startChallenge52(form.unit, form.currency, form.start), 'Tantangan dimulai. Centang tiap minggu setelah menyisihkan uangnya.', () => setForm(null));
  }
  const set = (patch: Partial<NonNullable<typeof form>>) => { if (form) { setForm({ ...form, ...patch }); setMessage(null); } };
  const choices = currencies.includes(currency) ? currencies : [currency, ...currencies];

  // MW-397b: on a page of its own the figure leads.
  const own = useOwnPage();
  return <div className="challenge-body">
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {!challenge && !form && !store.error && <>
      <PartStart><p className="stat-foot">Minggu pertama sisihkan satu bagian, minggu kedua dua bagian, dan seterusnya sampai 52 bagian. {exampleText(currency, hidden)}</p></PartStart>
      <button type="button" className="button secondary small" disabled={pending} onClick={() => { setForm({ unit: '', currency, start: today }); setMessage(null); }}>Mulai tantangan</button>
    </>}
    {form && <form className="fi-investment-form challenge-form" onSubmit={submit} noValidate data-testid="challenge-form">
      {choices.length > 1 && <label className="field"><span className="field-label">Mata uang</span>
        <select className="field-input" aria-label="Mata uang tantangan" value={form.currency} disabled={pending} onChange={event => set({ currency: event.target.value as Currency })}>
          {choices.map(code => <option key={code} value={code}>{code}</option>)}
        </select></label>}
      <label className="field"><span className="field-label">Satu bagian ({form.currency})</span>
        <input className="field-input" aria-label={`Satu bagian (${form.currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 10.000" value={form.unit} disabled={pending}
          onChange={event => set({ unit: event.target.value })} />
        <MoneyEcho text={form.unit} currency={form.currency} /></label>
      <label className="field"><span className="field-label">Mulai minggu</span>
        <input className="field-input" type="date" aria-label="Tanggal mulai tantangan" value={form.start} disabled={pending} onChange={event => set({ start: event.target.value })} /></label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Minggu dihitung Senin sampai Minggu, mulai Senin di minggu tanggal ini. Uangnya tidak dipindah: kamu yang menyisihkan, Uangku hanya mencatat centangnya. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Mulai</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form>}
    {challenge && status && <>
      {own ? <PlanHero label="Terkumpul" testId="challenge-saved" amount={status.saved} value={<PrivateAmount value={status.saved} currency={challenge.currency} />}
        note={<>dari target <PrivateAmount value={status.total} currency={challenge.currency} />{status.finished ? ', sudah selesai' : status.current === 0 ? `, mulai ${formatDate(challenge.start)}` : `, minggu ke-${status.current}`}</>}>
        <PlanBar spent={status.saved} limit={status.total} label="Kemajuan tantangan 52 minggu" />
      </PlanHero> : <>
      <dl className="forecast-steps">
        <div><dt>{status.finished ? 'Selesai' : status.current === 0 ? `Mulai ${formatDate(challenge.start)}` : `Minggu ke-${status.current} dari ${CHALLENGE_WEEKS}`}</dt>
          <dd data-testid="challenge-saved" data-amount={hidden ? undefined : status.saved}><PrivateAmount value={status.saved} currency={challenge.currency} /> dari <PrivateAmount value={status.total} currency={challenge.currency} /></dd></div>
      </dl>
      <meter className="storage-meter challenge-meter" aria-label="Kemajuan tantangan 52 minggu" min={0} max={status.total} value={status.saved} />
      </>}
      {status.finished
        ? <p className="notice success" role="status" data-testid="challenge-finished">Tantangan selesai. Semua 52 minggu sudah dicentang.</p>
        : status.due > 0 && <p className="challenge-due" data-testid="challenge-due" data-amount={hidden ? undefined : status.due} data-missed={status.missed}>
          Minggu ini sisihkan <strong><PrivateAmount value={status.due} currency={challenge.currency} /></strong>{status.missed > 0 ? `, termasuk ${status.missed} minggu yang kelewat.` : '.'}
        </p>}
      <ol className="challenge-grid" aria-label="Minggu tantangan">
        {status.weeks.map(week => <li key={week.week} className={`challenge-week ${week.state}`} data-state={week.state}
          aria-label={`Minggu ${week.week}, ${hidden ? '' : `${formatMoney(week.amount, challenge.currency)}, `}${STATE_TEXT[week.state]}`}>{week.week}</li>)}
      </ol>
      {!store.error && <div className="fi-investment-actions">
        {status.due > 0 && <button type="button" className="button primary small" disabled={pending} onClick={() => persist(() => tickChallenge52(challenge, today), 'Dicentang. Uangnya tetap di tempatmu menyimpannya dan tidak ada transaksi yang dibuat.')}>Sudah nabung minggu ini</button>}
        {challenge.done > 0 && <button type="button" className="button ghost small" disabled={pending} onClick={() => persist(() => untickChallenge52(challenge), `Centang minggu ke-${challenge.done} dibatalkan.`)}>Batalkan centang terakhir</button>}
        {stopping
          ? <><button type="button" className="button ghost small" disabled={pending} onClick={() => persist(() => null, 'Tantangan dihapus.', () => setStopping(false))}>Ya, hapus tantangan</button>
            <button type="button" className="button ghost small" disabled={pending} onClick={() => setStopping(false)}>Jangan</button></>
          : <button type="button" className="button ghost small" disabled={pending} onClick={() => { setStopping(true); setMessage(null); }}>{status.finished ? 'Mulai lagi' : 'Hapus tantangan'}</button>}
      </div>}
      {stopping && <p className="field-help" data-testid="challenge-stop">Semua centang tantangan ini akan hilang.</p>}
    </>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="challenge-message">{message.text}</p>}
  </div>;
}
