import { describe, expect, it } from 'vitest';
import { canFake, fakeFor, luhnCheckDigit, thaiIdCheckDigit } from '../../src/pipeline/fake';
import { aliasFor, emptyAliasMap, findAliases, placeholder, rehydrate } from '../../src/pipeline/alias';
import { redact } from '../../src/pipeline/redact';
import { detectLocal } from '../../src/pipeline/detect';
import type { Span } from '../../src/core/types';

const none = new Set<string>();
/** Every occurrence of `value` in `text`, as spans (what the user selects in the review window). */
const spans = (text: string, value: string, type: Span['type']): Span[] => {
  const out: Span[] = [];
  for (let i = text.indexOf(value); i >= 0; i = text.indexOf(value, i + value.length)) out.push({ start: i, end: i + value.length, type, score: 1, detector: 'test', source: 'rule' } as Span);
  return out;
};
const span = (text: string, value: string, type: Span['type']): Span => spans(text, value, type)[0]!;

describe('realistic replacements look like the real kind and are never real', () => {
  it('a Thai ID has the right shape and a correct check digit, and starts with a digit nobody is issued', () => {
    for (let n = 1; n <= 60; n++) {
      const id = fakeFor('THAI_ID', n, '1-1037-02071-81-1', none)!;
      expect(id).toMatch(/^0-\d{4}-\d{5}-\d{2}-\d$/);
      const d = id.replace(/\D/g, '');
      expect(thaiIdCheckDigit(d.slice(0, 12))).toBe(Number(d[12]));
    }
    expect(fakeFor('THAI_ID', 1, '1103702071811', none)).toMatch(/^\d{13}$/); // plain digits stay plain
  });

  it('a phone number is a ten-digit mobile number in the fictional 555 block, written like the original', () => {
    expect(fakeFor('PHONE', 3, '081-234-5678', none)).toMatch(/^08\d-555-01\d\d$/);
    expect(fakeFor('PHONE', 3, '0812345678', none)).toMatch(/^08\d55501\d\d$/);
    expect(fakeFor('PHONE', 3, '+66 81 234 5678', none)).toMatch(/^\+66 8\d 555 01\d\d$/);
  });

  it('a card is Luhn-valid in the 4000 test range and keeps its grouping', () => {
    const c = fakeFor('CARD', 5, '4539 1488 0343 6467', none)!;
    expect(c).toMatch(/^4000 \d{4} \d{4} \d{4}$/);
    const d = c.replace(/\D/g, '');
    expect(luhnCheckDigit(d.slice(0, 15))).toBe(Number(d[15]));
  });

  it('emails use the reserved example.com and IPs the reserved documentation range', () => {
    expect(fakeFor('EMAIL', 2, 'somchai@gmail.com', none)).toMatch(/^[a-z]+\.[a-z]+2@example\.com$/);
    expect(fakeFor('IP', 7, '203.0.113.9', none)).toMatch(/^192\.0\.2\.\d+$/);
    expect(fakeFor('URL', 2, 'https://acme.co.th/x', none)).toBe('https://example.com/p/2');
  });

  it('a name matches the original\'s script and title', () => {
    expect(fakeFor('PERSON', 1, 'นายสมชาย ใจดี', none)).toMatch(/^นาย[ก-๙]+ [ก-๙]+$/);
    expect(fakeFor('PERSON', 2, 'นางสาวมาลี รักเรียน', none)).toMatch(/^นางสาว[ก-๙]+ [ก-๙]+$/);
    expect(fakeFor('PERSON', 1, 'Thaddeus Okonkwo', none)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(fakeFor('PERSON', 1, 'Dr. Thaddeus Okonkwo', none)).toMatch(/^Dr\. /);
  });

  it('is deterministic, distinct per slot, and never equal to anything it must avoid', () => {
    expect(fakeFor('PHONE', 4, '081-234-5678', none)).toBe(fakeFor('PHONE', 4, '081-234-5678', none));
    const seen = new Set(Array.from({ length: 40 }, (_, i) => fakeFor('PERSON', i + 1, 'นายสมชาย ใจดี', none)));
    expect(seen.size).toBe(40);
    const first = fakeFor('PHONE', 1, '081-234-5678', none)!;
    expect(fakeFor('PHONE', 1, '081-234-5678', new Set([first]))).not.toBe(first);
    expect(fakeFor('PHONE', 1, first, none)).not.toBe(first); // never the original itself
  });

  it('secrets and organisation rules have no honest fake: they keep their tag', () => {
    expect(canFake('SECRET')).toBe(false);
    expect(canFake('CUSTOM')).toBe(false);
    expect(fakeFor('SECRET', 1, 'sk_live_abc', none)).toBeNull();
    expect(canFake('PERSON')).toBe(true);
  });
});

describe('realistic style in a conversation', () => {
  const text = 'ผู้ป่วย นายสมชาย ใจดี โทร 081-234-5678 และ 081-234-5678 อีเมล somchai@gmail.com';

  it('the same value gets the same made-up value; different values get different ones; real ones never appear', () => {
    const map = emptyAliasMap();
    const all = [...spans(text, 'นายสมชาย ใจดี', 'PERSON'), ...spans(text, '081-234-5678', 'PHONE'), ...spans(text, 'somchai@gmail.com', 'EMAIL')];
    const out = redact(text, all, map, undefined, 'realistic');
    expect(out.text).not.toMatch(/สมชาย|234-5678|gmail/);
    expect(out.text).not.toMatch(/\[[A-Z_]+_\d+\]/);
    expect(out.text.split(map.fake!['PHONE_1']!)).toHaveLength(3); // both occurrences of the phone got the same fake
    // a second message with the same phone reuses the made-up value
    const again = redact('โทร 0812345678', [span('โทร 0812345678', '0812345678', 'PHONE')], map, undefined, 'realistic');
    expect(again.text).toBe(`โทร ${map.fake!['PHONE_1']}`);
    expect(Object.keys(map.byAlias)).toEqual(['PERSON_1', 'PHONE_1', 'EMAIL_1']);
  });

  it('tag style is unchanged and is the default', () => {
    const map = emptyAliasMap();
    const out = redact(text, [span(text, '081-234-5678', 'PHONE')], map);
    expect(out.text).toContain('[PHONE_1]');
    expect(map.fake).toBeUndefined();
  });

  it('a chat that started with tags stays on tags for values already seen, and new values get made-up ones', () => {
    const map = emptyAliasMap();
    aliasFor(map, 'PHONE', '081-234-5678', 'PHONE', 'tag');
    redact('a 081-234-5678', [span('a 081-234-5678', '081-234-5678', 'PHONE')], map, undefined, 'realistic');
    expect(placeholder('PHONE_1', map)).toBe('[PHONE_1]');
    aliasFor(map, 'PHONE', '089-999-9999', 'PHONE', 'realistic');
    expect(placeholder('PHONE_2', map)).toMatch(/^08\d-555-01\d\d$/);
  });

  it('made-up values are found again in text, and map back to the real value', () => {
    const map = emptyAliasMap();
    const out = redact(text, [span(text, 'นายสมชาย ใจดี', 'PERSON'), span(text, '081-234-5678', 'PHONE')], map, undefined, 'realistic');
    const reply = `ขอบคุณค่ะ ${map.fake!['PERSON_1']} ติดต่อกลับที่ ${map.fake!['PHONE_1']} นะคะ`;
    const found = findAliases(reply, map);
    expect(found.map((f) => f.original)).toEqual(['นายสมชาย ใจดี', '081-234-5678']);
    expect(rehydrate(reply, map)).toBe('ขอบคุณค่ะ นายสมชาย ใจดี ติดต่อกลับที่ 081-234-5678 นะคะ');
    expect(out.text).toContain(map.fake!['PERSON_1']);
  });

  it('what we wrote in is not detected again as personal data once it is recognised as ours', () => {
    const map = emptyAliasMap();
    const all = [...spans(text, 'นายสมชาย ใจดี', 'PERSON'), ...spans(text, '081-234-5678', 'PHONE'), ...spans(text, 'somchai@gmail.com', 'EMAIL')];
    const out = redact(text, all, map, undefined, 'realistic');
    const detected = detectLocal(out.text, {});
    expect(detected.length).toBeGreaterThan(0); // the fakes look real (that is the point) ...
    const ours = findAliases(out.text, map);
    const asked = detected.filter((d) => !ours.some((o) => d.start < o.end && o.start < d.end));
    expect(asked.map((d) => out.text.slice(d.start, d.end))).toEqual([]); // ... but they are never asked about
  });
});
