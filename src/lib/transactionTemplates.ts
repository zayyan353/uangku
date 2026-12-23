import { isCurrencyCode, type Currency } from './currencyCatalog';
import { addMonths } from './debts';
import { isValidDate } from './finance';
import { monthLabel } from './historyView';

/**
 * A reusable starting point for a new expense, income or transfer entry. A
 * template never creates a transaction by itself; it only fills the form.
 * Amounts are minor units of `currency`, the (source) wallet's currency when
 * the template was saved.
 */
export interface TransactionTemplate {
  id: string;
  name: string;
  type: 'expense' | 'income' | 'transfer';
  walletId: string;
  /** Transfers only (MW-133c): the destination wallet. Never equal to `walletId`. */
  toWalletId?: string;
  currency: Currency;
  /** Always '' for a transfer, which has no category. */
  category: string;
  /** Omitted when the amount varies each time. */
  amount?: number;
  /** Transfers only: an extra fee in `currency`, above zero. Omitted when there is none. A rate is never stored. */
  fee?: number;
  note: string;
  /**
   * Day of the month (1–31) this routine is due. Omitted for a template that
   * is not a monthly routine. A day the month lacks means its last day.
   */
  dueDay?: number;
  /**
   * MW-323 (idea 101): the last month (YYYY-MM) a routine is due, for example the end of a
   * three-month promo. Only with `dueDay`; omitted for a routine without an end.
   */
  endMonth?: string;
  /**
   * Date (YYYY-MM-DD) of the latest transaction filled from this template and
   * saved. Omitted until that happens; it is never derived from the ledger.
   */
  lastRecordedOn?: string;
}

export const TEMPLATES_KEY = 'uangku:templates:v1';
export const TEMPLATES_LIMIT = 64 * 1024;
export const MAX_TEMPLATES = 50;
const FIELDS = ['id', 'name', 'type', 'walletId', 'currency', 'category', 'note'];
// Written only when set, so a list without them stays byte-identical to what earlier versions wrote and read.
const OPTIONAL = ['toWalletId', 'amount', 'fee', 'dueDay', 'endMonth', 'lastRecordedOn'];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function plainRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error(`${label}: format template tidak valid.`);
  }
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw new Error(`${label}: field symbol tidak didukung.`);
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw new Error(`${label}: template harus berisi nilai JSON.`);
  }
  return record;
}

function text(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) throw new Error(`${label}: gunakan teks tanpa karakter kontrol.`);
  const trimmed = value.trim().normalize('NFC');
  if (trimmed.length < min || trimmed.length > max) throw new Error(`${label}: gunakan ${min}–${max} karakter.`);
  return trimmed;
}

