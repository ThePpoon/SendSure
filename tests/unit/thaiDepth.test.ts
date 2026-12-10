import { describe, expect, it } from 'vitest';
import type { EntityType } from '../../src/core/types';
import { BANGKOK_DISTRICTS, isThaiPostcode, looksLikeSurname, PROVINCES_TH } from '../../src/detectors/thai/gazetteer';
import { decodeSpelled } from '../../src/detectors/thai/spelledDigits';
import { withThaiIdChecksum } from '../../src/detectors/rules/thaiId';
import { detect } from '../../src/pipeline/detect';

/** [type, text] of every merged span. */
const found = (t: string) => detect(t).map((s) => [s.type, t.slice(s.start, s.end)] as [EntityType, string]);
const typesIn = (t: string) => detect(t).map((s) => s.type);

const SPELL = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const spell = (digits: string) => [...digits].map((d) => SPELL[Number(d)]).join('');

describe('gazetteer', () => {
  it('has all 77 provinces and 50 Bangkok districts, without duplicates', () => {
    expect(PROVINCES_TH).toHaveLength(77);
    expect(new Set(PROVINCES_TH).size).toBe(77);
    expect(BANGKOK_DISTRICTS).toHaveLength(50);
    expect(new Set(BANGKOK_DISTRICTS).size).toBe(50);
  });

  it('accepts only real Thai postcode prefixes', () => {
    for (const ok of ['10110', '20110', '50200', '83150', '96000']) expect(isThaiPostcode(ok)).toBe(true);
    for (const bad of ['99999', '19000', '00123', '28000', '1011']) expect(isThaiPostcode(bad)).toBe(false);
  });

  it('recognises surname shapes', () => {
    for (const s of ['ศรีวงศ์', 'ใจดี', 'แสงทอง', 'ชัยมงคล', 'บุญประเสริฐ']) expect(looksLikeSurname(s)).toBe(true);
    for (const s of ['ด้วย', 'ครับ', 'สุข', 'ขายของ']) expect(looksLikeSurname(s)).toBe(false);
  });
});

describe('vehicle plates', () => {
  it('finds plates after a cue word, with a province, or in English', () => {
    expect(found('รถทะเบียน กข 1234 ชนแล้วหนี')).toContainEqual(['PLATE', 'กข 1234']);
    expect(found('ป้ายทะเบียน 1กข 5678 กรุงเทพมหานคร')).toContainEqual(['PLATE', '1กข 5678']);
    expect(found('รถเก๋งสีขาว ฒษ-9999 เชียงใหม่ จอดขวางทาง')).toContainEqual(['PLATE', 'ฒษ-9999']);
    expect(found('license plate: กท 4521')).toContainEqual(['PLATE', 'กท 4521']);
  });

  it('leaves look-alikes alone', () => {
    expect(typesIn('ปี พศ 2567 ทุกคนต้องยื่นภาษี')).not.toContain('PLATE');
    expect(typesIn('สำเนาทะเบียนบ้านเลขที่ 12')).not.toContain('PLATE');
    expect(typesIn('ประชุม 3 ชั้น 5 ห้อง 2')).not.toContain('PLATE');
  });
});

describe('hospital numbers', () => {
  it('finds HN / AN / Thai labels', () => {
    expect(found('ผู้ป่วย HN 65-012345 นัดติดตามผล')).toContainEqual(['MEDICAL_ID', '65-012345']);
    expect(found('AN: 6601234 admit วันนี้')).toContainEqual(['MEDICAL_ID', '6601234']);
    expect(found('เลขที่ผู้ป่วยนอก 1234567')).toContainEqual(['MEDICAL_ID', '1234567']);
  });

  it('is case-sensitive for the English cues', () => {
    expect(typesIn('give me an 123456 example')).not.toContain('MEDICAL_ID');
    expect(typesIn('JOHN 12345 called')).not.toContain('MEDICAL_ID');
  });
});

describe('LINE and social handles', () => {
  it('finds handles after Thai and English platform words', () => {
    expect(found('แอดไลน์ somchai_88 ได้เลย')).toContainEqual(['SOCIAL', 'somchai_88']);
    expect(found('LINE ID: @malee.shop')).toContainEqual(['SOCIAL', '@malee.shop']);
    expect(found('ig: wipa.s ฝากติดตามด้วย')).toContainEqual(['SOCIAL', 'wipa.s']);
  });

  it('allows a few Thai words between the platform and a handle-shaped value', () => {
    expect(found('แอดไลน์มาที่ fon.kanokporn นะคะ')).toContainEqual(['SOCIAL', 'fon.kanokporn']);
    expect(found('IG ร้าน: bakery.byfah ส่งทั่วประเทศ')).toContainEqual(['SOCIAL', 'bakery.byfah']);
    expect(typesIn('ไลน์ผลิตใหม่ของ Toyota เปิดแล้ว')).not.toContain('SOCIAL');
  });

  it('ignores Thai words and numbers after the same words', () => {
    expect(typesIn('เฟส 2 ของโครงการเริ่มเดือนหน้า')).not.toContain('SOCIAL');
    expect(typesIn('ไลน์ผลิตใหม่เปิดแล้ว')).not.toContain('SOCIAL');
  });
});

