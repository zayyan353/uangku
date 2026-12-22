import type { ManualAsset } from './assets';
import { debtTotals, type Debt } from './debts';
import { walletBalanceAt, type Currency, type State } from './finance';
import type { InvestmentValues } from './investmentValues';
import { portfolioTotals, type PortfolioHolding } from './portfolio';
import type { PostingContext } from './transferPostings';

/**
 * MW-184a: what the owner owns less what they owe, per currency, on `today`: the balance of every wallet (cash
 * included), the investment value typed in “Angka kebebasan finansial”, the other assets typed by hand, the portfolio (MW-203a), less what
 * is still to pay on the debts of “Utang dan cicilan”. Currencies are never converted into each other.
 *
 * Example (sample): wallets Rp10.000.000, investments Rp20.000.000, gold Rp5.000.000, debts Rp3.000.000
 * → Rp32.000.000.
 */
export interface NetWorthRow {
  currency: Currency;
  /** Sum of the wallet balances on `today`; null when one of them cannot be known (a balance check bounds it). */
  wallets: number | null;
  investments: number;
  assets: number;
  /** MW-203a: the portfolio at the typed prices, or at cost where no price is typed yet. */
  portfolio: number;
  /** Holdings counted at cost in `portfolio`. */
  portfolioAtCost: number;
  debts: number;
  /** null when `wallets` is unknown. */
  total: number | null;
}

const safe = (value: bigint): number => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Kekayaan bersih melebihi batas angka yang dapat dihitung dengan tepat.');
  return Number(value);
};

/** One row per currency that has a wallet, an investment, an asset or a debt, in that order of first appearance. */
export function netWorth(state: State, today: string, context: PostingContext | undefined, investments: InvestmentValues,
  assets: readonly ManualAsset[], debts: readonly Debt[], portfolio: readonly PortfolioHolding[] = []): NetWorthRow[] {
  const rows = new Map<Currency, { wallets: bigint | null; investments: bigint; assets: bigint; portfolio: bigint; portfolioAtCost: number; debts: bigint }>();
  const row = (currency: Currency) => {
    let found = rows.get(currency);
    if (!found) rows.set(currency, found = { wallets: 0n, investments: 0n, assets: 0n, portfolio: 0n, portfolioAtCost: 0, debts: 0n });
    return found;
  };
  for (const wallet of state.wallets) {
    const target = row(wallet.currency);
    let balance: number | null;
    try { balance = walletBalanceAt(state, wallet.id, today, context); } catch { balance = null; }
    target.wallets = target.wallets === null || balance === null ? null : target.wallets + BigInt(balance);
  }
  for (const [currency, item] of Object.entries(investments) as [Currency, { value: number }][]) row(currency).investments += BigInt(item.value);
  for (const asset of assets) row(asset.currency).assets += BigInt(asset.value);
  for (const total of portfolioTotals(portfolio)) {
    const target = row(total.currency);
    target.portfolio += total.value;
    target.portfolioAtCost += total.atCost;
  }
  for (const total of debtTotals(debts)) if (total.remaining > 0) row(total.currency).debts += BigInt(total.remaining);
  return [...rows].map(([currency, item]) => ({
    currency,
    wallets: item.wallets === null ? null : safe(item.wallets),
    investments: safe(item.investments),
    assets: safe(item.assets),
    portfolio: safe(item.portfolio),
    portfolioAtCost: item.portfolioAtCost,
    debts: safe(item.debts),
    total: item.wallets === null ? null : safe(item.wallets + item.investments + item.assets + item.portfolio - item.debts),
  }));
}
