import { createContext, useContext, useState } from 'react';
import type { PlanId } from '../lib/planRows';

/** MW-372: a card shown on a page of its own starts open; among the others on the old Ringkasan it starts folded.
 *  The context says which page that is, or null when the card has none. */
export const OwnPageContext = createContext<PlanId | null>(null);

export const useOwnPage = () => useContext(OwnPageContext) !== null;

export function useFold() {
  return useState(useOwnPage());
}
