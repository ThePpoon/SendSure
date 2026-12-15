import { test as base, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readPdf } from '../../src/files/pdf';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * Loads the E2E build of the extension (.output/chrome-mv3-e2e: identical to production except that its shadow
 * root is open, so Playwright can reach inside) into Playwright's Chromium and runs it against a mock
 * chatgpt.com page. Hugging Face is resolved to nowhere so the ML model never downloads here: these tests
 * check the rule layers and the page integration, which must work without the model.
 */
// SENDSURE_EXT points the suite at another build (npm run test:e2e:edge uses the Edge one).
const EXT = resolve(process.env.SENDSURE_EXT ?? '.output/chrome-mv3-e2e');
const MOCK = readFileSync(resolve('tests/e2e/mock-chatgpt.html'), 'utf8');

// Fabricated test data: the ID passes the checksum but belongs to no one.
const THAI_ID = '1-1037-02071-81-1';
const PHONE = '081-234-5678';
const NAME = 'นายสมชาย ใจดี';

const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'tg-e2e-')), {
      channel: (process.env.SENDSURE_CHANNEL ?? 'chromium') as 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXT}`,
        `--load-extension=${EXT}`,
        '--host-resolver-rules=MAP huggingface.co 127.0.0.1, MAP *.huggingface.co 127.0.0.1, MAP *.hf.co 127.0.0.1',
      ],
    });
    await context.route('https://chatgpt.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MOCK }),
    );
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => {
    // Wait for the service worker so the extension is fully loaded.
    if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
    const page = await context.newPage();
    await page.goto('https://chatgpt.com/c/e2e-test');
    await page.waitForSelector('thaiguard-ui', { state: 'attached' });
    await use(page);
  },
});

/** A real paste: the text goes on the clipboard and Ctrl+V inserts it, as a user would. */
async function paste(page: Page, text: string) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });
  await page.locator('#prompt-textarea').click();
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.keyboard.press('Control+V');
}

const composerText = (page: Page) => page.locator('#prompt-textarea').innerText();
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __sent: string[] }).__sent);
const panel = (page: Page) => page.locator('thaiguard-ui').locator('.tg-panel');

const confirmBtn = (page: Page) => panel(page).getByRole('button', { name: /^(ยืนยัน|ส่งโดยไม่แทนที่)/ });

const pasteBtn = (page: Page) => panel(page).getByRole('button', { name: /^(แทนที่ \d+ รายการแล้ววาง|วางโดยไม่แทนที่)/ });

test('paste: asks before the text enters the page; the chosen items go in as placeholders, and send does not ask again', async ({ page }) => {
  await paste(page, `ผู้ป่วย ${NAME} เลขบัตร ${THAI_ID} โทร ${PHONE}`);
  await expect(panel(page)).toBeVisible();
  expect(await composerText(page)).not.toContain('5678'); // nothing entered the page yet
  await expect(pasteBtn(page)).toHaveText('แทนที่ 3 รายการแล้ววาง');
  await pasteBtn(page).click();
  await expect.poll(() => composerText(page)).toContain('[THAI_ID_1]');
  expect(await composerText(page)).not.toContain('5678');

  await page.keyboard.press('Enter'); // answered once already: straight through
  await expect.poll(() => sent(page)).toHaveLength(1);
  await expect(panel(page)).toHaveCount(0);
  const [msg] = await sent(page);
  expect(msg).not.toContain('1037');
  expect(msg).not.toContain('สมชาย');
});

test('paste: "ไม่วาง" pastes nothing', async ({ page }) => {
  await paste(page, `โทร ${PHONE}`);
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'ไม่วาง' }).click();
  await expect(panel(page)).toHaveCount(0);
  expect((await composerText(page)).trim()).toBe('');
});

test('Enter: review panel, then only placeholders are sent', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โอนเงินให้ ${NAME} เบอร์ ${PHONE} ด่วน`);
  await page.keyboard.press('Enter');

  await expect(panel(page)).toBeVisible();
  expect(await sent(page)).toHaveLength(0); // nothing leaves until the user decides
  await expect(confirmBtn(page)).toHaveText('ยืนยัน แทนที่ 2 รายการและส่ง');
  await confirmBtn(page).click();

  await expect.poll(() => sent(page)).toHaveLength(1);
  const [msg] = await sent(page);
  expect(msg).toContain('[PHONE_1]');
  expect(msg).toContain('[PERSON_1]');
  expect(msg).not.toContain('5678');
  expect(msg).not.toContain('สมชาย');
});

test('send button: cancel keeps the message unsent', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`อีเมล somchai.j@example.com`);
  await page.locator('#send').click();
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(panel(page)).toBeHidden();
  expect(await sent(page)).toHaveLength(0);
  expect(await composerText(page)).toContain('somchai.j@example.com');
});

test('secret: original cannot be sent', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  // Fake key with the GitHub token shape.
  await page.keyboard.type('debug this: ghp_aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5');
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  // "Select all" off still keeps the secret: it can never be sent as it is.
  await panel(page).getByText('เลือกทั้งหมด').click();
  await expect(confirmBtn(page)).toHaveText('ยืนยัน แทนที่ 1 รายการและส่ง');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).not.toContain('ghp_');
});

test('clean text is sent without interruption', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type('ช่วยสรุปบทความเรื่องภาวะโลกร้อนให้หน่อย');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  await expect(panel(page)).toHaveCount(0);
});

test('reply: placeholders stay in the page; pointing at one shows the real value in ThaiGuard\'s own layer', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทรหา ${PHONE} ได้เลย`);
  await page.keyboard.press('Enter');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).not.toContain('5678'); // the site got the placeholder

  const reply = page.locator('[data-message-author-role="assistant"]');
  await expect(reply).toContainText('[PHONE_1]'); // the page text is never rewritten with the real value
  expect(await page.evaluate(() => document.body.innerText)).not.toContain('5678');

  const box = await reply.evaluate((el) => {
    const t = el.firstChild!;
    const i = t.textContent!.indexOf('[PHONE_1]');
    const r = document.createRange();
    r.setStart(t, i);
    r.setEnd(t, i + 9);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  // wait until ThaiGuard has marked the placeholders in the reply
  await expect.poll(() => page.evaluate(() => (CSS as unknown as { highlights: Map<string, { size: number }> }).highlights.get('thaiguard-rehydrated')?.size ?? 0)).toBeGreaterThan(0);
  await page.mouse.move(5, 5);
  await page.mouse.move(box.x, box.y, { steps: 5 }); // a real pointer glides onto the text
  const peek = page.locator('thaiguard-ui .tg-peek');
  await expect(peek).toContainText(PHONE);
});

test('edit message: a Save next to an edited message is checked too (not only the main composer)', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type('ช่วยสรุปบทความนี้หน่อย');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);

  await page.locator('.edit-btn').click();
  const box = page.locator('.edit-box');
  await box.press('End');
  await box.pressSequentially(` ติดต่อ ${NAME} โทร ${PHONE}`);
  await page.locator('.save-btn').click();
  await expect(panel(page)).toBeVisible();
  expect(await sent(page)).toHaveLength(1); // nothing saved yet
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(2);
  const edited = (await sent(page))[1]!;
  expect(edited).toContain('[PHONE_1]');
  expect(edited).not.toContain('5678');
});

test('edit message: Enter in the edit box is checked; after confirming, Enter again saves', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type('ทักทาย');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  await page.locator('.edit-btn').click();
  const box = page.locator('.edit-box');
  await box.press('End');
  await box.pressSequentially(` โทร ${PHONE}`);
  await box.press('Enter');
  await expect(panel(page)).toBeVisible();
  await confirmBtn(page).click();
  await expect(page.locator('thaiguard-ui .tg-toast', { hasText: 'กด Enter อีกครั้ง' })).toBeVisible();
  await expect.poll(() => page.locator('.edit-box').inputValue()).toContain('[PHONE_1]');
  await page.locator('.edit-box').press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(2);
  expect((await sent(page))[1]).not.toContain('5678');
});

test('page scripts cannot drive ThaiGuard: a synthetic Enter is not treated as the user', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทร ${PHONE}`);
  await page.evaluate(() =>
    document.getElementById('prompt-textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })),
  );
  await page.waitForTimeout(500);
  await expect(panel(page)).toHaveCount(0); // ThaiGuard only answers to the real user
});

