import { describe, expect, it } from 'vitest';
import type { PdfItem } from '../../src/files/pdf';
import { applyChosen, leftovers, planRedaction, propagate } from '../../src/files/redactPlan';

describe('redacted copies of files', () => {
  const text = 'ผู้ป่วย นายสมชาย ใจดี โทร 081-555-0142 ... ญาติของสมชาย ใจดี';
  const at = (v: string, from = 0) => text.indexOf(v, from);
  const found = [{ start: at('สมชาย ใจดี'), end: at('สมชาย ใจดี') + 10, alias: 'PERSON_1' }, { start: at('081'), end: at('081') + 12, alias: 'PHONE_1' }];

  it('every other occurrence of a chosen value is replaced too, with the same placeholder', () => {
    const all = propagate(text, found);
    expect(all).toHaveLength(3);
    expect(applyChosen(text, all)).toBe('ผู้ป่วย นาย[PERSON_1] โทร [PHONE_1] ... ญาติของ[PERSON_1]');
  });

  it('the safety check finds a value that survived, whatever the spacing', () => {
    expect(leftovers('โทร 081 - 555 - 0142', ['081-555-0142'])).toEqual(['081-555-0142']);
    expect(leftovers('โทร [PHONE_1]', ['081-555-0142'])).toEqual([]);
  });

  it('plans boxes only on pages with findings, and one text run per line with placeholders', () => {
    // Line 1 split into syllable-sized pieces, as Chrome-made PDFs do; line 2 on page 2.
    const t = 'โทร 081-555-0142 ไข้สูง\n\nหน้าสอง';
    const items: PdfItem[] = [
      { p: 0, s: 0, e: 4, x: 10, y: 10, w: 20, h: 10 },
      { p: 0, s: 4, e: 16, x: 30, y: 10, w: 60, h: 10 },
      { p: 0, s: 16, e: 18, x: 92, y: 10, w: 6, h: 10 },
      { p: 0, s: 18, e: 20, x: 98, y: 10, w: 8, h: 10 },
      { p: 0, s: 20, e: 23, x: 106, y: 10, w: 12, h: 10 },
      { p: 1, s: 25, e: 32, x: 10, y: 10, w: 40, h: 10 },
    ];
    const plan = planRedaction(t, items, 2, [{ start: 4, end: 16, alias: 'PHONE_1' }]);
    expect(plan.pages[0]!.raster).toBe(true);
    expect(plan.pages[1]!.raster).toBe(false); // copied untouched
    expect(plan.pages[0]!.boxes).toHaveLength(1);
    expect(plan.pages[0]!.boxes[0]!.label).toBe('PHONE_1');
    expect(plan.pages[0]!.runs.map((r) => r.text)).toEqual(['โทร [PHONE_1] ไข้สูง']);
    expect(plan.forbidden).toEqual(['081-555-0142']);
  });
});

describe('boxes the user draws', () => {
  it('remove the text under them from the text layer, as [REDACTED]', async () => {
    const { planRedaction } = await import('../../src/files/redactPlan');
    const t = 'อาการ: ไข้สูง 3 วัน';
    // one run, 10 units per character (no measure: count-based)
    const items = [{ p: 0, s: 0, e: t.length, x: 0, y: 10, w: t.length * 10, h: 10 }];
    const start = t.indexOf('ไข้สูง');
    const plan = planRedaction(t, items, 1, [], undefined, [{ p: 0, x: start * 10, y: 8, w: 6 * 10, h: 14 }]);
    expect(plan.pages[0]!.raster).toBe(true);
    expect(plan.pages[0]!.boxes[0]!.manual).toBe(true);
    expect(plan.pages[0]!.runs[0]!.text).toBe('อาการ: [REDACTED] 3 วัน');
  });
});
