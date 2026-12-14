import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-500.css';
import '@fontsource/anuphan/thai-600.css';
import '@fontsource/anuphan/thai-700.css';
import { App } from './app';
import { parsePath } from './i18n';
import { NOT_FOUND, findRoute } from './routes';
import './site.css';

/**
 * Finds the page for this URL, loads only its code, then hydrates the pre-rendered HTML (or renders from
 * scratch in `npm run site`, where there is none). Unknown URLs get 404.html, rendered as the Thai root.
 */
async function start() {
  const parsed = parsePath(location.pathname);
  const route = findRoute(parsed.path);
  const { lang, path } = route ? parsed : ({ lang: 'th', path: '/' } as const);
  const meta = (route ?? NOT_FOUND).meta[lang];
  document.documentElement.lang = lang;
  document.title = meta.title;
  const { default: Page } = await (route ?? NOT_FOUND).load();
  const root = document.getElementById('root')!;
  const app = <App lang={lang} path={path} Page={Page} />;
  if (root.firstElementChild) hydrateRoot(root, app);
  else createRoot(root).render(app);
  // Pre-rendered pages land at the top; jump to the #section once the content exists.
  if (location.hash) requestAnimationFrame(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView());
}

void start();
