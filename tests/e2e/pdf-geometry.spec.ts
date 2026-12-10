import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Do the black boxes cover the whole value? PDFs made by Chromium from HTML, where the browser tells us
 * exactly where each value was drawn (getClientRects). Then the same code as the preview and the redacted
 * copy places its boxes, and every value must be covered completely, in every font and layout below.
 * Thai document fonts differ a lot in proportions (Angsana and Cordia are narrow), Canva-style letter
 * spacing and Word-style justified text stretch the gaps, and addresses wrap over lines.
 */
const anuphan = readFileSync(resolve('node_modules/@fontsource/anuphan/files/anuphan-thai-400-normal.woff2')).toString('base64');

// Fabricated data only.
const LINES = (v: (s: string) => string) => `
  <p>ชื่อ-นามสกุล: ${v('นายสมชาย ใจดี')}</p>
  <p>เลขประจำตัวประชาชน ${v('1-1037-02071-81-1')}</p>
  <p>ที่อยู่: ${v('99/12 หมู่ 4 ซอยสุขุมวิท 101 ถนนสุขุมวิท แขวงบางจาก เขตพระโขนง กรุงเทพมหานคร 10260')}</p>
  <p>โทรศัพท์ ${v('081-555-0142')} อีเมล ${v('somchai.j@example.com')}</p>
  <p>ข้าพเจ้า ${v('นางสาวมาลี รักเรียน')} ขอรับรองว่าข้อความข้างต้นเป็นความจริงทุกประการ และยินยอมให้ตรวจสอบได้</p>
  <p>Name: ${v('Somchai Jaidee')} &nbsp; Phone: ${v('+66 81 555 0142')}</p>`;

const CASES: Array<{ name: string; css: string }> = [
  { name: 'Tahoma 14', css: 'font: 14pt Tahoma' },
  { name: 'Angsana New 20 (narrow, classic Thai documents)', css: 'font: 20pt "Angsana New"' },
  { name: 'Cordia New 18 bold', css: 'font: bold 18pt "Cordia New"' },
  { name: 'Browallia New 18, word spacing', css: 'font: 18pt "Browallia New"; word-spacing: 6px' },
  { name: 'Leelawadee UI 12, justified narrow column', css: 'font: 12pt "Leelawadee UI"; text-align: justify; width: 330px' },
  { name: 'Anuphan 13, letter spacing (Canva-style)', css: 'font: 13pt Anuphan; letter-spacing: 0.08em' },
  { name: 'Leelawadee 11, long lines', css: 'font: 11pt Leelawadee; width: 520px' },
];
const VALUES = ['นายสมชาย ใจดี', '1-1037-02071-81-1', '99/12 หมู่ 4 ซอยสุขุมวิท 101 ถนนสุขุมวิท แขวงบางจาก เขตพระโขนง กรุงเทพมหานคร 10260', '081-555-0142', 'somchai.j@example.com', 'นางสาวมาลี รักเรียน', 'Somchai Jaidee', '+66 81 555 0142'];

let bundle: Promise<string> | null = null;
const geometryJs = () =>
  (bundle ??= build({ entryPoints: [resolve('tests/e2e/mocks/geometry.ts')], bundle: true, format: 'iife', globalName: 'TGGeo', write: false, logLevel: 'silent' }).then(
    (r) => r.outputFiles[0]!.text,
  ));

