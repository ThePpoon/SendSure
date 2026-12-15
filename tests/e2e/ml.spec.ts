import { test, expect, chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * Project "ml" (npm run test:e2e:ml): runs the real openai/privacy-filter model inside the extension's
 * offscreen document. Model files come from eval/.cache through scripts/serve-model.mjs (the "model mirror"
 * setting); Hugging Face is resolved to nowhere, so nothing is downloaded from the internet.
 */
// SENDSURE_EXT points the suite at another build (npm run test:e2e:edge uses the Edge one).
const EXT = resolve(process.env.SENDSURE_EXT ?? '.output/chrome-mv3-e2e');
const MOCK = readFileSync(resolve('tests/e2e/mock-chatgpt.html'), 'utf8');
const PORT = 8799;

test('ML layer catches an English name the rules cannot', async () => {
  test.skip(
    !existsSync(resolve('eval/.cache/openai/privacy-filter/onnx/model_q4.onnx_data')),
    'model not cached: run npm run eval:ml first',
  );

  const server = spawn(process.execPath, ['scripts/serve-model.mjs'], { env: { ...process.env, PORT: String(PORT) } });
  const served: string[] = [];
  server.stdout.on('data', (d: Buffer) => served.push(...d.toString().trim().split('\n')));
  await new Promise((r) => setTimeout(r, 500));

  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'tg-ml-')), {
    channel: (process.env.SENDSURE_CHANNEL ?? 'chromium') as 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--host-resolver-rules=MAP huggingface.co 127.0.0.1, MAP *.huggingface.co 127.0.0.1, MAP *.hf.co 127.0.0.1',
    ],
  });
  try {
    await context.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: MOCK }));
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const extId = new URL(sw.url()).host;

    // Point the extension at the local mirror (same as typing it into the popup's advanced settings).
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extId}/popup.html`);
    await popup.evaluate(async (host) => {
      const got = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...(got.settings ?? {}), useMl: true, aiOfferSeen: true, modelHost: host } });
    }, `http://127.0.0.1:${PORT}/`);
    await popup.reload();

    const t0 = Date.now();
    await expect(popup.locator('.status')).toHaveText(/^พร้อม|ไม่สำเร็จ/, { timeout: 9 * 60_000 });
    const statusText = await popup.locator('.status').innerText();
    console.log(`[ml-e2e] ${statusText} after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    console.log(`[ml-e2e] mirror log:\n  ${served.join('\n  ')}`);
    if (!statusText.startsWith('พร้อม')) {
      throw new Error(`model failed to load: ${await popup.locator('.hint.err').getAttribute('title')}`);
    }

    const page = await context.newPage();
    await page.goto('https://chatgpt.com/c/ml-test');
    await page.waitForSelector('thaiguard-ui', { state: 'attached' });
    await page.waitForTimeout(2500); // the content script polls model status every 2 s until ready
    await page.locator('#prompt-textarea').click();
    await page.keyboard.type('Please forward the contract to Thaddeus Okonkwo before Friday.');
    await page.keyboard.press('Enter');

    const panel = page.locator('thaiguard-ui').locator('.tg-panel');
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await expect(panel.locator('.tg-row', { hasText: 'Okonkwo' }).locator('.tg-src')).toHaveText('AI');
    await panel.getByRole('button', { name: /^ยืนยัน/ }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __sent: string[] }).__sent.length)).toBe(1);
    const msg = await page.evaluate(() => (window as unknown as { __sent: string[] }).__sent[0]!);
    expect(msg).not.toContain('Okonkwo');
    expect(msg).toContain('[PERSON_1]');
  } finally {
    await context.close();
    server.kill();
  }
});
