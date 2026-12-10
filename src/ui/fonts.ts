/**
 * Declares ThaiGuard's fonts on the host page so the shadow-root overlay can use them (@font-face inside a
 * shadow root is ignored). Files come from the extension (public/fonts, web-accessible), never the network.
 * Family names are prefixed so they can't collide with the page's own fonts.
 */
const STYLE_ID = 'thaiguard-fonts';
const WEIGHTS = [400, 500, 600] as const;

export function ensureFonts() {
  if (document.getElementById(STYLE_ID)) return;
  const face = (family: string, file: string, weight: number) =>
    `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:swap;` +
    `src:url('${chrome.runtime.getURL(`/fonts/${file}-${weight}-normal.woff2` as '/')}') format('woff2')}`;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = WEIGHTS.flatMap((w) => [
    face('TG Inter Tight', 'inter-tight-latin', w),
    face('TG Anuphan', 'anuphan-thai', w),
  ]).join('\n');
  (document.head ?? document.documentElement).appendChild(style);
}
