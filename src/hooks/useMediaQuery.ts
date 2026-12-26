import { useSyncExternalStore } from 'react';

/** Whether a media query matches, for the few parts that are left out or moved and not only styled. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(changed => {
    const media = window.matchMedia(query);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, () => window.matchMedia(query).matches);
}
