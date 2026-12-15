/**
 * Offscreen document: hosts openai/privacy-filter via Transformers.js.
 * WebGPU + q4f16 (809 MB) when available, otherwise WASM + q4 (917 MB; q8 would be 1.6 GB). q4 on CPU is the
 * configuration measured by eval/ml-node.ts.
 * Weights download once from Hugging Face and are cached by the browser (Cache API).
 * Prompt text is never logged.
 */
import { env, pipeline } from '@huggingface/transformers';
import { ortBuildName, type OrtDevice } from '../../src/detectors/ortBuild';
import { initPerfDebug, perf, perfEntries } from '../../src/perf';
import { recognize } from '../../src/ocr/engine';
import { layoutPage, type OcrPage } from '../../src/ocr/layout';
import { drawBoxes } from '../../src/ocr/burn';
import { PDFDocument } from 'pdf-lib';
import { detectMl, MlStopped, ML_MODEL_ID, ML_MODEL_REVISION, type RawEntity } from '../../src/detectors/ml';
import type { MlScanResponse, ModelStatus, OcrBoxes, OcrImageResponse, OcrPdfRedactResponse, OcrPdfResponse, OffscreenRequest, PdfRedactResponse, PdfRenderResponse, PdfSnapResponse, PdfTextResponse } from '../../src/messaging/protocol';
import { finalBox, type Raster } from '../../src/files/snap';
import { buildRedactedPdf } from './redact';
import { leftovers, type RedactPlan } from '../../src/files/redactPlan';
import { fromBase64, openError, openPdf, readPdf, toBase64, type PdfDocLike, type PdfTaskLike } from '../../src/files/pdf';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// pdf.js parses in its own worker, served from the extension (no remote code).
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// ---------------------------------------------------------------- PDF attachments

/**
 * Open PDFs, kept for page previews while the user looks at the review panel. Closed by PDF_CLOSE, and
 * in any case after 15 minutes or when more than 3 are open: file contents never linger.
 */
const pdfDocs = new Map<string, { task: PdfTaskLike; doc: PdfDocLike; used: number; bytes: Uint8Array }>();
const PDF_TTL_MS = 15 * 60_000;
const ext = (path: string) => chrome.runtime.getURL(path);

function closePdf(id: string) {
  renders.delete(id);
  for (const k of [...rasters.keys()]) if (k.startsWith(`${id}#`)) rasters.delete(k);
  queues.delete(id);
  const d = pdfDocs.get(id);
  if (!d) return;
  pdfDocs.delete(id);
  void d.task.destroy().catch(() => {});
}
setInterval(() => {
  for (const [id, d] of pdfDocs) if (Date.now() - d.used > PDF_TTL_MS) closePdf(id);
}, 60_000);

async function pdfText(data: string): Promise<PdfTextResponse> {
  const bytes = fromBase64(data);
  const original = bytes.slice(); // pdf.js hands its copy to its worker (detached); keep one for redaction
  const task = openPdf(pdfjs as never, bytes, {
    cMapUrl: ext('/pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: ext('/pdfjs/standard_fonts/'),
    wasmUrl: ext('/pdfjs/wasm/'),
    iccUrl: ext('/pdfjs/iccs/'),
  });
  try {
    const doc = await task.promise;
    const r = await readPdf(doc);
    const docId = crypto.randomUUID();
    pdfDocs.set(docId, { task, doc, used: Date.now(), bytes: original });
    while (pdfDocs.size > 3) closePdf(pdfDocs.keys().next().value!);
    return { ...r, docId };
  } catch (e) {
    void task.destroy().catch(() => {});
    return openError(e) as PdfTextResponse;
  }
}

/** Rendered pages per document, newest last: going back to a page is instant. */
const renders = new Map<string, Map<string, PdfRenderResponse>>();
const MAX_RENDERS_PER_DOC = 24;
/** One render at a time per document: pdf.js shares one canvas worker, and a queue keeps the page the user asked for from racing prefetches. */
const queues = new Map<string, Promise<unknown>>();
/** Pixel budget per page (about 12 MP): sharp at 3× zoom on a high-DPI screen, without exhausting memory. */
const MAX_PIXELS = 12_000_000;

/** Page pixels for snapping preview boxes (a few pages per document, at 2× scale). */
const rasters = new Map<string, Promise<Raster>>();
const SNAP_SCALE = 2;

function pageRaster(docId: string, pageIndex: number): Promise<Raster> {
  const key = `${docId}#${pageIndex}`;
  let r = rasters.get(key);
  if (!r) {
    const d = pdfDocs.get(docId);
    if (!d) return Promise.reject(new Error('closed'));
    r = (async () => {
      const page = (await d.doc.getPage(pageIndex + 1)) as unknown as {
        getViewport(o: { scale: number }): { width: number; height: number };
        render(o: Record<string, unknown>): { promise: Promise<void> };
      };
      const viewport = page.getViewport({ scale: SNAP_SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport, intent: 'print' }).promise;
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      canvas.width = canvas.height = 0;
      return { width: img.width, height: img.height, data: img.data, scale: SNAP_SCALE };
    })();
    r.catch(() => rasters.delete(key));
    rasters.set(key, r);
    while (rasters.size > 4) rasters.delete(rasters.keys().next().value!);
  }
  return r;
}

async function pdfSnap(docId: string, pageIndex: number, rects: Array<{ x: number; y: number; w: number; h: number }>): Promise<PdfSnapResponse> {
  try {
    const run = (queues.get(docId) ?? Promise.resolve()).catch(() => {}).then(() => pageRaster(docId, pageIndex));
    queues.set(docId, run);
    const img = await run;
    return { ok: true, boxes: rects.map((r) => finalBox(r, img)) };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e) };
  }
}

