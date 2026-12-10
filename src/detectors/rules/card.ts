import { matchAll, type RawMatch } from '../util';

export function luhnOk(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return digits.length > 0 && sum % 10 === 0;
}

const CANDIDATE = /(?<![\d-])\d(?:[ -]?\d){12,18}(?![\d])/g;
// Visa 4, Mastercard 51-55/2221-2720, Amex 34/37, Discover 6, JCB 35, UnionPay 62, Diners 36/38/30.
const ISSUER = /^(4|5[1-5]|2[2-7]|3[0478]|35|6)/;

export function detectCard(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(CANDIDATE, text)) {
    const digits = m[0].replace(/\D/g, '');
    // 14-19 digits: 13-digit Visa is long retired and 13 digits collide with Thai IDs and order numbers.
    if (digits.length < 14 || digits.length > 19) continue;
    if (!ISSUER.test(digits) || !luhnOk(digits)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'CARD', score: 0.95, detector: 'card:luhn' });
  }
  return out;
}
