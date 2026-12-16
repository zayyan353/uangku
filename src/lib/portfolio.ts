import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, parseMoney, type Currency } from './finance';
import { formatMoneyInput } from './moneyFormatting';

/**
 * MW-203a “Portofolio”: the owner's own record of buying and selling crypto, mutual funds or shares, one holding
 * per thing owned. Uangku works out the average buy price, the money still in it, the profit or loss already taken
 * and, from the price per unit the owner types, what the rest is worth now. Nothing here moves money, records a
 * ledger transaction or fetches a price.
 *
 * Units are whole numbers of 1/100.000.000 unit (`units: 150000000` = 1,5 unit), so crypto fractions stay exact.
 * Amounts and prices are minor units of the holding's currency; `amount` is the whole sum paid for a buy (fees
 * included) or received for a sell (fees taken off).
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner decision of
 * 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until a holding is saved and is removed
 * with the last one.
 */
interface PortfolioTrade {
  id: string;
  date: string;
  side: 'buy' | 'sell';
  /** 1/100.000.000 unit, positive. */
  units: number;
  /** Minor units, positive. */
  amount: number;
}

export interface PortfolioHolding {
  id: string;
  name: string;
  currency: Currency;
  /** Price of one whole unit in minor units, as last typed, or null before one is typed. */
  price: number | null;
  /** YYYY-MM-DD the price was typed, null with no price. */
  priceAsOf: string | null;
  /** Oldest first; same-day trades keep the order they were added. */
  trades: PortfolioTrade[];
}

