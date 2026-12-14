import { renderToString } from 'react-dom/server';
import { App } from './app';
import type { Lang } from './i18n';
import { NOT_FOUND, ROUTES, type Route } from './routes';

/** Used only at build time by site/build.ts: renders one page to HTML. */
export async function render(route: Omit<Route, 'path'> & { path?: string }, lang: Lang): Promise<string> {
  const { default: Page } = await route.load();
  return renderToString(<App lang={lang} path={route.path ?? '/'} Page={Page} />);
}

export { NOT_FOUND, ROUTES };
