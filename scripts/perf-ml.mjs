// Measures what a user waits for on the AI-checked paths, in the real extension with the real model on the CPU (WASM)
// path, and whether the check finishes in time. Content is never logged: only the extension's own number-only
// timings ([sendsure:perf] lines) and the wall time from pressing Enter to the review window.
//
//   npx wxt build --mode e2e && node scripts/perf-ml.mjs [label]      -> docs/perf/<label>.json
//
// Needs the model in eval/.cache (npm run eval:ml once). All text is fabricated.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = resolve(process.env.EXT_DIR ?? '.output/chrome-mv3-e2e');
const label = process.argv[2] ?? 'run';
const CHAT = readFileSync(resolve('docs/store/mock-pages/ai-chat.html'), 'utf8');
const PDF = resolve('tests/fixtures/patient-th.pdf');
const UNIT = 'ผู้ป่วย นายสมชาย ใจดี เลขบัตร 1-1037-02071-81-1 โทร 081-555-0142 อีเมล somchai.j@example.com ติดต่อ Thaddeus Okonkwo ที่ 12 Elm Street. ';
const PROSE = 'The quarterly review covered delivery dates, supplier contracts and the plan for the next release. รายงานสรุปการประชุมประจำสัปดาห์ ทีมตกลงเลื่อนกำหนดส่งงานและติดตามผลการทดสอบระบบอีกครั้ง. ';
// n characters of ordinary prose with one block of fabricated personal data about every 1500 characters
let salt = 0; // every scenario gets its own text, so no run is answered from a cache
const text = (n) => {
  let out = `[${++salt}] `;
  while (out.length < n) out += (out.length % 1500 < PROSE.length ? UNIT : '') + PROSE;
  return out.slice(0, n);
};

const mirror = spawn(process.execPath, ['scripts/serve-model.mjs'], { env: { ...process.env, PORT: '8799' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const PROFILE = mkdtempSync(join(tmpdir(), 'perf-ml-')); // removed at the end: these are 50-100 MB each, in a RAM-backed /tmp
const context = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP huggingface.co 127.0.0.1, MAP *.huggingface.co 127.0.0.1, MAP *.hf.co 127.0.0.1'],
});
await context.route('https://chatgpt.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: CHAT }));
const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;

const popup = await context.newPage();
await popup.goto(`chrome-extension://${extId}/popup.html`);
await popup.evaluate(async () => {
  const got = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ perfDebug: true, settings: { ...(got.settings ?? {}), useMl: true, aiOfferSeen: true, modelHost: 'http://127.0.0.1:8799/' } });
});
await popup.reload();
const t0 = Date.now();
await popup.waitForFunction(() => /^พร้อม/.test(document.querySelector('.status')?.textContent ?? ''), null, { timeout: 9 * 60_000 });
const loadSeconds = (Date.now() - t0) / 1000;

const perfLines = [];
const open = async () => {
  const page = await context.newPage();
  page.on('console', (m) => { if (m.text().startsWith('[sendsure:perf]')) perfLines.push(m.text()); if (process.env.VERBOSE) console.log('   page:', m.type(), m.text().slice(0, 160)); });
  await page.goto('https://chatgpt.com/c/perf');
  await page.waitForSelector('thaiguard-ui', { state: 'attached' });
  // The content script reads the model status every 2 s: wait until it says ready (as a user's next action would).
  await page.waitForTimeout(2600);
  return page;
};
const panel = (page) => page.locator('thaiguard-ui').locator('.tg-panel');

async function viaSend(page, body) {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.insertText(body);
  const mark = perfLines.length;
  const t = Date.now();
  await page.keyboard.press('Enter');
  await panel(page).waitFor({ timeout: 60_000 });
  const wallMs = Date.now() - t;
  const note = await panel(page).locator('.tg-note').allInnerTexts().catch(() => []);
  const late = note.some((n) => /ตรวจไม่ทัน/.test(n));
  const failed = note.some((n) => /ตรวจไม่สำเร็จ/.test(n));
  await panel(page).getByRole('button', { name: /^ยกเลิก/ }).click();
  await page.locator('#prompt-textarea').evaluate((e) => (e.innerHTML = ''));
  return { wallMs, tooLate: late, failed, perf: perfLines.slice(mark) };
}
// Typed text, then a pause (as when someone reads it over), then Enter: the pre-scan has had time to finish.
async function viaSendAfterPause(page, body, pauseMs) {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.insertText(body);
  await page.waitForTimeout(pauseMs);
  const mark = perfLines.length;
  const t = Date.now();
  await page.keyboard.press('Enter');
  await panel(page).waitFor({ timeout: 60_000 });
  const wallMs = Date.now() - t;
  const note = await panel(page).locator('.tg-note').allInnerTexts().catch(() => []);
  await panel(page).getByRole('button', { name: /^ยกเลิก/ }).click();
  await page.locator('#prompt-textarea').evaluate((e) => (e.innerHTML = ''));
  return { wallMs, tooLate: note.some((n) => /ตรวจไม่ทัน/.test(n)), failed: note.some((n) => /ตรวจไม่สำเร็จ/.test(n)), perf: perfLines.slice(mark) };
}
async function viaPaste(page, body) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });
  await page.locator('#prompt-textarea').click();
  await page.evaluate((t) => navigator.clipboard.writeText(t), body);
  const mark = perfLines.length;
  const t = Date.now();
  await page.keyboard.press('Control+V');
  await panel(page).waitFor({ timeout: 60_000 });
  const wallMs = Date.now() - t;
  await panel(page).getByRole('button', { name: /^(ยกเลิก|ไม่วาง)/ }).click();
  await page.locator('#prompt-textarea').evaluate((e) => (e.innerHTML = ''));
  return { wallMs, perf: perfLines.slice(mark) };
}

