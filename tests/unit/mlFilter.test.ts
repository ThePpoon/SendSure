import { describe, expect, it } from 'vitest';
import type { EntityType, Span } from '../../src/core/types';
import { filterMlSpans, rejectReason } from '../../src/detectors/mlFilter';
import { combine, detectLocal } from '../../src/pipeline/detect';

/** Builds an ML span over the first occurrence of `value` in `text`. */
function ml(text: string, value: string, type: EntityType): Span {
  const start = text.indexOf(value);
  if (start < 0) throw new Error(`"${value}" not in text`);
  return { start, end: start + value.length, type, source: 'ml', score: 0.9, detector: 'ml:test' };
}

describe('ML sanity checks', () => {
  it('drops Thai fragments cut mid-syllable', () => {
    const t = 'ชื่อบัญชี นายสมชาย';
    expect(rejectReason(t, ml(t, 'ื่อบัญชี', 'ADDRESS'))).toBe('thai-mid-word');
  });

  it('drops Thai form labels and one-letter "names"', () => {
    const t = 'อายุ 45 ปี';
    expect(rejectReason(t, ml(t, 'อายุ', 'PERSON'))).toBe('thai-form-word');
    const t2 = 'ช 12';
    expect(rejectReason(t2, ml(t2, 'ช', 'PERSON'))).toBe('thai-too-short');
  });

  it('keeps English and romanized names', () => {
    const t = 'Please email Jonathan Whitfield or Anucha Boonma';
    expect(rejectReason(t, ml(t, 'Jonathan Whitfield', 'PERSON'))).toBeNull();
    expect(rejectReason(t, ml(t, 'Anucha Boonma', 'PERSON'))).toBeNull();
  });

  it('addresses need letters, and Thai ones need an anchor (not a month abbreviation)', () => {
    const t = 'ประชุมวันที่ 18 ต.ค. 2568 ที่ 99/1 ถนนสุขุมวิท แขวงคลองเตย';
    expect(rejectReason(t, ml(t, '2568', 'ADDRESS'))).toBe('digits-only-address');
    expect(rejectReason(t, ml(t, '18 ต.ค. 2568', 'ADDRESS'))).toBe('thai-no-address-anchor');
    expect(rejectReason(t, ml(t, '99/1 ถนนสุขุมวิท แขวงคลองเตย', 'ADDRESS'))).toBeNull();
    const en = 'Ship to 221B Baker Street, London';
    expect(rejectReason(en, ml(en, '221B Baker Street, London', 'ADDRESS'))).toBeNull();
  });

  it('dates are private only next to birth context (same policy as the rules)', () => {
    const t = 'ประชุม 16 พ.ย. 2568 / เกิดวันที่ 3 มี.ค. 2530';
    expect(rejectReason(t, ml(t, '16 พ.ย. 2568', 'DATE'))).toBe('date-not-personal');
    expect(rejectReason(t, ml(t, '3 มี.ค. 2530', 'DATE'))).toBeNull();
  });

  it('accounts: no hashes, money amounts or short codes', () => {
    const t = 'commit 5601aebb822eadd42927d376ab64bc4038a0b629 ยอด 18,000 บาท ref A1950 acc 123-4-56789-0';
    expect(rejectReason(t, ml(t, '5601aebb822eadd42927d376ab64bc4038a0b629', 'ACCOUNT'))).toBe('hex-hash');
    expect(rejectReason(t, ml(t, 'ยอด 18,000 บาท', 'ACCOUNT'))).toBe('money-amount');
    expect(rejectReason(t, ml(t, 'A1950', 'ACCOUNT'))).toBe('too-few-digits');
    expect(rejectReason(t, ml(t, '123-4-56789-0', 'ACCOUNT'))).toBeNull();
  });

  it('never touches rule/heuristic spans', () => {
    const t = 'เลขบัตร 1-1037-02071-81-1';
    const local = detectLocal(t);
    expect(filterMlSpans(t, local)).toEqual(local);
  });

  it('combine() filters ML only when given the text, and raw skips it', () => {
    const t = 'ประชุม 16 พ.ย. 2568';
    const spans = [ml(t, '16 พ.ย. 2568', 'DATE')];
    expect(combine([], spans, t)).toHaveLength(0);
    expect(combine([], spans, t, { raw: true })).toHaveLength(1);
  });
});

