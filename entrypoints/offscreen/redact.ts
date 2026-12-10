/**
 * Builds the redacted copy of a PDF (plan from src/files/redactPlan.ts). Runs in the offscreen document,
 * where the original is already open in pdf.js.
 *
 *  - Pages with findings: rendered at 200 DPI, black boxes with their placeholders burned into the image,
 *    plus an invisible text layer (the page's text with placeholders) so the AI can still read the page.
 *    The original page content is not carried over, so the values are gone, not hidden.
 *  - Other pages: copied as they are (still vector, still selectable).
 *  - Document info (author, title…) is not copied.
 *  - Afterwards the result is read back with pdf.js: if any chosen value is still in its text, it fails.
 */
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';
import { leftovers, type RedactPage, type RedactPlan } from '../../src/files/redactPlan';
import { readPdf, type PdfDocLike, type PdfjsLike } from '../../src/files/pdf';
import { finalBox } from '../../src/files/snap';

const DPI = 200;
/**
 * No OpenType shaping for the invisible layer: shaping swaps in alternate glyphs (a tone mark moved left
 * over ป, a raised colon between digits) that carry no Unicode, and the extracted text comes out garbled.
 */
const NO_SHAPING = Object.fromEntries(
  ['aalt', 'calt', 'case', 'ccmp', 'clig', 'dlig', 'frac', 'kern', 'liga', 'locl', 'mark', 'mkmk', 'rclt', 'rlig', 'rvrn', 'salt', 'sups', 'subs', 'tnum', 'pnum', 'lnum', 'onum', 'zero', 'abvf', 'abvm', 'abvs', 'blwf', 'blwm', 'blws', 'pres', 'psts', 'curs', 'dist'].map((f) => [f, false]),
);
const MAX_PIXELS = 16_000_000;
const THAI = /[฀-๿]/;

interface RenderablePage {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: Record<string, unknown>): { promise: Promise<void> };
}

let fontBytes: Promise<[ArrayBuffer, ArrayBuffer]> | null = null;
/**
 * Anuphan (Thai) and Inter Tight (Latin) as TrueType, made by scripts/make-pdf-fonts.mjs (no network).
 * Embedded whole: fontkit's subsetter crashes on some Thai glyphs, asynchronously, so the save never ends.
 */
const loadFonts = () =>
  (fontBytes ??= Promise.all(
    ['/fonts/pdf/thai.ttf', '/fonts/pdf/latin.ttf'].map((p) =>
      fetch(chrome.runtime.getURL(p)).then((r) => r.arrayBuffer()),
    ) as [Promise<ArrayBuffer>, Promise<ArrayBuffer>],
  ));

async function rasterize(page: RenderablePage, plan: RedactPage): Promise<{ jpeg: ArrayBuffer; w: number; h: number }> {
  const base = page.getViewport({ scale: 1 });
  let scale = DPI / 72;
  if (base.width * base.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 'print' intent: the display intent waits for requestAnimationFrame, which never fires in a hidden document.
  await page.render({ canvas, canvasContext: ctx, viewport, intent: 'print' }).promise;

  // Boxes for found values grow to whole words on this very image (snap.ts); drawn boxes stay as drawn.
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const raster = { width: canvas.width, height: canvas.height, data: pixels.data, scale };
  const boxes = plan.boxes.map((b) => (b.manual ? b : { ...finalBox(b, raster), label: b.label }));
  for (const b of boxes) {
    const x = b.x * scale, y = b.y * scale, w = b.w * scale, h = b.h * scale;
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(x, y, w, h);
    if (!b.label) continue;
    let size = Math.min(h * 0.6, 40 * (scale / (DPI / 72)));
    ctx.font = `600 ${size}px ui-monospace, Consolas, "Courier New", monospace`;
    const label = `[${b.label}]`;
    const tw = ctx.measureText(label).width;
    if (tw > w * 0.94) {
      size *= (w * 0.94) / tw;
      ctx.font = `600 ${size}px ui-monospace, Consolas, "Courier New", monospace`;
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2);
  }
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
  const out = { w: canvas.width, h: canvas.height };
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('encode');
  return { jpeg: await blob.arrayBuffer(), ...out };
}

/** Invisible text: each run at its place, split into Thai and Latin pieces for the two fonts. */
const charsets = new WeakMap<PDFFont, Set<number>>();
const has = (font: PDFFont, c: string) => {
  let set = charsets.get(font);
  if (!set) charsets.set(font, (set = new Set(font.getCharacterSet())));
  return set.has(c.codePointAt(0)!);
};

function drawLayer(page: PDFPage, runs: RedactPage['runs'], th: PDFFont, la: PDFFont) {
  const height = page.getHeight();
  for (const r of runs) {
    const size = Math.max(1, r.h * 0.9);
    let x = r.x;
    const y = height - (r.y + r.h) + r.h * 0.2;
    for (const piece of r.text.match(/[฀-๿]+|[^฀-๿]+/g) ?? []) {
      const font = THAI.test(piece) ? th : la;
      // Characters neither font has (emoji, CJK…) become spaces rather than breaking the page.
      const safe = [...piece].map((c) => (has(font, c) ? c : ' ')).join('');
      try {
        page.drawText(safe, { x, y, size, font, opacity: 0 });
        x += font.widthOfTextAtSize(safe, size);
      } catch {
        /* skip a piece the font cannot encode */
      }
    }
  }
}

export async function buildRedactedPdf(pdfjs: PdfjsLike, doc: PdfDocLike, original: Uint8Array, plan: RedactPlan): Promise<{ bytes: Uint8Array; rasterized: number }> {
  if (plan.pages.length !== doc.numPages) throw new Error('pages');
  const out = await PDFDocument.create();
  out.registerFontkit(fontkit);
  const [thBytes, laBytes] = await loadFonts();
  const th = await out.embedFont(thBytes, { subset: false, features: NO_SHAPING });
  const la = await out.embedFont(laBytes, { subset: false, features: NO_SHAPING });

  // pdf-lib copies untouched pages; an encrypted or broken file cannot be copied, so every page is drawn instead.
  let src: PDFDocument | null = null;
  try {
    src = await PDFDocument.load(original, { updateMetadata: false });
  } catch {
    src = null;
  }

  let rasterized = 0;
  for (let i = 0; i < doc.numPages; i++) {
    const p = plan.pages[i]!;
    if (!p.raster && src) {
      const [copied] = await out.copyPages(src, [i]);
      out.addPage(copied);
      continue;
    }
    const pg = (await doc.getPage(i + 1)) as unknown as RenderablePage;
    const base = pg.getViewport({ scale: 1 });
    const img = await rasterize(pg, p);
    const page = out.addPage([base.width, base.height]);
    page.drawImage(await out.embedJpg(img.jpeg), { x: 0, y: 0, width: base.width, height: base.height });
    drawLayer(page, p.runs, th, la);
    rasterized++;
  }
  out.setTitle('');
  out.setAuthor('');
  out.setSubject('');
  out.setKeywords([]);
  out.setCreator('SendSure');
  out.setProducer('SendSure');
  const bytes = await out.save({ useObjectStreams: true });

  // Safety check: read the result back. A chosen value still in its text means the plan missed it.
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true });
  let text: string;
  try {
    text = (await readPdf(await task.promise)).text;
  } finally {
    void task.destroy().catch(() => {});
  }
  const left = leftovers(text, plan.forbidden);
  if (left.length) throw new Error(`verify:${left.length}`);
  return { bytes, rasterized };
}
