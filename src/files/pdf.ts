/**
 * PDF attachments with pdf.js. Runs in the offscreen document (an extension page), never in the chat page:
 * pdf.js stays out of the content script, and the file's bytes never meet the site's scripts.
 *
 * Besides the text, it returns where each piece of text sits on its page, so the review panel can draw a
 * box over every finding on a rendered page. Takes the pdf.js module as a parameter so the same code runs
 * in the browser and under Node (unit tests).
 */

/** A run of text on a page: its range in the extracted text and its box in page units (top-left origin). */
export interface PdfItem {
  /** Page index, 0-based. */
  p: number;
  s: number;
  e: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfText {
  ok: true;
  text: string;
  pages: number;
  /** Pages actually read (capped by MAX_PAGES). */
  read: number;
  /** Almost no text on any page: most likely a scan (an image of text), which needs OCR. */
  scanned: boolean;
  /** Offset in `text` where each page starts, to say "page 3" next to a finding. */
  pageStarts: number[];
  /** Page sizes [width, height] in page units, for the pages read. */
  sizes: Array<[number, number]>;
  items: PdfItem[];
}
export type PdfResult = PdfText | { ok: false; reason: 'password' | 'invalid' | 'error'; message?: string };

export const MAX_PAGES = 200;
export const MAX_CHARS = 500_000;

interface TextItem {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
  height?: number;
}
export interface PdfPageLike {
  getTextContent(): Promise<{ items: TextItem[] }>;
  getViewport(o: { scale: number }): { width: number; height: number; transform: number[] };
  cleanup?(): void;
}
export interface PdfDocLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
}
export interface PdfTaskLike {
  promise: Promise<PdfDocLike>;
  destroy(): Promise<void>;
}
export interface PdfjsLike {
  getDocument(src: Record<string, unknown>): PdfTaskLike;
}

/** Safe options: no eval (extension CSP), no XFA forms; `extra` adds local data URLs for rendering. */
export function openPdf(pdfjs: PdfjsLike, data: Uint8Array, extra: Record<string, unknown> = {}): PdfTaskLike {
  return pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false, stopAtErrors: false, ...extra });
}

export function openError(e: unknown): PdfResult {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'PasswordException') return { ok: false, reason: 'password' };
  if (name === 'InvalidPDFException') return { ok: false, reason: 'invalid' };
  return { ok: false, reason: 'error', message: String((e as Error)?.message ?? e) };
}

const mul = (m: number[], n: number[]) => [
  m[0]! * n[0]! + m[2]! * n[1]!,
  m[1]! * n[0]! + m[3]! * n[1]!,
  m[0]! * n[2]! + m[2]! * n[3]!,
  m[1]! * n[2]! + m[3]! * n[3]!,
  m[0]! * n[4]! + m[2]! * n[5]! + m[4]!,
  m[1]! * n[4]! + m[3]! * n[5]! + m[5]!,
];
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Text and its layout, from an open document. */
export async function readPdf(doc: PdfDocLike): Promise<PdfText> {
  const read = Math.min(doc.numPages, MAX_PAGES);
  const items: PdfItem[] = [];
  const sizes: Array<[number, number]> = [];
  const pageStarts: number[] = [];
  let text = '';
  for (let n = 1; n <= read && text.length < MAX_CHARS; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    sizes.push([r1(vp.width), r1(vp.height)]);
    const { items: raw } = await page.getTextContent();
    if (n > 1) text += '\n\n';
    pageStarts.push(text.length);
    for (const it of raw) {
      if (typeof it.str !== 'string') continue;
      // Glyphs without a Unicode mapping come out as NUL (often a Thai tone mark in Chrome-made PDFs).
      const str = it.str.replace(/\u0000/g, '');
      if (str.trim() && it.transform) {
        const t = mul(vp.transform, it.transform);
        const h = Math.hypot(t[2]!, t[3]!) || it.height || 10;
        items.push({ p: n - 1, s: text.length, e: text.length + str.length, x: r1(t[4]!), y: r1(t[5]! - h), w: r1(it.width ?? 0), h: r1(h) });
      }
      text += str;
      if (it.hasEOL) text += '\n';
    }
    page.cleanup?.();
  }
  text = text.slice(0, MAX_CHARS);
  const letters = text.replace(/\s/g, '').length;
  return { ok: true, text, pages: doc.numPages, read: pageStarts.length, scanned: letters < 20 * pageStarts.length, pageStarts, sizes, items };
}

