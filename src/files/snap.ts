import { padBox } from './redactPlan';

/**
 * Makes a black box cover whole words, using the page as rendered.
 *
 * The box for a value is placed from the PDF's text layout, which is only as good as the text the PDF
 * gives back. Design tools (Canva and friends) often return text with spaces inside words or with
 * syllables out of order, so the detectors see half a name and the box covers half of it. The rendered
 * page does not lie: if the edge of a box cuts through ink (the middle of a word), the box grows until
 * it reaches a real gap between words.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** RGBA pixels of a rendered page, and how many pixels make one page unit. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  scale: number;
}

const luma = (d: Uint8ClampedArray, i: number) => (d[i]! * 299 + d[i + 1]! * 587 + d[i + 2]! * 114) / 1000;

/**
 * The paper (or the coloured background behind the text): the most common brightness in the strips just
 * above and below the line. Not the line itself: on a dense line there is more ink than paper.
 */
function background(img: Raster, x0: number, x1: number, rows: number[]): number {
  const bins = new Array<number>(16).fill(0);
  for (const y of rows) {
    if (y < 0 || y >= img.height) continue;
    for (let x = x0; x < x1; x += 2) bins[Math.min(15, Math.floor(luma(img.data, (y * img.width + x) * 4) / 16))]!++;
  }
  return bins.indexOf(Math.max(...bins)) * 16 + 8;
}

/** The final box for a text rectangle: padded, then grown to word boundaries when it cuts through ink. */
export function finalBox(r: Rect, img?: Raster): Rect {
  const padded = padBox(r);
  if (!img) return padded;
  const s = img.scale;
  const hPx = r.h * s;
  if (hPx < 4) return padded;
  // The body of the letters: below the tone marks, above the descenders, so the lines above and below don't count.
  const y0 = Math.max(0, Math.round((r.y + r.h * 0.35) * s));
  const y1 = Math.min(img.height, Math.round((r.y + r.h * 0.98) * s));
  const L = Math.round(r.x * s);
  const R = Math.round((r.x + r.w) * s);
  // How far a box may grow: a long Thai surname is 6–7 line heights wide; the cap keeps a box from running across a picture.
  const reach = Math.round(Math.max(8 * hPx, R - L));
  const xa = Math.max(0, L - reach);
  const xb = Math.min(img.width, R + reach);
  if (y1 - y0 < 2 || xb - xa < 4) return padded;
  const strip = (from: number, to: number) => Array.from({ length: Math.max(1, Math.round((to - from) * s)) }, (_, i) => Math.round(from * s) + i);
  const bg = background(img, xa, xb, [...strip(r.y - r.h * 0.45, r.y - r.h * 0.2), ...strip(r.y + r.h * 1.35, r.y + r.h * 1.6)]);
  const ink = (x: number) => {
    if (x < 0 || x >= img.width) return false;
    for (let y = y0; y < y1; y++) if (Math.abs(luma(img.data, (y * img.width + x) * 4) - bg) > 70) return true;
    return false;
  };
  // A real gap between words is wider than the gaps between letters of a word.
  const gap = Math.max(2, Math.round(hPx * 0.2));
  const grow = (from: number, step: 1 | -1, limit: number) => {
    if (!(ink(from) || ink(from - step))) return from; // the estimated edge is already in a gap: nothing cut
    let last = from;
    let blank = 0;
    for (let x = from; step > 0 ? x < limit : x > limit; x += step) {
      if (ink(x)) {
        last = x;
        blank = 0;
      } else if (++blank > gap) break;
    }
    return last;
  };
  const right = grow(R, 1, xb) + 1;
  const left = grow(L, -1, xa - 1);
  const margin = r.h * 0.12;
  const x = Math.min(padded.x, left / s - margin);
  const xr = Math.max(padded.x + padded.w, right / s + margin);
  return { x, y: padded.y, w: xr - x, h: padded.h };
}
