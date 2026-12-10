import { thaiIdChecksumOk } from '../rules/thaiId';
import { hasContextBefore, matchAll, type RawMatch } from '../util';
import { BANK_CONTEXT } from './gazetteer';

/**
 * Numbers spelled out in Thai words, a common way to slip past filters (and how people dictate numbers):
 *   "โทร ศูนย์แปดหนึ่ง-สองสามสี่-ห้าหกเจ็ดแปด"  ->  0812345678
 * Digits may be mixed with words ("08 หนึ่ง 234 ...") and "โท" is the spoken 2. Runs of nine or more digits
 * are decoded and classified with the same checks as written numbers (Thai-ID checksum, mobile prefix).
 */
const WORDS: Record<string, string> = {
  ศูนย์: '0', โอ: '0', หนึ่ง: '1', เอ็ด: '1', สอง: '2', โท: '2', สาม: '3', สี่: '4', ห้า: '5', หก: '6', เจ็ด: '7', แปด: '8', เก้า: '9',
};
const TOKEN = `(?:${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')}|\\d)`;
const RUN = new RegExp(`${TOKEN}(?:[\\s,.\\-]{0,3}${TOKEN}){8,}`, 'g');
const TOKEN_RE = new RegExp(TOKEN, 'g');

const PHONE_CUE = /โทร|เบอร์|มือถือ|ติดต่อ|tel|phone|call|ไลน์|line/i;
const ID_CUE = /บัตร|ประชาชน|เลขประจำตัว|ประกันสังคม|id/i;

export function decodeSpelled(run: string): string {
  return (run.match(TOKEN_RE) ?? []).map((t) => WORDS[t] ?? t).join('');
}

export function detectSpelledNumbers(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(RUN, text)) {
    const tokens = m[0].match(TOKEN_RE) ?? [];
    const wordTokens = tokens.filter((t) => !/\d/.test(t)).length;
    // Plain digits are the regular rules' job. Nine tokens in a row also keeps everyday words that contain a
    // number word ("สามารถ", "โอกาส", "สี่แยก") out: they never form such a run.
    if (wordTokens < 3) continue;
    const digits = decodeSpelled(m[0]);
    const start = m.index;
    const end = m.index + m[0].length;
    const push = (type: RawMatch['type'], score: number, kind: string) =>
      out.push({ start, end, type, score, detector: `th-spelled:${kind}` });

    if (digits.length === 13 && thaiIdChecksumOk(digits)) push('THAI_ID', 1, 'thai-id');
    else if (/^0[689]\d{8}$/.test(digits) || /^0[2-7]\d{7}$/.test(digits)) push('PHONE', 0.9, 'phone');
    else if (digits.length === 13 && hasContextBefore(text, start, ID_CUE, 40)) push('THAI_ID', 0.75, 'thai-id-cue');
    else if (digits.length >= 10 && digits.length <= 15 && hasContextBefore(text, start, BANK_CONTEXT, 40)) push('BANK_ACCOUNT', 0.8, 'bank');
    else if (hasContextBefore(text, start, PHONE_CUE, 30)) push('PHONE', 0.75, 'phone-cue');
    else if (digits.length >= 9) push('ACCOUNT', 0.6, 'number'); // a dictated long number is rarely harmless
  }
  return out;
}
