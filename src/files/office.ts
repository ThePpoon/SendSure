import JSZip from 'jszip';

/**
 * Word (.docx) and Excel (.xlsx) attachments: read their text so it can be checked, and write a copy of the same type with
 * chosen values removed. Both are zip files of XML; this works on the XML text directly and rewrites only the text
 * runs it must, so formatting, tables, styles, formulas and every other part stay exactly as they were.
 *
 * What counts as text (and so is checked and can be redacted):
 *   docx: body, headers, footers, footnotes, endnotes, comments, text boxes, and TEXT THAT WAS DELETED WITH TRACKED CHANGES
 *         (w:delText still sits in the file), including hidden text.
 *   xlsx: every cell of every sheet (also hidden ones), shared strings, inline strings, formula results, long numbers
 *         (IDs, card numbers), and shared strings no cell uses any more (deleted cells leave their text behind).
 * What is NOT checked (reported as warnings so the person is told): images, charts, embedded objects, macros, hyperlink
 * targets, and legacy .doc / .xls files (not supported at all).
 * The author, last editor and company in the document properties are cleared in the copy.
 */
export type OfficeFormat = 'docx' | 'xlsx';
export const OFFICE_MIME: Record<OfficeFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
export const MAX_OFFICE_BYTES = 25_000_000;
const MAX_TEXT_CHARS = 5_000_000;

export type OfficeWarning = 'images' | 'charts' | 'embedded' | 'macros' | 'links' | 'comments';

export function officeFormat(f: { name: string; type: string }): OfficeFormat | null {
  if (f.type === OFFICE_MIME.docx || /\.docx$/i.test(f.name)) return 'docx';
  if (f.type === OFFICE_MIME.xlsx || /\.xlsx$/i.test(f.name)) return 'xlsx';
  return null;
}

export class OfficeError extends Error {
  constructor(public reason: 'password' | 'corrupt' | 'size') {
    super(reason);
  }
}

// ------------------------------------------------------------------ model

/** One run of text in the XML: `<w:t>..</w:t>`, `<t>..</t>` or a `<v>..</v>` holding a string. */
interface Run {
  part: string;
  /** Where the whole element is in the part's XML, and its parts. */
  xmlStart: number;
  xmlEnd: number;
  tag: string;
  attrs: string;
  /** Decoded text, and where it starts inside its unit. */
  text: string;
  localStart: number;
}

/** A piece of editable text: a paragraph, a shared string, an inline string, a numeric cell. */
interface Unit {
  runs: Run[];
  /** A number stored in a cell: edited by turning the cell into an inline string. */
  numeric?: { part: string; xmlStart: number; xmlEnd: number; attrs: string; text: string };
  length: number;
}

/** Where a unit's text sits in the document text (a unit can appear several times: a shared string used by many cells). */
interface Segment {
  start: number;
  end: number;
  unit: Unit;
  label: string;
}

export interface OfficeDoc {
  format: OfficeFormat;
  /** All the text, one paragraph or cell per line. This is what is checked. */
  text: string;
  warnings: OfficeWarning[];
  /** Human place of a position in the text: "Sheet1!B3", "paragraph 12", "header". */
  placeAt(pos: number): string;
  /** Internal: what redaction needs. */
  zip: JSZip;
  segments: Segment[];
}

// ------------------------------------------------------------------ XML text

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const xmlDecode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
export const xmlEncode = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// eslint-disable-next-line no-control-regex
const stripControl = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const attrOf = (attrs: string, name: string): string | undefined => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1];

/** The runs `<tag ...>text</tag>` inside xml[from..to), with absolute offsets. */
function runsIn(part: string, xml: string, tag: string, from = 0, to = xml.length, skip: Array<[number, number]> = []): Run[] {
  const re = new RegExp(`<${tag}(\\s[^>]*)?>([^<]*)</${tag}>`, 'g');
  re.lastIndex = from;
  const out: Run[] = [];
  for (let m = re.exec(xml); m && m.index < to; m = re.exec(xml)) {
    if (m.index + m[0].length > to) break;
    if (skip.some(([a, b]) => m!.index >= a && m!.index < b)) continue;
    out.push({ part, xmlStart: m.index, xmlEnd: m.index + m[0].length, tag, attrs: m[1] ?? '', text: xmlDecode(m[2]!), localStart: 0 });
  }
  return out;
}

function unitFromRuns(runs: Run[], virtual: Array<{ at: number; ch: string }> = []): { unit: Unit; text: string } {
  // `virtual` are tab / line-break characters that sit between runs in Word; they are part of the text but not editable.
  let text = '';
  let vi = 0;
  for (const r of runs) {
    while (vi < virtual.length && virtual[vi]!.at <= r.xmlStart) text += virtual[vi++]!.ch;
    r.localStart = text.length;
    text += r.text;
  }
  while (vi < virtual.length) text += virtual[vi++]!.ch;
  return { unit: { runs, length: text.length }, text };
}

