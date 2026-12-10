// Traces assets/brand/sendsure-source.png (the SendSure wordmark on white) into SVG, using Playwright's
// Chromium to decode the image (no native image tools). Writes:
//   assets/brand/logo.svg / logo-light.svg            the S-arrow mark alone (icons, small spots)
//   assets/brand/wordmark.svg / wordmark-light.svg    the full "SendSure." (headers)
// "-light" variants are for dark grounds. Re-run after replacing the source image:
//   node scripts/trace-logo.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const png = readFileSync('assets/brand/sendsure-source.png').toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const loops = await page.evaluate(async (b64) => {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ink[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2] < 150 ? 1 : 0;
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? ink[y * w + x] : 0);

  // Boundary edges between ink and paper, oriented clockwise around ink; then chained into closed loops.
  const W = w + 1;
  const next = new Map(); // vertex -> list of next vertices
  const add = (x1, y1, x2, y2) => {
    const k = y1 * W + x1;
    const v = y2 * W + x2;
    const l = next.get(k);
    l ? l.push(v) : next.set(k, [v]);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(x, y, x + 1, y);
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) add(x, y + 1, x, y);
    }
  const out = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const pts = [];
      let k = start;
      do {
        pts.push([k % W, Math.floor(k / W)]);
        const l = next.get(k);
        const v = l.pop();
        if (!l.length) next.delete(k);
        k = v;
      } while (k !== start && next.has(k));
      if (pts.length > 8) out.push(pts);
    }
  }

  // Douglas–Peucker on each closed loop.
  const simplify = (pts, eps) => {
    const dp = (a, b, keep) => {
      let max = 0, idx = -1;
      const [x1, y1] = pts[a], [x2, y2] = pts[b];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      for (let i = a + 1; i < b; i++) {
        const dd = Math.abs((y2 - y1) * pts[i][0] - (x2 - x1) * pts[i][1] + x2 * y1 - y2 * x1) / len;
        if (dd > max) (max = dd), (idx = i);
      }
      if (max > eps) {
        dp(a, idx, keep);
        keep.push(idx);
        dp(idx, b, keep);
      }
    };
    const far = pts.reduce((best, p, i) => (Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) > Math.hypot(pts[best][0] - pts[0][0], pts[best][1] - pts[0][1]) ? i : best), 0);
    const keep = [0];
    dp(0, far, keep);
    keep.push(far);
    const closed = [...pts, pts[0]];
    const k2 = [];
    const sub = closed.slice(far);
    const dp2 = (a, b) => {
      let max = 0, idx = -1;
      const [x1, y1] = sub[a], [x2, y2] = sub[b];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      for (let i = a + 1; i < b; i++) {
        const dd = Math.abs((y2 - y1) * sub[i][0] - (x2 - x1) * sub[i][1] + x2 * y1 - y2 * x1) / len;
        if (dd > max) (max = dd), (idx = i);
      }
      if (max > eps) {
        dp2(a, idx);
        k2.push(idx + far);
        dp2(idx, b);
      }
    };
    dp2(0, sub.length - 1);
    return [...keep, ...k2].sort((a, b) => a - b).map((i) => closed[i]);
  };
  return out.map((p) => simplify(p, 1.1));
}, png);
await browser.close();

const bbox = (ls) => {
  const xs = ls.flat().map((p) => p[0]), ys = ls.flat().map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
// The S-arrow ends before the first letter of "end"; everything to its right is the text.
const isMark = (l) => bbox([l]).x1 < 790;
const mark = loops.filter(isMark), text = loops.filter((l) => !isMark(l));
const path = (ls) => ls.map((l) => 'M' + l.map(([x, y]) => `${x} ${y}`).join(' ') + 'Z').join('');

const grad = (id, b, stops) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${b.x0}" y1="0" x2="${b.x1}" y2="0">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
const DARK = [[0, '#0e0e0e'], [0.48, '#4d4d4d'], [1, '#0a0a0a']];
const LIGHT = [[0, '#ffffff'], [0.48, '#b4b4b4'], [1, '#ffffff']];
const TEXT_DARK = [[0, '#050505'], [0.45, '#3a3a3a'], [1, '#050505']];
const TEXT_LIGHT = [[0, '#ffffff'], [0.45, '#c4c4c4'], [1, '#ffffff']];

const mb = bbox(mark), tb = bbox(text), all = bbox(loops);
const square = (b, pad) => {
  const s = Math.max(b.x1 - b.x0, b.y1 - b.y0) + pad * 2;
  return `${Math.round((b.x0 + b.x1 - s) / 2)} ${Math.round((b.y0 + b.y1 - s) / 2)} ${s} ${s}`;
};
const head = '<!-- Generated by scripts/trace-logo.mjs from assets/brand/sendsure-source.png. -->';
const svg = (vb, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${label}">${head}${body}</svg>\n`;

for (const light of [false, true]) {
  const sfx = light ? '-light' : '';
  const markBody = (id) => `<defs>${grad(id, mb, light ? LIGHT : DARK)}</defs><path fill="url(#${id})" fill-rule="evenodd" d="${path(mark)}"/>`;
  writeFileSync(`assets/brand/logo${sfx}.svg`, svg(square(mb, 8), markBody(`ssm${sfx}`), 'SendSure'));
  const wb = `${all.x0 - 6} ${all.y0 - 6} ${all.x1 - all.x0 + 12} ${all.y1 - all.y0 + 12}`;
  writeFileSync(
    `assets/brand/wordmark${sfx}.svg`,
    svg(
      wb,
      `<defs>${grad(`ssw${sfx}`, mb, light ? LIGHT : DARK)}${grad(`sst${sfx}`, tb, light ? TEXT_LIGHT : TEXT_DARK)}</defs>` +
        `<path fill="url(#ssw${sfx})" fill-rule="evenodd" d="${path(mark)}"/><path fill="url(#sst${sfx})" fill-rule="evenodd" d="${path(text)}"/>`,
      'SendSure',
    ),
  );
}
console.log(`mark: ${mark.length} loops, text: ${text.length} loops, points: ${loops.flat().length}`);
