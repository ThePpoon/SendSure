// Opens a real Chromium window with ThaiGuard loaded (branded Chrome 137+ ignores --load-extension).
//   npm run launch            -> window stays open; log in to chatgpt.com and try it
//   npm run launch -- --demo  -> also drives the demo page and saves screenshots
// Profile is kept in .profile/ so the model (Cache API) and the ChatGPT login survive restarts.
// If eval/.cache holds the model, it is served by scripts/serve-model.mjs and the extension uses that mirror.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// --demo drives the overlay, which only the E2E build exposes (production keeps its shadow root closed).
const EXT = resolve(process.argv.includes('--demo') ? '.output/chrome-mv3-e2e' : '.output/chrome-mv3');
const PROFILE = resolve('.profile');
const SHOTS = resolve(process.env.SHOTS_DIR ?? 'test-results/launch');
const MIRROR = 'http://127.0.0.1:8787/';
const demo = process.argv.includes('--demo');

if (!existsSync(`${EXT}/manifest.json`)) {
  console.error('No build found: run `npm run build` first.');
  process.exit(1);
}

let server = null;
if (existsSync('eval/.cache/openai/privacy-filter/config.json')) {
  server = spawn(process.execPath, ['scripts/serve-model.mjs'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 400));
  console.log(`[launch] model mirror ${MIRROR}`);
}

const context = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chromium',
  headless: false,
  viewport: null,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--start-maximized'],
});
const cleanup = () => {
  server?.kill();
  process.exit(0);
};
context.on('close', cleanup);
process.on('SIGINT', () => void context.close());

// Demo page: the mock ChatGPT, only at this path. Every other chatgpt.com URL is the real site.
const MOCK = readFileSync(resolve('tests/e2e/mock-chatgpt.html'), 'utf8').replace('<title>Mock ChatGPT</title>', '<title>ThaiGuard demo</title>');
await context.route('https://chatgpt.com/c/thaiguard-demo*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: MOCK }));

const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
console.log(`[launch] extension id ${extId}`);

const popup = context.pages()[0] ?? (await context.newPage());
await popup.goto(`chrome-extension://${extId}/popup.html`);
if (server) {
  await popup.evaluate(async (host) => {
    const got = await chrome.storage.local.get('settings');
    if (got.settings?.modelHost !== host) await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), modelHost: host } });
  }, MIRROR);
  await popup.reload();
}

const page = await context.newPage();
await page.goto('https://chatgpt.com/c/thaiguard-demo');
const real = await context.newPage();
await real.goto('https://chatgpt.com/');
await page.bringToFront();

if (demo) {
  mkdirSync(SHOTS, { recursive: true });
  await popup.locator('.status').filter({ hasText: /พร้อม|ไม่สำเร็จ/ }).waitFor({ timeout: 5 * 60_000 });
  await popup.setViewportSize({ width: 360, height: 820 });
  await popup.locator('.p').screenshot({ path: `${SHOTS}/1-popup.png` });
  console.log(`[launch] model: ${await popup.locator('.status').innerText()}`);

  await page.waitForSelector('thaiguard-ui', { state: 'attached' });
  await page.waitForTimeout(2500);
  // Fabricated data only.
  const text = 'ช่วยสรุปเคสนี้: ผู้ป่วย นายสมชาย ใจดี เลขบัตร 1-1037-02071-81-1 โทร 081-234-5678 ส่งผลให้ Dr. Jonathan Whitfield ด้วย';
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(text, { delay: 5 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/2-typing.png` });
  await page.keyboard.press('Enter');
  await page.locator('thaiguard-ui .tg-panel').waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/3-review.png` });
  await page.locator('thaiguard-ui').getByRole('button', { name: /^ยืนยัน/ }).click();
  await page.waitForFunction(() => document.querySelector('[data-message-author-role="assistant"]'));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/4-sent-and-reply.png` });
  const sent = await page.evaluate(() => window.__sent[0]);
  console.log(`[launch] what the AI site received:\n  ${sent}`);
  // Paste: values are replaced before the page sees them, with a toast.
  await page.locator('#prompt-textarea').click();
  await page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    document.getElementById('prompt-textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, 'ติดต่อ somchai.j@example.com หรือ 089-765-4321');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/5-paste-toast.png` });
  console.log(`[launch] screenshots in ${SHOTS}`);
}
console.log('[launch] READY — browser stays open until you close it');