test('after a send, a value the site still received is flagged (editor ignored the rewrite)', async ({ page }) => {
  await page.evaluate(() => ((window as unknown as { __sendStale: boolean }).__sendStale = true));
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทร ${PHONE}`);
  await page.keyboard.press('Enter');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).toContain(PHONE); // the stale editor sent the original
  await expect(page.locator('thaiguard-ui .tg-toast', { hasText: 'ข้อมูลจริงอาจหลุด' })).toBeVisible();
});

test('fonts: overlay uses the bundled Anuphan (Thai) and Inter Tight, served by the extension', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทร ${PHONE}`);
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.family.includes('TG') && f.status === 'loaded').map((f) => `${f.family.replace(/"/g, '')} ${f.weight}`);
  });
  expect(loaded).toEqual(expect.arrayContaining(['TG Anuphan 500', 'TG Inter Tight 500']));
  const family = await panel(page).locator('.tg-title').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family).toContain('TG Anuphan');
});

test('self-test from the popup: checks the page, never sends, leaves the composer empty', async ({ context, page }) => {
  const sw = context.serviceWorkers()[0]!;
  // Same message the popup sends, routed to the chat tab.
  const results = (await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
    return chrome.tabs.sendMessage(tab!.id!, { type: 'TG_SELFTEST' });
  })) as Array<{ name: string; ok: boolean; detail?: string }>;
  const failed = results.filter((r) => !r.ok && r.name !== 'โมเดล AI'); // the model is blocked in tests
  expect(failed, JSON.stringify(failed)).toEqual([]);
  expect(results.map((r) => r.name)).toEqual(
    expect.arrayContaining(['หาช่องพิมพ์เจอ', 'วางข้อความ → แทนที่ก่อนเว็บเห็น', 'ดักปุ่ม Enter ก่อนเว็บส่ง', 'หน้ารีวิวขึ้น']),
  );
  expect(await sent(page)).toHaveLength(0);
  expect((await composerText(page)).trim()).toBe('');
});

test('self-test refuses to touch a composer that already holds text', async ({ context, page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type('ร่างข้อความของผู้ใช้');
  const sw = context.serviceWorkers()[0]!;
  const results = (await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
    return chrome.tabs.sendMessage(tab!.id!, { type: 'TG_SELFTEST' });
  })) as Array<{ name: string; ok: boolean }>;
  expect(results.find((r) => r.name === 'ทดสอบการทำงาน')?.ok).toBe(false);
  expect(await composerText(page)).toContain('ร่างข้อความของผู้ใช้');
  expect(await sent(page)).toHaveLength(0);
});

test('ask once: items left unselected are sent as they are and never asked about again in this chat', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`ติดต่อ ${NAME} โทร ${PHONE}`);
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  await panel(page).locator('.tg-row', { hasText: PHONE }).locator('input').uncheck();
  await expect(confirmBtn(page)).toHaveText('ยืนยัน แทนที่ 1 รายการและส่ง');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  const [first] = await sent(page);
  expect(first).toContain('[PERSON_1]');
  expect(first).toContain(PHONE); // the user chose to keep it

  // Same phone again: not flagged, not asked, sent straight away.
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`เบอร์เดิม ${PHONE} นะ`);
  await page.waitForTimeout(400);
  await expect(page.locator('thaiguard-ui .tg-pill')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(2);
  await expect(panel(page)).toHaveCount(0);
});

test('Enter inside the review panel confirms it (and Enter in the composer stays blocked)', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทร ${PHONE}`);
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  await expect(confirmBtn(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).not.toContain('5678');
});

test('the pill counts each item once, matching what gets replaced', async ({ page }) => {
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`ติดต่อ ${NAME} โทร ${PHONE}`);
  await expect(page.locator('thaiguard-ui .tg-pill')).toContainText('พบข้อมูลส่วนตัว 2 รายการ');
});

test('after sending, the pill and underlines go away (the site clears the composer itself)', async ({ page }) => {
  const pill = page.locator('thaiguard-ui .tg-pill');
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`ติดต่อ ${NAME} โทร ${PHONE}`);
  await expect(pill).toContainText('พบข้อมูลส่วนตัว 2 รายการ');
  await page.keyboard.press('Enter');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  // The mock clears the composer with innerHTML = '' (no input event), as ChatGPT does after a send.
  await expect(pill).toHaveCount(0);
  const underlined = await page.evaluate(() => (CSS as unknown as { highlights: Map<string, { size: number }> }).highlights.get('thaiguard-pii')?.size ?? 0);
  expect(underlined).toBe(0);

  // Typing again starts a fresh count.
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type('อีเมล somchai.j@example.com');
  await expect(pill).toContainText('พบข้อมูลส่วนตัว 1 รายการ');
});

test('the pill also goes away when the user deletes the text, or a clean message is sent', async ({ page }) => {
  const pill = page.locator('thaiguard-ui .tg-pill');
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทร ${PHONE}`);
  await expect(pill).toBeVisible();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await expect(pill).toHaveCount(0);
});

const attached = (page: Page) => page.evaluate(() => (window as unknown as { __attached: string[] }).__attached);
const filePanel = (page: Page) => page.locator('thaiguard-ui').locator('.tg-files');
const fixture = (name: string) => readFileSync(resolve('tests/fixtures', name));

test('attachments: a PDF with personal data is held before the site gets it; "ไม่แนบไฟล์" means the site never sees it', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'referral.pdf', mimeType: 'application/pdf', buffer: fixture('patient-th.pdf') }]);
  await expect(filePanel(page)).toBeVisible({ timeout: 20_000 });
  await expect(filePanel(page)).toContainText('referral.pdf');
  await expect(filePanel(page)).toContainText('PDF 2 หน้า');
  await expect(filePanel(page)).toContainText('เลขบัตรประชาชน');
  expect(await attached(page)).toEqual([]); // neither "input" nor "change" reached the page
  await filePanel(page).getByRole('button', { name: 'ไม่แนบไฟล์' }).click();
  await expect(filePanel(page)).toHaveCount(0);
  expect(await attached(page)).toEqual([]);
  expect(await page.locator('#attach').evaluate((i: HTMLInputElement) => i.files?.length ?? 0)).toBe(0);
});

test('attachments: "วางเป็นข้อความแทน" pastes the file\'s text with placeholders instead of the file', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'patients.csv', mimeType: 'text/csv', buffer: Buffer.from(`ชื่อ,เบอร์\n${NAME},${PHONE}\n`) }]);
  await expect(filePanel(page)).toBeVisible();
  await filePanel(page).getByRole('button', { name: 'วางเป็นข้อความแทน' }).click();
  await expect.poll(() => composerText(page)).toContain('[PHONE_1]');
  const text = await composerText(page);
  expect(text).toContain('[ไฟล์ patients.csv]');
  expect(text).not.toContain('5678');
  expect(text).not.toContain('สมชาย');
  expect(await attached(page)).toEqual([]);
});

test('attachments: the preview lists each value with its page and surrounding text; unticked values stay as they are', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'referral.pdf', mimeType: 'application/pdf', buffer: fixture('patient-th.pdf') }]);
  const panelF = filePanel(page);
  await expect(panelF).toBeVisible({ timeout: 20_000 });
  const row = (value: string) => panelF.locator('.tg-frow').filter({ has: page.locator('.tg-orig', { hasText: value }) });
  // the relative's phone is on page 2, shown with the words around it
  const relative = row('089-555-0199');
  await expect(relative).toContainText('หน้า 2');
  await expect(relative.locator('.tg-ctx')).toContainText('โทร');
  await expect(row('1-1037-02071-81-1')).toContainText('[THAI_ID_1]');

  // keep the e-mail as it is
  const email = row('somchai.j@example.com');
  await email.locator('input').uncheck();
  await expect(email.locator('.tg-alias')).toHaveCSS('text-decoration-line', 'line-through');

  // the text preview shows exactly what will be pasted
  await panelF.getByRole('button', { name: /ข้อความที่ AI จะอ่านได้/ }).click();
  const preview = panelF.locator('.tg-fpreview');
  await expect(preview).toContainText('[THAI_ID_1]');
  await expect(preview).toContainText('somchai.j@example.com');
  await expect(preview).not.toContainText('1-1037-02071-81-1');

  await panelF.getByRole('button', { name: 'วางเป็นข้อความแทน' }).click();
  await expect.poll(() => composerText(page)).toContain('[THAI_ID_1]');
  const text = await composerText(page);
  expect(text).toContain('somchai.j@example.com'); // the user's choice
  expect(text).not.toContain('1037');
  expect(text).not.toContain('0199');
  expect(await attached(page)).toEqual([]);
});

