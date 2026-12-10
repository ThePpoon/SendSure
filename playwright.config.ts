import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1, // one persistent browser profile with the extension at a time
  reporter: [['list']],
  projects: [
    // Rules + page integration; no model download.
    { name: 'default', testIgnore: /ml\.spec\.ts/ },
    // Real openai/privacy-filter in the offscreen document, served from eval/.cache (npm run eval:ml first).
    { name: 'ml', testMatch: /ml\.spec\.ts/, timeout: 10 * 60_000 },
  ],
});
