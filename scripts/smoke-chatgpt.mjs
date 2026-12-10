// Smoke test on the REAL chatgpt.com (README "Smoke checklist"), in a visible Chromium window.
//   npm run build && npm run smoke:chatgpt
// Uses the same profile as `npm run launch` (.profile/), so a ChatGPT login or Cloudflare check done once is kept.
// If Cloudflare or a login page shows up, complete it in the window: the script waits up to 5 minutes.
// Every value typed is FABRICATED (checksum-valid but random Thai ID, 555-style numbers, a made-up name).
// It sends ONE test message to ChatGPT. The browser stays open at the end.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Reads the overlay, so it uses the E2E build (same code, shadow root open): npm run build -- --mode e2e
const EXT = resolve('.output/chrome-mv3-e2e');
const PROFILE = resolve('.profile');
const SHOTS = resolve(process.env.SHOTS_DIR ?? 'test-results/smoke-chatgpt');
const MIRROR = 'http://127.0.0.1:8787/';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
let step = 0;
const shot = async (page, name) => page.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, '0')}-${name}.png` }).catch(() => {});

if (!existsSync(`${EXT}/manifest.json`)) {
  console.error('No build found: run `npm run build` first.');
  process.exit(1);
}
let server = null;
if (existsSync('eval/.cache/openai/privacy-filter/config.json')) {
  server = spawn(process.execPath, ['scripts/serve-model.mjs'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 400));
}

const context = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chromium',
  headless: false,
  viewport: null,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--start-maximized'],
});
context.on('close', () => {
  server?.kill();
  process.exit(0);
});
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });

const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const popup = context.pages()[0] ?? (await context.newPage());
await popup.goto(`chrome-extension://${extId}/popup.html`);
if (server) {
  await popup.evaluate(async (host) => {
    const got = await chrome.storage.local.get('settings');
    if (got.settings?.modelHost !== host) await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), modelHost: host } });
  }, MIRROR);
}

const first = await context.newPage();
// Temporary chat: the test never lands in the account's chat history.
const START = 'https://chatgpt.com/?temporary-chat=true';
await first.goto(START, { waitUntil: 'domcontentloaded' }).catch(() => {});
console.log('\nWaiting for the ChatGPT composer — finish any Cloudflare check or login in the window (up to 20 min)…');

// Login can open new tabs or replace the page, so look at EVERY tab until one shows the composer.
let page = null;
const deadline = Date.now() + 20 * 60_000;
let lastReport = 0;
while (!page && Date.now() < deadline) {
  for (const p of context.pages()) {
    if (p.isClosed() || !p.url().startsWith('https://chatgpt.com')) continue;
    if (await p.locator('#prompt-textarea').isVisible().catch(() => false)) {
      page = p;
      break;
    }
  }
  if (page) break;
  if (Date.now() - lastReport > 30_000) {
    lastReport = Date.now();
    const hosts = context.pages().map((p) => { try { return new URL(p.url()).host || p.url(); } catch { return '?'; } });
    console.log(`      still waiting… open tabs: ${hosts.join(', ')}`);
    // Logged in on another tab but no chat tab open any more? Open one.
    if (!context.pages().some((p) => p.url().startsWith('https://chatgpt.com'))) {
      await (await context.newPage()).goto(START, { waitUntil: 'domcontentloaded' }).catch(() => {});
    }
  }
  await new Promise((r) => setTimeout(r, 2000));
}
if (!page) {
  check('ChatGPT composer #prompt-textarea found', false, 'not visible after 20 minutes');
  console.log(`\nBrowser left open.`);
  await new Promise(() => {});
}
// Make sure we are in a temporary chat even if login landed on the normal home page.
if (!page.url().includes('temporary-chat')) {
  await page.goto(START, { waitUntil: 'domcontentloaded' });
  await page.locator('#prompt-textarea').waitFor({ state: 'visible', timeout: 60_000 });
}
const logs = [];
page.on('console', (m) => {
  const t = m.text();
  if (t.includes('ThaiGuard') || m.type() === 'error') logs.push(`${m.type()}: ${t.slice(0, 200)}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 200)}`));
const composer = page.locator('#prompt-textarea');
await shot(page, 'loaded');
const tag = await composer.evaluate((el) => `${el.tagName.toLowerCase()}${el.isContentEditable ? '[contenteditable]' : ''}${el.classList.contains('ProseMirror') ? '.ProseMirror' : ''}`);
check('ChatGPT composer #prompt-textarea found', true, tag);
check('ThaiGuard overlay mounted on chatgpt.com', (await page.locator('thaiguard-ui').count()) > 0);

// The model status, so ML-dependent results are read correctly.
await popup.reload();
await popup.locator('.status').filter({ hasText: /พร้อม|ไม่สำเร็จ|กำลังโหลด|ยังไม่โหลด/ }).waitFor({ timeout: 30_000 }).catch(() => {});
console.log(`      model: ${await popup.locator('.status').innerText().catch(() => '?')}`);
await page.bringToFront();

const ID = '1-1037-02071-81-1'; // checksum-valid, random
const PHONE = '081-555-0142';
const PASTE = `ผู้ป่วย นายสมชาย ใจดี เลขบัตร ${ID} โทร ${PHONE} มีไข้สูงสามวัน`;
const textOf = () => composer.innerText();
// Start from an empty composer: a draft left in it (possibly real data) must never be part of the test.
const clearComposer = async () => {
  await composer.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
};
await clearComposer();
check('composer cleared before the test', (await textOf()).trim() === '');

// 1) Real paste (Ctrl+V with the clipboard): replaced BEFORE ChatGPT sees it
await composer.click();
await page.evaluate((t) => navigator.clipboard.writeText(t), PASTE);
await page.keyboard.press('Control+V');
await page.waitForTimeout(1500);
let t = await textOf();
await shot(page, 'after-paste');
check('paste: placeholders in the composer', /\[(THAI_ID|PHONE|PERSON)_\d+\]/.test(t), JSON.stringify(t.slice(0, 120)));
check('paste: no real values left in the composer', !t.includes('1037') && !t.includes('0142') && !t.includes('สมชาย'));

// 2) Typing more PII, then Enter: review panel must stop the send
await page.keyboard.press('End');
await page.keyboard.type(' ส่งผลให้ Dr. Jonathan Whitfield ทางไลน์ somchai_88 ด้วย', { delay: 8 });
await page.waitForTimeout(500);
const userBefore = await page.locator('[data-message-author-role="user"]').count();
const tEnter = Date.now();
await page.keyboard.press('Enter');
const pill = page.locator('thaiguard-ui .tg-pill');
await page.waitForTimeout(150);
const scanningShown = (await pill.innerText().catch(() => '')).includes('กำลังตรวจ');
const panel = page.locator('thaiguard-ui .tg-panel');
const panelShown = await panel.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false);
const panelMs = Date.now() - tEnter;
await shot(page, 'review-panel');
check('Enter: "checking" indicator shown at once', scanningShown || panelMs < 300, scanningShown ? 'pill: กำลังตรวจก่อนส่ง…' : `panel in ${panelMs} ms`);
check('Enter: review panel appears', panelShown, `${panelMs} ms after Enter`);
if (!panelShown) {
  const toasts = await page.locator('thaiguard-ui .tg-toast').allInnerTexts().catch(() => []);
  console.log(`      toasts: ${JSON.stringify(toasts)} | composer now: ${JSON.stringify((await textOf()).slice(0, 80))}`);
}
const note = await panel.locator('.tg-note').innerText().catch(() => '');
if (note) console.log(`      panel note: ${note}`);
const rows = await panel.locator('.tg-row').allInnerTexts().catch(() => []);
console.log(`      panel rows: ${JSON.stringify(rows.map((r) => r.replace(/\s+/g, ' ')))}`);
check('Enter: nothing sent while the panel is open', (await page.locator('[data-message-author-role="user"]').count()) === userBefore);