/** Validates one template; unknown fields and invalid values throw. */
function validateTemplate(value: unknown, label = 'Template'): TransactionTemplate {
  const source = plainRecord(value, label);
  const keys = Object.keys(source);
  const unknown = keys.find(key => !FIELDS.includes(key) && !OPTIONAL.includes(key));
  if (unknown) throw new Error(`${label}: field ${unknown} tidak didukung.`);
  const missing = FIELDS.find(key => !Object.hasOwn(source, key));
  if (missing) throw new Error(`${label}: field ${missing} wajib ada.`);
  const name = text(source.name, `${label} · nama`, 1, 60);
  if (source.type !== 'expense' && source.type !== 'income' && source.type !== 'transfer') throw new Error(`${name}: jenis template harus pengeluaran, pemasukan, atau transfer.`);
  if (!isCurrencyCode(source.currency)) throw new Error(`${name}: mata uang belum didukung.`);
  const transfer = source.type === 'transfer';
  if (transfer !== Object.hasOwn(source, 'toWalletId')) throw new Error(`${name}: dompet tujuan hanya ada, dan wajib ada, pada template transfer.`);
  if (!transfer && Object.hasOwn(source, 'fee')) throw new Error(`${name}: biaya tambahan hanya untuk template transfer.`);
  if (transfer && source.category !== '') throw new Error(`${name}: template transfer tidak memakai kategori.`);
  const walletId = text(source.walletId, `${name} · dompet`, 1, 200);
  // Fields are added in a fixed order, so a template without the newer ones keeps the bytes earlier versions wrote.
  const id = text(source.id, `${name} · id`, 1, 64);
  const toWalletId = transfer ? text(source.toWalletId, `${name} · dompet tujuan`, 1, 200) : '';
  if (transfer && toWalletId === walletId) throw new Error(`${name}: dompet asal dan tujuan harus berbeda.`);
  const template: TransactionTemplate = {
    id, name, type: source.type, walletId, ...(transfer ? { toWalletId } : {}), currency: source.currency,
    category: transfer ? '' : text(source.category, `${name} · kategori`, 1, 80),
    note: text(source.note, `${name} · keterangan`, 0, 2000),
  };
  if (Object.hasOwn(source, 'amount')) {
    if (typeof source.amount !== 'number' || !Number.isSafeInteger(source.amount) || source.amount <= 0) {
      throw new Error(`${name}: nominal template harus bilangan bulat positif dalam satuan terkecil.`);
    }
    template.amount = source.amount;
  }
  if (Object.hasOwn(source, 'fee')) {
    if (typeof source.fee !== 'number' || !Number.isSafeInteger(source.fee) || source.fee <= 0) {
      throw new Error(`${name}: biaya template harus bilangan bulat positif dalam satuan terkecil.`);
    }
    template.fee = source.fee;
  }
  if (Object.hasOwn(source, 'dueDay')) {
    if (typeof source.dueDay !== 'number' || !Number.isInteger(source.dueDay) || source.dueDay < 1 || source.dueDay > 31) {
      throw new Error(`${name}: tanggal jatuh tempo harus angka 1–31.`);
    }
    template.dueDay = source.dueDay;
  }
  if (Object.hasOwn(source, 'endMonth')) {
    if (typeof source.endMonth !== 'string' || !MONTH.test(source.endMonth)) throw new Error(`${name}: bulan terakhir rutin tidak valid.`);
    if (template.dueDay === undefined) throw new Error(`${name}: bulan terakhir hanya untuk rutin bulanan.`);
    template.endMonth = source.endMonth;
  }
  if (Object.hasOwn(source, 'lastRecordedOn')) {
    if (typeof source.lastRecordedOn !== 'string' || !isValidDate(source.lastRecordedOn)) {
      throw new Error(`${name}: tanggal terakhir dicatat tidak valid.`);
    }
    template.lastRecordedOn = source.lastRecordedOn;
  }
  return template;
}

/**
 * Validates a template list. Ids and names (case-insensitive) must be unique,
 * at most 50 templates and 64 KiB. Order is kept: it is the user's order.
 */
export function validateTemplates(value: unknown): TransactionTemplate[] {
  if (!Array.isArray(value)) throw new Error('Template transaksi: format daftar tidak valid.');
  if (value.length > MAX_TEMPLATES) throw new Error(`Template transaksi: maksimal ${MAX_TEMPLATES} template.`);
  const ids = new Set<string>(), names = new Set<string>();
  const result = value.map((item, index) => {
    const template = validateTemplate(item, `Template ${index + 1}`);
    if (ids.has(template.id)) throw new Error(`Template ${template.name}: id tercatat lebih dari sekali.`);
    const folded = template.name.toLocaleLowerCase('id-ID');
    if (names.has(folded)) throw new Error(`Nama template “${template.name}” sudah dipakai.`);
    ids.add(template.id); names.add(folded);
    return template;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > TEMPLATES_LIMIT) {
    throw new Error('Template transaksi melewati batas 64 KiB.');
  }
  return result;
}

export function serializeTemplates(templates: readonly TransactionTemplate[]): string {
  return JSON.stringify(validateTemplates(templates));
}

/**
 * Reads the stored value. A missing key is an empty list; a corrupt or
 * oversized value throws so callers never back up or overwrite it unseen.
 */
export function parseStoredTemplates(raw: string | null): TransactionTemplate[] {
  if (raw === null) return [];
  if (raw.length > TEMPLATES_LIMIT) throw new Error('Template tersimpan melewati batas 64 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Template tersimpan tidak dapat dibaca.'); }
  return validateTemplates(value);
}

