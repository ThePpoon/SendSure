import type { EntityType } from '../core/types';

/**
 * Realistic replacements: made-up values that look like the real kind (a Thai name, a phone number, an ID with a
 * correct check digit) instead of a tag such as [PERSON_1]. For readers who want the AI's answer to read naturally.
 *
 * Rules every generator follows:
 *  - Deterministic in `n` (the alias number): the same value is the same fake for the whole conversation.
 *  - Never real: phone numbers use the fictional 555 block, emails the reserved example.com, IPs the reserved
 *    192.0.2.0/24, IDs and cards use prefixes that no one is issued, names are generic.
 *  - Same shape as the original (digit count and separators), so the text around it still reads right.
 *  - Never equal to a value that is really in the conversation: the caller passes what to avoid.
 * Types with no honest fake (secrets, organisation rules) are not faked: they keep their tag.
 */

const TH_GIVEN = ['สมหมาย', 'วิชัย', 'ประเสริฐ', 'อรทัย', 'สุดา', 'มานะ', 'ปราณี', 'ชัยวัฒน์', 'กนกวรรณ', 'ธีรพงษ์', 'สุภาพร', 'พิชิต', 'นิตยา', 'อนันต์', 'รัชนี', 'บุญเลิศ'];
const TH_FAMILY = ['รักษาดี', 'สุขสวัสดิ์', 'ใจเย็น', 'มั่นคง', 'เจริญผล', 'พึ่งบุญ', 'แสนดี', 'ศรีสุข', 'วงศ์ทอง', 'ทองสุข', 'ชัยมงคล', 'บุญมา'];
const EN_GIVEN = ['Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Jamie', 'Avery', 'Quinn', 'Rowan', 'Sam', 'Drew'];
const EN_FAMILY = ['Blake', 'Hart', 'Rowe', 'Lane', 'Reed', 'Shaw', 'Frost', 'Wells', 'Marsh', 'Cole', 'Ford', 'Gray'];
const TITLES = ['นาย', 'นางสาว', 'นาง', 'ดร.', 'คุณ', 'Mr.', 'Mrs.', 'Ms.', 'Dr.'];

const pad = (v: number, len: number) => String(v).padStart(len, '0');
/** Deterministic digits for slot n: a cheap hash, not randomness, so the result is reproducible. */
function digits(n: number, len: number, salt = 0): string {
  let x = (n * 2654435761 + salt * 40503 + 12345) >>> 0;
  let out = '';
  while (out.length < len) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    out += String(x % 10);
  }
  return out;
}
const isThai = (s: string) => /[ก-๙]/.test(s);

/** Re-applies the original's grouping (dashes, spaces) to a string of digits, e.g. 1-4-5-2-1 or 3-3-4. */
function regroup(original: string, plain: string): string {
  let i = 0;
  let out = '';
  for (const ch of original) {
    if (/\d/.test(ch)) out += plain[i++] ?? '';
    else out += ch;
  }
  return out + plain.slice(i);
}

/** The Thai national ID check digit. */
export function thaiIdCheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (13 - i);
  return (11 - (sum % 11)) % 10;
}

