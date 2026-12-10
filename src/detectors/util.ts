import type { EntityType } from '../core/types';

/** A match in NORMALIZED text offsets (see core/normalize). */
export interface RawMatch {
  start: number;
  end: number;
  type: EntityType;
  score: number;
  detector: string;
  label?: string;
  tag?: string;
  action?: 'redact' | 'block';
}

export type Detector = (text: string) => RawMatch[];

/** Iterates all matches of a global regex. Guards against zero-length infinite loops. */
export function* matchAll(re: RegExp, text: string): Generator<RegExpExecArray> {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m: RegExpExecArray | null;
  while ((m = r.exec(text)) !== null) {
    if (m[0].length === 0) {
      r.lastIndex++;
      continue;
    }
    yield m;
  }
}

/** True if any keyword appears within `window` chars before `index` (case-insensitive). */
export function hasContextBefore(text: string, index: number, keywords: RegExp, window = 40): boolean {
  const from = Math.max(0, index - window);
  return keywords.test(text.slice(from, index));
}

/** True if any keyword appears within `window` chars around [start, end). */
export function hasContextAround(
  text: string,
  start: number,
  end: number,
  keywords: RegExp,
  window = 40,
): boolean {
  return (
    keywords.test(text.slice(Math.max(0, start - window), start)) ||
    keywords.test(text.slice(end, Math.min(text.length, end + window)))
  );
}
