// Copies the on-device OCR (tesseract.js) into public/ocr so the extension reads text in images without the network:
// the worker, ONE WebAssembly core (LSTM, SIMD), and the Thai and English models (best quality, integer weights).
// Together about 8 MB; the page only loads them when OCR is turned on and used (see src/ocr/).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dest = fileURLToPath(new URL('../public/ocr/', import.meta.url));
mkdirSync(join(dest, 'lang'), { recursive: true });

const pkgDir = (name) => {
  let d = dirname(require.resolve(name));
  while (!d.endsWith(name.split('/').pop())) d = dirname(d);
  return d;
};
copyFileSync(join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), join(dest, 'worker.min.js'));
copyFileSync(join(pkgDir('tesseract.js-core'), 'tesseract-core-simd-lstm.wasm.js'), join(dest, 'tesseract-core-simd-lstm.wasm.js'));
for (const lang of ['tha', 'eng']) {
  const d = fileURLToPath(new URL(`../node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/`, import.meta.url));
  copyFileSync(join(d, `${lang}.traineddata.gz`), join(dest, 'lang', `${lang}.traineddata.gz`));
}
console.log('[copy-ocr] copied the OCR worker, core and tha/eng models to public/ocr/');
