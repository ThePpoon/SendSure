import type { ComponentType } from 'react';
import { LangContext, type Lang } from './i18n';

/** The same tree on the server (pre-render) and in the browser (hydration). */
export function App({ lang, path, Page }: { lang: Lang; path: string; Page: ComponentType }) {
  return (
    <LangContext.Provider value={{ lang, path }}>
      <Page />
    </LangContext.Provider>
  );
}