async function pdfRedact(docId: string, plan: RedactPlan): Promise<PdfRedactResponse> {
  const d = pdfDocs.get(docId);
  if (!d) return { ok: false, error: 'closed' };
  d.used = Date.now();
  try {
    // Queued with page renders: both use the same open document.
    // Never hang the caller (or the pages queued behind it): give up after a minute.
    const run = (queues.get(docId) ?? Promise.resolve()).catch(() => {}).then(() =>
      Promise.race([
        buildRedactedPdf(pdfjs as never, d.doc, d.bytes, plan),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 60_000)),
      ]),
    );
    queues.set(docId, run);
    const r = await run;
    return { ok: true, data: toBase64(r.bytes), rasterized: r.rasterized };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e) };
  }
}

async function renderPage(docId: string, pageIndex: number, width: number): Promise<PdfRenderResponse> {
  const d = pdfDocs.get(docId);
  if (!d) return { ok: false, error: 'closed' };
  d.used = Date.now();
  const page = (await d.doc.getPage(pageIndex + 1)) as unknown as {
    getViewport(o: { scale: number }): { width: number; height: number };
    render(o: Record<string, unknown>): { promise: Promise<void> };
  };
  const base = page.getViewport({ scale: 1 });
  let scale = Math.min(8, Math.max(0.5, width / base.width));
  if (base.width * base.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 'print' intent: the display intent paces itself with requestAnimationFrame, which never fires in a
  // hidden (offscreen) document, so rendering would wait forever.
  await page.render({ canvas, canvasContext: ctx, viewport, intent: 'print' }).promise;
  // WebP at high quality keeps letter edges crisp (JPEG blurs them) at a fraction of PNG's size.
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.93));
  canvas.width = canvas.height = 0; // free the pixels now
  if (!blob) return { ok: false, error: 'encode' };
  return { ok: true, data: toBase64(new Uint8Array(await blob.arrayBuffer())), mime: blob.type, width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) };
}

function pdfRender(docId: string, pageIndex: number, width: number): Promise<PdfRenderResponse> {
  const key = `${pageIndex}@${width}`;
  const cache = renders.get(docId) ?? new Map<string, PdfRenderResponse>();
  renders.set(docId, cache);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit);
  }
  const run = (queues.get(docId) ?? Promise.resolve())
    .catch(() => {})
    .then(() => renderPage(docId, pageIndex, width))
    .catch((e: unknown): PdfRenderResponse => ({ ok: false, error: String((e as Error)?.message ?? e) }))
    .then((r) => {
      if (r.ok && pdfDocs.has(docId)) {
        cache.set(key, r);
        while (cache.size > MAX_RENDERS_PER_DOC) cache.delete(cache.keys().next().value!);
      }
      return r;
    });
  queues.set(docId, run);
  return run;
}