describe('ML vs local boundaries on Thai text', () => {
  it('a drifting Thai ML span does not widen the local name span (found while running the demo)', () => {
    const t = 'ช่วยสรุปเคสนี้: ผู้ป่วย นายสมชาย ใจดี เลขบัตร 1-1037-02071-81-1';
    const local = detectLocal(t);
    const merged = combine(local, [ml(t, 'ผู้ป่วย นายสมชาย ใจดี เลขบัตร', 'PERSON')], t);
    const values = merged.map((s) => t.slice(s.start, s.end));
    expect(values).toContain('สมชาย ใจดี');
    expect(values.join('|')).not.toContain('ผู้ป่วย');
    expect(values.join('|')).not.toContain('เลขบัตร');
  });

  it('Latin-script ML spans next to Thai rules are kept', () => {
    const t = 'ส่งผลให้ Dr. Jonathan Whitfield โทร 081-234-5678';
    const merged = combine(detectLocal(t), [ml(t, 'Jonathan Whitfield', 'PERSON')], t);
    expect(merged.map((s) => t.slice(s.start, s.end))).toContain('Jonathan Whitfield');
  });
});

describe('everyday prompts are not flagged (eval/everyday.ts)', () => {
  it('ML: operands, product/invoice numbers, room-only "addresses", names with digits', () => {
    const t = 'คำนวณ 123456789 x 987654321';
    expect(rejectReason(t, ml(t, '123456789', 'ACCOUNT'))).toBe('arithmetic');
    expect(rejectReason(t, ml(t, '987654321', 'ACCOUNT'))).toBe('arithmetic');
    const sku = 'สินค้ารหัส SKU 8851234567890 หมดสต็อกหรือยัง';
    expect(rejectReason(sku, ml(sku, '8851234567890', 'ACCOUNT'))).toBe('business-reference');
    const inv = 'เลขที่ใบแจ้งหนี้ INV-2024-000123 ครบกำหนดชำระวันไหน';
    expect(rejectReason(inv, ml(inv, 'INV-2024-000123', 'ACCOUNT'))).toBe('business-reference');
    const room = 'ห้อง 1204 ชั้น 12 ของอาคารนี้ใช้เป็นห้องประชุมได้ไหม';
    expect(rejectReason(room, ml(room, '1204 ชั้น 12 ของอาคาร', 'ADDRESS'))).toBe('thai-building-only');
    const kid = 'ลูกอายุ 2 ขวบ ไข้ 38.5 องศา ควรทำยังไง';
    expect(rejectReason(kid, ml(kid, 'ขวบ ไข้ 38.5 องศา ควร', 'PERSON'))).toBe('name-has-digits');
    expect(rejectReason(t, ml(t, 'x', 'PHONE'))).toBe('too-few-digits');
  });

  it('ML: real values next to those words are still kept', () => {
    const t = 'โอนเข้าบัญชี 123-4-56789-0 ให้ด้วย';
    expect(rejectReason(t, ml(t, '123-4-56789-0', 'ACCOUNT'))).toBeNull();
    const a = 'ส่งของที่คอนโดศุภาลัย ห้อง 88 ถนนพระราม 9 แขวงห้วยขวาง';
    expect(rejectReason(a, ml(a, 'คอนโดศุภาลัย ห้อง 88 ถนนพระราม 9 แขวงห้วยขวาง', 'ADDRESS'))).toBeNull();
    const p = 'โทร 081-234-5678 นะ';
    expect(rejectReason(p, ml(p, '081-234-5678', 'PHONE'))).toBeNull();
  });

  it('rules: loopback, network ranges and localhost URLs are not personal; real hosts still are', () => {
    const types = (t: string) => detectLocal(t).map((s) => `${s.type}:${t.slice(s.start, s.end)}`);
    expect(types('nginx proxy to 127.0.0.1:3000 and http://localhost:4000')).toEqual([]);
    expect(types('private ranges 10.0.0.0/8 and 192.168.0.0/16')).toEqual([]);
    expect(types('my server is at 203.0.113.45')).toEqual(['IP:203.0.113.45']);
    expect(types('see https://my-site.example.org/profile/42')).toEqual(['URL:https://my-site.example.org/profile/42']);
  });

  it('rules: a province with "อำเภออะไร" is a question, not an address', () => {
    expect(detectLocal('จังหวัดน่านมีอำเภออะไรน่าไปบ้าง')).toEqual([]);
    expect(detectLocal('เขตไหนในกรุงเทพฯ ค่าเช่าถูกที่สุด')).toEqual([]);
    const real = 'บ้านเลขที่ 12 หมู่ 3 ตำบลในเวียง อำเภอเมือง จังหวัดน่าน 55000';
    expect(detectLocal(real).some((s) => s.type === 'ADDRESS')).toBe(true);
  });
});
