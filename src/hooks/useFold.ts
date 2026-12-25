import { createContext, useContext, useState } from 'react';

/** MW-372: a card shown on a page of its own starts open; among the others on the old Ringkasan it starts folded. */
export const OwnPageContext = createContext(false);

export function useFold() {
  return useState(useContext(OwnPageContext));
}
