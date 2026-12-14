// Renders the website's Open Graph image (site/public/og.png, 1200×630) from the brand wordmark.
// Run after changing the brand or headline: node scripts/make-og.mjs  (needs `npx playwright install chromium`).
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const r = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const font = (p) => `data:font/woff2;base64,${readFileSync(r(p)).toString('base64')}`;
const wordmark = readFileSync(r('assets/brand/wordmark-light.svg'), 'utf8').replace('<svg', '<svg height="56" style="width:auto;display:block"');

const html = `<!doctype html><html><head><style>
@font-face { font-family: M; font-weight: 700; src: url(${font('node_modules/@fontsource/montserrat/files/montserrat-latin-700-normal.woff2')}); }
@font-face { font-family: M; font-weight: 500; src: url(${font('node_modules/@fontsource/montserrat/files/montserrat-latin-500-normal.woff2')}); }
@font-face { font-family: A; font-weight: 700; src: url(${font('node_modules/@fontsource/anuphan/files/anuphan-thai-700-normal.woff2')}); }
@font-face { font-family: A; font-weight: 500; src: url(${font('node_modules/@fontsource/anuphan/files/anuphan-thai-500-normal.woff2')}); }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: #0a0a0a; color: #fff; font-family: M, A, sans-serif; padding: 72px 80px; display: flex; flex-direction: column; justify-content: space-between;
  background-image: radial-gradient(circle at 85% 30%, rgba(255,255,255,.10), transparent 45%); }
h1 { font-size: 78px; line-height: 1.12; font-weight: 700; font-family: A, M, sans-serif; }
.chip { font-family: M; background: #fff; color: #0a0a0a; border-radius: 12px; padding: 0 .25em; font-size: .82em; }
p { font-size: 28px; font-weight: 500; color: #bdbdbd; }
</style></head><body>
<div>${wordmark}</div>
<h1>AI ควรรู้เรื่องของ <span class="chip">[PERSON_1]</span><br>แค่ไหน?</h1>
<p>Hide personal data before it reaches AI · Runs on your device</p>
</body></html>`;

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: r('site/public/og.png') });
await b.close();
console.log('wrote site/public/og.png');