// ------------------------------------------------------------------ reading

async function loadZip(bytes: ArrayBuffer | Uint8Array, format: OfficeFormat): Promise<JSZip> {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length > MAX_OFFICE_BYTES) throw new OfficeError('size');
  // A password-protected Office file is an OLE container (D0 CF 11 E0), not a zip.
  if (u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) throw new OfficeError('password');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(u8);
  } catch {
    throw new OfficeError('corrupt');
  }
  const main = format === 'docx' ? 'word/document.xml' : 'xl/workbook.xml';
  if (!zip.file(main)) throw new OfficeError('corrupt');
  return zip;
}

function warningsOf(zip: JSZip, format: OfficeFormat, rels: string): OfficeWarning[] {
  const names = Object.keys(zip.files);
  const w = new Set<OfficeWarning>();
  const dir = format === 'docx' ? 'word' : 'xl';
  if (names.some((n) => n.startsWith(`${dir}/media/`))) w.add('images');
  if (names.some((n) => n.startsWith(`${dir}/charts/`) || n.startsWith(`${dir}/diagrams/`))) w.add('charts');
  if (names.some((n) => n.startsWith(`${dir}/embeddings/`) || n.startsWith(`${dir}/activeX/`) || n.startsWith(`${dir}/ink/`))) w.add('embedded');
  if (names.some((n) => /vbaProject\.bin$/i.test(n))) w.add('macros');
  if (/TargetMode="External"/i.test(rels)) w.add('links');
  if (format === 'xlsx' && names.some((n) => /^xl\/(comments|threadedComments)/.test(n))) w.add('comments');
  return [...w];
}

const sortedNames = (zip: JSZip, re: RegExp) =>
  Object.keys(zip.files)
    .filter((n) => re.test(n))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

async function readDocx(zip: JSZip): Promise<{ text: string; segments: Segment[]; rels: string }> {
  const parts = [
    'word/document.xml',
    ...sortedNames(zip, /^word\/header\d*\.xml$/),
    ...sortedNames(zip, /^word\/footer\d*\.xml$/),
    ...(['word/footnotes.xml', 'word/endnotes.xml', 'word/comments.xml'].filter((p) => zip.file(p))),
  ];
  const label = (p: string, n: number) =>
    p === 'word/document.xml' ? `paragraph ${n}` : /header/.test(p) ? 'header' : /footer/.test(p) ? 'footer' : /footnotes/.test(p) ? 'footnote' : /endnotes/.test(p) ? 'endnote' : 'comment';
  const segments: Segment[] = [];
  let text = '';
  for (const part of parts) {
    const xml = await zip.file(part)!.async('string');
    let n = 0;
    for (const para of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
      n++;
      const pStart = para.index!;
      const body = para[0];
      const tokens = [...body.matchAll(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|<w:delText(?:\s[^>]*)?>[^<]*<\/w:delText>|<w:tab\s*\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g)];
      const runs: Run[] = [];
      const virtual: Array<{ at: number; ch: string }> = [];
      for (const t of tokens) {
        const abs = pStart + t.index!;
        if (t[0].startsWith('<w:tab')) virtual.push({ at: abs, ch: '\t' });
        else if (t[0].startsWith('<w:br') || t[0].startsWith('<w:cr')) virtual.push({ at: abs, ch: '\n' });
        else {
          const tag = t[0].startsWith('<w:delText') ? 'w:delText' : 'w:t';
          const m = new RegExp(`^<${tag}(\\s[^>]*)?>([^<]*)</${tag}>$`).exec(t[0])!;
          runs.push({ part, xmlStart: abs, xmlEnd: abs + t[0].length, tag, attrs: m[1] ?? '', text: xmlDecode(m[2]!), localStart: 0 });
        }
      }
      if (!runs.length) continue;
      const { unit, text: ptext } = unitFromRuns(runs, virtual);
      segments.push({ start: text.length, end: text.length + ptext.length, unit, label: label(part, n) });
      text += `${ptext}\n`;
    }
    text += '\n';
  }
  const rels = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';
  return { text, segments, rels };
}

