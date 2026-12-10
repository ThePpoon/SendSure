import { rectsFor, type Measure, type PdfItem } from './pdf';

/**
 * What a redacted PDF looks like, decided in the content script (which knows the findings and the user's
 * choices) and built in the offscreen document (which has the file open).
 *
 * Pages with findings are re-drawn as images with black boxes burned in, so the original text is gone
 * from those pages, not merely covered (a box drawn over PDF text leaves the text extractable). An
 * invisible text layer carries the page's text with placeholders, so the AI can still read the rest.
 * Pages without findings are copied as they are.
 */
/**
 * A box to burn in. Found values carry the text rectangle (padded and grown to word boundaries on the
 * rendered page, see snap.ts); boxes the user drew (`manual`) are burned exactly as drawn.
 */
export interface RedactBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  manual?: boolean;
}

/** A box the user drew over a page (page units, top-left origin; `p` is the 0-based page). */
export interface ManualBox {
  p: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Placeholder for text under a box the user drew. */
export const MANUAL_LABEL = 'REDACTED';
export interface RedactRun {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}
export interface RedactPage {
  /** Re-draw as an image (it has boxes). Otherwise the page is copied, or drawn without boxes if copying fails. */
  raster: boolean;
  boxes: RedactBox[];
  /** The page's text runs, with chosen values replaced by their placeholders. */
  runs: RedactRun[];
}
export interface RedactPlan {
  pages: RedactPage[];
  /** Values that must not survive anywhere in the result: checked after building. */
  forbidden: string[];
}

/** Extra width on each side of a box, in line heights: a box that covers the whole value matters more than a snug one. */
export const BOX_PAD_X = 0.35;
/** Above the line box (tone marks) and total height: descenders and Thai vowels below the line (ุ ู) need room too. */
export const BOX_PAD_TOP = 0.18;
export const BOX_HEIGHT = 1.55;

/** The box drawn (preview) and burned in (redacted copy) for a text rectangle. */
export const padBox = (r: { x: number; y: number; w: number; h: number }) => ({
  x: r.x - r.h * BOX_PAD_X,
  y: r.y - r.h * BOX_PAD_TOP,
  w: r.w + r.h * 2 * BOX_PAD_X,
  h: r.h * BOX_HEIGHT,
});

export interface ChosenSpan {
  start: number;
  end: number;
  alias: string;
}

/**
 * Every other place the same value appears in the text, as extra spans with the same placeholder (a name
 * found once on page 1 also hides where it appears on page 7 without the cue the detectors needed).
 */
export function propagate(text: string, chosen: ChosenSpan[]): ChosenSpan[] {
  const out = [...chosen];
  const taken = (s: number, e: number) => out.some((c) => c.start < e && s < c.end);
  const seen = new Set<string>();
  for (const c of chosen) {
    const value = text.slice(c.start, c.end);
    if (value.trim().length < 3 || seen.has(value)) continue;
    seen.add(value);
    for (let i = text.indexOf(value); i >= 0; i = text.indexOf(value, i + 1)) {
      if (!taken(i, i + value.length)) out.push({ start: i, end: i + value.length, alias: c.alias });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Text of [s, e) with chosen spans replaced: the placeholder where a span starts, nothing for its other characters. */
function redactRange(text: string, s: number, e: number, chosen: ChosenSpan[]): string {
  let out = '';
  for (let i = s; i < e; i++) {
    const c = chosen.find((x) => x.start <= i && i < x.end);
    if (!c) out += text[i];
    else if (i === c.start) out += `[${c.alias}]`; // the rest of the value is dropped
  }
  return out;
}

/**
 * Character ranges of the text that sit under boxes the user drew: a character goes if its estimated
 * centre is inside a box that covers most of its line's height.
 */
export function underManual(text: string, items: PdfItem[], manual: ManualBox[], measure?: Measure): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const it of items) {
    const boxes = manual.filter((b) => b.p === it.p && Math.min(b.y + b.h, it.y + it.h) - Math.max(b.y, it.y) > it.h * 0.5);
    if (!boxes.length) continue;
    const run = [...text.slice(it.s, it.e)];
    const width = (s: string) => (measure ? measure(s) : s.length);
    const total = width(run.join('')) || 1;
    let offset = it.s;
    let before = '';
    for (const ch of run) {
      const mid = it.x + (it.w * (width(before) + width(ch) / 2)) / total;
      if (boxes.some((b) => mid >= b.x && mid <= b.x + b.w)) {
        const last = out[out.length - 1];
        if (last && last[1] === offset) last[1] = offset + ch.length;
        else out.push([offset, offset + ch.length]);
      }
      before += ch;
      offset += ch.length;
    }
  }
  return out;
}

export function planRedaction(text: string, items: PdfItem[], pageCount: number, chosenIn: ChosenSpan[], measure?: Measure, manual: ManualBox[] = []): RedactPlan {
  const pages: RedactPage[] = Array.from({ length: pageCount }, () => ({ raster: false, boxes: [], runs: [] }));
  for (const c of chosenIn) {
    for (const r of rectsFor(items, c.start, c.end, text, measure)) {
      const page = pages[r.p];
      if (!page) continue;
      page.boxes.push({ x: r.x, y: r.y, w: r.w, h: r.h, label: c.alias });
      page.raster = true;
    }
  }
  for (const b of manual) {
    const page = pages[b.p];
    if (!page) continue;
    page.boxes.push({ x: b.x, y: b.y, w: b.w, h: b.h, label: '', manual: true });
    page.raster = true;
  }
  // Text under drawn boxes leaves the text layer too, as [REDACTED].
  const chosen = [...chosenIn];
  for (const [start, end] of underManual(text, items, manual, measure)) {
    if (!chosen.some((c) => c.start < end && start < c.end)) chosen.push({ start, end, alias: MANUAL_LABEL });
  }
  chosen.sort((a, b) => a.start - b.start);
  // One run per line: PDFs often split Thai into a piece per syllable, and drawn piece by piece the
  // extracted text gets a space inside every word ("ไ ข้ สูง").
  for (const it of items) {
    const page = pages[it.p];
    if (!page) continue;
    const t = redactRange(text, it.s, it.e, chosen);
    if (!t) continue;
    const prev = page.runs[page.runs.length - 1];
    if (prev && Math.abs(prev.y - it.y) < Math.max(prev.h, it.h) * 0.5 && it.x >= prev.x + prev.w - it.h * 0.5) {
      const gap = it.x - (prev.x + prev.w);
      prev.text += gap > it.h * 0.25 && !/\s$/.test(prev.text) && !/^\s/.test(t) ? ` ${t}` : t;
      prev.w = Math.max(prev.w, it.x + it.w - prev.x);
      prev.h = Math.max(prev.h, it.h);
      continue;
    }
    if (t.trim()) page.runs.push({ x: it.x, y: it.y, w: it.w, h: it.h, text: t });
  }
  const forbidden = [...new Set(chosenIn.map((c) => text.slice(c.start, c.end).trim()).filter((v) => v.length >= 3))];
  return { pages, forbidden };
}

/** The text with chosen spans replaced by their placeholders (for text files). */
export function applyChosen(text: string, chosen: ChosenSpan[]): string {
  let out = '';
  let cursor = 0;
  for (const c of [...chosen].sort((a, b) => a.start - b.start)) {
    if (c.start < cursor) continue;
    out += text.slice(cursor, c.start) + `[${c.alias}]`;
    cursor = c.end;
  }
  return out + text.slice(cursor);
}

/** Whitespace-insensitive "does `hay` still contain any forbidden value?" — the post-build safety check. */
export function leftovers(hay: string, forbidden: string[]): string[] {
  const squash = (s: string) => s.replace(/\s+/g, '');
  const h = squash(hay);
  return forbidden.filter((v) => h.includes(squash(v)));
}
