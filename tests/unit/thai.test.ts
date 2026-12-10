import { describe, expect, it } from 'vitest';
import { detectEnglishAddress, detectThaiAddress } from '../../src/detectors/thai/address';
import { detectThaiNames } from '../../src/detectors/thai/name';

const texts = (text: string, ms: { start: number; end: number }[]) => ms.map((m) => text.slice(m.start, m.end));

describe('Thai names', () => {
  it.each([
    ['ผู้ป่วยชื่อ นายสมชาย ใจดี อายุ 45 ปี', 'สมชาย ใจดี'],
    ['นางสาวมาลี รักเรียน มาสมัครงาน', 'มาลี รักเรียน'],
    ['น.ส.ปิยะนุช ศรีสุข', 'ปิยะนุช ศรีสุข'],
    ['ส่งให้ คุณวิภา นะคะ', 'วิภา'],
    ['พ.ต.อ.ประยุทธ มั่นคง', 'ประยุทธ มั่นคง'],
    ['ผศ.ดร.กมล สุขใจ', 'กมล สุขใจ'],
    ['นายกมล แสงทอง', 'กมล แสงทอง'],
  ])('finds the name in "%s"', (text, name) => {
    expect(texts(text, detectThaiNames(text))).toContain(name);
  });

  it('stops the surname at function words', () => {
    const text = 'นายสมชาย อายุ 45 ปี';
    expect(texts(text, detectThaiNames(text))).toEqual(['สมชาย']);
  });

  it.each(['คุณภาพของสินค้าดีมาก', 'นายจ้างต้องจ่ายเงิน', 'คุณสมบัติผู้สมัคร', 'นางพยาบาลมาแล้ว', 'คุณได้รับรางวัล'])(
    'ignores the ordinary word in "%s"',
    (text) => {
      expect(detectThaiNames(text)).toEqual([]);
    },
  );

  it('handles English titles and form labels', () => {
    expect(texts('Dear Mr. John Smith,', detectThaiNames('Dear Mr. John Smith,'))).toContain('John Smith');
    const form = 'ชื่อ-นามสกุล: สมหญิง แก้วตา\nเพศ: หญิง';
    expect(texts(form, detectThaiNames(form))).toContain('สมหญิง แก้วตา');
    const en = 'Patient name: Jane Doe\nAge: 40';
    expect(texts(en, detectThaiNames(en))).toContain('Jane Doe');
  });

  it('handles "ชื่อ X นามสกุล Y"', () => {
    const text = 'ชื่อ สมศักดิ์ นามสกุล ทองดี';
    expect(texts(text, detectThaiNames(text))).toContain('สมศักดิ์ นามสกุล ทองดี');
  });
});

describe('Thai addresses', () => {
  it('finds a full address', () => {
    const addr = '99/12 หมู่ 5 ต.บางพระ อ.ศรีราชา จ.ชลบุรี 20110';
    const text = `ที่อยู่ ${addr} โทร 0812345678`;
    expect(texts(text, detectThaiAddress(text))).toEqual([addr]);
  });
  it('finds a Bangkok address', () => {
    const addr = '123 ซอยสุขุมวิท 21 แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพฯ 10110';
    expect(texts(`ส่งของที่ ${addr}`, detectThaiAddress(`ส่งของที่ ${addr}`))).toEqual([addr]);
  });
  it('splits anchors written without spaces', () => {
    const text = 'ต.บางรักอ.เมืองจ.ชลบุรี';
    expect(texts(text, detectThaiAddress(text))).toEqual([text]);
  });
  it('ignores a lone keyword', () => {
    expect(detectThaiAddress('เขตพื้นที่การศึกษา')).toEqual([]);
    expect(detectThaiAddress('ประชุม 12 ต.ค. 2567')).toEqual([]);
  });
  it('finds English street addresses', () => {
    const t = 'Ship to 221 Baker Street, London please';
    expect(texts(t, detectEnglishAddress(t))[0]).toContain('221 Baker Street, London');
  });
});

describe('names introduced by "ชื่อ"', () => {
  it.each([
    ['พนักงานชื่อ ธนพล ศรีวงศ์ ขาดงาน', 'ธนพล ศรีวงศ์'],
    ['ชื่อบัญชี มาลี ศรีสุข ยอด 500 บาท', 'มาลี ศรีสุข'],
    ['ลูกค้า คุณมีนา มั่นคง โทรมา', 'มีนา มั่นคง'],
  ])('finds the name in "%s"', (text, name) => {
    expect(texts(text, detectThaiNames(text))).toContain(name);
  });
  it('does not treat "ชื่อ ได้..." as a name', () => {
    expect(detectThaiNames('ตั้งชื่อ ได้เลย')).toEqual([]);
  });
});

describe('address next to an ID', () => {
  it('does not borrow digits from a neighbouring ID as a postcode', () => {
    const text = 'เลขบัตร 6-7082-53029-95-3\nที่อยู่: 810 ซอยสุขุมวิท 92 แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพฯ 10110';
    expect(texts(text, detectThaiAddress(text))).toEqual(['810 ซอยสุขุมวิท 92 แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพฯ 10110']);
  });
  it('ignores "เขต 1" zone numbers', () => {
    expect(detectThaiAddress('สำนักงานเขตพื้นที่การศึกษาประถมศึกษา เขต 2')).toEqual([]);
  });
});
