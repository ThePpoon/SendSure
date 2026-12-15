import { useSyncExternalStore } from 'react';
import { getLang, subscribeLang, type Lang } from '../i18n';

/** Subscribes a component to language changes (call once at the top; use tr() freely below). */
export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}
