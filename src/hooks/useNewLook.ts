import { createContext, useContext } from 'react';

/** MW-404: whether the new look is on, for a dialog that is opened from many places. */
export const NewLookContext = createContext(false);

export const useNewLook = () => useContext(NewLookContext);
