import type { Span } from '../core/types';
import type { PdfText } from '../files/pdf';
import type { RedactPlan } from '../files/redactPlan';

export type ModelState = 'idle' | 'loading' | 'ready' | 'error';

export interface ModelStatus {
  state: ModelState;
  /** 0..100 while downloading */
  progress: number;
  device?: 'webgpu' | 'wasm';
  file?: string;
  error?: string;
}

/** Messages handled by the background service worker. */
export type BgRequest =
  | { type: 'ML_SCAN'; text: string; threshold: number; scanId?: number }
  /** The caller stopped waiting: the offscreen page stops after the current chunk. */
  | { type: 'ML_CANCEL'; scanId: number }
  /** Read the text of a picture (OCR), on the device. Only when the user has turned OCR on. */
  | { type: 'OCR_IMAGE'; data: string; mime: string }
  /** OCR every page of a scanned PDF already open in the offscreen page (from PDF_TEXT). */
  | { type: 'OCR_PDF'; docId: string }
  /** A copy of that scanned PDF with a black box burned over each place, checked by reading it again. */
  | { type: 'OCR_REDACT_PDF'; docId: string; pages: OcrBoxes[]; forbidden: string[] }
  /** Open the "check this text" window for text selected on a page (right-click menu). From extension pages only. */
  | { type: 'CHECK_SELECTION'; text: string }
  /** Number-only timing entries of the background and the offscreen page (src/perf.ts). Never any content. */
  | { type: 'PERF_DUMP' }
  | { type: 'MODEL_STATUS' }
  | { type: 'MODEL_WARMUP' }
  | { type: 'TEAM_SYNC' }
  | { type: 'MODEL_STATUS_PUSH'; status: ModelStatus } // from offscreen
  /** Text and layout of a PDF attachment, read in the offscreen document. `data` is base64 (JSON only). */
  | { type: 'PDF_TEXT'; data: string }
  /** A page of a PDF opened by PDF_TEXT, as a JPEG about `width` pixels wide (0-based page). */
  | { type: 'PDF_RENDER'; docId: string; page: number; width: number }
  | { type: 'PDF_CLOSE'; docId: string }
  /** Final boxes for text rectangles on a page: padded and grown to whole words on the rendered page (snap.ts). */
  | { type: 'PDF_SNAP'; docId: string; page: number; rects: Array<{ x: number; y: number; w: number; h: number }> }
  /** Build the redacted copy of an open PDF (see entrypoints/offscreen/redact.ts). */
  | { type: 'PDF_REDACT'; docId: string; plan: RedactPlan };

export type PdfRedactResponse = { ok: true; data: string; rasterized: number } | { ok: false; error: string };

/** docId: the document stays open in the offscreen page for PDF_RENDER until PDF_CLOSE (or it expires). */
export type PdfTextResponse =
  | (PdfText & { docId: string })
  | { ok: false; reason: 'password' | 'invalid' | 'error'; message?: string };
export type PdfRenderResponse = { ok: true; data: string; mime: string; width: number; height: number } | { ok: false; error: string };

/**
 * Page images go straight to the offscreen document (it exists: PDF_TEXT opened it), skipping a hop through
 * a service worker that may be asleep. Falls back to the background route if that fails.
 */
export async function requestPdfSnap(docId: string, page: number, rects: Array<{ x: number; y: number; w: number; h: number }>): Promise<PdfSnapResponse> {
  try {
    const r = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PDF_SNAP', docId, page, rects })) as PdfSnapResponse | undefined;
    if (r) return r;
  } catch {
    /* use the background route */
  }
  return sendToBackground<PdfSnapResponse>({ type: 'PDF_SNAP', docId, page, rects });
}

/** Same route as requestPdfRender: straight to the offscreen document, background as fallback. */
export async function requestPdfRedact(docId: string, plan: RedactPlan): Promise<PdfRedactResponse> {
  try {
    const r = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PDF_REDACT', docId, plan })) as PdfRedactResponse | undefined;
    if (r) return r;
  } catch {
    /* use the background route */
  }
  return sendToBackground<PdfRedactResponse>({ type: 'PDF_REDACT', docId, plan });
}

export async function requestPdfRender(docId: string, page: number, width: number): Promise<PdfRenderResponse> {
  try {
    const r = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PDF_RENDER', docId, page, width })) as PdfRenderResponse | undefined;
    if (r) return r;
  } catch {
    /* no offscreen listener: use the background route */
  }
  return sendToBackground<PdfRenderResponse>({ type: 'PDF_RENDER', docId, page, width });
}

/** Boxes to burn on one page (0..1 of the page), each with the placeholder to write on it. */
export type OcrBoxes = Array<{ x: number; y: number; w: number; h: number; alias?: string }>;
export type OcrPdfResponse = { ok: true; pages: import('../ocr/layout').OcrPage[]; sizes: Array<[number, number]> } | { ok: false; error: string };
export type OcrPdfRedactResponse = { ok: true; data: string } | { ok: false; error: string };

export async function requestOcrPdfRedact(docId: string, pages: OcrBoxes[], forbidden: string[]): Promise<OcrPdfRedactResponse> {
  return sendToBackground<OcrPdfRedactResponse>({ type: 'OCR_REDACT_PDF', docId, pages, forbidden });
}

export type OcrImageResponse = { ok: true; page: import('../ocr/layout').OcrPage; width: number; height: number } | { ok: false; error: string };

export type MlScanResponse = { ok: true; spans: Span[]; ms: number; chunks?: Array<{ chars: number; ms: number }> } | { ok: false; error: string; status?: ModelStatus };

/** Messages handled by the offscreen document. Always carry target: 'offscreen'. */
export type OffscreenRequest =
  | { target: 'offscreen'; type: 'SCAN'; text: string; threshold: number; scanId?: number }
  | { target: 'offscreen'; type: 'CANCEL'; scanId: number }
  | { target: 'offscreen'; type: 'STATUS' }
  | { target: 'offscreen'; type: 'OCR_IMAGE'; data: string; mime: string }
  | { target: 'offscreen'; type: 'OCR_PDF'; docId: string }
  | { target: 'offscreen'; type: 'OCR_REDACT_PDF'; docId: string; pages: OcrBoxes[]; forbidden: string[] }
  | { target: 'offscreen'; type: 'PERF' }
  | { target: 'offscreen'; type: 'WARMUP' }
  | { target: 'offscreen'; type: 'PDF_TEXT'; data: string }
  | { target: 'offscreen'; type: 'PDF_RENDER'; docId: string; page: number; width: number }
  | { target: 'offscreen'; type: 'PDF_CLOSE'; docId: string }
  | { target: 'offscreen'; type: 'PDF_REDACT'; docId: string; plan: RedactPlan }
  | { target: 'offscreen'; type: 'PDF_SNAP'; docId: string; page: number; rects: Array<{ x: number; y: number; w: number; h: number }> };

export type PdfSnapResponse = { ok: true; boxes: Array<{ x: number; y: number; w: number; h: number }> } | { ok: false; error: string };

export function sendToBackground<T>(msg: BgRequest): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}