test('attachments: the PDF page itself is shown with a box over each finding; clicking a finding turns to its page', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'referral.pdf', mimeType: 'application/pdf', buffer: fixture('patient-th.pdf') }]);
  const panelF = filePanel(page);
  await expect(panelF).toBeVisible({ timeout: 20_000 });
  const viewer = panelF.locator('.tg-pdf');
  await expect(viewer.locator('.tg-pdf-pages')).toHaveText('หน้า 1 / 2');
  await expect(viewer.locator('.tg-pdf-msg')).toHaveCount(0, { timeout: 15_000 }); // the page image is drawn
  // page 1: name, ID, phone, e-mail — each covered by a black box carrying its placeholder
  await expect(viewer.locator('.tg-box')).toHaveCount(4);
  await expect(viewer.locator('.tg-box-on', { hasText: 'THAI_ID_1' })).toBeVisible();
  const pixels = await viewer.locator('.tg-pdf-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! < 128) dark++;
    return { w: c.width, dark };
  });
  expect(pixels.w).toBeGreaterThan(300);
  expect(pixels.dark).toBeGreaterThan(500); // real text was rendered, not a blank page

  // unticking a value turns its box into a dashed outline (sent as is)
  const row = (value: string) => panelF.locator('.tg-frow').filter({ has: page.locator('.tg-orig', { hasText: value }) });
  await row('somchai.j@example.com').locator('input').uncheck();
  await expect(viewer.locator('.tg-box:not(.tg-box-on)')).toHaveCount(1);

  // a finding on page 2: the viewer follows it
  await row('089-555-0199').locator('.tg-orig').click();
  await expect(viewer.locator('.tg-pdf-pages')).toHaveText('หน้า 2 / 2');
  await expect(viewer.locator('.tg-box-focus')).toContainText('PHONE_2');

  // arrow keys turn pages; the old page stays up until the new one is drawn, so boxes never show on the wrong page
  await page.keyboard.press('ArrowLeft');
  await expect(viewer.locator('.tg-pdf-pages')).toHaveText('หน้า 1 / 2');
  await expect(viewer.locator('.tg-box')).toHaveCount(4);

  // zoom renders a sharper image, not a stretched one
  const px = () => viewer.locator('.tg-pdf-canvas').evaluate((c: HTMLCanvasElement) => c.width);
  const before = await px();
  await viewer.getByRole('button', { name: 'ขยาย' }).click();
  await expect(viewer.locator('.tg-pdf-zoom')).toHaveText('150%');
  await expect.poll(px, { timeout: 15_000 }).toBeGreaterThan(before * 1.3);
});

/** Bytes of the n-th file the page received. */
const receivedBytes = async (page: Page, n = 0) =>
  new Uint8Array(await page.evaluate(async (i) => Array.from(new Uint8Array(await (window as unknown as { __files: File[] }).__files[i]!.arrayBuffer())), n));

async function pdfText(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  let text = '';
  for (let n = 1; n <= doc.numPages; n++) text += (await (await doc.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('') + '\n';
  const info = (await doc.getMetadata()).info as Record<string, unknown>;
  return { text, pages: doc.numPages, info };
}

test('attachments: "ปิดข้อมูลแล้วแนบ" attaches a PDF with the values really gone (not just covered), the rest still readable', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'referral.pdf', mimeType: 'application/pdf', buffer: fixture('patient-th.pdf') }]);
  const panelF = filePanel(page);
  await expect(panelF).toBeVisible({ timeout: 20_000 });
  const row = (value: string) => panelF.locator('.tg-frow').filter({ has: page.locator('.tg-orig', { hasText: value }) });
  await row('somchai.j@example.com').locator('input').uncheck(); // the user keeps the e-mail
  await panelF.getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page), { timeout: 30_000 }).toEqual(['input-event', 'pick:referral-redacted.pdf']);

  const out = await pdfText(await receivedBytes(page));
  expect(out.pages).toBe(2);
  // the values are not in the file at all
  for (const gone of ['1-1037-02071-81-1', '1037', '081-555-0142', '089-555-0199', 'สมชาย', 'มาลี']) expect(out.text).not.toContain(gone);
  // the AI can still read the page, with placeholders where the values were
  expect(out.text).toContain('[THAI_ID_1]');
  expect(out.text).toContain('[PHONE_2]');
  expect(out.text).toContain('ไข้สูง');
  expect(out.text).toContain('somchai.j@example.com'); // the user's choice
  expect(out.info.Producer).toBe('SendSure');
});

/** Renders page 1 of a PDF in a browser page and returns the share of dark pixels inside a rectangle (PDF points, top-left origin). */
async function darkShare(page: Page, bytes: Uint8Array, rect: { x: number; y: number; w: number; h: number }) {
  const v = await page.context().newPage();
  await v.route('http://view.test/**', (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/pdf.mjs') return r.fulfill({ contentType: 'text/javascript', body: readFileSync(resolve('node_modules/pdfjs-dist/build/pdf.mjs')) });
    if (u === '/pdf.worker.mjs') return r.fulfill({ contentType: 'text/javascript', body: readFileSync(resolve('node_modules/pdfjs-dist/build/pdf.worker.mjs')) });
    if (u === '/doc.pdf') return r.fulfill({ contentType: 'application/pdf', body: Buffer.from(bytes) });
    return r.fulfill({ contentType: 'text/html', body: '<canvas id=c></canvas>' });
  });
  await v.goto('http://view.test/');
  const share = await v.evaluate(async (rc) => {
    const lib = await import('/pdf.mjs' as string);
    lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
    const doc = await lib.getDocument({ url: '/doc.pdf' }).promise;
    const pg = await doc.getPage(1);
    const vp = pg.getViewport({ scale: 2 });
    const c = document.getElementById('c') as HTMLCanvasElement;
    c.width = vp.width;
    c.height = vp.height;
    const ctx = c.getContext('2d')!;
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    const d = ctx.getImageData(Math.round(rc.x * 2), Math.round(rc.y * 2), Math.round(rc.w * 2), Math.round(rc.h * 2)).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! < 60 && d[i + 1]! < 60 && d[i + 2]! < 60) dark++;
    return dark / (d.length / 4);
  }, rect);
  await v.close();
  return share;
}