/**
 * Appends a template to the stored raw value. Refuses an unreadable store, a
 * duplicate name, and the count and size limits, leaving storage unchanged.
 */
export function appendTemplate(raw: string | null, template: TransactionTemplate): { raw: string; templates: TransactionTemplate[] } {
  const templates = validateTemplates([...parseStoredTemplates(raw), template]);
  return { raw: JSON.stringify(templates), templates };
}

/** Removes one template from the stored raw value. An unreadable store or an unknown id throws; storage stays as it was. */
export function removeTemplate(raw: string | null, id: string): { raw: string; templates: TransactionTemplate[] } {
  const current = parseStoredTemplates(raw);
  if (!current.some(template => template.id === id)) throw new Error('Template sudah tidak ada. Daftar terbaru dimuat.');
  const templates = current.filter(template => template.id !== id);
  return { raw: JSON.stringify(templates), templates };
}

/** Renames one template in place, keeping its position. A name another template uses is refused. */
export function renameTemplate(raw: string | null, id: string, name: string): { raw: string; templates: TransactionTemplate[] } {
  const current = parseStoredTemplates(raw);
  if (!current.some(template => template.id === id)) throw new Error('Template sudah tidak ada. Daftar terbaru dimuat.');
  const templates = validateTemplates(current.map(template => template.id === id ? { ...template, name } : template));
  return { raw: JSON.stringify(templates), templates };
}

/**
 * Sets or clears (null) the monthly due day of one template. Clearing removes
 * the field and the routine's `lastRecordedOn` and `endMonth` with it, so the template is
 * stored exactly as before it was a routine: earlier versions of the app can
 * read the list again, and a mark that came from a wrongly dated entry is undone.
 */
export function setTemplateDueDay(raw: string | null, id: string, dueDay: number | null): { raw: string; templates: TransactionTemplate[] } {
  const current = parseStoredTemplates(raw);
  if (!current.some(template => template.id === id)) throw new Error('Template sudah tidak ada. Daftar terbaru dimuat.');
  const templates = validateTemplates(current.map(template => {
    if (template.id !== id) return template;
    const { dueDay: _removed, endMonth, ...rest } = template;
    if (dueDay !== null) return { ...rest, dueDay, ...(endMonth ? { endMonth } : {}) };
    const { lastRecordedOn: _forgotten, ...plain } = rest;
    return plain;
  }));
  return { raw: JSON.stringify(templates), templates };
}

/**
 * Notes that a transaction dated `day` was saved from this template. The
 * stored date only moves forward: a backdated entry does not hide a later one.
 */
export function markTemplateRecorded(raw: string | null, id: string, day: string): { raw: string; templates: TransactionTemplate[] } {
  const current = parseStoredTemplates(raw);
  if (!current.some(template => template.id === id)) throw new Error('Template sudah tidak ada. Daftar terbaru dimuat.');
  if (!isValidDate(day)) throw new Error('Tanggal terakhir dicatat tidak valid.');
  const templates = validateTemplates(current.map(template => template.id === id && !(template.lastRecordedOn && template.lastRecordedOn >= day)
    ? { ...template, lastRecordedOn: day } : template));
  return { raw: JSON.stringify(templates), templates };
}

/**
 * MW-291: puts back the routine's last recorded date as it was before a
 * "Sudah dicatat" mark (undefined removes it), for Urungkan. Only a routine is
 * written to; a template that is gone or no longer a routine is left alone (null).
 */