const results = { label, device: 'wasm-cpu', modelLoadSeconds: loadSeconds, cores: (await popup.evaluate(() => navigator.hardwareConcurrency)), scenarios: {} };
const run = async (name, fn) => {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return true;
  const mark = perfLines.length;
  let r;
  try {
    r = await fn();
  } catch (e) {
    r = { wallMs: -1, tooLate: null, failed: true, perf: perfLines.slice(mark) };
    console.log(name.padEnd(28), 'NO REVIEW WINDOW within the wait;', String(e.message).split('\n')[0]);
    console.log('   last timings:', perfLines.slice(mark).map((l) => l.replace('[sendsure:perf] ', '')).join(' | '));
    results.scenarios[name] = { wallMs: -1, noReview: true, timings: r.perf.map((l) => l.replace('[sendsure:perf] ', '')) };
    page = await open(); // a failed scenario can leave text or a window behind: start the next one clean
    return false;
  }
  const ml = r.perf.filter((l) => l.includes('content.ml ')).map((l) => l.replace('[sendsure:perf] ', ''));
  results.scenarios[name] = { wallMs: r.wallMs, tooLate: r.tooLate ?? null, failed: r.failed ?? null, mlRoundTrip: ml };
  const rules = r.perf.filter((l) => l.includes('content.rules')).map((l) => l.split(' ')[2]).join(' ');
  console.log(name.padEnd(28), String(r.wallMs).padStart(6), 'ms', r.tooLate ? 'TOO LATE' : r.failed ? 'FAILED' : 'ok', '| ml', ml.map((l) => l.split(' ')[2]).join(' '), '| rules', rules);
  return true;
};

if (process.env.NOML) await popup.evaluate(async () => { const g = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...g.settings, useMl: false } }); });
const dense = (n) => UNIT.repeat(Math.ceil(n / UNIT.length)).slice(0, n); // ~1 finding per 25 characters: a stress case
let page = await open();
if (process.env.DENSE) {
  // Stress: one finding per ~25 characters. Meant for NOML=1 runs (the review window with hundreds of findings).
  await run('dense 2000c (~80 findings)', () => viaSend(page, dense(2000)));
  await run('dense 6000c (~240 findings)', () => viaSend(page, dense(6000)));
  await run('dense 10000c (~400 findings)', () => viaSend(page, dense(10000)));
  await run('dense 20000c (~880 findings)', () => viaSend(page, dense(20000)));
}
await run('first send, short (160c)', () => viaSend(page, text(160)));
await run('second send, short (160c)', () => viaSend(page, text(160)));
await run('send, 600 chars', () => viaSend(page, text(600)));
await run('send, 2000 chars', () => viaSend(page, text(2000)));
await run('typed 600c, pause 2s, Enter', () => viaSendAfterPause(page, text(600), 2000));
await run('typed 2000c, pause 6s, Enter', () => viaSendAfterPause(page, text(2000), 6000));
await run('paste, 2000 chars', () => viaPaste(page, text(2000)));
await run('send, 8000 chars', () => viaSend(page, text(8000)));
await run('send, 20000 chars', () => viaSend(page, text(20000)));

// First send after a fresh page load (content script just started, model already warm in the offscreen page).
page = await open();
await run('fresh page, first send 160c', () => viaSend(page, text(160)));

// A PDF attached while the AI is busy with a long text (before: the offscreen page was blocked and the PDF waited behind it).
page = await open();
await page.locator('#prompt-textarea').click();
await page.keyboard.insertText(text(6000));
await page.waitForTimeout(500); // the scan of the text has started
{
  const tp2 = Date.now();
  try {
    await page.locator('#attach').setInputFiles(PDF);
    await panel(page).waitFor({ timeout: 90_000 });
    const ms = Date.now() - tp2;
    results.scenarios['PDF attach while a 6000c scan runs'] = { wallMs: ms };
    console.log('PDF while 6000c scan runs'.padEnd(28), String(ms).padStart(6), 'ms');
  } catch {
    results.scenarios['PDF attach while a 6000c scan runs'] = { wallMs: -1, noReview: true, note: 'no review window within 90 s' };
    console.log('PDF while 6000c scan runs'.padEnd(28), 'NO REVIEW WINDOW within 90 s');
  }
}

// A PDF: text extraction + rules in the offscreen page (the AI model is not used for files).
page = await open();
const mark = perfLines.length;
const tp = Date.now();
await page.locator('#attach').setInputFiles(PDF);
await panel(page).waitFor({ timeout: 60_000 });
const pdfMs = Date.now() - tp;
results.scenarios['PDF attach (patient-th.pdf)'] = { wallMs: pdfMs, perf: perfLines.slice(mark).map((l) => l.replace('[sendsure:perf] ', '')) };
console.log('PDF attach (patient-th.pdf)'.padEnd(28), String(pdfMs).padStart(6), 'ms');

const dump = await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'PERF_DUMP' }));
results.offscreen = (dump?.offscreen ?? []).map((e) => `${e.stage} ${e.ms}ms ${JSON.stringify(e.meta)}`);
console.log('offscreen:', results.offscreen.filter((l) => /warmup/.test(l)).join(' | '));
mkdirSync('docs/perf', { recursive: true });
writeFileSync(`docs/perf/${label}.json`, JSON.stringify(results, null, 2));
console.log(`model load ${loadSeconds.toFixed(0)} s, ${results.cores} cores. wrote docs/perf/${label}.json`);
await context.close();
mirror.kill();
rmSync(PROFILE, { recursive: true, force: true });