test('attachments: when the PDF splits a word (Canva-style), the black box still covers all of it', async ({ page }) => {
  // "วงศ์สวัส" and "ดิ์ชัย" are drawn as two runs with a small kerning gap, as design tools do: the text
  // comes back as "วงศ์สวัส ดิ์ชัย", so the name detector only sees half the surname.
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(readFileSync(resolve('public/fonts/pdf/thai.ttf')), { subset: false, features: { calt: false, ccmp: false, liga: false, mark: false, mkmk: false, locl: false } });
  const pg = pdf.addPage([595, 842]);
  const size = 16, y = 842 - 120;
  const head = 'ผู้จัดทำ นายธนพล วงศ์สวัส';
  pg.drawText(head, { x: 60, y, size, font });
  const tailX = 60 + font.widthOfTextAtSize(head, size) + size * 0.12;
  pg.drawText('ดิ์ชัย', { x: tailX, y, size, font });
  pg.drawText('มีหน้าที่ดูแลงานออกแบบ', { x: 60, y: y - 40, size, font });
  const bytes = await pdf.save();
  const tail = { x: tailX + 1, y: 842 - y - size * 0.55, w: font.widthOfTextAtSize('ดิ์ชัย', size) - 2, h: size * 0.5 };

  await page.locator('#attach').setInputFiles([{ name: 'portfolio.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) }]);
  const panelF = filePanel(page);
  await expect(panelF).toBeVisible({ timeout: 20_000 });
  await panelF.getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page), { timeout: 30_000 }).toEqual(['input-event', 'pick:portfolio-redacted.pdf']);
  const out = await receivedBytes(page);
  expect(await darkShare(page, out, tail)).toBeGreaterThan(0.9); // the tail of the surname is under the box
});

test('attachments: a box drawn by hand covers what the detectors missed, and its text leaves the file', async ({ page }) => {
  const fixtureBytes = new Uint8Array(fixture('patient-th.pdf'));
  const doc = await pdfjs.getDocument({ data: fixtureBytes.slice() }).promise;
  const layout = await readPdf(doc as never);
  const at = layout.text.indexOf('ไข้สูง');
  const item = layout.items.find((it) => it.s <= at && at < it.e)!;
  const [pw, ph] = layout.sizes[0]!;

  await page.locator('#attach').setInputFiles([{ name: 'referral.pdf', mimeType: 'application/pdf', buffer: fixture('patient-th.pdf') }]);
  const panelF = filePanel(page);
  await expect(panelF).toBeVisible({ timeout: 20_000 });
  const viewer = panelF.locator('.tg-pdf');
  await expect(viewer.locator('.tg-pdf-msg')).toHaveCount(0, { timeout: 15_000 });
  await viewer.getByRole('button', { name: '+ ปิดเพิ่มเอง' }).click();
  // Drag across the whole "อาการ: ไข้สูง 3 วัน" line.
  const box = (await viewer.locator('.tg-pdf-page').boundingBox())!;
  const px = (x: number, y: number) => ({ x: box.x + (x / pw) * box.width, y: box.y + (y / ph) * box.height });
  const a = px(item.x - 4, item.y - 3);
  const b = px(item.x + 220, item.y + item.h + 4);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await expect(viewer.locator('.tg-box-manual')).toHaveCount(1);
  await viewer.getByRole('button', { name: 'เสร็จ' }).click();

  await panelF.getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page), { timeout: 30_000 }).toEqual(['input-event', 'pick:referral-redacted.pdf']);
  const out = await pdfText(await receivedBytes(page));
  expect(out.text).not.toContain('ไข้สูง');
  expect(out.text).toContain('[REDACTED]');
  expect(out.text).toContain('[THAI_ID_1]'); // the found values too
});

test('attachments: a text file comes back as the same kind of file, with placeholders', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'patients.csv', mimeType: 'text/csv', buffer: Buffer.from(`ชื่อ,เบอร์\n${NAME},${PHONE}\n${NAME},${PHONE}\n`) }]);
  await expect(filePanel(page)).toBeVisible();
  await filePanel(page).getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page)).toEqual(['input-event', 'pick:patients-redacted.csv']);
  const csv = new TextDecoder().decode(await receivedBytes(page));
  expect(csv).not.toContain('5678');
  expect(csv).not.toContain('สมชาย');
  expect(csv.match(/\[PHONE_1\]/g)).toHaveLength(2);
});

test('attachments: "แนบตามเดิม" hands the file to the site exactly as picked', async ({ page }) => {
  await page.locator('#attach').setInputFiles([{ name: 'patients.csv', mimeType: 'text/csv', buffer: Buffer.from(`โทร ${PHONE}`) }]);
  await expect(filePanel(page)).toBeVisible();
  await filePanel(page).getByRole('button', { name: 'แนบตามเดิม' }).click();
  await expect.poll(() => attached(page)).toEqual(['input-event', 'pick:patients.csv']);
});

test('attachments: clean files go through after the check; images and scans are let through with a "not checked" notice', async ({ page }) => {
  await page.locator('#attach').setInputFiles([
    { name: 'report.pdf', mimeType: 'application/pdf', buffer: fixture('clean-th.pdf') },
    { name: 'scan.pdf', mimeType: 'application/pdf', buffer: fixture('scan.pdf') },
    { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('89504e47', 'hex') },
  ]);
  await expect.poll(() => attached(page), { timeout: 20_000 }).toEqual(['input-event', 'pick:report.pdf', 'pick:scan.pdf', 'pick:photo.png']);
  await expect(filePanel(page)).toHaveCount(0);
  const note = page.locator('thaiguard-ui .tg-toast', { hasText: 'ยังไม่ได้ตรวจ' });
  await expect(note).toContainText('scan.pdf');
  await expect(note).toContainText('ภาพสแกน');
});

test('attachments: a dropped file is held too, and the drop is replayed on the same spot if the user allows it', async ({ page }) => {
  await page.evaluate(([name, phone]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([`ติดต่อ ${name} โทร ${phone}`], 'contacts.txt', { type: 'text/plain' }));
    document.getElementById('dropzone')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, [NAME, PHONE]);
  await expect(filePanel(page)).toBeVisible();
  expect(await attached(page)).toEqual([]);
  await filePanel(page).getByRole('button', { name: 'แนบตามเดิม' }).click();
  await expect.poll(() => attached(page)).toEqual(['drop:contacts.txt']);
});

test('new chat: after the site gives the chat its id, placeholders in the reply can still be revealed', async ({ page }) => {
  await page.goto('https://chatgpt.com/'); // a brand-new chat has no id yet
  await page.waitForSelector('thaiguard-ui', { state: 'attached' });
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`โทรหา ${PHONE} ได้เลย`);
  await page.keyboard.press('Enter');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  // ChatGPT moves to /c/<id> right after the first send, without reloading the page.
  await page.evaluate(() => history.pushState({}, '', '/c/assigned-after-first-send'));
  await page.evaluate(() => {
    const bot = document.createElement('div');
    bot.dataset.messageAuthorRole = 'assistant';
    bot.textContent = 'ได้เลย จะโทรหา [PHONE_1] ให้';
    document.getElementById('thread')!.appendChild(bot);
  });
  await expect
    .poll(() => page.evaluate(() => (CSS as unknown as { highlights: Map<string, { size: number }> }).highlights.get('thaiguard-rehydrated')?.size ?? 0))
    .toBeGreaterThan(1); // the echo reply plus the new one
  // and the same phone in the next message gets the same placeholder (one map for the whole chat)
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type(`ย้ำอีกครั้ง ${PHONE}`);
  await page.keyboard.press('Enter');
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(2);
  expect((await sent(page))[1]).toContain('[PHONE_1]');
});

test('organisation rules: added on the options page, applied in the chat at once (block + allow-list)', async ({ context, page }) => {
  const sw = context.serviceWorkers()[0]!;
  const extId = new URL(sw.url()).host;
  const opts = await context.newPage();
  await opts.goto(`chrome-extension://${extId}/options.html`);
  await expect(opts.getByRole('heading', { name: 'ข้อมูลขององค์กร' })).toBeVisible();

  // A code-name rule from the template, marked "never send the original" by the template itself.
  await opts.getByRole('button', { name: /ชื่อโครงการลับ/ }).click();
  await opts.locator('.card textarea').first().fill('Project Falcon');
  // The company's own hotline is not a secret.
  await opts.getByLabel('รายการที่ไม่ต้องถาม').fill('02-123-4567');
  // Live tester shows the rule working before the user even goes to the chat.
  await opts.getByLabel('ข้อความทดลอง').fill('งาน Project Falcon โทร 02-123-4567');
  await expect(opts.locator('.found')).toContainText('ชื่อโครงการลับ');
  await expect(opts.locator('.found')).not.toContainText('02-123-4567');
  await expect(opts.getByRole('status')).toContainText('บันทึกแล้ว');

  await page.bringToFront();
  await page.locator('#prompt-textarea').click();
  await page.keyboard.type('สรุป project falcon ให้หน่อย ถ้าติดขัดโทร 02-123-4567');
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  const row = panel(page).locator('.tg-row', { hasText: 'falcon' });
  await expect(row).toContainText('ชื่อโครงการลับ');
  await expect(row.locator('input')).toBeDisabled(); // block: cannot be unticked
  await expect(panel(page).locator('.tg-row')).toHaveCount(1); // the hotline is not asked about
  await confirmBtn(page).click();
  await expect.poll(() => sent(page)).toHaveLength(1);
  const [msg] = await sent(page);
  expect(msg).toContain('[PROJECT_1]');
  expect(msg).not.toMatch(/falcon/i);
  expect(msg).toContain('02-123-4567');
});

