import { describe, expect, it } from 'vitest';
import { padBox } from '../../src/files/redactPlan';
import { finalBox, type Raster } from '../../src/files/snap';

/** A white page (scale 1) with black "words": [x0, x1) column ranges on one text line. */
function page(words: Array<[number, number]>, lineTop = 20, lineHeight = 20): Raster {
  const width = 400, height = 80;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x0, x1] of words)
    for (let y = lineTop + 6; y < lineTop + lineHeight; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
  return { width, height, data, scale: 1 };
}
// One text line: font box from y=20, height 20. Words: [40,120) [122,220) [260,300) — the 2 px gap is
// between letters of one word (as in a real font), 40 px is a gap between words.
const img = page([[40, 120], [122, 220], [260, 300]]);
const line = { y: 20, h: 20 };

describe('boxes grow to whole words on the rendered page', () => {
  it('a box that ends in the middle of a word grows to the end of the word', () => {
    const b = finalBox({ x: 40, w: 100, ...line }, img); // estimate ends at 140, inside the 2nd syllable
    expect(b.x + b.w).toBeGreaterThanOrEqual(220);
    expect(b.x + b.w).toBeLessThan(260); // but not into the next word
  });

  it('it grows to the left too, through a letter gap but not a word gap', () => {
    const b = finalBox({ x: 150, w: 60, ...line }, img); // starts inside the 2nd syllable
    expect(b.x).toBeLessThanOrEqual(40);
  });

  it('a box whose edges already sit in gaps keeps the padded size', () => {
    const r = { x: 258, w: 44, ...line };
    expect(finalBox(r, img)).toEqual(padBox(r));
  });

  it('works on coloured backgrounds (Canva designs): ink is what differs from the background', () => {
    const tinted = page([[40, 120], [122, 220]]);
    for (let i = 0; i < tinted.data.length; i += 4) if (tinted.data[i] === 255) (tinted.data[i] = 30), (tinted.data[i + 1] = 60), (tinted.data[i + 2] = 120); // dark blue page
    for (let i = 0; i < tinted.data.length; i += 4) if (tinted.data[i] === 0) tinted.data[i] = tinted.data[i + 1] = tinted.data[i + 2] = 250; // white text
    const b = finalBox({ x: 40, w: 100, ...line }, tinted);
    expect(b.x + b.w).toBeGreaterThanOrEqual(220);
  });

  it('without pixels it is the padded estimate', () => {
    const r = { x: 10, w: 10, ...line };
    expect(finalBox(r)).toEqual(padBox(r));
  });
});
