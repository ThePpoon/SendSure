import { BANK_CONTEXT } from '../thai/gazetteer';
import { hasContextBefore, matchAll, type RawMatch } from '../util';

// Thai bank accounts are usually 10 digits printed as XXX-X-XXXXX-X (some banks 12 digits).
const GROUPED = /(?<![\d-])\d{3}-\d-\d{5}-\d(?![\d-])/g;
const PLAIN = /(?<![\d-])\d(?:[ -]?\d){9,11}(?![\d])/g;
// PromptPay e-Wallet IDs are 15 digits.
const EWALLET = /(?<![\d-])\d(?:[ -]?\d){14}(?![\d])/g;
const PROMPTPAY = /พร้อมเพย์|promptpay|e-?wallet|วอลเล็ท/i;

export function detectBankAccount(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(GROUPED, text)) {
    out.push({ start: m.index, end: m.index + m[0].length, type: 'BANK_ACCOUNT', score: 0.9, detector: 'bank:grouped' });
  }
  // Plain 10-12 digit runs only count with banking words nearby, otherwise they collide with phones and order ids.
  for (const m of matchAll(PLAIN, text)) {
    // Bank names count as context too: "กสิกร 1234567890", "ไทยพาณิชย์ ออมทรัพย์ 1234567890".
    if (!hasContextBefore(text, m.index, BANK_CONTEXT, 30)) continue;
    if (out.some((g) => g.start < m.index + m[0].length && m.index < g.end)) continue; // already found grouped
    out.push({ start: m.index, end: m.index + m[0].length, type: 'BANK_ACCOUNT', score: 0.8, detector: 'bank:context' });
  }
  for (const m of matchAll(EWALLET, text)) {
    if (!hasContextBefore(text, m.index, PROMPTPAY, 30)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'BANK_ACCOUNT', score: 0.85, detector: 'bank:promptpay-ewallet' });
  }
  return out;
}
