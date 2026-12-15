import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  workers: 1, // one persistent browser profile with the extension at a time
  reporter: [['list']],
  projects: [
    // Rules + page integration; no model download.
    { name: 'default', testMatch: /e2e\/.*\.spec\.ts/, testIgnore: /ml\.spec\.ts/ },
    // Real openai/privacy-filter in the offscreen document, served from eval/.cache (npm run eval:ml first).
    { name: 'ml', testMatch: /e2e\/ml\.spec\.ts/, timeout: 10 * 60_000 },
    // The built website (npm run site:build) served with its real headers, in a plain browser; API and Supabase are fakes.
    { name: 'site', testMatch: /site\/.*\.spec\.ts/ },
  ],
});
