// Copies the UI fonts into public/fonts so the content script can serve them from the extension itself
// (the overlay lives in a shadow root on third-party pages: no font requests leave the browser).
// Inter Tight for Latin, Anuphan for Thai; both SIL OFL 1.1 (see THIRD_PARTY_LICENSES.md).
import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const dest = new URL('../public/fonts/', import.meta.url);
mkdirSync(dest, { recursive: true });

const files = [
  ['@fontsource/anuphan', ['anuphan-thai-400-normal.woff2', 'anuphan-thai-500-normal.woff2', 'anuphan-thai-600-normal.woff2']],
  ['@fontsource/inter-tight', ['inter-tight-latin-400-normal.woff2', 'inter-tight-latin-500-normal.woff2', 'inter-tight-latin-600-normal.woff2']],
];
let n = 0;
for (const [pkg, names] of files) {
  const dir = join(dirname(require.resolve(`${pkg}/package.json`)), 'files');
  for (const f of names) {
    cpSync(join(dir, f), new URL(f, dest));
    n++;
  }
}
console.log(`[copy-fonts] copied ${n} files to public/fonts/`);