test('English interface: the review window, its buttons and the popup follow the language setting; placeholders do not change', async ({ context, page }) => {
  const sw = context.serviceWorkers()[0]!;
  await sw.evaluate(async () => {
    const got = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), lang: 'en' } });
  });
  await page.waitForTimeout(500);
  await paste(page, `Patient ${NAME} ID ${THAI_ID} phone ${PHONE}`);
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('.tg-title')).toHaveText('3 items of personal data found');
  await expect(panel(page).getByText('Select all')).toBeVisible();
  await expect(panel(page).getByText('What will be pasted')).toBeVisible();
  const row = panel(page).locator('.tg-row, li').filter({ hasText: THAI_ID }).first();
  await expect(row).toContainText('Thai ID number');
  await expect(panel(page).getByRole('button', { name: 'Replace 3 and paste' })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Replace 3 and paste' }).click();
  await expect.poll(() => composerText(page)).toContain('[THAI_ID_1]'); // placeholders are product output, not interface text
  expect(await composerText(page)).not.toContain('5678');

  const extId = new URL(sw.url()).host;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.getByText('Data types')).toBeVisible();
  await expect(popup.locator('select#lang')).toHaveValue('en');
  await popup.locator('select#lang').selectOption('th');
  await expect(popup.getByText('ประเภทข้อมูล')).toBeVisible();
});

test('new install: the AI model is off, nothing downloads, and the popup offers it once (about 0.9 GB)', async ({ context, page }) => {
  void page;
  const sw = context.serviceWorkers()[0]!;
  const extId = new URL(sw.url()).host;
  const popup = await context.newPage();
  const hf: string[] = [];
  context.on('request', (r) => /huggingface|hf\.co/.test(r.url()) && hf.push(r.url()));
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  const card = popup.locator('section.offer');
  await expect(card).toBeVisible();
  await expect(card).toContainText('0.9 GB');
  await expect(card).toContainText('ครั้งเดียว');
  await expect(popup.locator('.status')).toHaveText('ยังไม่โหลด'); // the model has not started
  expect(await popup.locator('label.opt', { hasText: 'ใช้โมเดล AI ช่วยตรวจ' }).locator('input').isChecked()).toBe(false);
  expect(hf).toEqual([]);

  await card.getByRole('button', { name: 'ไว้ทีหลัง' }).click();
  await expect(card).toHaveCount(0);
  await popup.reload();
  await expect(popup.locator('section.offer')).toHaveCount(0); // one-time: it does not come back
  expect(await popup.locator('label.opt', { hasText: 'ใช้โมเดล AI ช่วยตรวจ' }).locator('input').isChecked()).toBe(false);
  expect(hf).toEqual([]);

  // Turning it on from the offer card: reset the flag as a new install would have it, then accept.
  await popup.evaluate(async () => {
    const got = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(got.settings as Record<string, unknown>), aiOfferSeen: false, useMl: false } });
  });
  await popup.reload();
  await popup.locator('section.offer').getByRole('button', { name: /^เปิดโมเดล AI/ }).click();
  await expect(popup.locator('section.offer')).toHaveCount(0);
  await expect.poll(() => popup.evaluate(async () => ((await chrome.storage.local.get('settings')).settings as { useMl: boolean }).useMl)).toBe(true);
});

test('popup: "this week" shows what was hidden by day, type and site, from counts alone', async ({ context, page }) => {
  void page;
  const sw = context.serviceWorkers()[0]!;
  const extId = new URL(sw.url()).host;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.locator('section.week')).toHaveCount(0); // nothing yet: no empty card
  const now = Date.now();
  await popup.evaluate(async (t) => {
    const e = (ago: number, site: string, counts: Record<string, number>, action = 'redacted') => ({ ts: t - ago * 86_400_000 + 1000 - 60_000, site, trigger: 'send', action, counts, usedMl: false });
    await chrome.storage.local.set({
      audit: [e(0, 'chatgpt', { PHONE: 2, EMAIL: 1 }), e(1, 'claude', { THAI_ID: 1 }), e(2, 'chatgpt', { PHONE: 1 }), e(0, 'chatgpt', { PERSON: 4 }, 'sent_original'), e(20, 'chatgpt', { PHONE: 50 })],
    });
  }, now);
  await popup.reload();
  const week = popup.locator('section.week');
  await expect(week).toBeVisible();
  await expect(week.locator('.wd')).toHaveCount(7);
  await expect(week.locator('.week-list li', { hasText: 'เบอร์โทรศัพท์' })).toContainText('3');
  await expect(week.locator('.week-list li', { hasText: 'ChatGPT' })).toContainText('4'); // 3 phone + 1 email, the 20-day-old entry excluded
  await expect(week.locator('.week-list li', { hasText: 'Claude' })).toContainText('1');
  await expect(week).toContainText('ส่งตามจริงโดยเลือกเอง 4 รายการ');
  await expect(week).toContainText('นับเท่านั้น ไม่เก็บเนื้อหา');
  expect(await week.innerText()).not.toMatch(/\d{3}-\d{3}-\d{4}|@/); // no values, ever

  // Switch to English: the same card follows the language.
  await popup.locator('select#lang').selectOption('en');
  await expect(week).toContainText('This week');
  await expect(week).toContainText('By site');
});

const setSettings = (context: BrowserContext, patch: Record<string, unknown>) =>
  context.serviceWorkers()[0]!.evaluate(async (p) => {
    const got = await chrome.storage.local.get('settings');
    // A complete settings object, as the extension itself writes it (a partial one would look like an old install).
    await chrome.storage.local.set({ settings: { useMl: false, aiOfferSeen: true, version: 3, ...(got.settings as Record<string, unknown> | undefined), ...p } });
  }, patch);

test('pause: nothing is asked while paused, the page says so all the time, resuming brings protection back', async ({ context, page }) => {
  await setSettings(context, { pausedUntil: Date.now() + 10 * 60_000 });
  const bar = page.locator('thaiguard-ui').locator('.tg-paused');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('SendSure หยุดชั่วคราว');
  await expect(bar).toContainText('นาที');

  await paste(page, `โทร ${PHONE}`);
  await page.waitForTimeout(400);
  await expect(panel(page)).toHaveCount(0); // not asked
  expect(await composerText(page)).toContain(PHONE); // went in as typed: that is what pausing means
  await page.locator('#prompt-textarea').evaluate((e) => (e.innerHTML = ''));

  const badge = await context.serviceWorkers()[0]!.evaluate(() => chrome.action.getBadgeText({}));
  expect(badge).toBe('II');

  await bar.getByRole('button', { name: 'เปิดต่อ' }).click();
  await expect(bar).toHaveCount(0);
  await paste(page, `โทร ${PHONE}`);
  await expect(panel(page)).toBeVisible(); // asked again
  await expect(context.serviceWorkers()[0]!.evaluate(() => chrome.action.getBadgeText({}))).resolves.toBe('');
});

test('pause: a timed pause ends by itself, with no one touching anything', async ({ context, page }) => {
  await setSettings(context, { pausedUntil: Date.now() + 2500 });
  const bar = page.locator('thaiguard-ui').locator('.tg-paused');
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('thaiguard-ui').getByText('SendSure กลับมาปกป้องแล้ว')).toBeVisible();
  await paste(page, `โทร ${PHONE}`);
  await expect(panel(page)).toBeVisible();
});

