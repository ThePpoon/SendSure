import { createWorker, type Worker } from 'tesseract.js';
import type { EngineData } from './layout';

/**
 * The OCR engine (tesseract.js: WebAssembly, Thai + English models) as it runs in the extension's offscreen page.
 * Everything it needs ships inside the extension (public/ocr, see scripts/copy-ocr.mjs): no network, no CDN, no
 * blob: worker (the extension's CSP forbids them). It is loaded the first time OCR is used, and let go of again
 * after a couple of idle minutes, so turning OCR on costs nothing until a picture is actually checked.
 */
const IDLE_MS = 2 * 60_000;
let worker: Promise<Worker> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

const url = (path: string) => chrome.runtime.getURL(path as '/');

function getWorker(): Promise<Worker> {
  worker ??= createWorker(['tha', 'eng'], 1, {
    workerPath: url('/ocr/worker.min.js'),
    corePath: url('/ocr/tesseract-core-simd-lstm.wasm.js'),
    langPath: url('/ocr/lang'),
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
  }).catch((e) => {
    worker = null;
    throw e;
  });
  return worker;
}

/** Reads the text of a picture. `image` is a PNG or JPEG blob. */
export async function recognize(image: Blob): Promise<EngineData> {
  clearTimeout(idle);
  try {
    const w = await getWorker();
    const r = await w.recognize(image, {}, { blocks: true, text: false });
    return r.data as unknown as EngineData;
  } finally {
    idle = setTimeout(releaseOcr, IDLE_MS);
  }
}

export function releaseOcr(): void {
  const w = worker;
  worker = null;
  void w?.then((x) => x.terminate()).catch(() => {});
}
