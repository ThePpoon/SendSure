import { hasContextBefore, matchAll, type RawMatch } from '../util';

const EMAIL = /(?<![\w.+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}(?![\w-])/g;
// Stop before trailing punctuation, Thai text and closing brackets.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`฀-๿]+[^\s<>"'`.,;:!?)\]}฀-๿]/g;
const IPV4 = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.])/g;
const LOCAL_URL = /^(?:https?:\/\/)?(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?![\w.-])/i;
const PASSPORT = /(?<![A-Za-z0-9])[A-Z]{1,2}\d{6,8}(?![A-Za-z0-9])/g;
const PASSPORT_CONTEXT = /passport|หนังสือเดินทาง|พาสปอร์ต/i;

export function detectEmail(text: string): RawMatch[] {
  return [...matchAll(EMAIL, text)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    type: 'EMAIL' as const,
    score: 0.99,
    detector: 'email',
  }));
}

export function detectUrl(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(URL_RE, text)) {
    // An e-mail like "a@www.example.com" is already handled by detectEmail.
    if (m.index > 0 && text[m.index - 1] === '@') continue;
    // The user's own machine (dev servers in code questions) identifies no one.
    if (LOCAL_URL.test(m[0])) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'URL', score: 0.7, detector: 'url' });
  }
  return out;
}

export function detectIp(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(IPV4, text)) {
    // Skip version-like strings such as 1.2.3.4 written right after "v" or "version".
    if (/v(ersion)?\s*$/i.test(text.slice(Math.max(0, m.index - 8), m.index))) continue;
    // Loopback, "any", subnet masks and network ranges (10.0.0.0/8) point at no one's device.
    if (/^(?:127|0|255)\./.test(m[0])) continue;
    if (/^\/\d{1,2}(?!\d)/.test(text.slice(m.index + m[0].length))) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'IP', score: 0.8, detector: 'ipv4' });
  }
  return out;
}

export function detectPassport(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(PASSPORT, text)) {
    if (!hasContextBefore(text, m.index, PASSPORT_CONTEXT, 40)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'PASSPORT', score: 0.85, detector: 'passport' });
  }
  return out;
}

// Obfuscated e-mail: "somchai [at] gmail [dot] com", "somchai @ gmail.com", "somchai แอท gmail ดอท com".
// Needs a real top-level domain at the end, so "staying at home. Then" never matches.
const AT = String.raw`(?:\s*[\[({]\s*at\s*[\])}]\s*|\s+at\s+|\s*แอท\s*|\s+@\s*|\s*@\s+)`;
const DOT = String.raw`(?:\s*[\[({]\s*dot\s*[\])}]\s*|\s+dot\s+|\s*ดอท\s*|\.)`;
const TLD = 'com|net|org|co|th|io|edu|gov|ac|go|or|in|me|info|biz|app|dev|ai|uk|jp|sg|us|cn|de|fr';
const OBFUSCATED_EMAIL = new RegExp(
  String.raw`(?<![\w.+-])[A-Za-z0-9._%+-]{2,64}${AT}[A-Za-z0-9-]{2,63}(?:${DOT}[A-Za-z0-9-]{2,63})*${DOT}(?:${TLD})(?![A-Za-z0-9])`,
  'gi',
);

export function detectObfuscatedEmail(text: string): RawMatch[] {
  return [...matchAll(OBFUSCATED_EMAIL, text)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    type: 'EMAIL' as const,
    score: 0.85,
    detector: 'email:obfuscated',
  }));
}