test('per-site switch: off on this site means unasked and clearly shown, other sites are not affected', async ({ context, page }) => {
  const extId = new URL(context.serviceWorkers()[0]!.url()).host;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.locator('details.sites summary').click();
  const chatgptSwitch = popup.locator('details.sites label.opt', { hasText: 'ChatGPT' }).locator('input');
  await chatgptSwitch.click();
  await expect(chatgptSwitch).not.toBeChecked();
  const bar = page.locator('thaiguard-ui').locator('.tg-paused');
  await expect(bar).toContainText('SendSure ปิดบนเว็บนี้');
  await paste(page, `โทร ${PHONE}`);
  await page.waitForTimeout(400);
  await expect(panel(page)).toHaveCount(0);
  await page.locator('#prompt-textarea').evaluate((e) => (e.innerHTML = ''));
  expect(await popup.evaluate(async () => ((await chrome.storage.local.get('settings')).settings as { siteOff: string[] }).siteOff)).toEqual(['chatgpt']);
  await chatgptSwitch.click();
  await expect(chatgptSwitch).toBeChecked();
  await expect(bar).toHaveCount(0);
  await paste(page, `โทร ${PHONE}`);
  await expect(panel(page)).toBeVisible();
});

test('popup: pause 10 min and resume buttons; the keyboard shortcut is declared in the manifest', async ({ context, page }) => {
  void page;
  const sw = context.serviceWorkers()[0]!;
  const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
  expect((manifest as { commands?: Record<string, { suggested_key?: { default?: string } }> }).commands?.['toggle-protection']?.suggested_key?.default).toBe('Alt+Shift+S');
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
  await popup.getByRole('button', { name: 'หยุด 10 นาที' }).click();
  await expect(popup.locator('.quick')).toContainText('หยุดชั่วคราว · เหลือ');
  await expect(popup.locator('label.on')).toContainText('หยุดชั่วคราว');
  await popup.getByRole('button', { name: 'เปิดต่อ' }).click();
  await expect(popup.locator('.quick')).toContainText('ปกป้องอยู่');
});

