import { hasContextBefore, matchAll, type RawMatch } from '../util';

/**
 * Thai national ID: 13 digits, last digit is a mod-11 checksum.
 *   check = (11 - Σ d[i]·(13-i) mod 11) mod 10, for i = 0..11
 * Accepts any mix of spaces/dashes between digits: 1-2345-67890-12-3, 1 2345 67890 12 3, 1234567890123.
 */
export function thaiIdChecksumOk(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

/** Builds a valid ID from 12 digits. Used by tests and the eval dataset generator. */
export function withThaiIdChecksum(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (13 - i);
  return first12 + String((11 - (sum % 11)) % 10);
}

// 13 digits with optional single space/dash between any two digits.
// Between digits: up to two spaces/dots/dashes, or one line break ("1.1037.02071.81.1", "11037\n02071811").
const CANDIDATE = /(?<![\d-])\d(?:(?:[ \t.\-]{0,2}|\r?\n)\d){12}(?![\d])/g;
// The official printed grouping 1-2345-67890-12-3 is a strong signal even when the checksum is off (typo/OCR).
const OFFICIAL_GROUPING = /^\d[ .\-]\d{4}[ .\-]\d{5}[ .\-]\d{2}[ .\-]\d$/;
// Social-security and personal tax numbers ARE the 13-digit ID in Thailand.
const CONTEXT = /บัตรประ(ชา)?ชน|เลขประจำตัว|ประชาชน|ประกันสังคม|ผู้เสียภาษี|citizen|national\s*id|id\s*card|thai\s*id|tax\s*id|เลขบัตร/i;

export interface ThaiIdOptions {
  /** OCR output: digits may be misread, so flag every 13-digit run even if the checksum fails. */
  ocrMode?: boolean;
}

export function detectThaiId(text: string, opts: ThaiIdOptions = {}): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(CANDIDATE, text)) {
    const digits = m[0].replace(/\D/g, '');
    const valid = thaiIdChecksumOk(digits);
    let score = 0;
    if (valid) score = 1;
    else if (opts.ocrMode) score = 0.7;
    else if (OFFICIAL_GROUPING.test(m[0])) score = 0.75;
    else if (hasContextBefore(text, m.index, CONTEXT, 40)) score = 0.7;
    if (score > 0) {
      out.push({
        start: m.index,
        end: m.index + m[0].length,
        type: 'THAI_ID',
        score,
        detector: valid ? 'thai-id' : 'thai-id:no-checksum',
      });
    }
  }
  return out;
}
