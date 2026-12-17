import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { TYPE_LABEL_EN, TYPE_LABEL_TH, type EntityType } from '../core/types';

/**
 * The monthly personal-data protection report for an organisation's DPO and management, made from the
 * content-free stats (day, entity type, count) the console already shows. Runs in the browser: nothing about the
 * report is sent anywhere. Thai or English, A4.
 *
 * Fonts are passed in (Anuphan for Thai, Inter Tight for Latin, as TrueType) so this module is the same in the
 * browser and in tests. They are embedded whole: fontkit's subsetter crashes on some Thai glyphs.
 */
/** Plain glyph-per-character layout: fontkit's Thai shaping drops combining marks when written to a PDF this way. */
const NO_SHAPING = Object.fromEntries(
  ['aalt', 'calt', 'case', 'ccmp', 'clig', 'dlig', 'frac', 'kern', 'liga', 'locl', 'mark', 'mkmk', 'rclt', 'rlig', 'rvrn', 'salt', 'sups', 'subs', 'tnum', 'pnum', 'lnum', 'onum', 'zero', 'abvf', 'abvm', 'abvs', 'blwf', 'blwm', 'blws', 'pres', 'psts', 'curs', 'dist'].map((f) => [f, false]),
);

export interface StatRow {
  day: string; // YYYY-MM-DD
  type: EntityType;
  count: number;
}

export interface ReportInput {
  orgName: string;
  /** "2026-12" */
  month: string;
  lang: 'th' | 'en';
  rows: StatRow[];
  /** Whether the organisation has turned stats on (without it an empty month means "not measured", not "zero"). */
  statsEnabled: boolean;
  generatedAt: Date;
  fonts: { thai: Uint8Array; latin: Uint8Array };
}

export interface Summary {
  total: number;
  activeDays: number;
  daysInMonth: number;
  byType: Array<{ type: EntityType; count: number; share: number }>;
  byDay: number[]; // one entry per day of the month
}

/** Totals for one month ("YYYY-MM") from raw stat rows. */
export function summarise(rows: StatRow[], month: string): Summary {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDay = Array.from({ length: daysInMonth }, () => 0);
  const types = new Map<EntityType, number>();
  let total = 0;
  for (const r of rows) {
    if (!r.day.startsWith(`${month}-`)) continue;
    const d = Number(r.day.slice(8, 10));
    if (d < 1 || d > daysInMonth || !(r.count > 0)) continue;
    byDay[d - 1]! += r.count;
    types.set(r.type, (types.get(r.type) ?? 0) + r.count);
    total += r.count;
  }
  const byType = [...types].map(([type, count]) => ({ type, count, share: total ? count / total : 0 })).sort((a, b) => b.count - a.count);
  return { total, activeDays: byDay.filter((n) => n > 0).length, daysInMonth, byType, byDay };
}

const THAI = /[฀-๿]/;
const A4: [number, number] = [595.28, 841.89];
const M = 52;
const INK = rgb(0.04, 0.04, 0.04);
const MUTED = rgb(0.35, 0.35, 0.35);
const LINE = rgb(0.82, 0.82, 0.82);

