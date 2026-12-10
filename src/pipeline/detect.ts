import { normalize, toOriginalRange } from '../core/normalize';
import type { EntityType, Span, SpanSource } from '../core/types';
import { detectBankAccount } from '../detectors/rules/bank';
import { detectCard } from '../detectors/rules/card';
import { detectEmail, detectIp, detectObfuscatedEmail, detectPassport, detectUrl } from '../detectors/rules/contact';
import { detectDate } from '../detectors/rules/date';
import { detectPhone } from '../detectors/rules/phone';
import { detectConcatenatedSecrets, detectSecrets } from '../detectors/rules/secrets';
import { detectThaiId } from '../detectors/rules/thaiId';
import { detectEnglishAddress, detectThaiAddress, detectThaiEnglishAddress } from '../detectors/thai/address';
import { detectGovIds, detectMedicalIds, detectPlates, detectSocialHandles, detectStaffIds } from '../detectors/thai/documents';
import { detectSpelledNumbers } from '../detectors/thai/spelledDigits';
import { detectEnglishUntitledNames, detectThaiNames, detectUntitledThaiNames } from '../detectors/thai/name';
import { filterMlSpans } from '../detectors/mlFilter';
import { applyAllow, detectCustom, type CompiledOrg } from '../org/rules';
import type { RawMatch } from '../detectors/util';
import { mergeSpans } from './merge';

export interface DetectOptions {
  /** Types to look for. Default: all. */
  enabled?: Partial<Record<EntityType, boolean>>;
  /** Text came from OCR: flag 13-digit runs even when the Thai-ID checksum fails. */
  ocrMode?: boolean;
  /** Skip the Thai heuristic layer (for ablation). */
  rulesOnly?: boolean;
  /** Internal: already inside the spaced-out re-check. */
  noSpacedOut?: boolean;
  /** Organisation rules and allow-list (src/org/rules.ts). */
  org?: CompiledOrg;
}

function toSpans(text: string, matches: RawMatch[], source: SpanSource, n = normalize(text)): Span[] {
  return matches.map((m) => {
    const [start, end] = toOriginalRange(n, m.start, m.end);
    const span: Span = { start, end, type: m.type, source, score: m.score, detector: m.detector };
    if (m.label !== undefined) Object.assign(span, { label: m.label, tag: m.tag, action: m.action });
    return span;
  });
}

/** Layer 1 + 2: deterministic rules and Thai heuristics. Synchronous, sub-millisecond for chat-sized text. */
export function detectLocal(text: string, opts: DetectOptions = {}): Span[] {
  if (!text) return [];
  const n = normalize(text);
  const t = n.text;
  const rule: RawMatch[] = [
    ...detectThaiId(t, { ocrMode: opts.ocrMode }),
    ...detectCard(t),
    ...detectSecrets(t),
    ...detectConcatenatedSecrets(t),
    ...detectEmail(t),
    ...detectObfuscatedEmail(t),
    ...detectPhone(t),
    ...detectBankAccount(t),
    ...detectPassport(t),
    ...detectDate(t),
    ...detectIp(t),
    ...detectUrl(t),
    ...(opts.org ? detectCustom(t, opts.org) : []),
  ];
  const thai: RawMatch[] = opts.rulesOnly
    ? []
    : [
        ...detectThaiNames(t),
        ...detectUntitledThaiNames(t),
        ...detectEnglishUntitledNames(t),
        ...detectThaiAddress(t),
        ...detectThaiEnglishAddress(t),
        ...detectEnglishAddress(t),
        ...detectPlates(t),
        ...detectMedicalIds(t),
        ...detectSocialHandles(t),
        ...detectGovIds(t),
        ...detectStaffIds(t),
        ...detectSpelledNumbers(t),
      ];
  const spans = [...toSpans(text, rule, 'rule', n), ...toSpans(text, thai, 'thai', n)];
  if (!opts.rulesOnly && !opts.noSpacedOut) spans.push(...detectSpacedOut(text, n, opts));
  return applyAllow(text, filterEnabled(spans, opts.enabled), opts.org);
}

// Text spaced out one character at a time, a classic filter dodge: "ส ม ช า ย  ใ จ ดี", "0 8 1 5 5 5 0 1 4 2".
// Close up the gaps (a double space marks a word break), detect again, and flag the whole run.
// Starts and ends on word boundaries, so a run never begins inside a word ("c|all 0 8 1…", "ช|ื่อ ส ม…").
const SPACED_OUT = /(?<![\p{L}\p{N}@._\u0E31-\u0E4E])(?:[\p{L}\p{N}@._\u0E31-\u0E4E]{1,3}[ \t]{1,2}){5,}[\p{L}\p{N}@._\u0E31-\u0E4E]{1,3}(?![\p{L}\p{N}@._\u0E31-\u0E4E])/gu;

function detectSpacedOut(text: string, n: ReturnType<typeof normalize>, opts: DetectOptions): Span[] {
  const out: Span[] = [];
  for (const m of n.text.matchAll(SPACED_OUT)) {
    const run = m[0];
    const tokens = run.split(/[ \t]+/);
    if (tokens.filter((tok) => tok.length === 1).length < tokens.length * 0.6) continue; // mostly single chars
    const collapsed = run.replace(/[ \t]{2,}/g, '\u0001').replace(/[ \t]/g, '').replace(/\u0001/g, ' ');
    const found = mergeSpans(detectLocal(collapsed, { ...opts, noSpacedOut: true }));
    if (found.length === 0) continue;
    const best = [...found].sort((a, b) => b.score - a.score)[0]!;
    const [start, end] = toOriginalRange(n, m.index!, m.index! + run.length);
    out.push({ ...best, start, end, source: 'thai', score: Math.min(best.score, 0.85), detector: `spaced-out:${best.detector}` });
  }
  return out;
}

export function filterEnabled(spans: Span[], enabled?: Partial<Record<EntityType, boolean>>): Span[] {
  if (!enabled) return spans;
  return spans.filter((s) => enabled[s.type] !== false);
}

/**
 * Combines local spans with ML spans (already in original offsets) into the final list.
 * With `text`, ML spans first pass the sanity checks in mlFilter.ts (pass `raw: true` to skip, for ablation).
 */
export function combine(local: Span[], ml: Span[] = [], text?: string, opts: { raw?: boolean; org?: CompiledOrg } = {}): Span[] {
  let checked = text !== undefined && !opts.raw ? filterMlSpans(text, ml, local) : ml;
  if (text !== undefined) checked = applyAllow(text, checked, opts.org);
  return mergeSpans([...local, ...checked]);
}

/** Convenience: local detection only, merged. */
export function detect(text: string, opts: DetectOptions = {}): Span[] {
  return mergeSpans(detectLocal(text, opts));
}
