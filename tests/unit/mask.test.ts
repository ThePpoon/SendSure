import { describe, expect, it } from 'vitest';
import { detect } from '../../src/pipeline/detect';
import { maskText, maskValue, SOCIAL_TYPES } from '../../src/pipeline/mask';
import { adapterFor } from '../../src/sites/sites';

describe('partial masking for social sites (people read it, not an AI)', () => {
  it('keeps the shape a reader expects and hides what identifies someone', () => {
    expect(maskValue('PHONE', '081-234-5678')).toBe('xxx-xxx-5678');
    expect(maskValue('THAI_ID', '1-1037-02071-81-1')).toBe('x-xxxx-xxxx1-81-1');
    expect(maskValue('BANK_ACCOUNT', '123-4-56789-0')).toBe('xxx-x-xx789-0');
    expect(maskValue('EMAIL', 'somchai.j@example.com')).toBe('s***@example.com');
    expect(maskValue('PLATE', 'กข 1234')).toBe('กข xxxx');
    expect(maskValue('ADDRESS', '99/12 หมู่ 4 ถนนสุขุมวิท')).toBe('(ที่อยู่ถูกซ่อน)');
    expect(maskValue('SECRET', 'ghp_xxx')).toBe('(รหัสลับถูกซ่อน)');
  });

  it('masks only the chosen spans, in place', () => {
    const t = 'ขายต่อ ติดต่อ 081-234-5678 นะคะ';
    const r = maskText(t, detect(t));
    expect(r.text).toBe('ขายต่อ ติดต่อ xxx-xxx-5678 นะคะ');
    expect(r.replacements[0]!.original).toBe('081-234-5678');
  });

  it('flags only serious data there: not names, handles or links that are part of normal posts', () => {
    for (const t of ['PHONE', 'THAI_ID', 'BANK_ACCOUNT', 'CARD', 'SECRET', 'ADDRESS'] as const) expect(SOCIAL_TYPES.has(t)).toBe(true);
    for (const t of ['PERSON', 'SOCIAL', 'URL', 'DATE'] as const) expect(SOCIAL_TYPES.has(t)).toBe(false);
  });

  it('Facebook, Instagram and Messenger are social sites; the AI chats are not', () => {
    expect(adapterFor('www.facebook.com')?.kind).toBe('social');
    expect(adapterFor('web.facebook.com')?.kind).toBe('social');
    expect(adapterFor('www.instagram.com')?.kind).toBe('social');
    expect(adapterFor('www.messenger.com')?.kind).toBe('social');
    expect(adapterFor('chatgpt.com')?.kind).toBe('ai');
    expect(adapterFor('notfacebook.com')).toBeNull();
  });
});