const COPY = {
  th: {
    title: 'รายงานการปกป้องข้อมูลส่วนบุคคลประจำเดือน',
    sub: 'จาก SendSure: ข้อมูลที่ถูกปิดก่อนส่งถึงเครื่องมือ AI บนเครื่องของพนักงาน',
    org: 'องค์กร',
    period: 'ช่วงเวลา',
    generated: 'จัดทำเมื่อ',
    summary: 'สรุป',
    total: 'ครั้งที่ปิดข้อมูลก่อนส่ง',
    active: 'วันที่มีการใช้งาน',
    top: 'ประเภทที่พบมากที่สุด',
    none: '—',
    byType: 'แยกตามประเภทข้อมูล',
    type: 'ประเภท',
    count: 'จำนวน',
    share: 'สัดส่วน',
    byDay: 'รายวัน',
    notes: 'วิธีอ่านรายงานนี้',
    off: 'องค์กรยังไม่ได้เปิดสถิติ จึงไม่มีตัวเลขให้รายงาน เปิดได้ที่คอนโซล แท็บ “กฎขององค์กร” (นับตั้งแต่วันที่เปิด ไม่ย้อนหลัง)',
    empty: 'ไม่มีข้อมูลในเดือนนี้ อาจเป็นเพราะยังไม่มีการใช้งาน หรือเครื่องยังไม่ได้ซิงก์',
    n: [
      'ตัวเลขคือจำนวนครั้งที่ SendSure ปิดข้อมูลส่วนบุคคลหรือข้อมูลที่องค์กรกำหนด ก่อนข้อความหรือไฟล์ถูกส่งไปยังเว็บ AI บนเครื่องของพนักงานที่ติดตั้งส่วนขยายและใช้คีย์ใบอนุญาตขององค์กร',
      'รายงานทำจากสถิติที่ไม่มีเนื้อหา มีเพียงวันที่ ประเภทข้อมูล และจำนวน SendSure ไม่เคยเห็นข้อความ ไฟล์ หรือค่าที่ตรวจพบ และสถิติไม่ระบุตัวบุคคลหรือเครื่อง',
      'ตัวเลขนับเหตุการณ์ ไม่ใช่จำนวนคน เครื่องที่ไม่ได้ติดตั้ง หรือยังไม่ซิงก์ จะไม่รวมอยู่ในรายงาน และไม่ครอบคลุมช่องทางอื่นที่ไม่ผ่านส่วนขยาย',
      'รายงานนี้ใช้ประกอบการแสดงมาตรการทางเทคนิคเพื่อรักษาความมั่นคงปลอดภัยของข้อมูล (พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล มาตรา 37) ไม่ใช่การรับรองว่าองค์กรปฏิบัติตามกฎหมาย และไม่ใช่คำปรึกษาทางกฎหมาย',
    ],
    sign: 'ผู้ตรวจสอบ (DPO / ผู้บริหาร)',
    date: 'วันที่',
    page: 'หน้า',
  },
  en: {
    title: 'Monthly personal-data protection report',
    sub: 'From SendSure: data hidden before it reached AI tools on employees’ devices',
    org: 'Organisation',
    period: 'Period',
    generated: 'Generated',
    summary: 'Summary',
    total: 'Times data was hidden before sending',
    active: 'Days with activity',
    top: 'Most common type',
    none: '—',
    byType: 'By type of data',
    type: 'Type',
    count: 'Count',
    share: 'Share',
    byDay: 'By day',
    notes: 'How to read this report',
    off: 'Stats are switched off for this organisation, so there is nothing to report. Turn them on in the console (Rules tab). They count from the day they are switched on, not backwards.',
    empty: 'No data this month. Either nobody used it, or devices have not synced yet.',
    n: [
      'The numbers are how many times SendSure hid personal data, or data your organisation defined, before a message or file was sent to an AI website, on the devices of employees who have the extension and your licence key.',
      'The report is made from content-free statistics: only a date, a type of data and a count. SendSure never sees messages, files or the detected values, and the statistics identify no person or device.',
      'The numbers count events, not people. Devices without the extension, or that have not synced, are not included, and channels that do not go through the extension are not covered.',
      'This report can support your description of technical security measures (Thailand’s PDPA, section 37). It is not a certificate of compliance and not legal advice.',
    ],
    sign: 'Reviewed by (DPO / management)',
    date: 'Date',
    page: 'Page',
  },
} as const;

const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthName(month: string, lang: 'th' | 'en'): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return lang === 'th' ? `${MONTHS_TH[m - 1]} ${y + 543}` : `${MONTHS_EN[m - 1]} ${y}`;
}

