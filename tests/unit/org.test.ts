import { describe, expect, it } from 'vitest';
import type { Span } from '../../src/core/types';
import { combine, detect, detectLocal } from '../../src/pipeline/detect';
import { emptyAliasMap, findAliases } from '../../src/pipeline/alias';
import { redact } from '../../src/pipeline/redact';
import { compileOrg, mergeOrg, parseOrg, patternSource, sanitizeTag, termError, type CustomRule, type OrgConfig } from '../../src/org/rules';

const rule = (r: Partial<CustomRule>): CustomRule => ({
  id: 'r1',
  name: 'ชื่อโครงการลับ',
  tag: 'PROJECT',
  kind: 'words',
  terms: [],
  block: false,
  enabled: true,
  ...r,
});
const org = (cfg: Partial<OrgConfig>) => compileOrg({ rules: [], allow: [], ...cfg });
const found = (text: string, o: ReturnType<typeof org>) => detect(text, { org: o }).map((s) => `${s.label ?? s.type}:${text.slice(s.start, s.end)}`);

describe('organisation rules: words', () => {
  const o = org({ rules: [rule({ terms: ['Project Falcon', 'โครงการเหยี่ยว', 'ACME'] })] });

  it('finds terms case-insensitively, with flexible spacing, in Thai and English', () => {
    expect(found('อัปเดต project  falcon ให้หน่อย', o)).toEqual(['ชื่อโครงการลับ:project  falcon']);
    expect(found('สรุปโครงการเหยี่ยวไตรมาสนี้', o)).toEqual(['ชื่อโครงการลับ:โครงการเหยี่ยว']);
  });

  it('whole words only at Latin edges: ACME does not match inside ACMEX or MACME', () => {
    expect(found('ลูกค้า ACME, ACMEX และ MACME', o)).toEqual(['ชื่อโครงการลับ:ACME']);
  });

  it('a disabled rule finds nothing', () => {
    expect(found('Project Falcon', org({ rules: [rule({ terms: ['Project Falcon'], enabled: false })] }))).toEqual([]);
  });
});

describe('organisation rules: patterns and regex', () => {
  it('EMP-##### matches with or without the dash, any case, and Thai digits', () => {
    const o = org({ rules: [rule({ name: 'รหัสพนักงาน', tag: 'EMPLOYEE_ID', kind: 'pattern', terms: ['EMP-#####'] })] });
    expect(found('ผู้รับผิดชอบ EMP-00123 และ emp00456 กับ EMP-๐๐๗๘๙', o)).toEqual([
      'รหัสพนักงาน:EMP-00123',
      'รหัสพนักงาน:emp00456',
      'รหัสพนักงาน:EMP-๐๐๗๘๙',
    ]);
    expect(found('EMP-0012 (สั้นไป) และ EMP-001234 (ยาวไป)', o)).toEqual([]);
  });

  it('@ is a letter, * a letter or digit', () => {
    expect(new RegExp(patternSource('@@-####'), 'iu').test('กข-1234')).toBe(true);
    expect(new RegExp(patternSource('CT-****'), 'iu').test('CT-A1B2')).toBe(true);
  });

  it('regex rules work and bad ones are refused instead of crashing', () => {
    const o = org({ rules: [rule({ name: 'เลขเคส', tag: 'CASE', kind: 'regex', terms: ['CASE-\\d{6}', '(unclosed'] })] });
    expect(found('ติดตาม CASE-123456 ด่วน', o)).toEqual(['เลขเคส:CASE-123456']);
    expect(termError('regex', '(unclosed')).toMatch(/regex ไม่ถูกต้อง/);
    expect(termError('regex', 'a*')).toMatch(/ข้อความว่าง/);
    expect(termError('pattern', 'EMP')).not.toBeNull(); // no variable: should be a word rule
    expect(termError('pattern', '#')).not.toBeNull(); // too broad
  });
});

describe('organisation rules in the pipeline', () => {
  it('outrank generic detectors and carry their own placeholder family and label', () => {
    // The staff-ID detector alone would call this ACCOUNT; the organisation's rule names it.
    const o = org({ rules: [rule({ name: 'รหัสพนักงาน', tag: 'EMPLOYEE_ID', kind: 'pattern', terms: ['EMP-#####'] })] });
    const text = 'รหัสพนักงาน EMP-00123 โทร 081-234-5678';
    const spans = detect(text, { org: o });
    const map = emptyAliasMap();
    const r = redact(text, spans, map);
    expect(r.text).toBe('รหัสพนักงาน [EMPLOYEE_ID_1] โทร [PHONE_1]');
    expect(findAliases('ตอบกลับ [EMPLOYEE_ID_1] แล้ว', map)[0]?.original).toBe('EMP-00123');
  });

  it('"block" rules cannot be sent as they are', () => {
    const o = org({ rules: [rule({ terms: ['Project Falcon'], block: true })] });
    const text = 'Project Falcon launch';
    const r = redact(text, detect(text, { org: o }), emptyAliasMap());
    expect(r.hasBlocked).toBe(true);
    expect(r.text).toBe('[PROJECT_1] launch');
  });

  it('the allow-list silences every layer for that value, the ML model included, but not other values', () => {
    const o = org({ allow: ['02-123-4567', 'contact@company.co.th'] });
    expect(detectLocal('โทร call center 02-123-4567 หรือ contact@company.co.th', { org: o })).toEqual([]);
    expect(found('โทร 02-123-4567 หรือ 02-765-4321', o)).toEqual(['PHONE:02-765-4321']);
    const text = 'ติดต่อ contact@company.co.th';
    const ml: Span = { start: 7, end: text.length, type: 'EMAIL', source: 'ml', score: 0.9, detector: 'ml:test' };
    expect(combine([], [ml], text, { org: o })).toEqual([]);
  });

  it('without organisation rules nothing changes', () => {
    const text = 'Project Falcon EMP-00123';
    expect(detect(text)).toEqual(detect(text, { org: org({}) }));
  });
});

describe('organisation config parsing (imported JSON, enterprise policy)', () => {
  it('cleans what it is given and drops what it cannot use', () => {
    const cfg = parseOrg({
      rules: [
        { name: 'ลูกค้า', tag: 'client list!', kind: 'words', terms: [' ACME ', '', 42] },
        { name: 'ว่าง', terms: [] },
        { kind: 'weird', terms: ['x y'] },
        'garbage',
      ],
      allow: ['02-123-4567', 'x', null],
    });
    expect(cfg.rules).toHaveLength(2);
    expect(cfg.rules[0]).toMatchObject({ tag: 'CLIENT_LIST', terms: ['ACME'], block: false, enabled: true });
    expect(cfg.rules[1]!.kind).toBe('words');
    expect(cfg.allow).toEqual(['02-123-4567']);
    expect(parseOrg(null)).toEqual({ rules: [], allow: [] });
    expect(parseOrg({ rules: [{ terms: [] }] }, true).rules).toHaveLength(1); // still being filled in
  });

  it('tags are A–Z and _ only, so placeholders stay recognisable', () => {
    expect(sanitizeTag('project x')).toBe('PROJECT_X');
    expect(sanitizeTag('โครงการ')).toBe('CUSTOM');
    expect(sanitizeTag('a')).toBe('CUSTOM');
  });

  it('admin rules come first', () => {
    const m = mergeOrg({ rules: [rule({ id: 'admin:a' })], allow: ['A1'] }, { rules: [rule({ id: 'u' })], allow: ['U1'] });
    expect(m.rules.map((r) => r.id)).toEqual(['admin:a', 'u']);
    expect(m.allow).toEqual(['A1', 'U1']);
  });
});
