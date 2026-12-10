// Serves model files from eval/.cache in Hugging Face's URL layout, so the extension can load the model
// without internet (venue Wi-Fi) and E2E tests never download ~1 GB.
//   npm run serve-model            -> http://127.0.0.1:8787/
//   then set "model mirror" in the popup (ตั้งค่าขั้นสูง) to that URL.
// Fill the cache first with `npm run eval:ml` (downloads model_q4.*); for the GPU path also put
// onnx/model_q4f16.onnx(+_data) in eval/.cache/openai/privacy-filter/.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';

const ROOT = resolve(process.env.MODEL_CACHE ?? 'eval/.cache');
const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';

createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  // /<org>/<model>/resolve/<revision>/<file...>
  const m = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname).match(/^\/(.+?)\/resolve\/[^/]+\/(.+)$/);
  const file = m && normalize(join(ROOT, m[1], m[2]));
  if (!file || !file.startsWith(ROOT)) return res.writeHead(404).end();
  let size;
  try {
    size = statSync(file).size;
  } catch {
    console.log(`${req.method} 404 ${m[2]}`);
    return res.writeHead(404).end('not in cache');
  }
  // Transformers.js probes sizes with "Range: bytes=0-0"; answer like Hugging Face does (206, one byte).
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  if (range) {
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1);
    if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': end - start + 1,
      'Content-Type': 'application/octet-stream',
      'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
    });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(file, { start, end }).pipe(res);
  }
  console.log(`${req.method} 200 ${m[2]} (${(size / 1e6).toFixed(1)} MB)`);
  res.writeHead(200, {
    'Content-Length': size,
    'Content-Type': 'application/octet-stream',
    'Access-Control-Expose-Headers': 'Content-Length',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}).listen(PORT, HOST, () => console.log(`[serve-model] ${ROOT} -> http://${HOST}:${PORT}/`));
