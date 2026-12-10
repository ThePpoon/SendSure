import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfText, fromBase64, rectsFor, toBase64 } from '../../src/files/pdf';
import { detect } from '../../src/pipeline/detect';

const load = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/${name}`));
const extract = (name: string) => extractPdfText(pdfjs as never, load(name));

describe('PDF attachments (fixtures from tests/fixtures/make-pdfs.mjs, fabricated data)', () => {
  it('reads the Thai text layer of every page, and the detectors find the personal data in it', async () => {
    const r = await extract('patient-th.pdf');
    if (!r.ok) throw new Error(r.reason);
    expect(r.pages).toBe(2);
    expect(r.scanned).toBe(false);
    const found = detect(r.text).map((s) => s.type);
    expect(found).toEqual(expect.arrayContaining(['PERSON', 'THAI_ID', 'PHONE', 'EMAIL']));
    expect(r.text).toContain('089-555-0199'); // page 2 too
  });

  it('knows where each finding sits on the page, to draw a box over it', async () => {
    const r = await extract('patient-th.pdf');
    if (!r.ok) throw new Error(r.reason);
    expect(r.sizes).toHaveLength(2);
    const [pw, ph] = r.sizes[0]!;
    const box = (value: string) => {
      const at = r.text.indexOf(value);
      return rectsFor(r.items, at, at + value.length, r.text);
    };
    const id = box('1-1037-02071-81-1');
    expect(id).toHaveLength(1); // one line, one box
    expect(id[0]!.p).toBe(0);
    expect(id[0]!.x).toBeGreaterThan(0);
    expect(id[0]!.x + id[0]!.w).toBeLessThan(pw);
    expect(id[0]!.y).toBeGreaterThan(0);
    expect(id[0]!.y).toBeLessThan(ph / 2); // near the top of an A4 page
    expect(id[0]!.w).toBeGreaterThan(40);
    const phone = box('081-555-0142');
    expect(phone[0]!.y).toBeGreaterThan(id[0]!.y); // the line below
    expect(box('089-555-0199')[0]!.p).toBe(1); // page 2
  });

  it('a clean PDF gives text and no findings', async () => {
    const r = await extract('clean-th.pdf');
    if (!r.ok) throw new Error(r.reason);
    expect(r.text).toContain('ไตรมาส');
    expect(detect(r.text)).toEqual([]);
  });

  it('a scanned PDF (picture only) is reported as a scan, not as clean', async () => {
    const r = await extract('scan.pdf');
    expect(r.ok && r.scanned).toBe(true);
  });

  it('garbage is "invalid", not a crash', async () => {
    const r = await extractPdfText(pdfjs as never, new TextEncoder().encode('%PDF-1.4 not really'));
    expect(r.ok).toBe(false);
  });

  it('base64 round-trips large binaries (chunked, no stack overflow)', () => {
    const big = new Uint8Array(3_000_000).map((_, i) => (i * 7) & 255);
    const back = fromBase64(toBase64(big));
    expect(back.length).toBe(big.length);
    expect(Buffer.compare(Buffer.from(back), Buffer.from(big))).toBe(0);
  });
});
