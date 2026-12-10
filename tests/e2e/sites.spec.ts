import { test as base, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * The same flows on the three supported sites, each with its real editor library behind a mock page:
 * ChatGPT (ProseMirror, #prompt-textarea), Claude (ProseMirror), Gemini (Quill inside <rich-textarea>).
 * The mock "sends" what the editor's internal state holds, so a rewrite that only changed the DOM would
 * leak here. Selectors match those in src/sites/sites.ts; the live sites can still drift, so the popup's
 * self-test remains the check on the real page.
 */
const EXT = resolve('.output/chrome-mv3-e2e');

// Fabricated test data: the ID passes the checksum but belongs to no one.
const THAI_ID = '1-1037-02071-81-1';
const PHONE = '081-234-5678';
const NAME = 'นายสมชาย ใจดี';

interface SiteCase {
  id: 'chatgpt' | 'claude' | 'gemini';
  origin: string;
  path: string;
  composer: string;
  body: string;
}

const SITES: SiteCase[] = [
  {
    id: 'chatgpt',
    origin: 'https://chatgpt.com',
    path: '/c/e2e-pm',
    composer: '#prompt-textarea',
    body: `<div id="thread"></div><div id="editor"></div><button data-testid="send-button" id="send">Send</button>`,
  },
  {
    id: 'claude',
    origin: 'https://claude.ai',
    path: '/chat/e2e-test',
    composer: 'div.ProseMirror',
    body: `<div id="thread"></div><fieldset><div id="editor"></div></fieldset><button aria-label="Send message" id="send">Send</button>`,
  },
  {
    id: 'gemini',
    origin: 'https://gemini.google.com',
    path: '/app/e2e-test',
    composer: 'rich-textarea .ql-editor',
    body: `<div id="thread"></div><rich-textarea><div id="editor"></div></rich-textarea><button class="send-button" aria-label="Send message" id="send">Send</button>`,
  },
];

let bundle: Promise<string> | null = null;
const editorsJs = () =>
  (bundle ??= build({
    entryPoints: [resolve('tests/e2e/mocks/editors.ts')],
    bundle: true,
    format: 'iife',
    globalName: 'TGMock',
    write: false,
    logLevel: 'silent',
  }).then((r) => r.outputFiles[0]!.text));
const quillCss = readFileSync(resolve('node_modules/quill/dist/quill.core.css'), 'utf8');

const page = (s: SiteCase) => `<!doctype html>
<html lang="th"><head><meta charset="UTF-8"><title>Mock ${s.id}</title>
<link rel="stylesheet" href="/__tg_mock/quill.css">
<style>
  body { font-family: sans-serif; max-width: 760px; margin: 20px auto; }
  #thread > * { display: block; padding: 8px; margin: 6px 0; background: #f4f4f4; white-space: pre-wrap; }
  #editor, .ProseMirror { border: 1px solid #aaa; min-height: 60px; padding: 4px; white-space: pre-wrap; }
</style></head>
<body>${s.body}<script src="/__tg_mock/editors.js"></script><script>TGMock.setup('${s.id}')</script></body></html>`;

for (const site of SITES) {
  const test = base.extend<{ context: BrowserContext; page: Page }>({
    context: async ({}, use) => {
      const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'tg-e2e-')), {
        channel: 'chromium',
        headless: true,
        args: [
          `--disable-extensions-except=${EXT}`,
          `--load-extension=${EXT}`,
          '--host-resolver-rules=MAP huggingface.co 127.0.0.1, MAP *.huggingface.co 127.0.0.1, MAP *.hf.co 127.0.0.1',
        ],
      });
      const js = await editorsJs();
      await context.route(`${site.origin}/**`, (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/__tg_mock/editors.js') return route.fulfill({ contentType: 'text/javascript', body: js });
        if (path === '/__tg_mock/quill.css') return route.fulfill({ contentType: 'text/css', body: quillCss });
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page(site) });
      });
      await use(context);
      await context.close();
    },
    page: async ({ context }, use) => {
      if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
      const p = await context.newPage();
      await p.goto(site.origin + site.path);
      await p.waitForSelector(site.composer);
      await p.waitForSelector('thaiguard-ui', { state: 'attached' });
      await use(p);
    },
  });

  const composer = (p: Page) => p.locator(site.composer);
  const editorText = (p: Page) => p.evaluate(() => window.__editorText());
  const sent = (p: Page) => p.evaluate(() => window.__sent);
  const panel = (p: Page) => p.locator('thaiguard-ui').locator('.tg-panel');
  const confirmBtn = (p: Page) => panel(p).getByRole('button', { name: /^(ยืนยัน|ส่งโดยไม่แทนที่)/ });
  const pasteBtn = (p: Page) => panel(p).getByRole('button', { name: /^แทนที่ \d+ รายการแล้ววาง/ });

  async function paste(p: Page, text: string) {
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.origin });
    await composer(p).click();
    await p.evaluate((t) => navigator.clipboard.writeText(t), text);
    await p.keyboard.press('Control+V');
  }

  function expectClean(msg: string | undefined) {
    expect(msg).toBeTruthy();
    expect(msg).not.toContain('1037');
    expect(msg).not.toContain('5678');
    expect(msg).not.toContain('สมชาย');
  }

  test.describe(`${site.id} (real ${site.id === 'gemini' ? 'Quill' : 'ProseMirror'} editor)`, () => {
    test('paste asks first; placeholders reach the editor state; Enter then sends without asking again', async ({ page: p }) => {
      await paste(p, `ผู้ป่วย ${NAME} เลขบัตร ${THAI_ID} โทร ${PHONE}`);
      await expect(panel(p)).toBeVisible();
      expect(await editorText(p)).toBe(''); // nothing entered the editor yet
      await pasteBtn(p).click();
      await expect.poll(() => editorText(p)).toContain('[THAI_ID_1]');
      expectClean(await editorText(p));

      await composer(p).press('Enter');
      await expect.poll(() => sent(p)).toHaveLength(1);
      await expect(panel(p)).toHaveCount(0);
      expectClean((await sent(p))[0]);
    });

    test('typed text + Enter: review, and the editor state is rewritten before the site sends', async ({ page: p }) => {
      await composer(p).click();
      await p.keyboard.type(`โอนเงินให้ ${NAME} เบอร์ ${PHONE} ด่วน`);
      await p.keyboard.press('Enter');
      await expect(panel(p)).toBeVisible();
      expect(await sent(p)).toHaveLength(0);
      await confirmBtn(p).click();
      await expect.poll(() => sent(p)).toHaveLength(1);
      const [msg] = await sent(p);
      expect(msg).toContain('[PHONE_1]');
      expect(msg).toContain('[PERSON_1]');
      expectClean(msg);
      // the post-send check reads the site's user message and finds nothing to warn about
      await p.waitForTimeout(600);
      await expect(p.locator('thaiguard-ui .tg-toast', { hasText: 'ข้อมูลจริงอาจหลุด' })).toHaveCount(0);
    });

    test('multi-line text keeps its lines after the rewrite', async ({ page: p }) => {
      await composer(p).click();
      await p.keyboard.type(`บรรทัดแรก โทร ${PHONE}`);
      await p.keyboard.press('Shift+Enter');
      await p.keyboard.type('บรรทัดที่สอง ไม่มีข้อมูล');
      await p.keyboard.press('Enter');
      await confirmBtn(p).click();
      await expect.poll(() => sent(p)).toHaveLength(1);
      const [msg] = await sent(p);
      expect(msg).toMatch(/\[PHONE_1\]\s*\n\s*บรรทัดที่สอง/);
    });

    test('send button: review, then placeholders only', async ({ page: p }) => {
      await composer(p).click();
      await p.keyboard.type(`อีเมล somchai.j@example.com เลขบัตร ${THAI_ID}`);
      await p.locator('#send').click();
      await expect(panel(p)).toBeVisible();
      await confirmBtn(p).click();
      await expect.poll(() => sent(p)).toHaveLength(1);
      const [msg] = await sent(p);
      expect(msg).not.toContain('somchai.j@');
      expectClean(msg);
    });

    test('clean text goes straight through', async ({ page: p }) => {
      await composer(p).click();
      await p.keyboard.type('ช่วยสรุปบทความเรื่องภาวะโลกร้อนให้หน่อย');
      await p.keyboard.press('Enter');
      await expect.poll(() => sent(p)).toHaveLength(1);
      await expect(panel(p)).toHaveCount(0);
    });

    test('placeholders in the reply are marked for hover reveal', async ({ page: p }) => {
      await composer(p).click();
      await p.keyboard.type(`โทรหา ${PHONE} ได้เลย`);
      await p.keyboard.press('Enter');
      await confirmBtn(p).click();
      await expect.poll(() => sent(p)).toHaveLength(1);
      await expect
        .poll(() => p.evaluate(() => (CSS as unknown as { highlights: Map<string, { size: number }> }).highlights.get('thaiguard-rehydrated')?.size ?? 0))
        .toBeGreaterThan(0);
      expect(await p.evaluate(() => document.body.innerText)).not.toContain('5678');
    });

    test('popup self-test passes on this site and leaves the editor empty', async ({ context, page: p }) => {
      const sw = context.serviceWorkers()[0]!;
      const results = (await sw.evaluate(async (origin) => {
        const [tab] = await chrome.tabs.query({ url: `${origin}/*` });
        return chrome.tabs.sendMessage(tab!.id!, { type: 'TG_SELFTEST' });
      }, site.origin)) as Array<{ name: string; ok: boolean; detail?: string }>;
      const failed = results.filter((r) => !r.ok && r.name !== 'โมเดล AI');
      expect(failed, JSON.stringify(failed)).toEqual([]);
      expect(results.find((r) => r.name === 'เว็บที่รองรับ')?.detail).toBe({ chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' }[site.id]);
      expect(await sent(p)).toHaveLength(0);
      await expect.poll(() => editorText(p)).toBe('');
    });
  });
}
