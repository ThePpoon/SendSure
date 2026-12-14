import { createContext, useContext } from 'react';

/**
 * Two languages, Thai first. Thai pages live at /, English at /en/. Copy is written inline as pairs,
 * t('ไทย', 'English'), so both versions sit next to each other and can't drift apart unnoticed.
 */
export type Lang = 'th' | 'en';

export const LangContext = createContext<{ lang: Lang; path: string }>({ lang: 'th', path: '/' });

export function useLang() {
  return useContext(LangContext);
}

/** Pick the string for the current language. */
export function useT() {
  const { lang } = useLang();
  return <A, B = A>(th: A, en: B): A | B => (lang === 'th' ? th : en);
}

/** Site path ("/pricing/") → URL for a language ("/en/pricing/"). Hash links ("/#demo") work too. */
export function localize(lang: Lang, path: string): string {
  if (lang === 'th') return path;
  return path === '/' ? '/en/' : path.startsWith('/#') ? `/en/${path.slice(1)}` : `/en${path}`;
}

/** URL path ("/en/pricing/") → language and site path ("/pricing/"). */
export function parsePath(pathname: string): { lang: Lang; path: string } {
  const p = pathname.endsWith('/') ? pathname : `${pathname}/`;
  if (p === '/en/' || p.startsWith('/en/')) return { lang: 'en', path: p.slice(3) || '/' };
  return { lang: 'th', path: p };
}

export function useHref() {
  const { lang } = useLang();
  return (path: string) => localize(lang, path);
}
