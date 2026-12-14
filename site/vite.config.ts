import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The SendSure website. Separate from the extension build (WXT); shares its detection code (../src) so
// the live demo runs the very same engine as the extension.
//   npm run site          → http://localhost:5180 (client-rendered, every route)
//   npm run site:build    → site/dist: every page pre-rendered to static HTML (site/build.ts)
//   npm run site:preview  → serves site/dist
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  server: { port: 5180, open: false },
  preview: { port: 5181 },
  build: { outDir: 'dist', emptyOutDir: true },
});
