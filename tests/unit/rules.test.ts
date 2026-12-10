import { describe, expect, it } from 'vitest';
import { normalize, toOriginalRange } from '../../src/core/normalize';
import { detectBankAccount } from '../../src/detectors/rules/bank';
import { detectCard, luhnOk } from '../../src/detectors/rules/card';
import { detectEmail, detectIp, detectPassport, detectUrl } from '../../src/detectors/rules/contact';
import { detectDate } from '../../src/detectors/rules/date';
import { detectPhone } from '../../src/detectors/rules/phone';
import { detectSecrets, shannonEntropy } from '../../src/detectors/rules/secrets';
import { detectThaiId, thaiIdChecksumOk, withThaiIdChecksum } from '../../src/detectors/rules/thaiId';

const VALID_ID = withThaiIdChecksum('110170020345'); // fabricated, checksum-valid
const texts = (text: string, ms: { start: number; end: number }[]) => ms.map((m) => text.slice(m.start, m.end));

describe('normalize', () => {
  it('maps Thai digits to ASCII and keeps offsets', () => {
    const n = normalize('โทร ๐๘๑');
    expect(n.text).toBe('โทร 081');
    expect(toOriginalRange(n, 4, 7)).toEqual([4, 7]);
  });
  it('drops zero-width chars but maps back to the original range', () => {
    const original = '08​12';
    const n = normalize(original);
    expect(n.text).toBe('0812');
    expect(toOriginalRange(n, 0, 4)).toEqual([0, 5]);
  });
});

describe('Thai national ID', () => {
  it('validates the mod-11 checksum', () => {
    expect(thaiIdChecksumOk(VALID_ID)).toBe(true);
    const wrong = VALID_ID.slice(0, 12) + String((Number(VALID_ID[12]) + 1) % 10);
    expect(thaiIdChecksumOk(wrong)).toBe(false);
  });
  it.each([
    VALID_ID,
    `${VALID_ID[0]}-${VALID_ID.slice(1, 5)}-${VALID_ID.slice(5, 10)}-${VALID_ID.slice(10, 12)}-${VALID_ID[12]}`,
    `${VALID_ID[0]} ${VALID_ID.slice(1, 5)} ${VALID_ID.slice(5, 10)} ${VALID_ID.slice(10, 12)} ${VALID_ID[12]}`,
  ])('finds %s', (id) => {
    const text = `ผู้ป่วยเลขบัตร ${id} มาตรวจ`;
    expect(texts(text, detectThaiId(text))).toEqual([id]);
  });
  it('ignores 13-digit numbers with a bad checksum and no context', () => {
    const bad = VALID_ID.slice(0, 12) + String((Number(VALID_ID[12]) + 3) % 10);
    expect(detectThaiId(`เลขที่คำสั่งซื้อ ${bad}`)).toEqual([]);
  });
  it('flags a bad checksum when ID context is present or in OCR mode', () => {
    const bad = VALID_ID.slice(0, 12) + String((Number(VALID_ID[12]) + 3) % 10);
    expect(detectThaiId(`เลขบัตรประชาชน ${bad}`)).toHaveLength(1);
    expect(detectThaiId(`xx ${bad}`, { ocrMode: true })).toHaveLength(1);
  });
});

describe('phone', () => {
  it.each(['081-234-5678', '0812345678', '08 1234 5678', '+66 81 234 5678', '+66812345678', '02-123-4567', '053-123456'])(
    'finds %s',
    (p) => {
      const text = `ติดต่อ ${p} ได้เลย`;
      expect(texts(text, detectPhone(text))).toContain(p);
    },
  );
  it('does not fire inside a longer digit run', () => {
    expect(detectPhone(`รหัส 90812345678123`)).toEqual([]);
  });
});