test('black boxes cover every value completely, in every font and layout', async ({ browser }) => {
  const page = await browser.newPage();
  await page.route('http://geo.test/**', async (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/pdf.mjs') return r.fulfill({ contentType: 'text/javascript', body: readFileSync('node_modules/pdfjs-dist/build/pdf.mjs') });
    if (u === '/pdf.worker.mjs') return r.fulfill({ contentType: 'text/javascript', body: readFileSync('node_modules/pdfjs-dist/build/pdf.worker.mjs') });
    if (u === '/geo.js') return r.fulfill({ contentType: 'text/javascript', body: await geometryJs() });
    return r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><script src="/geo.js"></script></body></html>' });
  });

  const report: string[] = [];
  let worst = 1;
  for (const c of CASES) {
    // 1. The document, and where the browser really drew each value (CSS px → PDF points: × 0.75).
    const doc = await browser.newPage();
    await doc.setContent(`<!doctype html><html lang="th"><head><style>
      @font-face { font-family: Anuphan; src: url(data:font/woff2;base64,${anuphan}) format('woff2'); }
      @page { size: A4; margin: 0; } html, body { margin: 0; } body { padding: 40px; ${c.css}; width: auto; }
      .col { ${c.css.includes('width') ? '' : 'width: 640px;'} }
    </style></head><body><div class="col">${LINES((s) => s)}</div></body></html>`);
    await doc.evaluate(() => document.fonts.ready);
    // Values are plain text in the middle of a line (one text run, as Word and Canva write them); a Range
    // over the characters gives where they were drawn.
    const truth = await doc.evaluate((values) => {
      const nodes: Text[] = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) nodes.push(walk.currentNode as Text);
      return values.map((v) => {
        for (const n of nodes) {
          const at = n.data.indexOf(v);
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(n, at);
          range.setEnd(n, at + v.length);
          return [...range.getClientRects()].filter((r) => r.width > 1).map((r) => ({ x: r.x * 0.75, y: r.y * 0.75, w: r.width * 0.75, h: r.height * 0.75 }));
        }
        return [];
      });
    }, VALUES);
    const pdf = await doc.pdf({ format: 'A4', margin: { top: '0', bottom: '0', left: '0', right: '0' } });
    await doc.close();

    // 2. Our boxes, from the PDF alone.
    await page.goto('http://geo.test/');
    const ours = await page.evaluate(
      async ({ b64, values }) => {
        const pdfjs = await import('/pdf.mjs' as string);
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
        const data = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
        const d = await pdfjs.getDocument({ data }).promise;
        return (window as unknown as { TGGeo: { boxesFor: (doc: unknown, v: string[]) => Promise<Array<{ found: boolean; boxes: Array<{ p: number; x: number; y: number; w: number; h: number }> }>> } }).TGGeo.boxesFor(d, values);
      },
      { b64: pdf.toString('base64'), values: VALUES },
    );

    // 3. Coverage: points across each drawn value (middle band of the line) that fall inside a box.
    for (const [i, v] of VALUES.entries()) {
      const o = ours[i]!;
      expect(o.found, `${c.name}: "${v}" not found in the extracted text`).toBe(true);
      let inside = 0;
      let total = 0;
      for (const r of truth[i]!) {
        for (let fx = 0.02; fx <= 0.98; fx += 0.024)
          for (const fy of [0.3, 0.5, 0.7]) {
            const x = r.x + r.w * fx, y = r.y + r.h * fy;
            total++;
            if (o.boxes.some((b) => b.p === 0 && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)) inside++;
          }
      }
      const cov = inside / total;
      const trueW = truth[i]!.reduce((n, r) => n + r.w, 0);
      const boxW = o.boxes.reduce((n, b) => n + b.w, 0);
      worst = Math.min(worst, cov);
      report.push(`${cov === 1 ? 'ok ' : 'MISS'} ${(cov * 100).toFixed(1).padStart(5)}%  box/true width ${(boxW / trueW).toFixed(2)}  ${c.name}  "${v.slice(0, 30)}"`);
    }
  }
  console.log(report.join('\n'));
  expect(worst, report.filter((l) => l.startsWith('MISS')).join('\n')).toBe(1);
});

/**
 * The hard case: a whole line in ONE text run (Word, Canva and most PDF libraries write lines this way),
 * so the box position inside the run must be estimated. Built with pdf-lib from real Thai fonts, where
 * the true position of every value is known from the font's own advance widths (plus letter spacing).
 */
import { PDFDocument, setCharacterSpacing } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { existsSync } from 'node:fs';

const NO_SHAPING = Object.fromEntries(['calt', 'ccmp', 'liga', 'locl', 'mark', 'mkmk', 'kern', 'rlig', 'clig'].map((f) => [f, false]));
const RUN_FONTS = [
  { name: 'Tahoma', file: 'C:/Windows/Fonts/tahoma.ttf' },
  { name: 'Leelawadee UI', file: 'C:/Windows/Fonts/LeelawUI.ttf' },
  { name: 'Leelawadee', file: 'C:/Windows/Fonts/leelawad.ttf' },
  { name: 'Anuphan', file: resolve('public/fonts/pdf/thai.ttf') },
].filter((f) => existsSync(f.file));

// Thai-only fonts (Anuphan subset) cannot draw Latin: keep lines Thai + digits + punctuation the font has.
const RUN_LINES: Array<[string, string]> = [
  ['ชื่อ-นามสกุล นายสมชาย ใจดี ตำแหน่ง ผู้จัดการฝ่ายขาย', 'นายสมชาย ใจดี'],
  ['ข้าพเจ้านางสาวมาลี รักเรียน ขอรับรองว่าข้อมูลถูกต้อง', 'นางสาวมาลี รักเรียน'],
  ['เลขประจำตัวประชาชน 1-1037-02071-81-1 ออกให้ ณ เขตบางรัก', '1-1037-02071-81-1'],
  ['ที่อยู่ 99/12 หมู่ 4 ถนนสุขุมวิท แขวงบางจาก เขตพระโขนง กรุงเทพมหานคร 10260 ติดต่อได้', '99/12 หมู่ 4 ถนนสุขุมวิท แขวงบางจาก เขตพระโขนง กรุงเทพมหานคร 10260'],
  ['โทรศัพท์มือถือ 081-555-0142 หรือ 02-555-0199 ในเวลาทำการ', '081-555-0142'],
  ['ผู้ติดต่อฉุกเฉิน นางสมศรี ใจดี (มารดา) โทร 089-555-0177', 'นางสมศรี ใจดี'],
];