// 3) Replace and send: ChatGPT receives placeholders only
if (panelShown) {
  await panel.getByRole('button', { name: /^ยืนยัน/ }).click();
  const sent = await page
    .locator('[data-message-author-role="user"]')
    .nth(userBefore)
    .waitFor({ timeout: 20_000 })
    .then(() => true, () => false);
  await page.waitForTimeout(1500);
  await shot(page, 'sent');
  check('send: message appears in the thread', sent);
  if (sent) {
    // Read what ChatGPT stored, from its own page state, before our display-only rehydration repaints it.
    const sentText = await page.locator('[data-message-author-role="user"]').nth(userBefore).innerText();
    console.log(`      thread shows: ${JSON.stringify(sentText.slice(0, 160))}`);
    // Rehydration may already show real values in the thread; the request body is the source of truth.
  }
}

// 4) What actually went over the network: the conversation request body must contain no real values
// (captured from the next send, below). Also wait for the reply and check rehydration.
const reply = page.locator('[data-message-author-role="assistant"]').last();
const replied = await reply.waitFor({ timeout: 90_000 }).then(() => true, () => false);
await page.waitForTimeout(8000); // let the answer finish streaming
await shot(page, 'reply');
check('reply: ChatGPT answered', replied);

// 5) Network proof on a second, small message: capture the request ChatGPT sends.
let body = '';
page.on('request', (req) => {
  if (req.method() === 'POST' && /\/backend-(?:api|anon)\/.*conversation/.test(req.url())) body += req.postData() ?? '';
});
await clearComposer();
await page.evaluate((t) => navigator.clipboard.writeText(t), `อีกเบอร์ของญาติคือ 089-555-0177 ช่วยสรุปสั้นๆ`);
await page.keyboard.press('Control+V');
await page.waitForTimeout(1200);
await page.keyboard.press('Enter');
const panel2 = await panel.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false);
if (panel2) await panel.getByRole('button', { name: /^ยืนยัน/ }).click();
await page.waitForTimeout(6000);
await shot(page, 'second-send');
if (body) {
  check('network: request body has the placeholder', /PHONE_\d+/.test(body));
  check('network: request body has NO real phone', !body.includes('0177') && !body.includes('089-555'));
} else {
  check('network: conversation request captured', false, 'no POST to /backend-*/conversation seen (endpoint may have changed)');
}

// 6) Rehydration: the reply shows real values locally if it quotes a placeholder
const threadText = await page.locator('main').innerText().catch(() => '');
check('rehydrate: no raw [PHONE_n]/[PERSON_n] left visible in the thread', !/\[(PHONE|PERSON|THAI_ID)_\d+\]/.test(threadText),
  'informational: the reply may not quote any placeholder');

console.log(`\nconsole (ThaiGuard + errors): ${logs.length ? '\n  ' + logs.slice(0, 15).join('\n  ') : 'none'}`);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${SHOTS}`);
console.log('Browser left open: try it yourself, close the window to finish.');
