// Copies ONNX Runtime Web WASM binaries into public/ort so the extension serves them locally.
// MV3 forbids loading code from a CDN, which is ONNX Runtime's default.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// The package's "exports" hides package.json, so walk up from the main entry to the dist folder.
let src = dirname(require.resolve('onnxruntime-web'));
while (!src.endsWith('dist')) src = dirname(src);
const dest = new URL('../public/ort/', import.meta.url);
mkdirSync(dest, { recursive: true });
// asyncify build: WebGPU path. Plain build: CPU path (the asyncify wasm has no CPU kernel for GatherBlockQuantized, which the q4 model needs).
const wanted = readdirSync(src).filter(
  (f) => /^ort-wasm-simd-threaded(\.asyncify)?\.(wasm|mjs)$/.test(f),
);
for (const f of wanted) cpSync(join(src, f), new URL(f, dest));
console.log(`[copy-ort] copied ${wanted.length} files to public/ort/`);