describe('government documents and staff numbers', () => {
  it('finds driving licence, house code, professional licence', () => {
    expect(found('ใบขับขี่เลขที่ 61001234 หมดอายุแล้ว')).toContainEqual(['GOV_ID', '61001234']);
    expect(found('รหัสประจำบ้าน 1234-567890-1')).toContainEqual(['GOV_ID', '1234-567890-1']);
    // a house code that starts with 08 must not be cut short by the mobile-phone rule
    expect(found('รหัสประจำบ้าน 0830-376811-3')).toEqual([['GOV_ID', '0830-376811-3']]);
    expect(found('แพทย์ผู้รักษา ใบประกอบวิชาชีพเวชกรรมเลขที่ ว.12345')).toContainEqual(['GOV_ID', 'ว.12345']);
  });

  it('labels staff and student numbers as accounts', () => {
    expect(found('รหัสพนักงาน 650123 ขาดงาน')).toContainEqual(['ACCOUNT', '650123']);
    expect(found('รหัสนักศึกษา 6401234567')).toContainEqual(['ACCOUNT', '6401234567']);
    expect(found('รหัสพนักงานเดิม EMP20231 ค่ะ')).toContainEqual(['ACCOUNT', 'EMP20231']);
  });
});

describe('numbers spelled in Thai words', () => {
  it('decodes words and digits together', () => {
    expect(decodeSpelled('ศูนย์แปดหนึ่ง-สองสามสี่')).toBe('081234');
    expect(decodeSpelled('08 หนึ่ง โท 3')).toBe('08123');
  });

  it('finds spelled phones and checksum-valid IDs', () => {
    const t = `โทรหาผมที่ ${spell('081')} ${spell('234')} ${spell('5678')} นะ`;
    expect(typesIn(t)).toContain('PHONE');
    const id = withThaiIdChecksum('110370207181');
    expect(typesIn(`เลขบัตรคือ ${spell(id)}`)).toContain('THAI_ID');
    expect(typesIn('เบอร์ 08 หนึ่ง 234 ห้าหกเจ็ดแปด')).toContain('PHONE');
  });

  it('ignores words that merely contain a number word, and short counts', () => {
    expect(detect('สามารถโอนเงินได้ภายในสี่วัน โอกาสดีมาก')).toEqual([]);
    expect(detect('นับหนึ่ง สอง สาม สี่ แล้วเริ่ม')).toEqual([]);
  });
});

describe('names without a title', () => {
  it('finds a known given name followed by a surname', () => {
    expect(found('ส่งเอกสารให้ธนพล ศรีวงศ์ ด้วยครับ')).toContainEqual(['PERSON', 'ธนพล ศรีวงศ์']);
    expect(found('มาลี แสงทอง โทร 0812345678')).toContainEqual(['PERSON', 'มาลี แสงทอง']);
  });

  it('finds a known given name after a cue word, glued or spaced', () => {
    expect(found('ฝากบอกธนพลด้วยนะ')).toContainEqual(['PERSON', 'ธนพล']);
    expect(found('พี่ชัยวัฒน์ครับ ประชุมกี่โมง')).toContainEqual(['PERSON', 'ชัยวัฒน์']);
  });

  it('finds names glued to a label or to the verb after them', () => {
    expect(found('กสิกร 1234567890 ชื่อบัญชีมาลี')).toContainEqual(['PERSON', 'มาลี']);
    expect(found('สมชายเล่นฟุตบอลกับวิชัยทุกวัน')).toEqual([['PERSON', 'สมชาย'], ['PERSON', 'วิชัย']]);
  });

  it('finds titles glued to a person cue', () => {
    expect(found('สรุปเวชระเบียนผู้ป่วยนายธนพล ศรีวงศ์ แพ้ยา')).toContainEqual(['PERSON', 'ธนพล ศรีวงศ์']);
    expect(found('ส่งถึงคุณภูริช สุขเจริญ')).toContainEqual(['PERSON', 'ภูริช สุขเจริญ']);
  });

  it('finds an unknown given name after a cue when the surname is clearly a surname', () => {
    expect(found('ฝากส่งไฟล์ให้ ศุภกฤต สุขเจริญ ฝ่ายบัญชีด้วยนะ')).toContainEqual(['PERSON', 'ศุภกฤต สุขเจริญ']);
    expect(found('เดี๋ยวโทรหาธนพลก่อนนะ')).toContainEqual(['PERSON', 'ธนพล']);
  });

  it('finds loan-word nicknames after น้อง/พี่, but not verbs that start the same way', () => {
    expect(found('น้องเมย์ส่งการบ้านแล้วนะครับ')).toContainEqual(['PERSON', 'เมย์']);
    expect(found('ฝากพี่บีมด้วยนะ')).toContainEqual(['PERSON', 'บีม']);
    expect(typesIn('เมื่อวานพี่เจอเขาที่ตลาด')).not.toContain('PERSON');
    expect(typesIn('น้องเจ็บขานิดหน่อย')).not.toContain('PERSON');
  });

  it('keeps the title visible when a name follows a label', () => {
    expect(found('ชื่อบัญชี นางสาวศศิวิมล ใจกล้า')).toContainEqual(['PERSON', 'ศศิวิมล ใจกล้า']);
    expect(found('Contact: Mr. Somsak Rattanakul')).toContainEqual(['PERSON', 'Somsak Rattanakul']);
  });

  it('does not take family words, materials or thanks for names', () => {
    expect(typesIn('ซื้อให้แม่ ทองคำแท่ง 1 บาท')).not.toContain('PERSON');
    expect(typesIn('ขอบคุณมากครับ')).not.toContain('PERSON');
    expect(typesIn('ฝากของให้เพื่อน ศรีสุขใจมาก')).not.toContain('PERSON');
  });

  it('leaves everyday words that are also names alone', () => {
    expect(typesIn('ดอกมาลีหอมมาก')).not.toContain('PERSON');
    expect(typesIn('วันอาทิตย์นี้ว่างไหม')).not.toContain('PERSON');
    expect(typesIn('นักเรียนวิทยาศาสตร์ทุกคน')).not.toContain('PERSON');
    expect(typesIn('สำนักงานเขตวัฒนา กรุงเทพมหานคร')).not.toContain('PERSON');
  });
});

