import { describe, expect, it } from 'vitest';
import { normalize } from '../../src/core/normalize';
import { detect } from '../../src/pipeline/detect';

/** True when one detected span covers the whole of `value` inside `text`. */
function covers(text: string, value: string): boolean {
  const i = text.indexOf(value);
  return i >= 0 && detect(text).some((s) => s.start <= i && s.end >= i + value.length);
}

describe('evasion: digits written in other ways', () => {
  it.each([
    ['letter O for zero', 'โทร O81-555-0142', 'O81-555-0142'],
    ['Arabic-Indic digits', 'โทร ٠٨١٥٥٥٠١٤٢', '٠٨١٥٥٥٠١٤٢'],
    ['Persian digits', 'โทร ۰۸۱۵۵۵۰۱۴۲', '۰۸۱۵۵۵۰۱۴۲'],
    ['keycap emoji digits', 'โทร 0️⃣8️⃣1️⃣5️⃣5️⃣5️⃣0️⃣1️⃣4️⃣2️⃣', '0️⃣8️⃣1️⃣5️⃣5️⃣5️⃣0️⃣1️⃣4️⃣2️⃣'],
    ['two spaces between groups', 'โทร 081  555  0142', '081  555  0142'],
    ['parentheses', 'โทร (081) 555-0142', '(081) 555-0142'],
    ['Thai ID with a line break', 'เลขบัตร 11037\n02071811', '11037\n02071811'],
    ['Thai ID with dots', 'เลขบัตร 1.1037.02071.81.1', '1.1037.02071.81.1'],
  ])('%s', (_label, text, value) => expect(covers(text, value)).toBe(true));

  it('keeps letters that are part of words', () => {
    expect(normalize('Room 101, file1, COVID-19').text).toBe('Room 101, file1, COVID-19');
    expect(normalize('O81-555').text).toBe('081-555');
  });

  it('keeps offsets exact when marks are dropped', () => {
    const t = 'เบอร์ 0️⃣8️⃣1️⃣5️⃣5️⃣5️⃣0️⃣1️⃣4️⃣2️⃣ ครับ';
    const s = detect(t).find((x) => x.type === 'PHONE')!;
    expect(t.slice(s.end)).toBe(' ครับ'); // the last keycap mark is inside the span
  });
});

describe('evasion: obfuscated e-mail', () => {
  it.each([
    ['[at] [dot]', 'อีเมล somchai [at] gmail [dot] com', 'somchai [at] gmail [dot] com'],
    ['(at) and a dot', 'mail: malee.s (at) company.co.th', 'malee.s (at) company.co.th'],
    ['spaces around @', 'อีเมล somchai @ gmail.com', 'somchai @ gmail.com'],
    ['Thai words', 'อีเมล somchai แอท gmail ดอท com', 'somchai แอท gmail ดอท com'],
  ])('%s', (_label, text, value) => expect(covers(text, value)).toBe(true));

  it('does not read ordinary English as an address', () => {
    expect(detect('We are staying at home. Then we go out.')).toEqual([]);
    expect(detect('Look at this dot plot from the paper.')).toEqual([]);
  });
});

describe('evasion: spaced-out text and split secrets', () => {
  it('closes up text spaced one character at a time', () => {
    expect(covers('ชื่อ ส ม ช า ย  ใ จ ดี ค่ะ', 'ส ม ช า ย  ใ จ ดี')).toBe(true);
    expect(covers('call 0 8 1 5 5 5 0 1 4 2 now', '0 8 1 5 5 5 0 1 4 2')).toBe(true);
  });

  it('ignores spaced text that holds nothing sensitive', () => {
    expect(detect('ส ว ั ส ดี ค ร ั บ ทุ ก ค น')).toEqual([]);
    expect(detect('a b c d e f g h')).toEqual([]);
  });

  it('rejoins a key split into string pieces', () => {
    const t = 'const key = "sk-proj-abc" + "DEF123456789ghiJKL";';
    const s = detect(t).find((x) => x.type === 'SECRET');
    expect(s && t.slice(s.start, s.end)).toBe('"sk-proj-abc" + "DEF123456789ghiJKL"');
    expect(detect('const msg = "hello " + "world";').filter((x) => x.type === 'SECRET')).toEqual([]);
  });
});

describe('evasion: names without a title', () => {
  it('finds common English and romanised Thai names', () => {
    expect(covers('Please call John Carter tomorrow', 'John Carter')).toBe(true);
    expect(covers('Hi team, Somchai Jaidee joins Monday', 'Somchai Jaidee')).toBe(true);
  });

  it('leaves places and organisations alone', () => {
    expect(detect('We crossed the Jordan River near Grace Hospital').filter((x) => x.type === 'PERSON')).toEqual([]);
    expect(detect('Meeting with Mark Monday').filter((x) => x.type === 'PERSON')).toEqual([]);
  });
});