export const PORTFOLIO_KEY = 'uangku:portfolio:v1';
export const PORTFOLIO_LIMIT = 64 * 1024;
/** 1 unit = 100.000.000 stored units. */
const UNIT_SCALE = 100_000_000n;
const UNIT_DIGITS = 8;
const MAX_HOLDINGS = 30;
const MAX_TRADES = 300;
const MAX_NAME = 40;
const HOLDING_FIELDS = 'currency,id,name,price,priceAsOf,trades';
const TRADE_FIELDS = 'amount,date,id,side,units';

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Portofolio: ${detail}`);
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

function plainArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  return value;
}

function cleanName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name && [...name].length <= MAX_NAME && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const validId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

/** Trades in the order they count: by date, then as listed. */
function ordered(trades: readonly PortfolioTrade[]): PortfolioTrade[] {
  return trades.map((trade, index) => ({ trade, index }))
    .sort((a, b) => a.trade.date.localeCompare(b.trade.date) || a.index - b.index)
    .map(item => item.trade);
}

export interface HoldingSummary {
  /** 1/100.000.000 unit still held. */
  units: bigint;
  /** Minor units still in the holding at average cost. */
  cost: bigint;
  /** Average buy price of one unit in minor units, null with nothing held. */
  average: bigint | null;
  /** Everything paid for buys. */
  bought: bigint;
  /** Everything received for sells. */
  sold: bigint;
  /** Profit (positive) or loss of the sells, against the average cost at each sell. */
  realized: bigint;
  /** Units held times the typed price, null without a price or with nothing held. */
  value: bigint | null;
  /** value − cost, null when value is null. */
  unrealized: bigint | null;
}

const roundDiv = (top: bigint, bottom: bigint) => (top * 2n + bottom) / (bottom * 2n);

/**
 * Average-cost book of one holding. A sell takes the average cost of the units it sells out of the money still in
 * the holding. Throws when a sell is larger than what is held on its date.
 */
export function holdingSummary(holding: Pick<PortfolioHolding, 'name' | 'price' | 'trades'>): HoldingSummary {
  let units = 0n, cost = 0n, bought = 0n, sold = 0n, realized = 0n;
  for (const trade of ordered(holding.trades)) {
    const count = BigInt(trade.units), amount = BigInt(trade.amount);
    if (trade.side === 'buy') {
      units += count; cost += amount; bought += amount;
      continue;
    }
    if (count > units) throw invalid(`penjualan ${holding.name} tanggal ${trade.date} lebih banyak dari unit yang dimiliki.`);
    const removed = count === units ? cost : roundDiv(cost * count, units);
    units -= count; cost -= removed; sold += amount; realized += amount - removed;
  }
  const average = units > 0n ? roundDiv(cost * UNIT_SCALE, units) : null;
  const value = units > 0n && holding.price !== null ? roundDiv(units * BigInt(holding.price), UNIT_SCALE) : null;
  return { units, cost, average, bought, sold, realized, value, unrealized: value === null ? null : value - cost };
}

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validatePortfolio(value: unknown): PortfolioHolding[] {
  const list = plainArray(value);
  if (list.length > MAX_HOLDINGS) throw invalid(`paling banyak ${MAX_HOLDINGS} aset.`);
  const ids = new Set<string>();
  const result = list.map((entry: unknown): PortfolioHolding => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== HOLDING_FIELDS) throw invalid('isi tidak dikenal.');
    const { id, name, currency, price, priceAsOf, trades } = item;
    if (!validId(id) || ids.has(id)) throw invalid('ID aset tidak valid.');
    ids.add(id);
    if (typeof name !== 'string' || cleanName(name) !== name) throw invalid('nama aset tidak valid.');
    if (!isCurrencyCode(currency)) throw invalid(`mata uang ${String(currency)} belum didukung.`);
    if (price === null ? priceAsOf !== null : !positive(price) || typeof priceAsOf !== 'string' || !isValidDate(priceAsOf)) {
      throw invalid(`harga ${name} tidak valid.`);
    }
    const rows = plainArray(trades);
    if (rows.length > MAX_TRADES) throw invalid(`${name} punya lebih dari ${MAX_TRADES} transaksi.`);
    const tradeIds = new Set<string>();
    const checked = rows.map((row: unknown): PortfolioTrade => {
      const trade = plainRecord(row);
      if (Object.keys(trade).sort().join() !== TRADE_FIELDS) throw invalid('isi transaksi tidak dikenal.');
      const { id: tradeId, date, side, units, amount } = trade;
      if (!validId(tradeId) || tradeIds.has(tradeId)) throw invalid(`ID transaksi ${name} tidak valid.`);
      tradeIds.add(tradeId);
      if (typeof date !== 'string' || !isValidDate(date)) throw invalid(`tanggal transaksi ${name} tidak valid.`);
      if (side !== 'buy' && side !== 'sell') throw invalid(`jenis transaksi ${name} tidak valid.`);
      if (!positive(units) || !positive(amount)) throw invalid(`unit dan nominal transaksi ${name} harus bilangan bulat positif.`);
      return { id: tradeId, date, side, units, amount };
    });
    const holding: PortfolioHolding = { id, name, currency, price: price as number | null, priceAsOf: priceAsOf as string | null, trades: checked };
    holdingSummary(holding);
    return holding;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > PORTFOLIO_LIMIT) throw invalid('melewati batas 64 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializePortfolio(holdings: readonly PortfolioHolding[]): string | null {
  const checked = validatePortfolio([...holdings]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredPortfolio(raw: string | null): PortfolioHolding[] {
  if (raw === null) return [];
  if (raw.length > PORTFOLIO_LIMIT) throw new Error('Portofolio tersimpan melewati batas 64 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Portofolio tersimpan tidak dapat dibaca.'); }
  return validatePortfolio(value);
}

/**
 * Units typed the Indonesian way: a comma for the decimals (up to 8), dots only between groups of three, for
 * example “0,0125” or “1.250,5”. Returns 1/100.000.000 units, or null when the text is not such a number.
 */
export function parseUnits(text: string): number | null {
  const plain = text.trim().replace(/[\s  ]/g, '');
  const match = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,8}))?$/.exec(plain);
  if (!match) return null;
  const whole = BigInt(match[1].replaceAll('.', ''));
  const scaled = whole * UNIT_SCALE + BigInt((match[2] ?? '').padEnd(UNIT_DIGITS, '0'));
  return scaled > 0n && scaled <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(scaled) : null;
}

/** 1/100.000.000 units as Indonesian text without trailing zeros: 150000000 → “1,5”, 1250 → “0,0000125”. */
export function unitsText(units: bigint | number): string {
  const value = BigInt(units);
  const whole = value / UNIT_SCALE, fraction = (value % UNIT_SCALE).toString().padStart(UNIT_DIGITS, '0').replace(/0+$/, '');
  const grouped = new Intl.NumberFormat('id-ID').format(whole);
  return fraction ? `${grouped},${fraction}` : grouped;
}

export interface HoldingInput { name: string; currency: Currency; price: string }

export function holdingInput(holding: PortfolioHolding | undefined, currency: Currency): HoldingInput {
  if (!holding) return { name: '', currency, price: '' };
  return { name: holding.name, currency: holding.currency, price: holding.price === null ? '' : formatMoneyInput(holding.price, holding.currency) };
}

/**
 * Adds a holding (`id` not in the list) or renames it and sets its price. An empty price keeps none; a price that
 * changes is dated `today`. Throws with a message for the form.
 */
export function applyHoldingInput(holdings: readonly PortfolioHolding[], id: string, input: HoldingInput, today: string): PortfolioHolding[] {
  const name = cleanName(input.name);
  if (!name) throw new Error(`Nama: isi 1 sampai ${MAX_NAME} karakter, misalnya “Bitcoin” atau “Reksa dana pasar uang”.`);
  if (!isCurrencyCode(input.currency)) throw new Error('Mata uang belum dipilih.');
  if (!isValidDate(today)) throw new Error('Tanggal hari ini tidak valid.');
  let price: number | null = null;
  if (input.price.trim()) {
    const parsed = parseMoney(input.price, input.currency);
    if (parsed === null || parsed <= 0 || !Number.isSafeInteger(parsed)) throw new Error(`Harga sekarang per unit (${input.currency}): isi nominal positif, misalnya 1.500.000.`);
    price = parsed;
  }
  const existing = holdings.find(item => item.id === id);
  if (!existing && holdings.length >= MAX_HOLDINGS) throw new Error(`Sudah ada ${MAX_HOLDINGS} aset di portofolio. Hapus yang sudah tidak dimiliki dulu.`);
  if (existing && existing.currency !== input.currency && existing.trades.length) throw new Error('Mata uang tidak bisa diganti setelah ada transaksi.');
  const priceAsOf = price === null ? null : existing && existing.price === price ? existing.priceAsOf : today;
  const holding: PortfolioHolding = { id, name, currency: input.currency, price, priceAsOf, trades: existing?.trades ?? [] };
  return validatePortfolio(existing ? holdings.map(item => item.id === id ? holding : item) : [...holdings, holding]);
}

export interface TradeInput { date: string; side: 'buy' | 'sell'; units: string; amount: string }

/** Adds one buy or sell to the holding `holdingId`. Throws with a message for the form, also for a sell larger than what is held. */
export function addTrade(holdings: readonly PortfolioHolding[], holdingId: string, tradeId: string, input: TradeInput): PortfolioHolding[] {
  const holding = holdings.find(item => item.id === holdingId);
  if (!holding) throw new Error('Aset ini sudah tidak ada di portofolio.');
  if (!isValidDate(input.date)) throw new Error('Tanggal: pilih tanggal transaksi.');
  const units = parseUnits(input.units);
  if (units === null) throw new Error('Jumlah unit: isi angka positif, pakai koma untuk desimal, misalnya 0,0125.');
  const amount = parseMoney(input.amount, holding.currency);
  const what = input.side === 'buy' ? 'Total dibayar' : 'Total diterima';
  if (amount === null || amount <= 0 || !Number.isSafeInteger(amount)) throw new Error(`${what} (${holding.currency}): isi nominal positif, misalnya 500.000.`);
  if (holding.trades.length >= MAX_TRADES) throw new Error(`${holding.name} sudah punya ${MAX_TRADES} transaksi.`);
  const next: PortfolioHolding = { ...holding, trades: [...holding.trades, { id: tradeId, date: input.date, side: input.side, units, amount }] };
  try { holdingSummary(next); }
  catch { throw new Error(`Penjualan ini lebih banyak dari unit ${holding.name} yang kamu punya pada tanggal itu.`); }
  return validatePortfolio(holdings.map(item => item.id === holdingId ? next : item));
}

/** Removes one trade; throws when a later sell would then be larger than what is held. */
export function removeTrade(holdings: readonly PortfolioHolding[], holdingId: string, tradeId: string): PortfolioHolding[] {
  const next = holdings.map(item => item.id === holdingId ? { ...item, trades: item.trades.filter(trade => trade.id !== tradeId) } : item);
  const changed = next.find(item => item.id === holdingId);
  if (changed) {
    try { holdingSummary(changed); }
    catch { throw new Error('Transaksi ini tidak bisa dihapus karena ada penjualan sesudahnya yang memakai unitnya. Hapus penjualan itu dulu.'); }
  }
  return validatePortfolio(next);
}

export function removeHolding(holdings: readonly PortfolioHolding[], id: string): PortfolioHolding[] {
  return validatePortfolio(holdings.filter(item => item.id !== id));
}

export interface PortfolioTotal {
  currency: Currency;
  /** Holdings with units left: value at the typed price, or what is still in them when no price is typed yet. */
  value: bigint;
  /** Holdings counted at cost because no price is typed. */
  atCost: number;
}

/** What the portfolio adds to “Kekayaan bersih”, per currency. Holdings with nothing left add nothing. */
export function portfolioTotals(holdings: readonly PortfolioHolding[]): PortfolioTotal[] {
  const totals = new Map<Currency, PortfolioTotal>();
  for (const holding of holdings) {
    const summary = holdingSummary(holding);
    if (summary.units === 0n) continue;
    const total = totals.get(holding.currency) ?? { currency: holding.currency, value: 0n, atCost: 0 };
    total.value += summary.value ?? summary.cost;
    if (summary.value === null) total.atCost += 1;
    totals.set(holding.currency, total);
  }
  return [...totals.values()];
}
