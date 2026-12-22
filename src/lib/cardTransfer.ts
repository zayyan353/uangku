import type { Currency } from './finance';

/**
 * MW-200b: what a card's "Catat …" button fills into a new transfer form. The form opens with today's date; the user
 * checks every field and saves it themselves.
 */
export interface CardTransfer {
  currency: Currency;
  /** The account the money goes to, when the card knows it. */
  toWalletId?: string;
  /** Minor units, when the card has worked one out; otherwise the user types it. */
  amount?: number;
  /** Shown as the fill's name above the form. */
  name: string;
  note: string;
  /** The first sentence of the notice above the form. */
  notice: string;
}