export function restoreRoutineRecorded(raw: string | null, id: string, previous: string | undefined): { raw: string; templates: TransactionTemplate[] } | null {
  const current = parseStoredTemplates(raw);
  const target = current.find(template => template.id === id);
  if (!target || target.dueDay === undefined) return null;
  if (previous !== undefined && !isValidDate(previous)) throw new Error('Tanggal terakhir dicatat tidak valid.');
  const templates = validateTemplates(current.map(template => {
    if (template.id !== id) return template;
    const { lastRecordedOn: _dropped, ...rest } = template;
    return previous === undefined ? rest : { ...rest, lastRecordedOn: previous };
  }));
  return { raw: JSON.stringify(templates), templates };
}

/**
 * MW-323: sets or clears (null) the last month a routine is due. Only a routine
 * (a template with a due day) takes one.
 */
export function setRoutineEndMonth(raw: string | null, id: string, endMonth: string | null): { raw: string; templates: TransactionTemplate[] } {
  const current = parseStoredTemplates(raw);
  const target = current.find(template => template.id === id);
  if (!target) throw new Error('Template sudah tidak ada. Daftar terbaru dimuat.');
  if (target.dueDay === undefined) throw new Error('Pilih dulu tanggal jatuh temponya; hanya rutin bulanan yang punya bulan terakhir.');
  if (endMonth !== null && !MONTH.test(endMonth)) throw new Error('Bulan terakhir rutin tidak valid.');
  const templates = validateTemplates(current.map(template => {
    if (template.id !== id) return template;
    const { endMonth: _old, lastRecordedOn, ...rest } = template;
    // Same field order as validateTemplate writes, so the stored bytes do not churn.
    return { ...rest, ...(endMonth ? { endMonth } : {}), ...(lastRecordedOn ? { lastRecordedOn } : {}) };
  }));
  return { raw: JSON.stringify(templates), templates };
}

/**
 * MW-323: the choices for a routine's last month, from this month up to two years on, each with how many
 * months it still runs counting this one. A stored month outside that range (one already past, or later)
 * stays a choice so the picker never shows something else.
 */
export function routineEndOptions(today: string, current?: string): Array<{ value: string; label: string }> {
  const month = today.slice(0, 7);
  const options = Array.from({ length: 24 }, (_, index) => {
    const value = addMonths(month, index);
    return { value, label: index === 0 ? 'Berakhir bulan ini' : `Sampai ${monthLabel(value)} · ${index + 1} bulan` };
  });
  if (current && !options.some(option => option.value === current)) {
    const extra = { value: current, label: current < month ? `Sudah berakhir ${monthLabel(current)}` : `Sampai ${monthLabel(current)}` };
    return current < month ? [extra, ...options] : [...options, extra];
  }
  return options;
}

export interface TemplateFill {
  type: TransactionTemplate['type'];
  /** '' when the template's wallet is no longer active; the form keeps its own choice. */
  walletId: string;
  /**
   * Transfers only: the destination wallet, or '' when it is no longer active
   * or is the source wallet; the user then picks one.
   */
  toWalletId?: string;
  /** Minor units, or null when the template has no amount or the currency no longer matches. */
  amount: number | null;
  /** Transfers only: the fee in minor units, or null when there is none or the currency no longer matches. */
  fee?: number | null;
  category: string;
  note: string;
  date: string;
  warnings: string[];
}

/**
 * What a template puts into a new transaction form. The date is always the
 * given day. Nothing is guessed: an archived or missing wallet, a changed
 * currency or a removed category is left for the user and reported.
 */