/** Luhn check digit for the digits before it. */
export function luhnCheckDigit(body: string): number {
  let sum = 0;
  for (let i = body.length - 1, dbl = true; i >= 0; i--, dbl = !dbl) {
    let d = Number(body[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

type Faker = (n: number, original: string) => string | null;

const FAKERS: Partial<Record<EntityType, Faker>> = {
  PERSON(n, original) {
    const title = TITLES.find((t) => original.trim().startsWith(t));
    if (isThai(original)) {
      const given = TH_GIVEN[(n - 1) % TH_GIVEN.length]!;
      const family = TH_FAMILY[(Math.floor((n - 1) / TH_GIVEN.length) + (n - 1)) % TH_FAMILY.length]!;
      return `${title && isThai(title) ? title : ''}${given} ${family}`;
    }
    const given = EN_GIVEN[(n - 1) % EN_GIVEN.length]!;
    const family = EN_FAMILY[(Math.floor((n - 1) / EN_GIVEN.length) + (n - 1)) % EN_FAMILY.length]!;
    return `${title && !isThai(title) ? `${title} ` : ''}${given} ${family}`;
  },
  PHONE(n, original) {
    // 08x-555-01nn: the fictional 555 block, ten digits like a Thai mobile number.
    const plain = `08${1 + (n % 9)}55501${pad(n % 100, 2)}`;
    return original.trim().startsWith('+66') ? `+66 ${plain.slice(1, 3)} ${plain.slice(3, 6)} ${plain.slice(6)}` : regroup(original, plain);
  },
  THAI_ID(n, original) {
    // First digit 0: not a prefix any citizen is issued. The check digit is correct, so it looks valid.
    const first12 = `0${pad(1000 + (n % 9000), 4)}${digits(n, 5)}${pad(n % 100, 2)}`;
    return regroup(original, first12 + thaiIdCheckDigit(first12));
  },
  EMAIL(n) {
    return `${EN_GIVEN[(n - 1) % EN_GIVEN.length]!.toLowerCase()}.${EN_FAMILY[(n - 1 + 3) % EN_FAMILY.length]!.toLowerCase()}${n}@example.com`;
  },
  ADDRESS(n, original) {
    return isThai(original)
      ? `${90 + n}/${n} หมู่ ${(n % 9) + 1} ซอยตัวอย่าง ${n} ตำบลตัวอย่าง อำเภอเมือง จังหวัดเชียงใหม่ 50000`
      : `${90 + n} Example Road, Sample District, Bangkok 10110`;
  },
  BANK_ACCOUNT(n, original) {
    const len = original.replace(/\D/g, '').length || 10;
    return regroup(original, `9${digits(n, len - 1, 7)}`);
  },
  ACCOUNT(n, original) {
    const len = original.replace(/\D/g, '').length || 8;
    return regroup(original, `9${digits(n, len - 1, 3)}`);
  },
  CARD(n, original) {
    // 4000 0000 0000 00nn style test range, Luhn-valid. Grouping of the original is kept.
    const len = original.replace(/\D/g, '').length || 16;
    const body = `40000000${digits(n, len - 9, 5)}`.slice(0, len - 1);
    return regroup(original, body + luhnCheckDigit(body));
  },
  PASSPORT(n) {
    return `ZZ${pad(1000000 + n, 7)}`;
  },
  GOV_ID(n, original) {
    const len = original.replace(/\D/g, '').length;
    return len >= 6 ? regroup(original, `9${digits(n, len - 1, 11)}`) : `ZZ-${pad(n, 6)}`;
  },
  MEDICAL_ID(n, original) {
    const prefix = /^[A-Za-z]{1,3}/.exec(original.trim())?.[0] ?? 'HN';
    return `${prefix.toUpperCase()}-${pad(9000000 + n, 7)}`;
  },
  PLATE(n) {
    return `${1 + (n % 9)}ขข ${pad(1000 + (n % 9000), 4)}`;
  },
  SOCIAL(n, original) {
    return original.trim().startsWith('@') ? `@sample_user${n}` : `sample_user${n}`;
  },
  DATE(n) {
    return `${pad(1 + (n % 28), 2)}/${pad(1 + (n % 12), 2)}/${1985 + (n % 25)}`;
  },
  URL(n) {
    return `https://example.com/p/${n}`;
  },
  IP(n) {
    return `192.0.2.${1 + (n % 253)}`;
  },
};

/** Types that have a realistic replacement. */
export const canFake = (type: EntityType): boolean => type in FAKERS;

/**
 * The n-th fake for a value of this type, or null if the type has none. `taken` are strings it must not equal: the real
 * values of the conversation and fakes already handed out. If the first try collides, the next slot is used.
 */
export function fakeFor(type: EntityType, n: number, original: string, taken: ReadonlySet<string> | ((s: string) => boolean)): string | null {
  const faker = FAKERS[type];
  if (!faker) return null;
  const isTaken = typeof taken === 'function' ? taken : (s: string) => taken.has(s);
  for (let i = 0; i < 200; i++) {
    const out = faker(n + i * 1000, original);
    if (out && out !== original.trim() && !isTaken(out)) return out;
  }
  return null;
}
