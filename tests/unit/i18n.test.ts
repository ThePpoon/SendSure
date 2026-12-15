import { afterEach, describe, expect, it } from 'vitest';
import { getLang, setLang, subscribeLang, tr } from '../../src/i18n';
import { labelOf, typeLabel, ENTITY_TYPES, TYPE_LABEL_TH } from '../../src/core/types';
import { maskValue } from '../../src/pipeline/mask';
import { unreadReason } from '../../src/files/read';
import { termError } from '../../src/org/rules';

afterEach(() => setLang('th'));

describe('interface language', () => {
  it('is Thai by default, and anything that is not "en" is Thai', () => {
    expect(getLang()).toBe('th');
    setLang('fr');
    expect(getLang()).toBe('th');
    expect(tr('สวัสดี', 'Hello')).toBe('สวัสดี');
  });

  it('switches every tr() at once and tells subscribers (so open windows re-render)', () => {
    let calls = 0;
    const off = subscribeLang(() => calls++);
    setLang('en');
    expect(tr('สวัสดี', 'Hello')).toBe('Hello');
    setLang('en'); // no change, no notification
    setLang('th');
    off();
    expect(calls).toBe(2);
  });

  it('every data type has a label in both languages, and none of the English ones is Thai text', () => {
    for (const t of ENTITY_TYPES) {
      setLang('th');
      expect(typeLabel(t)).toBe(TYPE_LABEL_TH[t]);
      setLang('en');
      expect(typeLabel(t)).not.toMatch(/[ก-๙]/);
      expect(typeLabel(t).length).toBeGreaterThan(1);
    }
  });

  it('a rule\'s own label wins over the type name in either language', () => {
    setLang('en');
    expect(labelOf({ type: 'CUSTOM', label: 'Project Falcon' })).toBe('Project Falcon');
    expect(labelOf({ type: 'PHONE' })).toBe('Phone number');
  });

  it('the text that goes onto social sites, the file notes and the rule errors follow the language', () => {
    setLang('en');
    expect(maskValue('ADDRESS', '99/9 หมู่ 9')).toBe('(address hidden)');
    expect(unreadReason('scanned')).not.toMatch(/[ก-๙]/);
    expect(termError('words', 'a')).not.toMatch(/[ก-๙]/);
    setLang('th');
    expect(maskValue('ADDRESS', '99/9 หมู่ 9')).toBe('(ที่อยู่ถูกซ่อน)');
    expect(unreadReason('scanned')).toMatch(/[ก-๙]/);
  });
});