export const typeLabel = (t: EntityType, lang: 'th' | 'en') => (lang === 'th' ? TYPE_LABEL_TH[t] : (TYPE_LABEL_EN[t] ?? t));
const num = (n: number, lang: 'th' | 'en') => n.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US');

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    private doc: PDFDocument,
    private th: PDFFont,
    private la: PDFFont,
  ) {
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage(A4);
    this.pages.push(this.page);
    this.y = A4[1] - M;
  }
  /** Mixed-script text: Thai runs in Anuphan, everything else in Inter Tight. */
  private runs(text: string): Array<{ s: string; f: PDFFont }> {
    const out: Array<{ s: string; f: PDFFont }> = [];
    for (const ch of text) {
      const f = THAI.test(ch) ? this.th : this.la;
      const last = out.at(-1);
      if (last && last.f === f) last.s += ch;
      else out.push({ s: ch, f });
    }
    return out;
  }
  width(text: string, size: number) {
    return this.runs(text).reduce((w, r) => w + this.safeWidth(r.f, r.s, size), 0);
  }
  private safeWidth(f: PDFFont, s: string, size: number) {
    try {
      return f.widthOfTextAtSize(s, size);
    } catch {
      return s.length * size * 0.5; // a glyph the font lacks
    }
  }
  text(text: string, x: number, y: number, size: number, color = INK) {
    let cx = x;
    for (const r of this.runs(text)) {
      try {
        this.page.drawText(r.s, { x: cx, y, size, font: r.f, color });
      } catch {
        // glyph missing from the font: skip the run rather than fail the report
      }
      cx += this.safeWidth(r.f, r.s, size);
    }
  }
  /** Word-wrapped paragraph (Thai has no spaces: uses the browser/Node word segmenter). */
  para(text: string, size: number, width: number, color = INK, gap = 6) {
    const seg = new Intl.Segmenter(/[฀-๿]/.test(text) ? 'th' : 'en', { granularity: 'word' });
    const words = [...seg.segment(text)].map((s) => s.segment);
    let line = '';
    const flush = () => {
      if (!line.trim()) return;
      this.need(size * 1.6);
      this.text(line.trimEnd(), M, this.y, size, color);
      this.y -= size * 1.65;
      line = '';
    };
    for (const w of words) {
      if (this.width(line + w, size) > width && line) flush();
      line += w;
    }
    flush();
    this.y -= gap;
  }
  need(h: number) {
    if (this.y - h < M + 20) this.newPage();
  }
}