export function templateFill(template: TransactionTemplate, wallets: ReadonlyArray<{ id: string; currency: Currency }>,
  categories: readonly string[], day: string, uncategorized = 'Belum dikategorikan'): TemplateFill {
  const warnings: string[] = [];
  const wallet = wallets.find(item => item.id === template.walletId);
  if (!wallet) warnings.push('Dompet template sudah tidak aktif. Pilih dompet sebelum menyimpan.');
  let amount = template.amount ?? null;
  if (amount !== null && wallet && wallet.currency !== template.currency) {
    amount = null;
    warnings.push(`Mata uang dompet berubah dari ${template.currency} ke ${wallet.currency}. Isi nominal lagi.`);
  }
  if (amount !== null && !wallet) amount = null;
  if (template.type === 'transfer') {
    const destination = wallets.find(item => item.id === template.toWalletId && item.id !== wallet?.id);
    if (!destination) warnings.push('Dompet tujuan template sudah tidak aktif. Pilih dompet tujuan sebelum menyimpan.');
    const sameCurrency = !!wallet && wallet.currency === template.currency;
    if (template.fee !== undefined && !sameCurrency) warnings.push('Biaya tambahan template tidak diisi karena dompet asalnya berubah. Isi biaya lagi bila ada.');
    if (wallet && destination && wallet.currency !== destination.currency) warnings.push('Kurs tidak disimpan di template. Isi kurs atau jumlah yang diterima untuk transfer ini.');
    return { type: 'transfer', walletId: wallet?.id ?? '', toWalletId: destination?.id ?? '', amount,
      fee: sameCurrency ? template.fee ?? null : null, category: '', note: template.note, date: day, warnings };
  }
  const category = categories.includes(template.category) ? template.category : uncategorized;
  if (category !== template.category) warnings.push(`Kategori “${template.category}” sudah tidak aktif, jadi kategori dikosongkan.`);
  return { type: template.type, walletId: wallet?.id ?? '', amount, category, note: template.note, date: day, warnings };
}

export interface MonthlyRoutine {
  template: TransactionTemplate;
  /** This month's due date (YYYY-MM-DD); a due day the month lacks falls on its last day. */
  dueOn: string;
  /** A transaction filled from the template was saved with a date in this month or later. */
  recorded: boolean;
  /** Not recorded and the due date has passed. */
  overdue: boolean;
  /** MW-323: this month is the routine's last one. */
  last: boolean;
}

/**
 * The templates that are monthly routines (they carry `dueDay`) and have not
 * ended before it (`endMonth`), for the month of `day`. Unrecorded ones come first, by due date; the list order breaks ties.
 * Nothing here reads the ledger: "recorded" is only what `lastRecordedOn` says.
 */
export function monthlyRoutines(templates: readonly TransactionTemplate[], day: string): MonthlyRoutine[] {
  if (!isValidDate(day)) throw new Error('Tanggal hari ini tidak valid.');
  const month = day.slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const rows = templates.flatMap((template, index) => {
    if (template.dueDay === undefined) return [];
    // MW-323: a routine past its last month is not due any more, here or in what reads these rows.
    if (template.endMonth !== undefined && template.endMonth < month) return [];
    const dueOn = `${month}-${String(Math.min(template.dueDay, lastDay)).padStart(2, '0')}`;
    const recorded = template.lastRecordedOn !== undefined && template.lastRecordedOn >= `${month}-01`;
    return [{ index, row: { template, dueOn, recorded, overdue: !recorded && dueOn < day, last: template.endMonth === month } }];
  });
  rows.sort((a, b) => Number(a.row.recorded) - Number(b.row.recorded) || a.row.dueOn.localeCompare(b.row.dueOn) || a.index - b.index);
  return rows.map(item => item.row);
}

/**
 * Marks a routine as recorded on `day`. A template without a due day, or one
 * that is gone, is left alone (null): a list with no routine keeps the bytes
 * earlier versions of the app wrote and can read.
 */
export function markRoutineRecorded(raw: string | null, id: string, day: string): { raw: string; templates: TransactionTemplate[] } | null {
  const target = parseStoredTemplates(raw).find(template => template.id === id);
  if (!target || target.dueDay === undefined) return null;
  return markTemplateRecorded(raw, id, day);
}