// MV3: no remote code. Serve ONNX Runtime from the extension and skip the blob-URL wasm cache (blocked by CSP).
env.allowLocalModels = false;
env.useWasmCache = false;
// Optional mirror (Settings.modelHost), passed by the background in our URL.
const mirror = new URLSearchParams(location.search).get('host');
if (mirror) env.remoteHost = mirror.endsWith('/') ? mirror : `${mirror}/`;
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number } };
if (onnx.wasm) {
  setOrtBuild('webgpu');
  // Several threads need SharedArrayBuffer, which needs cross-origin isolation (the manifest sets COOP/COEP for
  // extension pages). Without it, ONNX Runtime must stay on one thread.
  onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;
}

function setOrtBuild(device: OrtDevice) {
  const f = ortBuildName(device);
  onnx.wasm!.wasmPaths = { mjs: chrome.runtime.getURL(`/ort/${f}.mjs`), wasm: chrome.runtime.getURL(`/ort/${f}.wasm`) };
}

initPerfDebug();

type Classify = (text: string) => Promise<RawEntity[]>;

let status: ModelStatus = { state: 'idle', progress: 0 };
let loading: Promise<Classify> | null = null;
let webgpuFailed = false;
let lastPush = 0;

function push(force = false) {
  const now = Date.now();
  if (!force && now - lastPush < 500) return;
  lastPush = now;
  chrome.runtime.sendMessage({ type: 'MODEL_STATUS_PUSH', status }).catch(() => {});
}

type GpuAdapter = { isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean } };

/** A real GPU only: software adapters (SwiftShader) are slower than WASM for this model. */
async function hasRealGpu(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<GpuAdapter | null> } }).gpu;
  if (!gpu) return false;
  try {
    const adapter = await gpu.requestAdapter();
    return !!adapter && !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
  } catch {
    return false;
  }
}

async function build(): Promise<Classify> {
  const hasGpu = !webgpuFailed && (await hasRealGpu());
  const device = hasGpu ? 'webgpu' : 'wasm';
  const dtype = hasGpu ? 'q4f16' : 'q4';
  if (onnx.wasm) setOrtBuild(device);
  status = { state: 'loading', progress: 0, device };
  push(true);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const clf = await pipeline('token-classification', ML_MODEL_ID, {
        revision: ML_MODEL_REVISION,
        device,
        dtype,
        progress_callback: (p: { status?: string; progress?: number; file?: string }) => {
          if (p.status === 'progress' && typeof p.progress === 'number') {
            status = { ...status, progress: p.progress, file: p.file };
            push();
          }
        },
      });
      const classify = (text: string) => clf(text, { aggregation_strategy: 'simple' } as never) as unknown as Promise<RawEntity[]>;
      // Warm-up: the first WebGPU run compiles shaders and can take seconds. Pay that now, not on the user's Enter.
      const w0 = performance.now();
      await classify('Hello John, call 081 555 0142.').catch(() => {});
      perf('offscreen.warmup', performance.now() - w0, { isolated: self.crossOriginIsolated ? 1 : 0, threads: onnx.wasm?.numThreads ?? 0 });
      status = { state: 'ready', progress: 100, device };
      push(true);
      return classify;
    } catch (e) {
      lastErr = e;
      // Hugging Face CDN hiccups are common on venue Wi-Fi: back off and retry.
      await new Promise((r) => setTimeout(r, 750 * 2 ** attempt));
    }
  }
  throw lastErr;
}

function getClassifier(): Promise<Classify> {
  if (!loading) {
    loading = build().catch((e) => {
      loading = null;
      status = { state: 'error', progress: 0, error: String((e as Error)?.message ?? e) };
      push(true);
      throw e;
    });
  }
  return loading;
}

/** OCR of one picture: decoded, scaled to a size the engine reads well, recognised, laid out (src/ocr/layout.ts). */
async function ocrImage(data: string, mime: string): Promise<OcrImageResponse> {
  try {
    const bmp = await createImageBitmap(new Blob([fromBase64(data)], { type: mime }));
    // Shrink very large pictures; enlarge only genuinely small ones (thumbnails). Enlarging a normal picture smooths its
    // edges and makes the engine read it worse (measured: a blurred scan went from fully read to nearly nothing).
    const long = Math.max(bmp.width, bmp.height);
    const k = long > 3200 ? 3200 / long : long < 800 ? Math.min(2, 1000 / long) : 1;
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // transparent PNGs are read on white
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    const t0 = performance.now();
    const engine = await recognize(await canvas.convertToBlob({ type: 'image/png' }));
    const page = layoutPage(engine, w, h);
    perf('offscreen.ocr', performance.now() - t0, { px: w * h, chars: page.text.length, tokens: page.words.length });
    const out = { ok: true as const, page, width: bmp.width, height: bmp.height };
    bmp.close();
    return out;
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e) };
  }
}