export async function buildReport(input: ReportInput): Promise<Uint8Array> {
  const c = COPY[input.lang];
  const lang = input.lang;
  const sum = summarise(input.rows, input.month);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${c.title} — ${input.orgName} — ${monthName(input.month, lang)}`);
  doc.setProducer('SendSure');
  doc.setCreator('SendSure');
  const th = await doc.embedFont(input.fonts.thai, { subset: false, features: NO_SHAPING });
  const la = await doc.embedFont(input.fonts.latin, { subset: false, features: NO_SHAPING });
  const w = new Writer(doc, th, la);
  const innerW = A4[0] - M * 2;

  w.text('SendSure', M, w.y, 12, MUTED);
  w.y -= 34;
  w.para(c.title, 24, innerW, INK, 2);
  w.para(c.sub, 11.5, innerW, MUTED, 14);

  for (const [k, v] of [
    [c.org, input.orgName],
    [c.period, monthName(input.month, lang)],
    [c.generated, input.generatedAt.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Bangkok' })],
  ] as const) {
    w.text(k, M, w.y, 10.5, MUTED);
    w.text(v, M + 110, w.y, 11);
    w.y -= 19;
  }
  w.y -= 8;
  w.page.drawLine({ start: { x: M, y: w.y }, end: { x: A4[0] - M, y: w.y }, thickness: 0.6, color: LINE });
  w.y -= 26;

  w.text(c.summary, M, w.y, 15);
  w.y -= 24;
  if (!input.statsEnabled) {
    w.para(c.off, 11, innerW, MUTED);
  } else if (sum.total === 0) {
    w.para(c.empty, 11, innerW, MUTED);
  } else {
    const top = sum.byType[0]!;
    const cards: Array<[string, string]> = [
      [num(sum.total, lang), c.total],
      [`${sum.activeDays} / ${sum.daysInMonth}`, c.active],
      [typeLabel(top.type, lang), `${c.top} (${Math.round(top.share * 100)}%)`],
    ];
    const cw = (innerW - 24) / 3;
    cards.forEach(([big, label], i) => {
      const x = M + i * (cw + 12);
      w.page.drawRectangle({ x, y: w.y - 62, width: cw, height: 70, borderColor: LINE, borderWidth: 0.8, color: rgb(0.97, 0.97, 0.96) });
      w.text(big, x + 10, w.y - 24, 18);
      let l = label;
      while (w.width(l, 8.5) > cw - 20 && l.length > 4) l = l.slice(0, -2);
      w.text(l, x + 10, w.y - 46, 8.5, MUTED);
    });
    w.y -= 96;

    w.text(c.byType, M, w.y, 13);
    w.y -= 22;
    w.text(c.type, M, w.y, 9.5, MUTED);
    w.text(c.count, M + 250, w.y, 9.5, MUTED);
    w.text(c.share, M + 330, w.y, 9.5, MUTED);
    w.y -= 8;
    w.page.drawLine({ start: { x: M, y: w.y }, end: { x: A4[0] - M, y: w.y }, thickness: 0.5, color: LINE });
    w.y -= 16;
    for (const r of sum.byType) {
      w.need(22);
      w.text(typeLabel(r.type, lang), M, w.y, 10.5);
      w.text(num(r.count, lang), M + 250, w.y, 10.5);
      w.page.drawRectangle({ x: M + 330, y: w.y - 2, width: Math.max(2, 150 * r.share), height: 9, color: INK });
      w.text(`${Math.round(r.share * 100)}%`, M + 335 + 150 * r.share, w.y, 9.5, MUTED);
      w.y -= 18;
    }
    w.y -= 14;

    w.need(130);
    w.text(c.byDay, M, w.y, 13);
    w.y -= 14;
    const chartH = 80;
    const max = Math.max(...sum.byDay, 1);
    const bw = innerW / sum.daysInMonth;
    const base = w.y - chartH - 6;
    sum.byDay.forEach((n, i) => {
      const h = (n / max) * chartH;
      if (n > 0) w.page.drawRectangle({ x: M + i * bw + 1, y: base, width: Math.max(1, bw - 2), height: Math.max(1.5, h), color: INK });
    });
    w.page.drawLine({ start: { x: M, y: base }, end: { x: A4[0] - M, y: base }, thickness: 0.5, color: LINE });
    for (const d of [1, 8, 15, 22, sum.daysInMonth]) w.text(String(d), M + (d - 1) * bw, base - 12, 8, MUTED);
    w.text(`max ${num(max, lang)}`, A4[0] - M - 60, base + chartH - 4, 8, MUTED);
    w.y = base - 34;
  }

  w.need(140);
  w.text(c.notes, M, w.y, 13);
  w.y -= 20;
  for (const p of c.n) w.para(p, 10, innerW, MUTED, 4);

  w.need(90);
  w.y -= 26;
  w.page.drawLine({ start: { x: M, y: w.y }, end: { x: M + 230, y: w.y }, thickness: 0.6, color: MUTED });
  w.page.drawLine({ start: { x: M + 290, y: w.y }, end: { x: M + 400, y: w.y }, thickness: 0.6, color: MUTED });
  w.text(c.sign, M, w.y - 14, 9, MUTED);
  w.text(c.date, M + 290, w.y - 14, 9, MUTED);

  w.pages.forEach((p, i) => {
    const label = `SendSure · ${input.orgName} · ${monthName(input.month, lang)} · ${c.page} ${i + 1}/${w.pages.length}`;
    w.page = p;
    w.text(label, M, 28, 8, MUTED);
  });
  return doc.save();
}
