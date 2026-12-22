/**
 * MW-187b: which recurring expenses the owner calls a subscription, so other recurring bills (rent, installments) can
 * be told apart in the yearly total. A mark names a pattern by its wallet and merchant key, the same pair the
 * detection groups by; nothing is recorded or changed.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until a mark is saved and is removed
 * with the last one.
 */
export interface SubscriptionMark {
  walletId: string;
  /** Comparison key from `merchantKey`, as on the recurring pattern. */
  merchant: string;
}

export const SUBSCRIPTION_MARKS_KEY = 'uangku:subscription-marks:v1';
export const SUBSCRIPTION_MARKS_LIMIT = 16 * 1024;
const MAX_MARKS = 200;
const FIELDS = 'merchant,walletId';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Tanda langganan: ${detail}`);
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

const text = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
const markKey = (mark: SubscriptionMark) => JSON.stringify([mark.walletId, mark.merchant]);

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 * A mark whose pattern is no longer detected is kept: it applies again when the pattern comes back.
 */
export function validateSubscriptionMarks(value: unknown): SubscriptionMark[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_MARKS) throw invalid(`paling banyak ${MAX_MARKS} tanda.`);
  const seen = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { walletId, merchant } = item;
    if (!text(walletId, 128)) throw invalid('dompet tidak valid.');
    if (!text(merchant, 200)) throw invalid('nama tagihan tidak valid.');
    const mark = { walletId, merchant } as SubscriptionMark;
    if (seen.has(markKey(mark))) throw invalid('ada tanda ganda.');
    seen.add(markKey(mark));
    return mark;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > SUBSCRIPTION_MARKS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeSubscriptionMarks(marks: readonly SubscriptionMark[]): string | null {
  const checked = validateSubscriptionMarks([...marks]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredSubscriptionMarks(raw: string | null): SubscriptionMark[] {
  if (raw === null) return [];
  if (raw.length > SUBSCRIPTION_MARKS_LIMIT) throw new Error('Tanda langganan tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Tanda langganan tersimpan tidak dapat dibaca.'); }
  return validateSubscriptionMarks(value);
}

/** Whether a pattern of this wallet and merchant is marked. */
export function isSubscription(marks: readonly SubscriptionMark[], walletId: string, merchant: string): boolean {
  return marks.some(mark => mark.walletId === walletId && mark.merchant === merchant);
}

/** Marks or unmarks one pattern. Throws with a message for the list when the limit is reached. */
export function toggleSubscriptionMark(marks: readonly SubscriptionMark[], walletId: string, merchant: string, on: boolean): SubscriptionMark[] {
  const rest = marks.filter(mark => mark.walletId !== walletId || mark.merchant !== merchant);
  if (!on) return validateSubscriptionMarks(rest);
  if (rest.length >= MAX_MARKS) throw new Error(`Sudah ada ${MAX_MARKS} tanda langganan. Lepas salah satu dulu.`);
  return validateSubscriptionMarks([...rest, { walletId, merchant }]);
}
