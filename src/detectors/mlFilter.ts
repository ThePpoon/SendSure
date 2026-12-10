import type { Span } from '../core/types';
import { BIRTH_CONTEXT } from './rules/date';
import { hasContextBefore } from './util';

/**
 * Sanity checks on openai/privacy-filter output before it reaches the user.
 *
 * The model was trained mostly on English, and its tokenizer splits Thai into byte-level pieces. On Thai text
 * it often returns fragments cut mid-syllable, form labels ("อายุ"), years ("2568") as addresses, and any
 * date as private. The ablation (eval/report.md, "hybrid-raw" vs "hybrid") shows the effect.
 *
 * Every rule below is structural (what a value of that type can look like) or mirrors the policy the rule
 * layer already applies. None is keyed to the eval templates. Rules only ever DROP ML spans: anything the
 * rule layer found is untouched, so recall on checksum-validated data cannot drop.
 */

/** Thai vowels and marks that cannot start a syllable: a span that starts or ends next to one was cut mid-word. */
const NON_INITIAL_TH = /[ะ-ฺๅ็-๎]/;
const THAI = /[ก-๎]/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Field labels and common words in Thai forms that are never names. */
const THAI_NON_NAMES = new Set([
  'ชื่อ', 'นามสกุล', 'อายุ', 'เพศ', 'ที่อยู่', 'เบอร์', 'โทร', 'บัตร', 'บัญชี', 'ยอด', 'วันที่', 'เดือน', 'ปี',
  'ผู้ป่วย', 'ลูกค้า', 'พนักงาน', 'งาน', 'แผนก', 'บริษัท', 'โรงพยาบาล', 'คนไข้', 'ญาติ',
]);

/** A Thai address mentions at least one administrative/locality word or a postcode. */
const THAI_ADDRESS_ANCHOR =
  /บ้านเลขที่|เลขที่|หมู่|ม\.\s?\d|ซอย|ซ\.|ถนน|ถ\.|แขวง|ตำบล|ต\.|เขต|อำเภอ|อ\.|จังหวัด|จ\.|กรุงเทพ|กทม|หมู่บ้าน|อาคาร|คอนโด|(?<!\d)\d{5}(?!\d)/;

/** Thai month abbreviations (ต.ค., ม.ค. …) look like address abbreviations (ต., ม.) and must not count as anchors. */
const THAI_MONTH_ABBR = /(?:ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)\.?/g;

/** Room/floor/building alone ("ห้อง 1204 ชั้น 12 ของอาคาร") is too weak to call an address without a locality. */
const BUILDING_ONLY = /^(?:อาคาร|คอนโด|ชั้น|ห้อง|ตึก)$/;

/** References to products and business documents: SKU/barcode, invoice, order, quotation numbers. */
const BUSINESS_REF = /sku|ean|isbn|barcode|บาร์โค้ด|รหัสสินค้า|invoice|\binv\b|ใบแจ้งหนี้|ใบเสร็จ|ใบกำกับ|ใบเสนอราคา|order|ออเดอร์|คำสั่งซื้อ|\bpo\b|quotation/i;

/** A number that is an operand: "123456789 x 987654321", "2^31 - 1 = 2147483647". */
function isOperand(text: string, s: Span): boolean {
  const before = text.slice(Math.max(0, s.start - 4), s.start);
  const after = text.slice(s.end, s.end + 4);
  return /\d\s*[x×*+÷/=^]\s*$/.test(before) || /^\s*[x×*+÷/=^]\s*\d/.test(after);
}

const MONEY = /บาท|฿|THB|USD|\$|€|£|\d,\d{3}/i;
const HEX_HASH = /^(?=.*[a-f])[0-9a-f]{7,64}$/i;

const digitCount = (s: string) => (s.match(/\d/g) ?? []).length;

function cutMidWord(text: string, s: Span): boolean {
  const first = text[s.start] ?? '';
  const after = text[s.end] ?? '';
  return NON_INITIAL_TH.test(first) || (THAI.test(text[s.end - 1] ?? '') && NON_INITIAL_TH.test(after));
}

/**
 * Why an ML span is rejected, or null to keep it. Exported for tests and the eval report.
 * `local` = spans from the rule/Thai layers for the same text.
 */
export function rejectReason(text: string, s: Span, local: Span[] = []): string | null {
  const v = text.slice(s.start, s.end);
  if (!LETTER_OR_DIGIT.test(v)) return 'no-content';
  // On Thai text the local layers draw tighter boundaries than the model (whose byte-level tokens drift into
  // neighbouring labels: "ผู้ป่วย นายสมชาย ใจดี เลขบัตร"). Where they overlap, keep the local span only.
  if (THAI.test(v) && local.some((l) => l.source !== 'ml' && l.start < s.end && s.start < l.end)) return 'thai-overlaps-local';

  switch (s.type) {
    case 'PERSON':
      if (THAI.test(v)) {
        if (cutMidWord(text, s)) return 'thai-mid-word';
        if (v.replace(/[^ก-๎]/g, '').length < 3) return 'thai-too-short';
        if (THAI_NON_NAMES.has(v.trim())) return 'thai-form-word';
      }
      if (/^\d+$/.test(v.trim())) return 'digits-only-name';
      if (/\d/.test(v)) return 'name-has-digits';
      return null;

    case 'ADDRESS':
      if (!/\p{L}/u.test(v)) return 'digits-only-address';
      if (THAI.test(v)) {
        if (cutMidWord(text, s)) return 'thai-mid-word';
        const anchors = v.replace(THAI_MONTH_ABBR, ' ').match(new RegExp(THAI_ADDRESS_ANCHOR, 'g')) ?? [];
        if (!anchors.length) return 'thai-no-address-anchor';
        if (anchors.every((a) => BUILDING_ONLY.test(a))) return 'thai-building-only';
      }
      return null;

    case 'DATE':
      // Same policy as the rule layer: only dates tied to a person (birth dates) are private.
      return hasContextBefore(text, s.start, BIRTH_CONTEXT, 30) ? null : 'date-not-personal';

    case 'PHONE':
      if (digitCount(v) < 7) return 'too-few-digits';
      if (isOperand(text, s)) return 'arithmetic';
      return null;

    case 'ACCOUNT':
      if (HEX_HASH.test(v.trim())) return 'hex-hash';
      if (isOperand(text, s)) return 'arithmetic';
      if (BUSINESS_REF.test(v) || hasContextBefore(text, s.start, BUSINESS_REF, 25)) return 'business-reference';
      if (MONEY.test(v)) return 'money-amount';
      if (digitCount(v) < 6) return 'too-few-digits';
      return null;

    default:
      if (THAI.test(v) && cutMidWord(text, s)) return 'thai-mid-word';
      return null;
  }
}

export function filterMlSpans(text: string, spans: Span[], local: Span[] = []): Span[] {
  return spans.filter((s) => s.source !== 'ml' || rejectReason(text, s, local) === null);
}
