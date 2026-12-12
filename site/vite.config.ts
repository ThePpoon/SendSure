import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The SendSure website. Separate from the extension build (WXT); shares its detection code (../src) so
// the live demo runs the very same engine as the extension.
//   npm run site        → http://localhost:5180
//   npm run site:build  → site/dist
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  server: { port: 5180, open: false },
  build: { outDir: 'dist', emptyOutDir: true },
});