test('realistic replacements: made-up values go in, the same value keeps the same one, nothing is asked twice, hover shows the real value', async ({ context, page }) => {
  await setSettings(context, { replaceStyle: 'realistic' });
  await page.waitForTimeout(400);
  await paste(page, `ผู้ป่วย ${NAME} เลขบัตร ${THAI_ID} โทร ${PHONE} ติดต่อ ${PHONE} อีกครั้ง`);
  await expect(panel(page)).toBeVisible();
  // The review shows exactly what would be written, made-up values and no [TAG]s.
  const preview = await panel(page).locator('.tg-preview').innerText();
  expect(preview).not.toMatch(/\[[A-Z_]+_\d+\]/);
  expect(preview).not.toContain('5678');
  await pasteBtn(page).click();

  const typed = await composerText(page);
  expect(typed).not.toMatch(/สมชาย|1037|5678/);
  expect(typed).not.toMatch(/\[[A-Z_]+_\d+\]/);
  const phones = typed.match(/08\d-555-01\d\d/g) ?? [];
  expect(phones).toHaveLength(2);
  expect(phones[0]).toBe(phones[1]); // the same real number, the same made-up number
  const fakeId = typed.match(/0-\d{4}-\d{5}-\d{2}-\d/)?.[0];
  expect(fakeId).toBeTruthy();

  // What we wrote is ours: the live count does not flag it, and Enter sends without asking again.
  await page.waitForTimeout(600);
  await expect(page.locator('thaiguard-ui').locator('.tg-pill')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  await expect(panel(page)).toHaveCount(0);
  const [msg] = await sent(page);
  expect(msg).not.toMatch(/สมชาย|1037|5678/);

  // The mock "AI" echoes what it received. Pointing at its made-up name shows the real one in our own box.
  const fakeName = msg!.match(/นาย[ก-๙]+ [ก-๙]+/)?.[0];
  expect(fakeName).toBeTruthy();
  await expect.poll(() => page.evaluate(() => (CSS as unknown as { highlights: Map<string, { size: number }> }).highlights.get('thaiguard-rehydrated')?.size ?? 0)).toBeGreaterThan(0);
  const at = await page.evaluate((name) => {
    const bots = [...document.querySelectorAll('[data-message-author-role="assistant"]')];
    const node = bots[bots.length - 1]!.firstChild!;
    const i = node.textContent!.indexOf(name);
    const r = document.createRange();
    r.setStart(node, i + 2);
    r.setEnd(node, i + 5);
    const b = r.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, fakeName!);
  await page.mouse.move(at.x - 15, at.y);
  await page.mouse.move(at.x, at.y, { steps: 3 });
  await expect(page.locator('thaiguard-ui').locator('.tg-peek')).toContainText(NAME.replace('นาย', ''));
  expect(await page.evaluate(() => document.body.innerText)).not.toContain('5678'); // never written into the page
});

test('settings: the replacement style is explained, and tags are the default', async ({ context, page }) => {
  void page;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(context.serviceWorkers()[0]!.url()).host}/popup.html`);
  const select = popup.locator('select#style');
  await expect(select).toHaveValue('tag');
  await expect(popup.locator('.opts')).toContainText('[TAG] (ค่าเริ่มต้น)');
  await select.selectOption('realistic');
  await expect(popup.locator('.opts')).toContainText('ค่าปลอมที่หน้าตาเหมือนจริง');
  await expect(popup.locator('.opts')).toContainText('ไฟล์ยังใช้ [TAG]');
});

test('right-click "check selected text": a window shows what would be found, with a redacted copy; the text is never put in a URL and is read once', async ({ context, page }) => {
  void page;
  const sw = context.serviceWorkers()[0]!;
  const extId = new URL(sw.url()).host;
  expect(((await sw.evaluate(() => chrome.runtime.getManifest())) as { permissions: string[] }).permissions).toContain('contextMenus');

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  const opened = context.waitForEvent('page');
  await popup.evaluate((t) => chrome.runtime.sendMessage({ type: 'CHECK_SELECTION', text: t }), `ผู้ป่วย ${NAME} เลขบัตร ${THAI_ID} โทร ${PHONE} อีเมล somchai.j@example.com`);
  const check = await opened;
  await check.waitForURL(/check\.html/);
  await check.waitForLoadState();
  expect(check.url()).not.toMatch(/สมชาย|1037|5678|%E0%B8/); // nothing of the text in the address
  expect(check.url()).toMatch(/check\.html#check%3A/);

  await expect(check.locator('h1')).toHaveText('พบข้อมูลส่วนตัว 4 รายการ');
  await expect(check.locator('.found li')).toHaveCount(4);
  await expect(check.locator('.found li', { hasText: 'เลขบัตรประชาชน' })).toContainText(THAI_ID);
  const result = check.locator('#result');
  await expect(result).toHaveValue(/\[THAI_ID_1\]/);
  expect(await result.inputValue()).not.toMatch(/สมชาย|1037|5678|somchai/);

  // The window read it once: the key is gone from session storage.
  expect(await check.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith('check:')))).toEqual([]);

  // Untick one finding: that value stays in the copy. Partial masks and realistic values are available too.
  await check.locator('.found li', { hasText: 'อีเมล' }).locator('input').uncheck();
  await expect(result).toHaveValue(/somchai\.j@example\.com/);
  await check.locator('#mode').selectOption('mask');
  await expect(result).toHaveValue(/xxx-xxx-5678/);
  await check.locator('#mode').selectOption('realistic');
  await expect(result).toHaveValue(/08\d-555-01\d\d/);
  await check.locator('#mode').selectOption('tag');

  // Capture what is handed to the clipboard (reading the clipboard back needs a permission an extension page cannot be granted here).
  await check.evaluate(() => {
    const orig = navigator.clipboard.writeText.bind(navigator.clipboard);
    (window as unknown as { __copied: string | null }).__copied = null;
    navigator.clipboard.writeText = async (t: string) => {
      (window as unknown as { __copied: string }).__copied = t;
      await orig(t).catch(() => {});
    };
  });
  await check.getByRole('button', { name: 'คัดลอกข้อความที่ปิดข้อมูลแล้ว' }).click();
  await expect(check.getByRole('button', { name: 'คัดลอกแล้ว' })).toBeVisible();
  expect(await check.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(await result.inputValue());
});

test('right-click check: clean text says so, and a window opened without text says it is gone', async ({ context, page }) => {
  void page;
  const extId = new URL(context.serviceWorkers()[0]!.url()).host;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  const opened = context.waitForEvent('page');
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'CHECK_SELECTION', text: 'รายงานยอดขายไตรมาส 3 เพิ่มขึ้น 8 เปอร์เซ็นต์' }));
  const clean = await opened;
  await clean.waitForURL(/check\.html/);
  await expect(clean.locator('h1')).toHaveText('ไม่พบข้อมูลส่วนตัว');
  await expect(clean.locator('#result')).toHaveCount(0);

  const gone = await context.newPage();
  await gone.goto(`chrome-extension://${extId}/check.html#check%3Anope`);
  await expect(gone.locator('main')).toContainText('ไม่พบข้อความที่เลือก');
});

test('welcome playground: paste, review, placeholders and the real value on hover, all in a pretend chat with made-up data', async ({ context, page }) => {
  void page;
  const extId = new URL(context.serviceWorkers()[0]!.url()).host;
  const w = await context.newPage();
  const requests: string[] = [];
  w.on('request', (r) => !r.url().startsWith('chrome-extension://') && !r.url().startsWith('data:') && requests.push(r.url()));
  await w.goto(`chrome-extension://${extId}/welcome.html`);
  await expect(w.locator('h1')).toHaveText('ยินดีต้อนรับสู่ SendSure');

  // Paste: asked before it enters the box, exactly like on a real site.
  await w.getByRole('button', { name: 'ใส่ข้อความตัวอย่าง' }).click();
  const sample = await w.locator('textarea.composer').inputValue();
  expect(sample).toContain(THAI_ID);
  await w.locator('textarea.composer').fill('');
  await w.locator('textarea.composer').evaluate((el, text) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, sample);
  const review = w.locator('.tg-panel');
  await expect(review).toBeVisible();
  await expect(review.locator('.tg-title')).toHaveText('พบข้อมูลส่วนตัว 4 รายการ');
  expect(await w.locator('textarea.composer').inputValue()).toBe(''); // nothing entered the box yet
  await review.getByRole('button', { name: /^แทนที่ 4 รายการแล้ววาง/ }).click();
  await expect(w.locator('textarea.composer')).toHaveValue(/\[THAI_ID_1\]/);
  expect(await w.locator('textarea.composer').inputValue()).not.toMatch(/สมชาย|1037|0142/);

  // Send: the pretend chat shows placeholders, and pointing at one shows the real value.
  await w.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(w.locator('.bubble.user')).toContainText('[PERSON_1]');
  await expect(w.locator('.bubble.ai')).toContainText('[PHONE_1]');
  const ph = w.locator('.bubble.ai .ph', { hasText: '[PERSON_1]' }).first();
  await expect(ph).toHaveAttribute('data-real', 'สมชาย ใจดี');
  await expect(w.locator('.steps li.on')).toHaveCount(3);

  // Nothing left the page: only the extension's own files were requested.
  expect(requests).toEqual([]);

  // English and the realistic style work here too.
  await w.locator('select.lang').selectOption('en');
  await expect(w.locator('h1')).toHaveText('Welcome to SendSure');
});

test('welcome playground: Enter on a message with data asks first, and cancelling sends nothing', async ({ context, page }) => {
  void page;
  const w = await context.newPage();
  await w.goto(`chrome-extension://${new URL(context.serviceWorkers()[0]!.url()).host}/welcome.html`);
  await w.getByRole('button', { name: 'ใส่ข้อความตัวอย่าง' }).click();
  await w.locator('textarea.composer').press('Enter');
  await expect(w.locator('.tg-panel')).toBeVisible();
  await w.locator('.tg-panel').getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(w.locator('.bubble')).toHaveCount(0);
  await expect(w.locator('textarea.composer')).not.toHaveValue('');
});

// ---------------------------------------------------------------------------------- Word and Excel attachments

const OFFICE_MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OFFICE_MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The row of one finding in the file review, found by its value (not by the text around it, which neighbours share). */
const valueRow = (page: Page, value: string) => filePanel(page).locator('.tg-frow').filter({ has: page.locator('.tg-orig', { hasText: new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });

/** The bytes of the first file the mock page received, as the site would see them. */
const receivedFile = async (page: Page, i = 0) =>
  Buffer.from(
    await page.evaluate(async (n) => {
      const f = (window as unknown as { __files: File[] }).__files[n]!;
      return { name: f.name, bytes: Array.from(new Uint8Array(await f.arrayBuffer())) };
    }, i).then((r) => r.bytes),
  );

test('Word: the file is held, the review shows a text preview with chips, and "hide and attach" gives a .docx with the values gone and the formatting intact', async ({ page }) => {
  const { makeDocx } = await import('../fixtures/office');
  const { default: JSZip } = await import('jszip');
  await page.locator('#attach').setInputFiles({ name: 'referral.docx', mimeType: OFFICE_MIME_DOCX, buffer: Buffer.from(await makeDocx()) });
  await expect(filePanel(page)).toBeVisible();
  expect(await attached(page)).toEqual([]); // the site has received nothing yet
  await expect(filePanel(page)).toContainText('referral.docx');
  await expect(filePanel(page)).toContainText('Word');
  await expect(filePanel(page).locator('.tg-otext')).toContainText('ชื่อผู้ป่วย'); // the document's own text
  await expect(filePanel(page).locator('.tg-ochip.on', { hasText: '[PHONE_1]' })).toHaveCount(1); // a chip over the phone number
  await expect(valueRow(page, '089-555-0199')).toContainText('หัวกระดาษ'); // where: the header
  await expect(valueRow(page, '081-555-0142')).toContainText('ย่อหน้า 3');

  // Untick the email: it stays in the copy (the user's choice), everything else goes.
  await valueRow(page, 'somchai.j@example.com').locator('input').uncheck();
  await expect(filePanel(page).locator('.tg-ochip:not(.on)', { hasText: 'somchai.j@example.com' })).toHaveCount(1); // the chip turns into an outline
  await filePanel(page).getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page)).toContain('pick:referral-redacted.docx');

  const zip = await JSZip.loadAsync(await receivedFile(page));
  const xml = await zip.file('word/document.xml')!.async('string');
  expect(xml).not.toMatch(/081-555|1-1037|สมชาย/);
  expect(xml).toContain('somchai.j@example.com');
  expect(xml).toMatch(/\[PHONE_1\]/);
  expect(xml).toContain('<w:rPr><w:b/></w:rPr>');
  expect(await zip.file('word/header1.xml')!.async('string')).not.toContain('089-555-0199');
  expect(await zip.file('docProps/core.xml')!.async('string')).not.toMatch(/Somchai|Malee/);
});

test('Excel: numbers and cells are checked, and the .xlsx that arrives has the values gone and the sheet intact', async ({ page }) => {
  const { makeXlsx } = await import('../fixtures/office');
  const { default: JSZip } = await import('jszip');
  await page.locator('#attach').setInputFiles({ name: 'patients.xlsx', mimeType: OFFICE_MIME_XLSX, buffer: Buffer.from(await makeXlsx()) });
  await expect(filePanel(page)).toBeVisible();
  await expect(filePanel(page)).toContainText('Excel');
  await expect(valueRow(page, '1103702071811')).toContainText('Patients!C2');
  await expect(valueRow(page, 'somchai.j@example.com')).toContainText('ข้อความที่ไม่แสดงในตาราง'); // text left behind in the file
  await filePanel(page).getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page)).toContain('pick:patients-redacted.xlsx');
  const zip = await JSZip.loadAsync(await receivedFile(page));
  const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  const strings = await zip.file('xl/sharedStrings.xml')!.async('string');
  expect(sheet + strings).not.toMatch(/1103702071811|081-555-0142|089-555-0199|somchai\.j@example/);
  expect(sheet).toContain('[THAI_ID_1]');
  expect((sheet.match(/<c /g) ?? []).length).toBe(9);
  expect((strings.match(/<si>/g) ?? []).length).toBe(5);
});

test('Word: a clean document goes through, with a note when it has pictures the check cannot read', async ({ page }) => {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  z.file('word/document.xml', '<w:document xmlns:w="x"><w:body><w:p><w:r><w:t>รายงานยอดขายไตรมาส 3</w:t></w:r></w:p></w:body></w:document>');
  z.file('word/media/image1.png', 'png');
  const buffer = Buffer.from(await z.generateAsync({ type: 'uint8array' }));
  await page.locator('#attach').setInputFiles({ name: 'report.docx', mimeType: OFFICE_MIME_DOCX, buffer });
  await expect.poll(() => attached(page), { timeout: 15_000 }).toContain('pick:report.docx');
  await expect(filePanel(page)).toHaveCount(0);
  const note = page.locator('thaiguard-ui .tg-toast', { hasText: 'ไม่พบข้อมูลส่วนตัว' });
  await expect(note).toContainText('report.docx');
  await expect(note).toContainText('รูปภาพ');
});

