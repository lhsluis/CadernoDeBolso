import { useSyncExternalStore } from 'react';

/** Verdadeiro enquanto a consulta de mídia vale (ex.: '(min-width: 1024px)'). */
export function useMediaQuery(consulta: string): boolean {
  return useSyncExternalStore(
    (aoMudar) => {
      const midia = window.matchMedia(consulta);
      midia.addEventListener('change', aoMudar);
      return () => midia.removeEventListener('change', aoMudar);
    },
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}
