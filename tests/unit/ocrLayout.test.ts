import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boxesFor, joinPages, layoutPage, locate, type EngineData } from '../../src/ocr/layout';
import { detect } from '../../src/pipeline/detect';

/** Real output of the Thai+English engine on a generated page of fabricated data (tests/fixtures/ocr-sample.json). */
const sample = JSON.parse(readFileSync('tests/fixtures/ocr-sample.json', 'utf8')) as EngineData & { width: number; height: number };
const page = layoutPage(sample, sample.width, sample.height);
const find = (value: string) => {
  const s = page.text.indexOf(value);
  return { start: s, end: s + value.length };
};

describe('OCR layout: from engine tokens to checkable text', () => {
  it('builds readable text, line by line, with the spaces the page has and none inside Thai words', () => {
    expect(page.text).toContain('ชื่อผู้ป่วย นายสมชาย ใจดี');
    expect(page.text).toContain('เลขบัตรประชาชน 1-1037-02071-81-1');
    expect(page.text).toContain('โทร 081-555-0142');
    expect(page.text).toContain('somchai.j@example.com');
    expect(page.text).not.toMatch(/ใ บ|ส ่ ง/); // not one space per glyph
  });

  it('aligns every token to its place in the text', () => {
    expect(page.words.length).toBeGreaterThan(50);
    for (const w of page.words) {
      expect(w.s).toBeGreaterThanOrEqual(0);
      expect(w.e).toBeGreaterThan(w.s);
      expect(w.e).toBeLessThanOrEqual(page.text.length);
      expect(w.x0).toBeGreaterThanOrEqual(0);
      expect(w.x1).toBeLessThanOrEqual(1);
      expect(w.y1).toBeGreaterThan(w.y0);
    }
    const phone = page.words.filter((w) => page.text.slice(w.s, w.e).match(/^\d/) && w.s >= find('081-555-0142').start && w.e <= find('081-555-0142').end);
    expect(phone.length).toBeGreaterThan(0);
  });

  it('the detectors find the values in the OCR text (Thai ID, phone, email, name, address)', () => {
    const types = new Map(detect(page.text).map((s) => [page.text.slice(s.start, s.end).replace(/\D/g, '') || page.text.slice(s.start, s.end), s.type]));
    expect(types.get('1103702071811')).toBe('THAI_ID');
    expect(types.get('0815550142')).toBe('PHONE');
    expect(types.get('somchai.j@example.com')).toBe('EMAIL');
    expect([...types.values()]).toEqual(expect.arrayContaining(['PERSON', 'ADDRESS']));
  });

  it('a finding becomes one padded box per line it touches, over the right place on the page', () => {
    const phone = find('081-555-0142');
    const boxes = boxesFor(page, phone.start, phone.end);
    expect(boxes).toHaveLength(1);
    const b = boxes[0]!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(1);
    expect(b.y + b.h).toBeLessThanOrEqual(1);
    // the phone line is the 4th line, below the ID line: a box under the first lines and not full width
    const id = boxesFor(page, find('1-1037-02071-81-1').start, find('1-1037-02071-81-1').end)[0]!;
    expect(b.y).toBeGreaterThan(id.y);
    expect(b.w).toBeLessThan(0.5);
    // it is padded past the tokens themselves
    const toks = page.words.filter((w) => w.s >= phone.start && w.e <= phone.end);
    expect(b.x).toBeLessThan(Math.min(...toks.map((w) => w.x0)));
    expect(b.x + b.w).toBeGreaterThan(Math.max(...toks.map((w) => w.x1)));
  });

  it('a finding that starts inside a token covers that whole token, and one with no tokens has no box', () => {
    const phone = find('081-555-0142');
    const part = boxesFor(page, phone.start + 4, phone.start + 6); // "55" inside the number
    expect(part).toHaveLength(1);
    expect(boxesFor(page, 999_999, 1_000_000)).toEqual([]);
  });

  it('several pages join into one text with page starts, and positions map back to a page', () => {
    const j = joinPages([page, page]);
    expect(j.pageStarts).toEqual([0, page.text.length + 1]);
    expect(locate(j.pageStarts, 5)).toEqual({ page: 0, local: 5 });
    expect(locate(j.pageStarts, j.pageStarts[1]! + 7)).toEqual({ page: 1, local: 7 });
  });

  it('survives an engine that returns nothing or tokens the line text does not contain', () => {
    expect(layoutPage({ blocks: null }, 100, 100)).toMatchObject({ text: '', words: [] });
    const odd = layoutPage({ blocks: [{ paragraphs: [{ lines: [{ text: 'abc def', bbox: { x0: 0, y0: 0, x1: 10, y1: 10 }, words: [{ text: 'abc', bbox: { x0: 0, y0: 0, x1: 3, y1: 10 } }, { text: 'zzz', bbox: { x0: 4, y0: 0, x1: 6, y1: 10 } }, { text: 'def', bbox: { x0: 7, y0: 0, x1: 10, y1: 10 } }] }] }] }] }, 10, 10);
    expect(odd.text).toBe('abc def\n\n');
    expect(odd.words.map((w) => odd.text.slice(w.s, w.e))).toEqual(['abc', 'def']);
  });
});
