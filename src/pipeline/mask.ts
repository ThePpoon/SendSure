import type { EntityType, Span } from '../core/types';
import { tr } from '../i18n';
import type { Replacement } from './redact';

/**
 * Partial masking for social sites, where the reader is a person, not an AI: "081-555-0142" becomes
 * "xxx-xxx-0142", keeping the shape a human reader expects while hiding what identifies someone.
 * Placeholders like [PHONE_1] make sense to an AI that answers back, not in a public post.
 */
const digits = (v: string) => (v.match(/\d/g) ?? []).length;

/** Replaces all digits but the last `keep` with "x", keeping separators. */
function maskDigits(v: string, keep: number): string {
  let left = digits(v) - keep;
  return v.replace(/\d/g, (d) => (left-- > 0 ? 'x' : d));
}

export function maskValue(type: EntityType, v: string): string {
  const t = v.trim();
  switch (type) {
    case 'EMAIL': {
      const at = t.indexOf('@');
      return at > 0 ? `${t[0]}***${t.slice(at)}` : '***';
    }
    case 'PERSON':
      return t
        .split(/\s+/)
        .map((w) => `${[...w][0] ?? ''}***`)
        .join(' ');
    case 'ADDRESS':
      return tr('(ที่อยู่ถูกซ่อน)', '(address hidden)');
    case 'SECRET':
      return tr('(รหัสลับถูกซ่อน)', '(secret hidden)');
    case 'CUSTOM':
      return tr('(ข้อมูลภายในถูกซ่อน)', '(internal data hidden)');
    case 'DATE':
    case 'URL':
    case 'IP':
      return '•••';
    case 'PLATE':
      return maskDigits(t, 0); // a plate's digits are what identifies the car
    default: {
      const n = digits(t);
      if (n === 0) return '•••';
      return maskDigits(t, n > 6 ? 4 : 0);
    }
  }
}

/** The text with the chosen spans partially masked; same shape as redact()'s result. */
export function maskText(text: string, spans: Span[]): { text: string; replacements: Replacement[] } {
  const replacements: Replacement[] = [];
  let out = '';
  let cursor = 0;
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start < cursor) continue;
    const original = text.slice(span.start, span.end);
    const masked = maskValue(span.type, original);
    out += text.slice(cursor, span.start) + masked;
    cursor = span.end;
    replacements.push({ span, original, alias: masked });
  }
  return { text: out + text.slice(cursor), replacements };
}

/**
 * On social sites only data that should never be posted is flagged: names of friends, shop handles and
 * links are part of normal posts, and asking about each would make people stop reading the question.
 */
export const SOCIAL_TYPES: ReadonlySet<EntityType> = new Set<EntityType>([
  'THAI_ID',
  'PHONE',
  'EMAIL',
  'ADDRESS',
  'BANK_ACCOUNT',
  'CARD',
  'PASSPORT',
  'GOV_ID',
  'MEDICAL_ID',
  'SECRET',
  'CUSTOM',
]);