const MAX_OCR_PAGES = 30;
const OCR_DPI = 200;
const OCR_MAX_SIDE = 3200;

/** A page of an open PDF drawn at about 200 dpi, for OCR (and for burning boxes into). */
async function renderPageForOcr(d: { doc: PdfDocLike }, pageIndex: number): Promise<{ canvas: HTMLCanvasElement; wPt: number; hPt: number }> {
  const page = (await d.doc.getPage(pageIndex + 1)) as unknown as {
    getViewport(o: { scale: number }): { width: number; height: number };
    render(o: Record<string, unknown>): { promise: Promise<void> };
  };
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(OCR_DPI / 72, OCR_MAX_SIDE / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport, intent: 'print' }).promise;
  return { canvas, wPt: base.width, hPt: base.height };
}

const canvasBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), type, q));

/** OCR of every page of a scanned PDF that is open here (from PDF_TEXT, which found no text in it). */
async function ocrPdf(docId: string): Promise<OcrPdfResponse> {
  const d = pdfDocs.get(docId);
  if (!d) return { ok: false, error: 'closed' };
  if (d.doc.numPages > MAX_OCR_PAGES) return { ok: false, error: 'pages' };
  d.used = Date.now();
  const run = (queues.get(docId) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const pages: OcrPage[] = [];
    const sizes: Array<[number, number]> = [];
    const t0 = performance.now();
    for (let i = 0; i < d.doc.numPages; i++) {
      const r = await renderPageForOcr(d, i);
      pages.push(layoutPage(await recognize(await canvasBlob(r.canvas, 'image/png')), r.canvas.width, r.canvas.height));
      sizes.push([r.wPt, r.hPt]);
      r.canvas.width = r.canvas.height = 0;
    }
    perf('offscreen.ocrPdf', performance.now() - t0, { pages: pages.length, chars: pages.reduce((n, p) => n + p.text.length, 0) });
    return { ok: true as const, pages, sizes };
  });
  queues.set(docId, run);
  return run.catch((e: unknown) => ({ ok: false as const, error: String((e as Error)?.message ?? e) }));
}

/**
 * A copy of a scanned PDF with a black box burned over each chosen place: the page is redrawn as a picture (so the
 * covered pixels are really gone), pages with no boxes are copied as they are, the document properties are cleared, and
 * every redrawn page is read by OCR once more: if a chosen value is still legible the copy is refused.
 */
async function ocrRedactPdf(docId: string, boxes: OcrBoxes[], forbidden: string[]): Promise<OcrPdfRedactResponse> {
  const d = pdfDocs.get(docId);
  if (!d) return { ok: false, error: 'closed' };
  if (boxes.length !== d.doc.numPages) return { ok: false, error: 'pages' };
  d.used = Date.now();
  const run = (queues.get(docId) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const out = await PDFDocument.create();
    let src: PDFDocument | null = null;
    try {
      src = await PDFDocument.load(d.bytes, { updateMetadata: false });
    } catch {
      src = null;
    }
    for (let i = 0; i < d.doc.numPages; i++) {
      if (!boxes[i]!.length && src) {
        const [copied] = await out.copyPages(src, [i]);
        out.addPage(copied);
        continue;
      }
      const r = await renderPageForOcr(d, i);
      drawBoxes(r.canvas.getContext('2d')!, r.canvas.width, r.canvas.height, boxes[i]!);
      if (boxes[i]!.length) {
        const again = layoutPage(await recognize(await canvasBlob(r.canvas, 'image/png')), r.canvas.width, r.canvas.height);
        const left = leftovers(again.text, forbidden);
        if (left.length) throw new Error(`verify:${left.length}`);
      }
      const jpeg = new Uint8Array(await (await canvasBlob(r.canvas, 'image/jpeg', 0.88)).arrayBuffer());
      const page = out.addPage([r.wPt, r.hPt]);
      page.drawImage(await out.embedJpg(jpeg), { x: 0, y: 0, width: r.wPt, height: r.hPt });
      r.canvas.width = r.canvas.height = 0;
    }
    out.setTitle('');
    out.setAuthor('');
    out.setSubject('');
    out.setKeywords([]);
    out.setCreator('SendSure');
    out.setProducer('SendSure');
    return { ok: true as const, data: toBase64(await out.save({ useObjectStreams: true })) };
  });
  queues.set(docId, run);
  return run.catch((e: unknown) => ({ ok: false as const, error: String((e as Error)?.message ?? e) }));
}

