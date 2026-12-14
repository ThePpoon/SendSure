import { describe, expect, it } from 'vitest';
import { validateRules } from '../../server/team';
import { compileOrg, parseOrg, sanitizeTag, termError } from '../../src/org/rules';
import { detect } from '../../src/pipeline/detect';
import { addTemplate, TEMPLATES, templateConfig } from '../../src/org/templates';

describe('rule templates for Thai organisations', () => {
  it('there are six: hospital, bank, school, HR, law firm, government agency', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['hospital', 'bank', 'school', 'hr', 'law', 'government']);
  });

  for (const t of TEMPLATES) {
    describe(t.id, () => {
      it('has Thai and English text everywhere, and valid tags', () => {
        for (const x of [t.name, t.summary, t.sample, ...t.rules.map((r) => r.name)]) {
          expect(x.th.length, JSON.stringify(x)).toBeGreaterThan(1);
          expect(x.en.length).toBeGreaterThan(1);
          expect(x.th).toMatch(/[ก-๙]/); // the Thai side is Thai
        }
        for (const r of t.rules) expect(sanitizeTag(r.tag)).toBe(r.tag);
      });

      it('passes the same validation the console API applies to saved rules, in both languages', () => {
        for (const lang of ['th', 'en'] as const) {
          const cfg = templateConfig(t, lang);
          const v = validateRules(cfg);
          expect(v.problems, lang).toEqual([]);
          expect(v.rules).toHaveLength(t.rules.length);
          for (const r of cfg.rules) for (const term of r.terms) expect(termError(r.kind, term), term).toBeNull();
        }
      });

      it('catches what the sample shows, and the allow-list leaves public hotlines alone', () => {
        const org = compileOrg(parseOrg(templateConfig(t, 'th')));
        const spans = detect(t.sample.th, { org });
        const orgSpans = spans.filter((s) => s.detector.startsWith('custom'));
        expect(orgSpans.length, t.sample.th).toBeGreaterThanOrEqual(2);
        for (const hot of t.allow) expect(spans.some((s) => t.sample.th.slice(s.start, s.end) === hot), hot).toBe(false);
        const en = detect(t.sample.en, { org: compileOrg(parseOrg(templateConfig(t, 'en'))) }).filter((s) => s.detector.startsWith('custom'));
        expect(en.length).toBeGreaterThanOrEqual(2);
      });
    });
  }

  it('importing adds ordinary rules once, keeps existing ones, and merges the allow-list', () => {
    const hospital = TEMPLATES[0]!;
    const own = { rules: [{ id: 'mine', name: 'x', tag: 'PROJECT', kind: 'words' as const, terms: ['Falcon'], block: false, enabled: true }], allow: ['02-123-4567'] };
    const a = addTemplate(own, hospital, 'en');
    expect(a.added).toBe(hospital.rules.length);
    expect(a.config.rules[0]!.id).toBe('mine');
    expect(a.config.allow).toEqual(['02-123-4567', '1669', '1330']);
    expect(addTemplate(a.config, hospital, 'en').added).toBe(0); // no duplicates
  });

  it('the samples contain no real-looking national ID, card or phone number (fabricated only)', () => {
    for (const t of TEMPLATES) for (const s of [t.sample.th, t.sample.en]) expect(s).not.toMatch(/\b\d{13}\b|\b0[689]\d{8}\b|\b\d{16}\b/);
  });
});
