import { describe, expect, it } from 'vitest';
import type { Span } from '../../src/core/types';
import { withThaiIdChecksum } from '../../src/detectors/rules/thaiId';
import { aliasFor, emptyAliasMap, findAliases, rehydrate } from '../../src/pipeline/alias';
import { combine, detect } from '../../src/pipeline/detect';
import { mergeSpans } from '../../src/pipeline/merge';
import { DEFAULT_POLICY, redact } from '../../src/pipeline/redact';

const span = (start: number, end: number, type: Span['type'], source: Span['source'], score = 0.8, detector = 'x'): Span => ({
  start,
  end,
  type,
  source,
  score,
  detector,
});

describe('mergeSpans', () => {
  it('unions overlapping spans of the same type', () => {
    const merged = mergeSpans([span(0, 5, 'PERSON', 'thai'), span(0, 10, 'PERSON', 'ml', 0.9)]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ start: 0, end: 10, type: 'PERSON' });
  });
  it('lets a checksum-validated rule beat the ML model', () => {
    const merged = mergeSpans([span(0, 13, 'THAI_ID', 'rule', 1, 'thai-id'), span(0, 13, 'PHONE', 'ml', 0.99)]);
    expect(merged.map((s) => s.type)).toEqual(['THAI_ID']);
  });
  it('keeps non-overlapping spans sorted', () => {
    const merged = mergeSpans([span(20, 25, 'EMAIL', 'rule'), span(0, 5, 'PERSON', 'ml')]);
    expect(merged.map((s) => s.start)).toEqual([0, 20]);
  });
});

describe('alias map', () => {
  it('reuses the alias for the same value and normalises digit formats', () => {
    const map = emptyAliasMap();
    expect(aliasFor(map, 'PERSON', 'สมชาย ใจดี')).toBe('PERSON_1');
    expect(aliasFor(map, 'PERSON', 'มาลี')).toBe('PERSON_2');
    expect(aliasFor(map, 'PERSON', ' สมชาย  ใจดี ')).toBe('PERSON_1');
    expect(aliasFor(map, 'PHONE', '081-234-5678')).toBe('PHONE_1');
    expect(aliasFor(map, 'PHONE', '+66 81 234 5678')).toBe('PHONE_1');
  });
  it('rehydrates bracketed and bare placeholders', () => {
    const map = emptyAliasMap();
    aliasFor(map, 'PERSON', 'สมชาย');
    expect(rehydrate('สวัสดี [PERSON_1] และ PERSON_1', map)).toBe('สวัสดี สมชาย และ สมชาย');
    expect(findAliases('PERSON_9 unknown', map)).toEqual([]);
  });
});

describe('end to end (local layers)', () => {
  const id = withThaiIdChecksum('310050012345');
  const text = `ผู้ป่วย นายสมชาย ใจดี เลขบัตร ${id} โทร 081-234-5678 อีเมล somchai@example.com`;

  it('detects and redacts every item', () => {
    const spans = detect(text);
    expect(spans.map((s) => s.type)).toEqual(['PERSON', 'THAI_ID', 'PHONE', 'EMAIL']);
    const map = emptyAliasMap();
    const r = redact(text, spans, map);
    expect(r.text).toBe('ผู้ป่วย นาย[PERSON_1] เลขบัตร [THAI_ID_1] โทร [PHONE_1] อีเมล [EMAIL_1]');
    expect(r.hasBlocked).toBe(false);
    expect(rehydrate(r.text, map)).toBe(text);
  });

  it('marks secrets as blocked', () => {
    const t = 'my key is sk-proj-abcdefghijklmnopqrstuvwxyz123456';
    const r = redact(t, detect(t), emptyAliasMap());
    expect(r.hasBlocked).toBe(true);
    expect(r.text).toBe('my key is [SECRET_1]');
  });

  it('respects "allow" in the policy', () => {
    const t = 'อีเมล a@b.co';
    const r = redact(t, detect(t), emptyAliasMap(), { ...DEFAULT_POLICY, EMAIL: 'allow' });
    expect(r.text).toBe(t);
  });

  it('merges ML spans with local spans', () => {
    const t = 'Contact John Smith at john@x.io';
    const ml: Span[] = [span(8, 18, 'PERSON', 'ml', 0.95, 'ml:private_person'), span(22, 31, 'EMAIL', 'ml', 0.9)];
    expect(combine(detect(t), ml).map((s) => [s.type, t.slice(s.start, s.end)])).toEqual([
      ['PERSON', 'John Smith'],
      ['EMAIL', 'john@x.io'],
    ]);
  });

  it('runs fast on chat-sized text', () => {
    const long = text.repeat(50);
    const t0 = performance.now();
    detect(long);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe('mergeSpans trimming', () => {
  it('keeps the free part of a lower-priority span instead of dropping it', () => {
    const merged = mergeSpans([span(0, 13, 'THAI_ID', 'rule', 1, 'thai-id'), span(5, 60, 'ADDRESS', 'thai', 0.9)]);
    expect(merged.map((s) => [s.type, s.start, s.end])).toEqual([
      ['THAI_ID', 0, 13],
      ['ADDRESS', 13, 60],
    ]);
  });
});

import { isAllowedModelHost } from '../../src/storage/settings';

describe('model mirror allow-list', () => {
  it('accepts Hugging Face (empty), https mirrors and http on this machine only', () => {
    for (const ok of ['', 'https://mirror.example.com/', 'http://127.0.0.1:8787/', 'http://localhost:8787']) expect(isAllowedModelHost(ok)).toBe(true);
    for (const bad of ['http://192.168.1.20:8787/', 'http://mirror.example.com/', 'ftp://x', 'javascript:alert(1)', 'not a url'])
      expect(isAllowedModelHost(bad)).toBe(false);
  });
});
