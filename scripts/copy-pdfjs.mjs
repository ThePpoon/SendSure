// Copies pdf.js's data files into public/pdfjs so the extension renders PDFs without the network:
// character maps (CJK and other non-embedded encodings), the standard 14 fonts, ICC profiles and the
// WASM image decoders (JPEG 2000, colour management). MV3 forbids fetching them from a CDN.
// File by file on purpose: fs.cpSync on a folder crashes Node on Windows when the path has Thai letters.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url));
const dest = fileURLToPath(new URL('../public/pdfjs/', import.meta.url));

function copyDir(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) copyDir(join(from, e.name), join(to, e.name));
    else copyFileSync(join(from, e.name), join(to, e.name));
  }
}
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) copyDir(join(src, dir), join(dest, dir));
console.log('[copy-pdfjs] copied cmaps, standard_fonts, iccs, wasm to public/pdfjs/');
