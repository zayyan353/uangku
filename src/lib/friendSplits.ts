import { isCurrencyCode } from './currencyCatalog';
import { formatMoney, isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';

/**
 * MW-196a: shared bills with friends. Who paid first (the owner or a friend), who joined, and each person's share,
 * split evenly or not, with a mark once a share is settled. Nothing here records a transaction or moves money; the
 * owner still records their own payment or transfer as usual.
 *
 * The owner is the empty name `ME`. Only shares between the owner and a friend are owed: a friend's share of a bill
 * the owner paid, or the owner's share of a bill a friend paid.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until a bill is saved and is removed with
 * the last one.
 */
export const ME = '';

export interface SplitShare {
  /** `ME` for the owner, otherwise the friend's name. */
  name: string;
  /** Minor units, positive. */
  amount: number;
  settled: boolean;
}

export interface SplitBill {
  id: string;
  title: string;
  /** YYYY-MM-DD. */
  date: string;
  currency: Currency;
  /** Minor units, positive; the sum of the shares. */
  total: number;
  /** `ME` when the owner paid first, otherwise the friend who did. */
  payer: string;
  shares: SplitShare[];
}

export const FRIEND_SPLITS_KEY = 'uangku:friend-splits:v1';
export const FRIEND_SPLITS_LIMIT = 48 * 1024;
const MAX_BILLS = 100;
const MAX_PEOPLE = 20;
const MAX_TITLE = 60;
const MAX_NAME = 30;
const FIELDS = 'currency,date,id,payer,shares,title,total';
const SHARE_FIELDS = 'amount,name,settled';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Patungan: ${detail}`);
}

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

function cleanText(text: string, max: number): string | null {
  const value = text.trim().replace(/\s+/g, ' ');
  return value && [...value].length <= max && !/[\u0000-\u001f\u007f,]/.test(value) ? value : null;
}

const cleanTitle = (text: string) => {
  const value = text.trim().replace(/\s+/g, ' ');
  return value && [...value].length <= MAX_TITLE && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;
};
const sameName = (a: string, b: string) => a.toLocaleLowerCase('id-ID') === b.toLocaleLowerCase('id-ID');
const isName = (value: unknown): value is string => typeof value === 'string' && (value === ME || cleanText(value, MAX_NAME) === value);

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateFriendSplits(value: unknown): SplitBill[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_BILLS) throw invalid(`paling banyak ${MAX_BILLS} tagihan.`);
  const ids = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { id, title, date, currency, total, payer, shares } = item;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) throw invalid('ID tagihan tidak valid.');
    ids.add(id);
    if (typeof title !== 'string' || cleanTitle(title) !== title) throw invalid('nama tagihan tidak valid.');
    if (typeof date !== 'string' || !isValidDate(date)) throw invalid(`tanggal ${title} tidak valid.`);
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (typeof total !== 'number' || !Number.isSafeInteger(total) || total <= 0) throw invalid(`total ${title} harus bilangan bulat positif dalam satuan terkecil.`);
    if (!isName(payer)) throw invalid(`yang membayar ${title} tidak valid.`);
    if (!Array.isArray(shares) || Object.getPrototypeOf(shares) !== Array.prototype || !shares.length || shares.length > MAX_PEOPLE) throw invalid(`bagian ${title} tidak valid.`);
    let sum = 0;
    const names: string[] = [];
    const checked = shares.map((raw: unknown) => {
      const share = plainRecord(raw);
      if (Object.keys(share).sort().join() !== SHARE_FIELDS) throw invalid('isi tidak dikenal.');
      const { name, amount, settled } = share;
      if (!isName(name) || names.some(other => sameName(other, name))) throw invalid(`nama di ${title} tidak valid atau dobel.`);
      names.push(name);
      if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 || amount > total - sum) throw invalid(`bagian di ${title} tidak valid.`);
      sum += amount;
      if (typeof settled !== 'boolean' || (settled && sameName(name, payer))) throw invalid(`tanda lunas di ${title} tidak valid.`);
      return { name, amount, settled } satisfies SplitShare;
    });
    if (sum !== total) throw invalid(`bagian ${title} tidak sama dengan totalnya.`);
    if (payer !== ME && !names.includes(ME)) throw invalid(`${title} tidak melibatkan kamu.`);
    if (payer === ME && !names.some(name => name !== ME)) throw invalid(`${title} belum ada teman yang ikut.`);
    return { id, title, date, currency, total, payer, shares: checked } satisfies SplitBill;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > FRIEND_SPLITS_LIMIT) throw invalid('melewati batas 48 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeFriendSplits(bills: readonly SplitBill[]): string | null {
  const checked = validateFriendSplits([...bills]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredFriendSplits(raw: string | null): SplitBill[] {
  if (raw === null) return [];
  if (raw.length > FRIEND_SPLITS_LIMIT) throw new Error('Patungan tersimpan melewati batas 48 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Patungan tersimpan tidak dapat dibaca.'); }
  return validateFriendSplits(value);
}

export interface SplitInput {
  title: string;
  date: string;
  currency: Currency;
  total: string;
  /** `ME`, or one of the friends listed. */
  payer: string;
  meIncluded: boolean;
  /** Friends' names separated by commas. */
  friends: string;
  even: boolean;
  /** Typed shares by name (`ME` for the owner) when not split evenly. */
  amounts: Record<string, string>;
}

/** Friends' names from the comma-separated text, cleaned, in order, without duplicates. Throws on a bad name. */
export function friendNames(text: string): string[] {
  const names: string[] = [];
  for (const part of text.split(',')) {
    if (!part.trim()) continue;
    const name = cleanText(part, MAX_NAME);
    if (!name) throw new Error(`Nama teman: tiap nama 1 sampai ${MAX_NAME} karakter, dipisah koma.`);
    if (/^(aku|saya|kamu)$/i.test(name)) throw new Error('Nama teman: dirimu sendiri sudah dihitung lewat “Aku ikut patungan”.');
    if (!names.some(other => sameName(other, name))) names.push(name);
  }
  return names;
}

/** Editable texts for a stored bill, or an empty form in `currency` dated `today`. */
export function splitInput(bill: SplitBill | undefined, currency: Currency, today: string): SplitInput {
  if (!bill) return { title: '', date: today, currency, total: '', payer: ME, meIncluded: true, friends: '', even: true, amounts: {} };
  const friends = bill.shares.filter(share => share.name !== ME).map(share => share.name);
  if (bill.payer !== ME && !friends.some(name => sameName(name, bill.payer))) friends.unshift(bill.payer);
  const even = evenShares(bill.total, bill.shares.map(share => share.name)).every((amount, index) => amount === bill.shares[index].amount);
  return {
    title: bill.title, date: bill.date, currency: bill.currency, total: formatMoneyInput(bill.total, bill.currency), payer: bill.payer,
    meIncluded: bill.shares.some(share => share.name === ME), friends: friends.join(', '), even,
    amounts: Object.fromEntries(bill.shares.map(share => [share.name, formatMoneyInput(share.amount, bill.currency)])),
  };
}

/** `total` split over `names` in whole minor units; the first ones take the remainder, one unit each. */
export function evenShares(total: number, names: readonly string[]): number[] {
  const base = Math.floor(total / names.length), rest = total - base * names.length;
  return names.map((_, index) => base + (index < rest ? 1 : 0));
}

/**
 * Adds a bill (`id` not in the list) or replaces the one with `id`. A share kept with the same person and amount
 * keeps its mark. Throws with a message for the form.
 */
export function applySplitInput(bills: readonly SplitBill[], id: string, input: SplitInput): SplitBill[] {
  const title = cleanTitle(input.title);
  if (!title) throw new Error(`Untuk apa: isi 1 sampai ${MAX_TITLE} karakter, misalnya “Makan malam”.`);
  if (!isValidDate(input.date)) throw new Error('Tanggal: pilih tanggal yang valid.');
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang patungan belum dipilih.');
  const total = parseMoney(input.total, input.currency);
  if (total === null || total <= 0 || !Number.isSafeInteger(total)) throw new Error(`Total (${input.currency}): isi nominal positif, misalnya 240.000.`);
  const friends = friendNames(input.friends);
  if (!friends.length) throw new Error('Teman yang ikut: isi minimal satu nama.');
  const payer = input.payer === ME ? ME : friends.find(name => sameName(name, input.payer));
  if (payer === undefined) throw new Error('Yang bayar duluan: pilih kamu atau salah satu teman yang ikut.');
  if (payer !== ME && !input.meIncluded) throw new Error('Kalau teman yang bayar, kamu harus ikut patungan supaya ada yang kamu bayar ke dia.');
  const names = [...(input.meIncluded ? [ME] : []), ...friends];
  if (names.length > MAX_PEOPLE) throw new Error(`Paling banyak ${MAX_PEOPLE} orang dalam satu patungan.`);
  let amounts: number[];
  if (input.even) amounts = evenShares(total, names);
  else {
    amounts = names.map(name => {
      const value = parseMoney(input.amounts[name] ?? '', input.currency);
      if (value === null || value <= 0 || !Number.isSafeInteger(value)) throw new Error(`Bagian ${name === ME ? 'kamu' : name}: isi nominal positif.`);
      return value;
    });
    const sum = amounts.reduce((a, b) => a + b, 0);
    if (sum !== total) throw new Error(`Jumlah semua bagian ${formatMoney(sum, input.currency)} belum sama dengan total ${formatMoney(total, input.currency)}.`);
  }
  const before = bills.find(bill => bill.id === id);
  const shares = names.map((name, index) => {
    const old = before?.shares.find(share => share.name === name && share.amount === amounts[index]);
    return { name, amount: amounts[index], settled: !!old?.settled && before!.payer === payer && name !== payer };
  });
  if (!before && bills.length >= MAX_BILLS) throw new Error(`Sudah ada ${MAX_BILLS} patungan. Hapus yang sudah lunas dulu.`);
  const bill: SplitBill = { id, title, date: input.date, currency: input.currency, total, payer, shares };
  return validateFriendSplits(before ? bills.map(item => item.id === id ? bill : item) : [...bills, bill]);
}

export function removeFriendSplit(bills: readonly SplitBill[], id: string): SplitBill[] {
  return validateFriendSplits(bills.filter(bill => bill.id !== id));
}

/** Whether `share` of `bill` is owed between the owner and a friend, and so can be marked settled. */
export function owedShare(bill: SplitBill, share: SplitShare): boolean {
  return bill.payer === ME ? share.name !== ME : share.name === ME;
}

/** MW-196b: the transaction a settled share stands for: money in from a friend, or out to the friend who paid. */
export interface Settlement { type: 'income' | 'expense'; amount: number; currency: Currency; note: string }

/** What to put in a new transaction form for a settled share. Throws when the share is not owed or not settled. */
export function settlementFor(bill: SplitBill, name: string): Settlement {
  const share = bill.shares.find(item => item.name === name);
  if (!share || !owedShare(bill, share) || !share.settled) throw new Error('Tandai bagian itu lunas dulu sebelum mencatatnya.');
  return bill.payer === ME
    ? { type: 'income', amount: share.amount, currency: bill.currency, note: `Pelunasan patungan ${bill.title} dari ${share.name}` }
    : { type: 'expense', amount: share.amount, currency: bill.currency, note: `Pelunasan patungan ${bill.title} ke ${bill.payer}` };
}

/** Marks (or unmarks) one owed share as settled. */
export function setShareSettled(bills: readonly SplitBill[], id: string, name: string, settled: boolean): SplitBill[] {
  return validateFriendSplits(bills.map(bill => {
    if (bill.id !== id) return bill;
    const share = bill.shares.find(item => item.name === name);
    if (!share || !owedShare(bill, share)) throw new Error('Bagian itu tidak dapat ditandai.');
    return { ...bill, shares: bill.shares.map(item => item.name === name ? { ...item, settled } : item) };
  }));
}

export interface FriendBalance {
  name: string;
  currency: Currency;
  /** What the friend still owes the owner, minus what the owner still owes the friend; minor units. */
  net: number;
  open: number;
}

/** Unsettled amounts per friend and currency, friends with nothing open left out, the largest first. */
export function friendBalances(bills: readonly SplitBill[]): FriendBalance[] {
  const totals = new Map<string, FriendBalance>();
  const add = (name: string, currency: Currency, amount: number) => {
    const existing = [...totals.values()].find(item => item.currency === currency && sameName(item.name, name));
    const row = existing ?? { name, currency, net: 0, open: 0 };
    row.net += amount;
    row.open += 1;
    if (!Number.isSafeInteger(row.net)) throw new RangeError('Saldo patungan melewati batas nominal aman.');
    if (!existing) totals.set(`${currency}:${name.toLocaleLowerCase('id-ID')}`, row);
  };
  for (const bill of bills) for (const share of bill.shares) {
    if (share.settled || !owedShare(bill, share)) continue;
    if (bill.payer === ME) add(share.name, bill.currency, share.amount);
    else add(bill.payer, bill.currency, -share.amount);
  }
  return [...totals.values()].filter(row => row.net !== 0).sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name, 'id-ID'));
}
