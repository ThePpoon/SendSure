import { test, expect, chromium } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** The production build (.output/chrome-mv3), as users load it: its UI must be closed to the page. */
test('production build: the overlay shadow root is closed, so page scripts cannot read or click it', async () => {
  const EXT = resolve('.output/chrome-mv3');
  const MOCK = readFileSync(resolve('tests/e2e/mock-chatgpt.html'), 'utf8');
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'tg-prod-')), {
    channel: (process.env.SENDSURE_CHANNEL ?? 'chromium') as 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP huggingface.co 127.0.0.1'],
  });
  try {
    await context.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: MOCK }));
    if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
    const page = await context.newPage();
    await page.goto('https://chatgpt.com/c/prod');
    await page.waitForSelector('thaiguard-ui', { state: 'attached' });
    expect(await page.evaluate(() => document.querySelector('thaiguard-ui')!.shadowRoot)).toBeNull();
  } finally {
    await context.close();
  }
});
