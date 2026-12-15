/**
 * Turns what the OCR engine returns into text we can check and, for each place in that text, the pixels it came from:
 * so a finding in the text becomes a box on the image. Pure functions: the engine itself lives in src/ocr/engine.ts.
 *
 * Why this is not just "join the words": for Thai the engine returns one token per glyph or combining mark (ใ, บ, ส, ่, ง ...)
 * and puts spaces only where the page has them. So the text of each line is taken from the engine's own line text, and
 * the word boxes are aligned to it character by character.
 */
export interface EngineWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}
export interface EngineLine {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  words: EngineWord[];
}
export interface EngineData {
  blocks?: Array<{ paragraphs: Array<{ lines: EngineLine[] }> }> | null;
}

/** A token's place in the page text and on the page (coordinates 0..1 of the page's width and height). */
export interface OcrWord {
  s: number;
  e: number;
  line: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface OcrPage {
  text: string;
  words: OcrWord[];
  /** The size in pixels of the image the engine read (boxes are relative, so this is only informative). */
  width: number;
  height: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function layoutPage(data: EngineData, width: number, height: number): OcrPage {
  const words: OcrWord[] = [];
  let text = '';
  let lineNo = 0;
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        const raw = line.text.replace(/\s+$/g, '').replace(/^\s+/g, '');
        if (!raw) continue;
        const lead = line.text.length - line.text.trimStart().length;
        const base = text.length;
        let at = 0; // position in `raw`
        for (const w of line.words) {
          const t = w.text.trim();
          if (!t) continue;
          while (at < raw.length && /\s/.test(raw[at]!) && !t.startsWith(raw[at]!)) at++;
          let i = raw.startsWith(t, at) ? at : raw.indexOf(t, at);
          if (i < 0) continue; // a token the line text does not contain (the engine disagreed with itself): no box
          if (i > at + 6) continue; // far ahead: probably a different token; keep the alignment instead of jumping
          words.push({ s: base + i, e: base + i + t.length, line: lineNo, x0: w.bbox.x0 / width, y0: w.bbox.y0 / height, x1: w.bbox.x1 / width, y1: w.bbox.y1 / height });
          at = i + t.length;
        }
        void lead;
        text += `${raw}\n`;
        lineNo++;
      }
      text += '\n';
    }
  }
  return { text, words, width, height };
}

/** Extra room around a box, in line heights: the box must cover the whole glyphs (tone marks above, vowels below). */
export const OCR_PAD_X = 0.25;
export const OCR_PAD_Y = 0.2;

/**
 * The boxes to draw for a finding at [start, end) in the page text: one per line it touches, each the union of the
 * tokens in range, padded. A finding that starts or ends inside a token covers that whole token (safe over snug).
 */
export function boxesFor(page: OcrPage, start: number, end: number): Box[] {
  const byLine = new Map<number, OcrWord[]>();
  for (const w of page.words) if (w.s < end && start < w.e) byLine.set(w.line, [...(byLine.get(w.line) ?? []), w]);
  const out: Box[] = [];
  for (const ws of byLine.values()) {
    const x0 = Math.min(...ws.map((w) => w.x0));
    const x1 = Math.max(...ws.map((w) => w.x1));
    const y0 = Math.min(...ws.map((w) => w.y0));
    const y1 = Math.max(...ws.map((w) => w.y1));
    const lh = y1 - y0;
    const px = lh * OCR_PAD_X * (page.height / page.width); // padding in x is in line heights too (x is relative to the width)
    const py = lh * OCR_PAD_Y;
    const bx0 = Math.max(0, x0 - px);
    const by0 = Math.max(0, y0 - py);
    out.push({ x: bx0, y: by0, w: Math.min(1, x1 + px) - bx0, h: Math.min(1, y1 + py) - by0 });
  }
  return out;
}

/** Several pages as one text (what the detectors see), with where each page starts. */
export function joinPages(pages: OcrPage[]): { text: string; pageStarts: number[] } {
  const pageStarts: number[] = [];
  let text = '';
  for (const p of pages) {
    pageStarts.push(text.length);
    text += p.text + '\n';
  }
  return { text, pageStarts };
}

/** The page a text position is on, and the position inside that page's text. */
export function locate(pageStarts: number[], pos: number): { page: number; local: number } {
  let page = 0;
  for (let i = 0; i < pageStarts.length; i++) if (pageStarts[i]! <= pos) page = i;
  return { page, local: pos - (pageStarts[page] ?? 0) };
}