export async function extractPdfText(pdfjs: PdfjsLike, data: Uint8Array): Promise<PdfResult> {
  const task = openPdf(pdfjs, data, { disableFontFace: true });
  try {
    return await readPdf(await task.promise);
  } catch (e) {
    return openError(e);
  } finally {
    void task.destroy().catch(() => {});
  }
}

export interface PdfRect {
  p: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Rough advance width of a character, relative to an average letter. Thai vowels and tone marks written
 * above or below a consonant take no width at all; counting them as letters pushes boxes to the right.
 */
function charWidth(c: string): number {
  if (/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(c)) return 0;
  if (/[iIl1.,:;'|!\s()\-]/.test(c)) return 0.45;
  if (/[fjrt]/.test(c)) return 0.65;
  if (/[mwMW@%]/.test(c)) return 1.4;
  if (/[A-Z0-9]/.test(c)) return 1.1;
  return 1;
}

/** Width of a string in some reference font, e.g. from canvas measureText. */
export type Measure = (s: string) => number;

/**
 * Measures with the system's Thai/Latin UI fonts on a canvas: the PDF's own font is not available, but
 * the ratio between a Thai syllable, a digit and a dash is much the same from one font to the next.
 * Undefined where there is no canvas (Node tests): rectsFor then falls back to estimated widths.
 */
export function canvasMeasure(): Measure | undefined {
  try {
    const ctx = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) return undefined;
    ctx.font = '100px Tahoma, "Leelawadee UI", "Noto Sans Thai", "Sarabun", Arial, sans-serif';
    const cache = new Map<string, number>();
    return (s) => {
      let w = cache.get(s);
      if (w === undefined) cache.set(s, (w = ctx.measureText(s).width));
      return w;
    };
  } catch {
    return undefined;
  }
}

/**
 * Boxes covering text range [start, end), one per line it touches. Inside a run the position is
 * interpolated by measured widths (`measure`), else by estimated character widths (`text` only), else by
 * character count.
 */
export function rectsFor(items: PdfItem[], start: number, end: number, text?: string, measure?: Measure): PdfRect[] {
  const out: PdfRect[] = [];
  for (const it of items) {
    if (it.e <= start || it.s >= end) continue;
    let a: number;
    let b: number;
    if (text && measure) {
      const run = text.slice(it.s, it.e);
      const total = measure(run) || 1;
      a = measure(run.slice(0, Math.max(0, Math.max(start, it.s) - it.s))) / total;
      b = measure(run.slice(0, Math.max(0, Math.min(end, it.e) - it.s))) / total;
    } else if (text) {
      const run = text.slice(it.s, it.e);
      const widths = [...run].map(charWidth);
      const total = widths.reduce((n, w) => n + w, 0) || 1;
      const upTo = (i: number) => widths.slice(0, Math.max(0, i - it.s)).reduce((n, w) => n + w, 0) / total;
      a = upTo(Math.max(start, it.s));
      b = upTo(Math.min(end, it.e));
    } else {
      const len = it.e - it.s || 1;
      a = (Math.max(start, it.s) - it.s) / len;
      b = (Math.min(end, it.e) - it.s) / len;
    }
    const rect = { p: it.p, x: it.x + it.w * a, y: it.y, w: it.w * (b - a), h: it.h };
    // Same line, right next to the previous box: one box.
    const last = out[out.length - 1];
    if (last && last.p === rect.p && Math.abs(last.y - rect.y) < rect.h * 0.5 && rect.x - (last.x + last.w) < rect.h) {
      const right = Math.max(last.x + last.w, rect.x + rect.w);
      last.x = Math.min(last.x, rect.x);
      last.w = right - last.x;
      last.h = Math.max(last.h, rect.h);
      continue;
    }
    out.push(rect);
  }
  return out;
}

/** Bytes → base64 for chrome.runtime messages (JSON only). Chunked: spreading a large array would overflow the stack. */
export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