describe('card', () => {
  it('requires a valid Luhn checksum', () => {
    expect(luhnOk('4111111111111111')).toBe(true);
    expect(luhnOk('4111111111111112')).toBe(false);
    const text = 'บัตร 4111 1111 1111 1111 หมดอายุ 12/28';
    expect(texts(text, detectCard(text))).toEqual(['4111 1111 1111 1111']);
    expect(detectCard('order 4111111111111112')).toEqual([]);
  });
});

describe('bank account', () => {
  it('finds grouped XXX-X-XXXXX-X anywhere', () => {
    const text = 'โอนมาที่ 123-4-56789-0 นะ';
    expect(texts(text, detectBankAccount(text))).toEqual(['123-4-56789-0']);
  });
  it('needs banking context for plain digits', () => {
    expect(texts('เลขบัญชี 1234567890', detectBankAccount('เลขบัญชี 1234567890'))).toEqual(['1234567890']);
    expect(detectBankAccount('ยอดขายรวม 1234567890 บาท')).toEqual([]);
  });
});

describe('contact', () => {
  it('finds emails', () => {
    const text = 'ส่งมาที่ somchai.j@example.co.th ครับ';
    expect(texts(text, detectEmail(text))).toEqual(['somchai.j@example.co.th']);
  });
  it('finds URLs without trailing punctuation or Thai text', () => {
    const text = 'ดูที่ https://example.com/profile?id=42 นะ, และ www.test.org.';
    expect(texts(text, detectUrl(text))).toEqual(['https://example.com/profile?id=42', 'www.test.org']);
  });
  it('finds IPv4 but not version numbers', () => {
    expect(texts('server 10.0.12.7 down', detectIp('server 10.0.12.7 down'))).toEqual(['10.0.12.7']);
    expect(detectIp('version 1.2.3.4')).toEqual([]);
  });
  it('finds passport numbers only with context', () => {
    expect(detectPassport('หนังสือเดินทางเลขที่ AA1234567')).toHaveLength(1);
    expect(detectPassport('SKU AA1234567')).toEqual([]);
  });
});

describe('date of birth', () => {
  it.each(['12 ม.ค. 2530', '5 มกราคม พ.ศ. 2525', '12/01/2530', '1990-01-12', '12 Jan 1990', 'January 12, 1990'])(
    'finds birth date %s',
    (d) => {
      const text = `วันเกิด ${d}`;
      expect(texts(text, detectDate(text))).toEqual([d]);
    },
  );
  it('ignores dates without a birth context', () => {
    expect(detectDate('ประชุมวันที่ 12 ม.ค. 2567')).toEqual([]);
  });
});

describe('secrets', () => {
  const fakeAws = 'AKIA' + 'Q3EXAMPLE7XYZ123'; // fabricated
  const fakeGh = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'; // fabricated
  it.each([
    ['aws', `key=${fakeAws}`, fakeAws],
    ['github', `token ${fakeGh}`, fakeGh],
    ['conn', 'DATABASE_URL=postgres://admin:s3cretPass@db.internal:5432/app', 'postgres://admin:s3cretPass@db.internal:5432/app'],
    ['assign', 'password: hunter2xyz', 'hunter2xyz'],
    ['thai assign', 'รหัสผ่าน: Abc12345!', 'Abc12345!'],
  ])('finds %s', (_, text, secret) => {
    expect(texts(text, detectSecrets(text))).toContain(secret);
  });
  it('finds private key blocks', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----';
    expect(texts(pem, detectSecrets(pem))).toEqual([pem]);
  });
  it('ignores git SHAs and UUIDs', () => {
    expect(detectSecrets('commit 3f786850e387550fdab836ed7e6dc881de23001b')).toEqual([]);
    expect(detectSecrets('id 123e4567-e89b-12d3-a456-426614174000')).toEqual([]);
  });
  it('computes entropy', () => {
    expect(shannonEntropy('aaaa')).toBe(0);
    expect(shannonEntropy('abcd')).toBe(2);
  });
});