async function readXlsx(zip: JSZip): Promise<{ text: string; segments: Segment[]; rels: string }> {
  const enc = async (p: string) => (await zip.file(p)?.async('string')) ?? '';
  // Shared strings: one unit each (a rich-text string has several runs; phonetic guides are not text we edit).
  const ssPart = 'xl/sharedStrings.xml';
  const ssXml = await enc(ssPart);
  const shared: Unit[] = [];
  for (const si of ssXml.matchAll(/<si>([\s\S]*?)<\/si>|<si\s*\/>/g)) {
    const start = si.index!;
    const end = start + si[0].length;
    const skip: Array<[number, number]> = [...si[0].matchAll(/<rPh\b[\s\S]*?<\/rPh>/g)].map((m) => [start + m.index!, start + m.index! + m[0].length]);
    const runs = runsIn(ssPart, ssXml, 't', start, end, skip);
    shared.push(unitFromRuns(runs).unit);
  }
  const unitText = (u: Unit) => u.runs.map((r) => r.text).join('');

  // Sheets in workbook order, with their names.
  const wb = await enc('xl/workbook.xml');
  const wbRels = await enc('xl/_rels/workbook.xml.rels');
  const target = new Map<string, string>();
  for (const m of wbRels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = attrOf(m[1]!, 'Id');
    const t = attrOf(m[1]!, 'Target');
    if (id && t) target.set(id, t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}`);
  }
  const sheets: Array<{ name: string; part: string }> = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const rid = attrOf(m[1]!, 'r:id');
    const part = rid ? target.get(rid) : undefined;
    if (part && zip.file(part)) sheets.push({ name: xmlDecode(attrOf(m[1]!, 'name') ?? 'Sheet'), part });
  }
  if (!sheets.length) for (const part of sortedNames(zip, /^xl\/worksheets\/sheet\d+\.xml$/)) sheets.push({ name: part.replace(/.*\//, '').replace('.xml', ''), part });

  const segments: Segment[] = [];
  let text = '';
  const used = new Set<number>();
  for (const sh of sheets) {
    const xml = await enc(sh.part);
    for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      if (!row[1]) continue;
      const rowStart = row.index! + row[0].indexOf(row[1]);
      for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        if (c[2] === undefined) continue;
        const attrs = c[1]!;
        const ref = attrOf(attrs, 'r') ?? '?';
        const type = attrOf(attrs, 't') ?? 'n';
        const cStart = rowStart + c.index!;
        const cEnd = cStart + c[0].length;
        const inner = c[2];
        const innerStart = cStart + c[0].length - inner.length - '</c>'.length;
        let unit: Unit | null = null;
        if (type === 's') {
          const idx = Number(/<v>(\d+)<\/v>/.exec(inner)?.[1]);
          if (Number.isInteger(idx) && shared[idx]) {
            unit = shared[idx]!;
            used.add(idx);
          }
        } else if (type === 'inlineStr') {
          const is = /<is>([\s\S]*?)<\/is>/.exec(inner);
          if (is) {
            const isStart = innerStart + is.index!;
            const skip: Array<[number, number]> = [...is[0].matchAll(/<rPh\b[\s\S]*?<\/rPh>/g)].map((m) => [isStart + m.index!, isStart + m.index! + m[0].length]);
            unit = unitFromRuns(runsIn(sh.part, xml, 't', isStart, isStart + is[0].length, skip)).unit;
          }
        } else if (type === 'str') {
          const v = runsIn(sh.part, xml, 'v', innerStart, innerStart + inner.length);
          if (v.length) unit = unitFromRuns(v).unit;
        } else if (type === 'n') {
          const v = /<v>(\d{9,})<\/v>/.exec(inner);
          if (v) unit = { runs: [], length: v[1]!.length, numeric: { part: sh.part, xmlStart: cStart, xmlEnd: cEnd, attrs, text: v[1]! } };
        }
        if (!unit) continue;
        const t = unit.numeric ? unit.numeric.text : unitText(unit);
        if (!t) continue;
        segments.push({ start: text.length, end: text.length + t.length, unit, label: `${sh.name}!${ref}` });
        text += `${t}\n`;
      }
      text += '\n';
    }
  }
  // Text that no cell shows any more but that is still stored in the file.
  let hidden = false;
  shared.forEach((u, i) => {
    const t = unitText(u);
    if (used.has(i) || !t.trim()) return;
    if (!hidden) {
      hidden = true;
      text += '\n';
    }
    segments.push({ start: text.length, end: text.length + t.length, unit: u, label: 'unused text' });
    text += `${t}\n`;
  });
  return { text, segments, rels: await enc('xl/worksheets/_rels/sheet1.xml.rels') + (await enc('xl/_rels/workbook.xml.rels')) };
}

export async function readOffice(bytes: ArrayBuffer | Uint8Array, format: OfficeFormat): Promise<OfficeDoc> {
  const zip = await loadZip(bytes, format);
  const r = format === 'docx' ? await readDocx(zip) : await readXlsx(zip);
  if (r.text.length > MAX_TEXT_CHARS) throw new OfficeError('size');
  const segments = r.segments;
  return {
    format,
    text: r.text,
    warnings: warningsOf(zip, format, r.rels),
    zip,
    segments,
    placeAt(pos: number): string {
      let lo = 0;
      let hi = segments.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const s = segments[mid]!;
        if (pos < s.start) hi = mid - 1;
        else if (pos >= s.end + 1) lo = mid + 1;
        else return s.label;
      }
      return '';
    },
  };
}

// ------------------------------------------------------------------ writing

export interface OfficeEdit {
  start: number;
  end: number;
  /** What replaces it (for example "[PERSON_1]"). */
  text: string;
}

/** Applies edits (offsets in `doc.text`, not overlapping) to a unit's runs; returns the new text of each run. */
function applyToUnit(unit: Unit, edits: Array<{ ls: number; le: number; text: string }>): string[] {
  const out = unit.runs.map((r) => r.text);
  const sorted = [...edits].sort((a, b) => a.ls - b.ls);
  // Apply from the end so earlier offsets stay valid.
  for (let k = sorted.length - 1; k >= 0; k--) {
    const e = sorted[k]!;
    let placed = false;
    unit.runs.forEach((r, i) => {
      const rs = r.localStart;
      const re = rs + r.text.length;
      const a = Math.max(e.ls, rs);
      const b = Math.min(e.le, re);
      if (a >= b && !(e.ls === e.le && e.ls >= rs && e.ls <= re)) return;
      const cur = out[i]!;
      // Positions inside this run, after earlier (later-in-text) edits changed nothing before them.
      const before = cur.slice(0, a - rs);
      const after = cur.slice(b - rs);
      out[i] = before + (placed ? '' : e.text) + after;
      placed = true;
    });
  }
  return out;
}

const rebuild = (r: Run, text: string): string => {
  const needsPreserve = /^\s|\s$/.test(text) && !/xml:space=/.test(r.attrs);
  return `<${r.tag}${r.attrs}${needsPreserve ? ' xml:space="preserve"' : ''}>${xmlEncode(stripControl(text))}</${r.tag}>`;
};

export async function redactOffice(doc: OfficeDoc, edits: OfficeEdit[]): Promise<Uint8Array> {
  // Spread each edit over the units (paragraphs, cells) it touches.
  const perUnit = new Map<Unit, Map<string, { ls: number; le: number; text: string }>>();
  for (const e of [...edits].sort((a, b) => a.start - b.start)) {
    let first = true;
    for (const seg of doc.segments) {
      if (seg.end <= e.start || seg.start >= e.end) continue;
      const ls = Math.max(e.start, seg.start) - seg.start;
      const le = Math.min(e.end, seg.end) - seg.start;
      const text = first ? e.text : '';
      first = false;
      const m = perUnit.get(seg.unit) ?? new Map();
      const key = `${ls}-${le}`;
      if (!m.has(key) || (m.get(key).text === '' && text !== '')) m.set(key, { ls, le, text });
      perUnit.set(seg.unit, m);
    }
  }
  // Collect XML patches per part.
  const patches = new Map<string, Array<{ start: number; end: number; xml: string }>>();
  const add = (part: string, p: { start: number; end: number; xml: string }) => patches.set(part, [...(patches.get(part) ?? []), p]);
  for (const [unit, m] of perUnit) {
    if (unit.numeric) {
      const n = unit.numeric;
      let t = n.text;
      for (const e of [...m.values()].sort((a, b) => b.ls - a.ls)) t = t.slice(0, e.ls) + e.text + t.slice(e.le);
      const attrs = n.attrs.replace(/\s+t="[^"]*"/, '');
      add(n.part, { start: n.xmlStart, end: n.xmlEnd, xml: `<c${attrs} t="inlineStr"><is><t>${xmlEncode(t)}</t></is></c>` });
      continue;
    }
    const texts = applyToUnit(unit, [...m.values()]);
    unit.runs.forEach((r, i) => {
      if (texts[i] !== r.text) add(r.part, { start: r.xmlStart, end: r.xmlEnd, xml: rebuild(r, texts[i]!) });
    });
  }
  for (const [part, list] of patches) {
    let xml = await doc.zip.file(part)!.async('string');
    for (const p of list.sort((a, b) => b.start - a.start)) xml = xml.slice(0, p.start) + p.xml + xml.slice(p.end);
    doc.zip.file(part, xml);
  }
  await clearProperties(doc.zip);
  return doc.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** The author, the last editor and the company are personal data too: cleared in the copy. */
async function clearProperties(zip: JSZip): Promise<void> {
  const clear = async (part: string, tags: string[]) => {
    const f = zip.file(part);
    if (!f) return;
    let xml = await f.async('string');
    for (const t of tags) xml = xml.replace(new RegExp(`(<${t}(?:\\s[^>]*)?>)[^<]*(</${t}>)`, 'g'), '$1$2');
    zip.file(part, xml);
  };
  await clear('docProps/core.xml', ['dc:creator', 'cp:lastModifiedBy']);
  await clear('docProps/app.xml', ['Company', 'Manager']);
}
