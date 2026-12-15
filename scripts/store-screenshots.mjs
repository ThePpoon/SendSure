// Chrome Web Store screenshots: the real extension (the e2e build: identical to production except that its shadow
// root is open) on two generic mock pages, 1280x800, fabricated data only. Nothing leaves this machine: the model
// host is resolved to nowhere and the pages are served from docs/store/mock-pages through request interception.
//
//   npx wxt build --mode e2e && node scripts/store-screenshots.mjs        -> docs/store/screenshots/*.png
//   STORE_LANG=en node scripts/store-screenshots.mjs                      -> docs/store/screenshots/en/*.png (English interface)
//
// The AI model: by default the shots show it loaded ("AI พร้อม"), served from eval/.cache by scripts/serve-model.mjs
// (run `npm run eval:ml` once to fill the cache). That needs a build that includes the CPU/ONNX Runtime fix.
// STORE_ML=0 turns the model off instead. EXT_DIR=<dir> screenshots another build of the extension.
//
// The mock pages answer on the real hostnames only because the extension's content script matches those hosts.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = resolve(process.env.EXT_DIR ?? '.output/chrome-mv3-e2e');
const LANG = process.env.STORE_LANG === 'en' ? 'en' : 'th';
const OUT = resolve(LANG === 'en' ? 'docs/store/screenshots/en' : 'docs/store/screenshots');
const CHAT = readFileSync(resolve('docs/store/mock-pages/ai-chat.html'), 'utf8');
const SOCIAL = readFileSync(resolve('docs/store/mock-pages/social.html'), 'utf8');
const PDF = resolve('tests/fixtures/patient-th.pdf'); // fabricated (tests/fixtures/make-pdfs.mjs)
const DOCX = resolve('tests/fixtures/referral.docx'); // fabricated (tests/fixtures/office.ts)
const SCAN = resolve('tests/fixtures/scan-th.png'); // a generated picture of fabricated data
mkdirSync(OUT, { recursive: true });

// Fabricated: the ID passes the checksum but belongs to no one; 555 numbers and example.com are fictional.
const PERSON = 'นายสมชาย ใจดี';
const THAI_ID = '1-1037-02071-81-1';
const PHONE = '081-555-0142';
const EMAIL = 'somchai.j@example.com';

const PROFILE = mkdtempSync(join(tmpdir(), 'ss-store-')); // removed at the end: these are 50-100 MB each, in a RAM-backed /tmp
const context = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  locale: 'th-TH',
  args: [
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    '--host-resolver-rules=MAP huggingface.co 127.0.0.1, MAP *.huggingface.co 127.0.0.1, MAP *.hf.co 127.0.0.1',
  ],
});
await context.route('https://chatgpt.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: CHAT }));
await context.route('https://www.facebook.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: SOCIAL }));
if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
const sw = context.serviceWorkers()[0];
const extId = new URL(sw.url()).host;
const setSetting = (patch) =>
  sw.evaluate(async (p) => {
    const got = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), ...p } });
  }, patch);
await setSetting({ lang: LANG, useOcr: true, aiOfferSeen: true });

let mirror;
if (process.env.STORE_ML === '0') {
  await sw.evaluate(async () => {
    const got = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), useMl: false, aiOfferSeen: true } });
  });
} else {
  // Local model mirror, exactly as tests/e2e/ml.spec.ts does it; Hugging Face itself is resolved to nowhere above.
  mirror = spawn(process.execPath, ['scripts/serve-model.mjs'], { env: { ...process.env, PORT: '8799' }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 600));
  const p = await context.newPage();
  await p.goto(`chrome-extension://${extId}/popup.html`);
  await p.evaluate(async (host) => {
    const got = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), useMl: true, aiOfferSeen: true, modelHost: host } });
  }, 'http://127.0.0.1:8799/');
  await p.reload();
  await p.waitForFunction(() => /^(พร้อม|Ready)/.test(document.querySelector('.status')?.textContent ?? ''), null, { timeout: 9 * 60_000 });
  console.log('model:', await p.locator('.status').innerText());
  await p.close();
}

const shot = async (page, name) => {
  await page.waitForTimeout(500); // let transitions settle
  await page.screenshot({ path: join(OUT, `${name}.png`), clip: { x: 0, y: 0, width: 1280, height: 800 } });
  console.log('wrote', name);
};
const panel = (page) => page.locator('thaiguard-ui').locator('.tg-panel');
const open = async (url) => {
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('thaiguard-ui', { state: 'attached' });
  await page.waitForTimeout(800);
  return page;
};

// 1. Review panel on an AI chat: what was found, what the AI would receive instead.
const chat = await open('https://chatgpt.com/c/demo?seed=1');
await chat.locator('#prompt-textarea').click();
await chat.keyboard.type(`ช่วยร่างข้อความติดต่อกลับถึงผู้ป่วย ${PERSON} เลขบัตรประชาชน ${THAI_ID} โทร ${PHONE} อีเมล ${EMAIL} เรื่องผลตรวจเลือด`);
await chat.keyboard.press('Enter');
await panel(chat).waitFor();
await shot(chat, '01-review');

