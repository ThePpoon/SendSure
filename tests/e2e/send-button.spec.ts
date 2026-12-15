import { test as base, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * Clicking the SEND BUTTON with the mouse must be caught exactly like Enter. Reproduces a real bug: on sites that show a microphone
 * while the box is empty and render (or replace) the send button once there is text, with labels in the user's language, a click went
 * through with no review window. Each mock page differs from the others in the way real sites differ:
 *
 *  - "localised": icon-only button whose label is Thai ("ส่งพรอมต์"), so no English selector matches; the button is a microphone while
 *    the box is empty and is rebuilt on EVERY keystroke.
 *  - "pointerdown": the site sends on pointerdown, before any click.
 *  - "form": a form with a submit button that has no label at all; the site sends on the form's submit event.
 *  - "late": the button appears (and is replaced) a moment after typing, not synchronously.
 * Real mouse input is used, so the events are trusted, as they are for a person.
 */
const EXT = resolve(process.env.SENDSURE_EXT ?? '.output/chrome-mv3-e2e');
const THAI_ID = '1-1037-02071-81-1';
const PHONE = '081-234-5678';
const NAME = 'นายสมชาย ใจดี';
type Mode = 'localised' | 'pointerdown' | 'form' | 'late';

const html = (mode: Mode) => `<!doctype html><html lang="th"><head><meta charset="UTF-8"><title>mock</title>
<style>body{font-family:sans-serif;max-width:760px;margin:20px auto}#prompt-textarea{border:1px solid #aaa;min-height:60px;padding:8px;white-space:pre-wrap}#thread>div{background:#f4f4f4;margin:6px 0;padding:8px}button{width:44px;height:44px}</style></head>
<body><div id="thread"></div>
<form id="f"><div id="prompt-textarea" contenteditable="true"></div><div id="slot"></div></form>
<script>
const MODE = ${JSON.stringify(mode)};
window.__sent = []; window.__renders = 0;
const comp = document.getElementById('prompt-textarea'), slot = document.getElementById('slot'), thread = document.getElementById('thread');
function render() {
  window.__renders++;
  slot.innerHTML = ''; // the button is a NEW element every time
  const b = document.createElement('button');
  b.type = MODE === 'form' ? 'submit' : 'button';
  if (!comp.innerText.trim()) { b.setAttribute('aria-label', 'เริ่มการสนทนาด้วยเสียง'); b.textContent = '🎤'; b.className = 'mic'; }
  else { if (MODE !== 'form') b.setAttribute('aria-label', 'ส่งพรอมต์'); b.textContent = '↑'; b.className = 'go'; } // no English label, no data-testid
  slot.appendChild(b);
}
comp.addEventListener('input', () => (MODE === 'late' ? setTimeout(render, 250) : render()));
render();
function send() {
  const t = comp.innerText.trim(); if (!t) return;
  window.__sent.push(t); comp.innerHTML = ''; const d = document.createElement('div'); d.textContent = t; thread.appendChild(d); render();
}
if (MODE === 'pointerdown') slot.addEventListener('pointerdown', (e) => { if (e.target.closest('button.go')) send(); });
else if (MODE === 'form') document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); send(); });
else slot.addEventListener('click', (e) => { if (e.target.closest('button.go')) send(); });
comp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
</script></body></html>`;

for (const mode of ['localised', 'pointerdown', 'form', 'late'] as const) {
  const test = base.extend<{ context: BrowserContext; page: Page }>({
    context: async ({}, use) => {
      const profile = mkdtempSync(join(tmpdir(), 'tg-send-'));
      const context = await chromium.launchPersistentContext(profile, {
        channel: (process.env.SENDSURE_CHANNEL ?? 'chromium') as 'chromium',
        headless: true,
        args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP huggingface.co 127.0.0.1, MAP *.huggingface.co 127.0.0.1, MAP *.hf.co 127.0.0.1'],
      });
      await context.route('https://chatgpt.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html(mode) }));
      await use(context);
      await context.close();
      rmSync(profile, { recursive: true, force: true });
    },
    page: async ({ context }, use) => {
      if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
      const p = await context.newPage();
      await p.goto('https://chatgpt.com/c/send-button');
      await p.waitForSelector('thaiguard-ui', { state: 'attached' });
      await use(p);
    },
  });
  const panel = (p: Page) => p.locator('thaiguard-ui').locator('.tg-panel');
  const sent = (p: Page) => p.evaluate(() => (window as unknown as { __sent: string[] }).__sent);
  const clickGo = async (p: Page) => {
    const go = p.locator('button.go');
    await expect(go).toBeVisible({ timeout: 5000 }); // it only exists once there is text
    await p.waitForTimeout(450); // the 'late' site rebuilds it 250 ms after the last keystroke: let it settle, as a person's hand does
    const box = (await go.boundingBox())!;
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // a real mouse click: trusted events
  };

  test.describe(`send button, ${mode}`, () => {
    test('a click on the send button is caught: the review window opens and nothing is sent until it is answered', async ({ page: p }) => {
      await p.locator('#prompt-textarea').click();
      await expect(p.locator('button.mic')).toBeVisible(); // empty box: a microphone, no send button yet
      await p.keyboard.type(`โอนเงินให้ ${NAME} เลขบัตร ${THAI_ID} โทร ${PHONE} ด่วน`);
      await clickGo(p);
      await expect(panel(p)).toBeVisible({ timeout: 8000 });
      expect(await sent(p)).toEqual([]);

      await panel(p).getByRole('button', { name: /^ยืนยัน/ }).click();
      await expect.poll(() => sent(p), { timeout: 8000 }).toHaveLength(1);
      const [msg] = await sent(p);
      expect(msg).toContain('[PHONE_1]');
      expect(msg).not.toMatch(/5678|1037|สมชาย/);
      await expect(panel(p)).toHaveCount(0);
    });

    test('cancelling the review keeps the message unsent; clean text goes straight through on a click', async ({ page: p }) => {
      await p.locator('#prompt-textarea').click();
      await p.keyboard.type(`โทร ${PHONE}`);
      await clickGo(p);
      await expect(panel(p)).toBeVisible({ timeout: 8000 });
      await panel(p).getByRole('button', { name: /^ยกเลิก/ }).click();
      await p.waitForTimeout(600);
      expect(await sent(p)).toEqual([]);

      await p.locator('#prompt-textarea').evaluate((e) => (e.innerHTML = ''));
      await p.locator('#prompt-textarea').click();
      await p.keyboard.type('สรุปรายงานยอดขายไตรมาสนี้ให้หน่อย');
      await clickGo(p);
      await expect.poll(() => sent(p), { timeout: 8000 }).toEqual(['สรุปรายงานยอดขายไตรมาสนี้ให้หน่อย']); // exactly once
      await p.waitForTimeout(600);
      expect(await sent(p)).toHaveLength(1);
      await expect(panel(p)).toHaveCount(0);
    });

    test('the self-test types fabricated text, waits for the send button to appear, checks that a click is caught, clears the box and sends nothing', async ({ context, page: p }) => {
      const results = (await context.serviceWorkers()[0]!.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
        return chrome.tabs.sendMessage(tab!.id!, { type: 'TG_SELFTEST' });
      })) as Array<{ name: string; ok: boolean; detail?: string }>;
      const failed = results.filter((r) => !r.ok && r.name !== 'โมเดล AI');
      expect(failed, JSON.stringify(failed)).toEqual([]);
      expect(results.map((r) => r.name)).toContain('ดักการคลิกปุ่มส่งก่อนเว็บส่ง');
      expect(await sent(p)).toEqual([]); // never sends anything
      await expect.poll(async () => (await p.locator('#prompt-textarea').innerText()).trim()).toBe('');
      await expect(panel(p)).toHaveCount(0);
    });
  });
}
