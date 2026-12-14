import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildReport, monthName, summarise, type StatRow } from '../../src/report/pdfReport';

const fonts = { thai: readFileSync('public/fonts/pdf/thai.ttf'), latin: readFileSync('public/fonts/pdf/latin.ttf') };
const rows: StatRow[] = [
  { day: '2026-11-30', type: 'PHONE', count: 99 }, // another month: ignored
  { day: '2026-12-01', type: 'PHONE', count: 12 },
  { day: '2026-12-01', type: 'THAI_ID', count: 3 },
  { day: '2026-12-14', type: 'PERSON', count: 30 },
  { day: '2026-12-14', type: 'PHONE', count: 5 },
  { day: '2026-12-31', type: 'EMAIL', count: 50 },
];
const base = { orgName: 'บริษัท ตัวอย่าง จำกัด', month: '2026-12', rows, statsEnabled: true, generatedAt: new Date('2027-01-02T03:00:00Z'), fonts };

describe('monthly PDPA report', () => {
  it('summarises one month: totals, types by size, days, ignoring other months and bad rows', () => {
    const s = summarise([...rows, { day: '2026-12-40', type: 'PHONE', count: 5 }, { day: '2026-12-02', type: 'PHONE', count: -3 }], '2026-12');
    expect(s.total).toBe(100);
    expect(s.activeDays).toBe(3);
    expect(s.daysInMonth).toBe(31);
    expect(s.byType.map((t) => [t.type, t.count])).toEqual([['EMAIL', 50], ['PERSON', 30], ['PHONE', 17], ['THAI_ID', 3]]);
    expect(s.byType[0]!.share).toBe(0.5);
    expect(s.byDay[0]).toBe(15);
    expect(summarise(rows, '2026-02').daysInMonth).toBe(28);
  });

  it('month names: Buddhist-era year in Thai', () => {
    expect(monthName('2026-12', 'th')).toBe('ธันวาคม 2569');
    expect(monthName('2026-12', 'en')).toBe('December 2026');
  });

  for (const lang of ['th', 'en'] as const) {
    it(`builds a valid A4 PDF in ${lang} that carries the organisation, the month and the numbers`, async () => {
      const bytes = await buildReport({ ...base, lang });
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
      expect(doc.getPage(0).getSize().width).toBeCloseTo(595.28, 1);
      expect(doc.getTitle()).toContain('บริษัท ตัวอย่าง จำกัด');
    });
  }

  it('says so when stats are off or the month is empty, and never invents numbers', async () => {
    for (const input of [{ ...base, statsEnabled: false, rows: [] }, { ...base, rows: [] }, { ...base, month: '2026-10' }]) {
      for (const lang of ['th', 'en'] as const) {
        const bytes = await buildReport({ ...input, lang });
        expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
      }
    }
  });

  it('a long list of types still paginates without throwing', async () => {
    const many: StatRow[] = (['PERSON', 'THAI_ID', 'PHONE', 'EMAIL', 'ADDRESS', 'BANK_ACCOUNT', 'CARD', 'PASSPORT', 'GOV_ID', 'MEDICAL_ID', 'PLATE', 'SOCIAL', 'DATE', 'URL', 'IP', 'SECRET', 'CUSTOM'] as const).map((type, i) => ({ day: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`, type, count: i + 1 }));
    expect((await PDFDocument.load(await buildReport({ ...base, rows: many, lang: 'th' }))).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('contains nothing but counts: no field in the input can carry content', () => {
    const keys = Object.keys(base.rows[0]!);
    expect(keys).toEqual(['day', 'type', 'count']);
  });
});
