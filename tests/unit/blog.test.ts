import { describe, expect, it } from 'vitest';
import { plainText, POSTS } from '../../site/blog/posts';

describe('blog posts', () => {
  it('there are at least three, newest first, with unique slugs and real dates', () => {
    expect(POSTS.length).toBeGreaterThanOrEqual(3);
    expect(new Set(POSTS.map((p) => p.slug)).size).toBe(POSTS.length);
    for (const p of POSTS) {
      expect(p.slug).toMatch(/^[a-z0-9-]+$/);
      expect(Number.isNaN(Date.parse(p.date))).toBe(false);
    }
    const dates = POSTS.map((p) => p.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  for (const p of POSTS) {
    it(`${p.slug}: Thai and English are both complete, and the Thai is Thai`, () => {
      for (const l of ['th', 'en'] as const) {
        expect(p[l].title.length).toBeGreaterThan(10);
        expect(p[l].summary.length).toBeGreaterThan(20);
        expect(plainText(p[l].body).length).toBeGreaterThan(800);
      }
      expect(p.th.title + p.th.summary).toMatch(/[ก-๙]/);
      expect(p.en.title + p.en.summary).not.toMatch(/[ก-๙]/);
      expect(p.th.body.some((b) => 'h2' in b)).toBe(true);
      expect(p.en.body.length).toBe(p.th.body.length); // same structure in both languages
    });

    it(`${p.slug}: examples are fabricated (no real-looking ID, card or Thai mobile number outside the labelled fakes) and it says it is not legal advice`, () => {
      for (const l of ['th', 'en'] as const) {
        const text = plainText(p[l].body);
        expect(text).toMatch(/ไม่ใช่คำปรึกษาทางกฎหมาย|not legal advice/i);
        for (const m of text.match(/\b\d{13}\b|\b\d{4}-\d{4}-\d{4}-\d{4}\b|\b0[689]\d-\d{3}-\d{4}\b/g) ?? []) expect(['4111-1111-1111-1111', '081-234-5678']).toContain(m);
      }
    });
  }
});
