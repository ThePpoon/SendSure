import { hasContextBefore, matchAll, type RawMatch } from '../util';

const TH_MONTH =
  'ม\\.?ค\\.?|ก\\.?พ\\.?|มี\\.?ค\\.?|เม\\.?ย\\.?|พ\\.?ค\\.?|มิ\\.?ย\\.?|ก\\.?ค\\.?|ส\\.?ค\\.?|ก\\.?ย\\.?|ต\\.?ค\\.?|พ\\.?ย\\.?|ธ\\.?ค\\.?|' +
  'มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม';
const EN_MONTH =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';

const PATTERNS: RegExp[] = [
  // 12 ม.ค. 2567 / 12 มกราคม พ.ศ. 2530
  new RegExp(`(?<!\\d)\\d{1,2}\\s*(?:${TH_MONTH})\\s*(?:พ\\.ศ\\.|ค\\.ศ\\.)?\\s*\\d{2,4}(?!\\d)`, 'g'),
  // 12 Jan 1990 / 12 January, 1990
  new RegExp(`(?<!\\d)\\d{1,2}\\s+(?:${EN_MONTH})\\.?,?\\s+\\d{4}(?!\\d)`, 'gi'),
  // January 12, 1990
  new RegExp(`\\b(?:${EN_MONTH})\\.?\\s+\\d{1,2},?\\s+\\d{4}(?!\\d)`, 'gi'),
  // 12/01/2530, 1990-01-12, 12-01-90
  /(?<![\d/.-])(?:\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2})(?![\d/.-])/g,
];

// Only personal dates are sensitive. A meeting date is not; a birth date is.
export const BIRTH_CONTEXT = /เกิด|วันเกิด|ว\/ด\/ป|ด\/ม\/ป|dob|d\.o\.b|date of birth|birth\s*date|birthday|born/i;

export function detectDate(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const re of PATTERNS) {
    for (const m of matchAll(re, text)) {
      if (!hasContextBefore(text, m.index, BIRTH_CONTEXT, 30)) continue;
      out.push({ start: m.index, end: m.index + m[0].length, type: 'DATE', score: 0.85, detector: 'date:birth' });
    }
  }
  return out;
}
