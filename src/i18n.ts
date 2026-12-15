/**
 * The interface language of the extension (popup, review window, settings, messages). Thai is the default and
 * the source language: every string is written as `tr('ไทย', 'English')` where it is used, so the two stay side by
 * side and a missing translation cannot happen silently. The language is a setting (`settings.lang`); whoever loads the
 * settings calls setLang(). React components call useLang() once so they re-render when it changes.
 *
 * Detection results and placeholders ([PERSON_1]) are not translated: they are the product's output, not interface text.
 */
export type Lang = 'th' | 'en';
export const LANGS: Lang[] = ['th', 'en'];

let current: Lang = 'th';
const listeners = new Set<() => void>();

export const getLang = (): Lang => current;

export function setLang(lang: unknown): void {
  const next: Lang = lang === 'en' ? 'en' : 'th';
  if (next === current) return;
  current = next;
  listeners.forEach((f) => f());
}

export const tr = (th: string, en: string): string => (current === 'en' ? en : th);

export const subscribeLang = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Thai or English by the page the user is on, for text that must match the site (not used for the interface). */
export const dateLocale = (): string => (current === 'en' ? 'en-GB' : 'th-TH');