// 2. After confirming: the chat only ever saw placeholders; pointing at one shows the real value, on our box only.
await panel(chat).getByRole('button', { name: /^(ยกเลิก|Cancel)/ }).click();
await chat.close();
const chat2 = await open('https://chatgpt.com/c/demo-2');
await chat2.locator('#prompt-textarea').click();
await chat2.keyboard.type(`ช่วยร่างข้อความติดต่อกลับถึงผู้ป่วย ${PERSON} เลขบัตรประชาชน ${THAI_ID} โทร ${PHONE} อีเมล ${EMAIL} เรื่องผลตรวจเลือด`);
await chat2.keyboard.press('Enter');
await panel(chat2).waitFor();
await panel(chat2).getByRole('button', { name: /^(ยืนยัน|Confirm)/ }).click();
await chat2.waitForFunction(() => document.querySelectorAll('[data-message-author-role="assistant"]').length >= 1);
await chat2.waitForFunction(() => CSS.highlights.get('thaiguard-rehydrated')?.size > 0);
const at = await chat2.evaluate(() => {
  const msgs = [...document.querySelectorAll('[data-message-author-role="assistant"]')];
  const node = msgs[msgs.length - 1].firstChild;
  const i = node.textContent.indexOf('[PERSON_1]');
  const r = document.createRange();
  r.setStart(node, i + 3);
  r.setEnd(node, i + 6);
  const b = r.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
});
await chat2.mouse.move(at.x - 20, at.y);
await chat2.mouse.move(at.x, at.y, { steps: 4 });
await chat2.waitForTimeout(900);
await shot(chat2, '02-placeholders');

// 3. A PDF attachment: held back before the page receives it, shown with black bars over every value.
const pdfPage = await open('https://chatgpt.com/c/demo-pdf?seed=1');
await pdfPage.locator('#attach').setInputFiles(PDF);
await panel(pdfPage).waitFor({ timeout: 30000 });
await pdfPage.waitForTimeout(2500); // pdf.js draws the page
await shot(pdfPage, '03-pdf');

// 4. Social mode: people read it, so values are partly masked, and only serious data is asked about.
const social = await open('https://www.facebook.com/');
await social.locator('#box').click();
await social.keyboard.type(`ของยังเหลืออยู่นะคะ สนใจทักมาได้เลย โทร ${PHONE} หรืออีเมล ${EMAIL}`);
await social.getByRole('button', { name: 'โพสต์' }).click();
await panel(social).waitFor();
await shot(social, '04-social');

// 6. A Word file held back: a text preview with a chip over every finding (extra, beyond the five the store shows).
const word = await open('https://chatgpt.com/c/demo-word?seed=1');
await word.locator('#attach').setInputFiles(DOCX);
await panel(word).waitFor({ timeout: 30000 });
await shot(word, '06-word');

// 7. A picture read by OCR: boxes burned over the findings (extra).
const pic = await open('https://chatgpt.com/c/demo-ocr?seed=1');
await pic.locator('#attach').setInputFiles(SCAN);
await panel(pic).waitFor({ timeout: 120000 });
await pic.waitForTimeout(2500);
await shot(pic, '07-ocr');

// 8. The welcome page and its playground, with the review window open on a made-up message (extra).
const welcome = await context.newPage();
await welcome.goto(`chrome-extension://${extId}/welcome.html`);
await welcome.getByRole('button', { name: LANG === 'en' ? 'Fill in a sample message' : 'ใส่ข้อความตัวอย่าง' }).click();
await welcome.locator('textarea.composer').press('Enter');
await welcome.locator('.tg-panel').waitFor();
await shot(welcome, '08-welcome');
await welcome.close();

// 5. The popup (what was hidden, the optional AI model, data types), as a user sees it: 380x600, top and scrolled.
// Taken last so the counters have numbers (from the runs above, fabricated data).
const popup = await context.newPage();
await popup.setViewportSize({ width: 760, height: 1200 }); // a 380x600 popup at 2x: zoomed, so the text is crisp
await popup.goto(`chrome-extension://${extId}/popup.html`);
await popup.addStyleTag({ content: 'html { zoom: 2; }' });
await popup.waitForTimeout(1500);
const topPng = await popup.screenshot();
await popup.evaluate(() => window.scrollTo(0, 1040));
await popup.waitForTimeout(300);
const lowPng = await popup.screenshot();
const staged = await context.newPage();
await staged.setViewportSize({ width: 1280, height: 800 });
const img = (b64) => `<img style="height:660px;width:auto;flex:none;border-radius:14px;box-shadow:0 18px 60px rgba(20,30,60,.22),0 0 0 1px rgba(20,30,60,.08)" src="data:image/png;base64,${b64.toString('base64')}">`;
await staged.setContent(`<html><body style="margin:0;height:800px;display:flex;gap:56px;align-items:center;justify-content:center;background:linear-gradient(135deg,#eef2ff,#f6f7f9)">${img(topPng)}${img(lowPng)}</body></html>`);
await shot(staged, '05-popup');

await context.close();
mirror?.kill();
rmSync(PROFILE, { recursive: true, force: true });