describe('titles, ranks and professions', () => {
  it('finds names after ranks and ว่าที่ร้อยตรี', () => {
    expect(found('พันตำรวจโทสมศักดิ์ รักษ์ไทย รับเรื่อง')).toContainEqual(['PERSON', 'สมศักดิ์ รักษ์ไทย']);
    expect(found('ว่าที่ร้อยตรีวีระ ชัยมงคล')).toContainEqual(['PERSON', 'วีระ ชัยมงคล']);
    expect(found('ครูสมศรี ใจดี สอนคณิต')).toContainEqual(['PERSON', 'สมศรี ใจดี']);
  });

  it('does not read job titles or royal words as names', () => {
    expect(typesIn('ครูแนะแนวให้คำปรึกษาเรื่องเรียนต่อ')).not.toContain('PERSON');
    expect(typesIn('อาจารย์สอนดีมาก')).not.toContain('PERSON');
    expect(typesIn('ทรงพระเจริญ พระมหากษัตริย์')).not.toContain('PERSON');
  });
});

describe('addresses', () => {
  it('finds a keyword-free Thai address from number, place name and postcode', () => {
    const t = 'บ้านอยู่ 99/1 ม.3 ศรีราชา ชลบุรี 20110 ครับ';
    expect(found(t)).toContainEqual(['ADDRESS', '99/1 ม.3 ศรีราชา ชลบุรี 20110']);
  });

  it('finds Thai addresses written in English', () => {
    const t = 'Ship to 88/12 Moo 3, Tambon Bang Phra, Amphoe Si Racha, Chon Buri 20110 please';
    const spans = found(t).filter(([type]) => type === 'ADDRESS').map(([, v]) => v);
    expect(spans.join(' ')).toContain('Moo 3');
    expect(spans.join(' ')).toContain('20110');
  });

  it('finds condo addresses with a Bangkok district name', () => {
    expect(typesIn('ส่งที่คอนโด ห้อง 1205 ซอยสุขุมวิท 77 วัฒนา กทม 10110')).toContain('ADDRESS');
  });

  it('leaves prices, trips and invalid postcodes alone', () => {
    expect(typesIn('ราคา 99999 บาท ส่งฟรี')).not.toContain('ADDRESS');
    expect(typesIn('ไปเที่ยวเชียงใหม่กับลำปางมา สนุกมาก')).not.toContain('ADDRESS');
    expect(typesIn('ทำไม่ได้เลย ลองอีกที')).not.toContain('ADDRESS');
  });
});

describe('banking and ID context', () => {
  it('accepts Thai bank names as context', () => {
    expect(found('กสิกร 1234567890 ชื่อบัญชีมาลี')).toContainEqual(['BANK_ACCOUNT', '1234567890']);
  });

  it('finds 15-digit PromptPay e-Wallet ids', () => {
    expect(found('พร้อมเพย์ e-Wallet 123456789012345')).toContainEqual(['BANK_ACCOUNT', '123456789012345']);
  });

  it('treats social-security numbers as Thai IDs even with a typo', () => {
    expect(typesIn('เลขประกันสังคม 1234567890123')).toContain('THAI_ID');
  });
});

describe('found on real chatgpt.com (fabricated values)', () => {
  it('self-introduction glued to the title, and names that start like a rank', () => {
    expect(found('สวัสดีครับผมนายพลภัทร ใจดี เบอร์โทร 0615550142')).toContainEqual(['PERSON', 'พลภัทร ใจดี']);
    expect(found('ดิฉันนางสาวกมลา ศรีสุข ขอสอบถาม')).toContainEqual(['PERSON', 'กมลา ศรีสุข']);
    expect(typesIn('นายพลประกาศนโยบายใหม่')).not.toContain('PERSON');
    expect(typesIn('นายกเทศมนตรีลงพื้นที่')).not.toContain('PERSON');
  });
});
