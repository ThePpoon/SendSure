import { matchAll, type RawMatch } from '../util';

// Thai mobile: 0[689]X-XXX-XXXX (10 digits) or +66 [689]X XXX XXXX. Separators may sit anywhere.
// Not when the digits run on ("0830-376811-3" is a house code that happens to start with 08).
// Separators: up to two of space/dot/dash/parenthesis between digits ("081  555  0142", "(081) 555-0142").
const TH_MOBILE = /(?<![\w+])\(?(?:\+66[\s-]?|0066[\s-]?|0)[689](?:[ \t.\-()]{0,2}\d){8}(?!-?\d)/g;
// Thai landline: 0[2-7]X-XXX-XXX (9 digits), e.g. 02-123-4567, 053-123456.
const TH_LANDLINE = /(?<![\w+])\(?(?:\+66[\s-]?|0)[2-7](?:[ \t.\-()]{0,2}\d){7}(?!-?\d)/g;
// International / US style. Requires separators so we don't flag arbitrary long numbers.
const INTL = /(?<![\w+])\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]\d{2,4}){2,4}(?!\d)/g;
const US = /(?<![\w])\(\d{3}\)\s?\d{3}[\s.-]\d{4}(?!\d)|(?<![\w-])\d{3}[.-]\d{3}[.-]\d{4}(?![\d-])/g;

export function detectPhone(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  const push = (m: RegExpExecArray, score: number, detector: string) =>
    out.push({ start: m.index, end: m.index + m[0].length, type: 'PHONE', score, detector });
  for (const m of matchAll(TH_MOBILE, text)) push(m, 0.95, 'phone:th-mobile');
  for (const m of matchAll(TH_LANDLINE, text)) push(m, 0.85, 'phone:th-landline');
  for (const m of matchAll(INTL, text)) push(m, 0.85, 'phone:intl');
  for (const m of matchAll(US, text)) push(m, 0.8, 'phone:us');
  return out;
}