/** Scans their callers gave up on. Checked between chunks, so a long scan stops soon after being cancelled. */
const cancelled = new Set<number>();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** When the last PDF request arrived. PDF work is something the user is looking at, so a scan waits for it. */
let lastPdfAt = -Infinity;
const PDF_QUIET_MS = 600;
/** Between chunks: let other messages run, and hold back while PDF requests are still coming in. */
async function yieldToEventLoop() {
  await sleep(0);
  while (performance.now() - lastPdfAt < PDF_QUIET_MS) await sleep(100);
}

async function scan(text: string, threshold: number, scanId?: number): Promise<MlScanResponse> {
  if (status.state !== 'ready') {
    if (status.state === 'idle') void getClassifier().catch(() => {}); // asked for AI: start loading
    return { ok: false, error: 'model_not_ready', status };
  }
  const t0 = performance.now();
  try {
    const classify = await getClassifier();
    const chunks: Array<{ chars: number; ms: number }> = [];
    const spans = await detectMl(classify, text, threshold, {
      shouldStop: () => scanId !== undefined && cancelled.has(scanId),
      yieldToEventLoop,
      onChunk: (chars, ms) => {
        chunks.push({ chars, ms: Math.round(ms) });
        perf('offscreen.infer', ms, { chars, device: status.device === 'webgpu' ? 1 : 0 });
      },
    });
    const ms = performance.now() - t0;
    perf('offscreen.scan', ms, { chars: text.length, chunks: chunks.length, spans: spans.length });
    return { ok: true, spans, ms, chunks };
  } catch (e) {
    if (e instanceof MlStopped) {
      perf('offscreen.cancelled', performance.now() - t0, { chars: text.length });
      return { ok: false, error: 'cancelled' };
    }
    const msg = String((e as Error)?.message ?? e);
    if (status.device === 'webgpu' && /webgpu|OrtRun|device lost|GatherBlockQuantized|dispatch/i.test(msg)) {
      // Flaky GPU drivers: rebuild on WASM for the rest of the session.
      webgpuFailed = true;
      loading = null;
      status = { state: 'loading', progress: 0 };
      void getClassifier();
    }
    return { ok: false, error: msg, status };
  }
}

chrome.runtime.onMessage.addListener((msg: OffscreenRequest, _sender, sendResponse) => {
  if (!msg || (msg as { target?: string }).target !== 'offscreen') return false;
  if (msg.type.startsWith('PDF_')) lastPdfAt = performance.now();
  switch (msg.type) {
    case 'STATUS':
      sendResponse(status);
      return false;
    case 'OCR_IMAGE':
      void ocrImage(msg.data, msg.mime).then(sendResponse);
      return true;
    case 'OCR_PDF':
      void ocrPdf(msg.docId).then(sendResponse);
      return true;
    case 'OCR_REDACT_PDF':
      void ocrRedactPdf(msg.docId, msg.pages, msg.forbidden).then(sendResponse);
      return true;
    case 'PERF':
      sendResponse(perfEntries());
      return false;
    case 'WARMUP':
      void getClassifier().catch(() => {});
      sendResponse(status);
      return false;
    case 'SCAN':
      void scan(msg.text, msg.threshold, msg.scanId).then((r) => {
        if (msg.scanId !== undefined) cancelled.delete(msg.scanId);
        sendResponse(r);
      });
      return true;
    case 'CANCEL':
      cancelled.add(msg.scanId);
      setTimeout(() => cancelled.delete(msg.scanId), 120_000); // a cancel for a scan that already finished must not pile up
      sendResponse(true);
      return false;
    case 'PDF_TEXT':
      void pdfText(msg.data).then(sendResponse);
      return true;
    case 'PDF_RENDER':
      void pdfRender(msg.docId, msg.page, msg.width).then(sendResponse);
      return true;
    case 'PDF_REDACT':
      void pdfRedact(msg.docId, msg.plan).then(sendResponse);
      return true;
    case 'PDF_SNAP':
      void pdfSnap(msg.docId, msg.page, msg.rects).then(sendResponse);
      return true;
    case 'PDF_CLOSE':
      closePdf(msg.docId);
      return false;
  }
  return false;
});

// The model loads only when the background asks (WARMUP, which it sends only with "use AI" on) or a scan
// needs it: this document also reads PDFs, and opening one must never start a ~0.8 GB download.
