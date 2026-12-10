// Renders the extension icons (public/icon/{16,32,48,128}.png) from assets/brand/logo-light.svg on a black
// rounded tile, using Playwright's Chromium (no native image tools needed).
// Why a tile: Chrome has no per-theme toolbar icon, and the bare dark mark disappears on the dark toolbar.
//   node scripts/make-icons.mjs
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';

const svg = readFileSync('assets/brand/logo-light.svg', 'utf8');
mkdirSync('public/icon', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  const radius = Math.round(size * 0.24);
  const pad = Math.max(1, Math.round(size * (size <= 16 ? 0.06 : 0.12))); // small sizes: bigger mark
  await page.setContent(
    `<body style="margin:0;background:transparent">
      <div style="width:${size}px;height:${size}px;border-radius:${radius}px;background:#0a0a0a;padding:${pad}px;box-sizing:border-box">
        ${svg.replace('<svg', '<svg width="100%" height="100%" style="display:block"')}
      </div></body>`,
  );
  await page.screenshot({ path: `public/icon/${size}.png`, omitBackground: true });
}
await browser.close();
console.log('icons written to public/icon/');