test('Word/Excel: a password-protected file is reported as not checked, never as clean', async ({ page }) => {
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  await page.locator('#attach').setInputFiles({ name: 'secret.docx', mimeType: OFFICE_MIME_DOCX, buffer: ole });
  await expect.poll(() => attached(page), { timeout: 15_000 }).toContain('pick:secret.docx');
  const note = page.locator('thaiguard-ui .tg-toast', { hasText: 'ยังไม่ได้ตรวจ' });
  await expect(note).toContainText('secret.docx');
  await expect(note).toContainText('รหัสผ่าน');
});

// ---------------------------------------------------------------------------------- pictures read by OCR

test('pictures (OCR off, the default): not held, passed on with a note that says how to turn checking on', async ({ page }) => {
  await page.locator('#attach').setInputFiles({ name: 'scan-th.png', mimeType: 'image/png', buffer: fixture('scan-th.png') });
  await expect.poll(() => attached(page), { timeout: 15_000 }).toContain('pick:scan-th.png');
  await expect(filePanel(page)).toHaveCount(0);
  const note = page.locator('thaiguard-ui .tg-toast', { hasText: 'ยังไม่ได้ตรวจ' });
  await expect(note).toContainText('scan-th.png');
  await expect(note).toContainText('OCR');
});

test('pictures (OCR on): the text is read on the device, findings get boxes on the picture, and the PNG that arrives has them burned out', async ({ context, page }) => {
  await setSettings(context, { useOcr: true });
  await page.waitForTimeout(400);
  await page.locator('#attach').setInputFiles({ name: 'scan-th.png', mimeType: 'image/png', buffer: fixture('scan-th.png') });
  await expect(filePanel(page)).toBeVisible({ timeout: 60_000 }); // the first picture also loads the engine
  expect(await attached(page)).toEqual([]); // the site has received nothing yet
  await expect(filePanel(page)).toContainText('OCR');
  await expect(valueRow(page, '081-555-0142')).toBeVisible();
  await expect(valueRow(page, '1-1037-02071-81-1')).toBeVisible();
  await expect(valueRow(page, 'somchai.j@example.com')).toBeVisible();
  expect(await filePanel(page).locator('.tg-pdf-page .tg-box-on').count()).toBeGreaterThanOrEqual(4); // a black box per finding on the picture
  await expect(filePanel(page).locator('canvas.tg-pdf-canvas')).toBeVisible();

  // Keep one value (untick it): its box turns into an outline.
  await valueRow(page, 'somchai.j@example.com').locator('input').uncheck();
  await expect(filePanel(page).locator('.tg-pdf-page .tg-box:not(.tg-box-on)').first()).toBeVisible();

  await filePanel(page).getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page), { timeout: 60_000 }).toContain('pick:scan-th-redacted.png');
  const png = await receivedFile(page);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a'); // a PNG

  // Read it back with the same OCR: the burned-out values are not legible, the rest of the page still is.
  const sw = context.serviceWorkers()[0]!;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
  const r = (await popup.evaluate((d) => chrome.runtime.sendMessage({ type: 'OCR_IMAGE', data: d, mime: 'image/png' }), png.toString('base64'))) as { ok: boolean; page: { text: string } };
  expect(r.ok).toBe(true);
  expect(r.page.text).not.toMatch(/081-555-0142|1-1037-02071-81-1|0815550142/);
  expect(r.page.text).toContain('somchai.j@example.com'); // the one we kept
  expect(r.page.text).toContain('อาการ'); // untouched text is still there
});

test('pictures (OCR on): a picture with no text passes with a note', async ({ context, page }) => {
  await setSettings(context, { useOcr: true });
  await page.waitForTimeout(400);
  const blank = Buffer.from(
    (await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 300;
      const g = c.getContext('2d')!;
      g.fillStyle = '#9ec5fe';
      g.fillRect(0, 0, 400, 300);
      const b = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), 'image/png'));
      return Array.from(new Uint8Array(await b.arrayBuffer()));
    })) as number[],
  );
  await page.locator('#attach').setInputFiles({ name: 'sky.png', mimeType: 'image/png', buffer: blank });
  await expect.poll(() => attached(page), { timeout: 60_000 }).toContain('pick:sky.png');
  await expect(filePanel(page)).toHaveCount(0);
  const note = page.locator('thaiguard-ui .tg-toast', { hasText: 'ไม่พบข้อมูลส่วนตัว' });
  await expect(note).toContainText('sky.png');
  await expect(note).toContainText('OCR');
});

test('scanned PDF (OCR on): every page is read, the findings are boxed per page, and the PDF that arrives has them burned out', async ({ context, page }) => {
  const { PDFDocument } = await import('pdf-lib');
  // Two pages that are only pictures: the fabricated test page, then a page with nothing on it.
  const doc = await PDFDocument.create();
  const png = await doc.embedPng(fixture('scan-th.png'));
  const p1 = doc.addPage([595, 842]);
  p1.drawImage(png, { x: 20, y: 842 - 20 - 595 * (520 / 1000), width: 555, height: 555 * (520 / 1000) });
  doc.addPage([595, 842]);
  const scanned = Buffer.from(await doc.save());

  // OCR off (the default): reported as not checked, passed on.
  await page.locator('#attach').setInputFiles({ name: 'scan-2p.pdf', mimeType: 'application/pdf', buffer: scanned });
  await expect.poll(() => attached(page), { timeout: 20_000 }).toContain('pick:scan-2p.pdf');
  await expect(page.locator('thaiguard-ui .tg-toast', { hasText: 'ยังไม่ได้ตรวจ' })).toContainText('OCR');
  await page.evaluate(() => {
    (window as unknown as { __attached: string[] }).__attached.length = 0;
    (window as unknown as { __files: File[] }).__files.length = 0;
  });

  await setSettings(context, { useOcr: true });
  await page.waitForTimeout(400);
  await page.locator('#attach').setInputFiles({ name: 'scan-2p.pdf', mimeType: 'application/pdf', buffer: scanned });
  await expect(filePanel(page)).toBeVisible({ timeout: 120_000 });
  expect(await attached(page)).toEqual([]);
  await expect(filePanel(page)).toContainText('OCR');
  await expect(valueRow(page, '081-555-0142')).toContainText('หน้า 1');
  await expect(filePanel(page).locator('.tg-pdf-pages')).toContainText('1 / 2');
  await expect(filePanel(page).locator('.tg-pdf-page .tg-box-on').first()).toBeVisible();

  await filePanel(page).getByRole('button', { name: /^ปิด \d+ รายการแล้วแนบไฟล์/ }).click();
  await expect.poll(() => attached(page), { timeout: 120_000 }).toContain('pick:scan-2p-redacted.pdf');
  const out = await receivedFile(page);
  expect(out.subarray(0, 5).toString()).toBe('%PDF-');

  // Open the result in the extension and read it again: the values are gone, the page count is the same, the rest is legible.
  const sw = context.serviceWorkers()[0]!;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
  const opened = (await popup.evaluate((d) => chrome.runtime.sendMessage({ type: 'PDF_TEXT', data: d }), out.toString('base64'))) as { ok: boolean; pages: number; scanned: boolean; docId: string };
  expect(opened.ok).toBe(true);
  expect(opened.pages).toBe(2);
  const ocr = (await popup.evaluate((id) => chrome.runtime.sendMessage({ type: 'OCR_PDF', docId: id }), opened.docId)) as { ok: boolean; pages: Array<{ text: string }> };
  expect(ocr.ok).toBe(true);
  const all = ocr.pages.map((p) => p.text).join('\n');
  expect(all).not.toMatch(/081-555-0142|1-1037-02071-81-1|0815550142/);
  expect(all).toContain('อาการ'); // untouched text of the same page
});