test('single-run lines (Word / Canva style): boxes still cover every value completely', async ({ browser }) => {
  test.skip(RUN_FONTS.length === 0, 'no Thai fonts on this machine');
  const page = await browser.newPage();
  await page.route('http://geo.test/**', async (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/pdf.mjs') return r.fulfill({ contentType: 'text/javascript', body: readFileSync('node_modules/pdfjs-dist/build/pdf.mjs') });
    if (u === '/pdf.worker.mjs') return r.fulfill({ contentType: 'text/javascript', body: readFileSync('node_modules/pdfjs-dist/build/pdf.worker.mjs') });
    if (u === '/geo.js') return r.fulfill({ contentType: 'text/javascript', body: await geometryJs() });
    return r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><script src="/geo.js"></script></body></html>' });
  });

  const report: string[] = [];
  let worst = 1;
  for (const f of RUN_FONTS)
    for (const spacing of [0, 0.6, 1.5]) {
      const pdf = await PDFDocument.create();
      pdf.registerFontkit(fontkit);
      const font = await pdf.embedFont(readFileSync(f.file), { subset: false, features: NO_SHAPING });
      const pg = pdf.addPage([595, 842]);
      const size = 13;
      const glyphs = new Set(font.getCharacterSet());
      const lines = RUN_LINES.filter(([line]) => [...line].every((ch) => ch === ' ' || glyphs.has(ch.codePointAt(0)!)));
      const truth: Array<{ x: number; y: number; w: number; h: number }> = [];
      lines.forEach(([line, value], i) => {
        const x0 = 40, base = 80 + i * 40;
        const at = line.indexOf(value);
        pg.pushOperators(setCharacterSpacing(spacing));
        pg.drawText(line, { x: x0, y: 842 - base, size, font });
        // Advance widths (+ letter spacing per character) up to the value, and over it.
        const adv = (s: string) => font.widthOfTextAtSize(s, size) + spacing * [...s].length;
        truth.push({ x: x0 + adv(line.slice(0, at)), y: base - size, w: adv(value) - spacing, h: size * 1.1 });
      });
      pg.pushOperators(setCharacterSpacing(0));
      const bytes = await pdf.save();

      await page.goto('http://geo.test/');
      const ours = await page.evaluate(
        async ({ b64, values }) => {
          const pdfjs = await import('/pdf.mjs' as string);
          pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
          const data = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
          const d = await pdfjs.getDocument({ data }).promise;
          return (window as unknown as { TGGeo: { boxesFor: (doc: unknown, v: string[]) => Promise<Array<{ found: boolean; boxes: Array<{ p: number; x: number; y: number; w: number; h: number }> }>> } }).TGGeo.boxesFor(d, values);
        },
        { b64: Buffer.from(bytes).toString('base64'), values: lines.map((l) => l[1]) },
      );

      lines.forEach(([, v], i) => {
        const o = ours[i]!;
        if (!o.found) {
          worst = 0;
          report.push(`MISS not found  ${f.name}  "${v}"`);
          return;
        }
        const r = truth[i]!;
        let inside = 0, total = 0;
        for (let fx = 0.01; fx <= 0.99; fx += 0.0196)
          for (const fy of [0.35, 0.6, 0.85]) {
            const x = r.x + r.w * fx, y = r.y + r.h * fy;
            total++;
            if (o.boxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)) inside++;
          }
        const cov = inside / total;
        const boxW = o.boxes.reduce((n, b) => n + b.w, 0);
        const left = (o.boxes[0]?.x ?? 0) - r.x;
        worst = Math.min(worst, cov);
        report.push(`${cov === 1 ? 'ok ' : 'MISS'} ${(cov * 100).toFixed(1).padStart(5)}%  box/true ${(boxW / r.w).toFixed(2)}  left edge ${left >= 0 ? '+' : ''}${left.toFixed(1)}pt  ${f.name} spacing ${spacing}  "${v.slice(0, 24)}"`);
      });
    }
  console.log(report.join('\n'));
  expect(worst, report.filter((l) => l.startsWith('MISS')).join('\n')).toBe(1);
});
