import type { Action, EntityType, Span } from '../core/types';
import { aliasFor, placeholder, type AliasMap, type ReplaceStyle } from './alias';

export type Policy = Record<EntityType, Action>;

/** Secrets can never be sent as-is; everything else is replaced by a placeholder unless the user opts out. */
export const DEFAULT_POLICY: Policy = {
  PERSON: 'redact',
  THAI_ID: 'redact',
  PHONE: 'redact',
  EMAIL: 'redact',
  ADDRESS: 'redact',
  BANK_ACCOUNT: 'redact',
  CARD: 'redact',
  ACCOUNT: 'redact',
  PASSPORT: 'redact',
  GOV_ID: 'redact',
  MEDICAL_ID: 'redact',
  PLATE: 'redact',
  SOCIAL: 'redact',
  DATE: 'redact',
  URL: 'redact',
  IP: 'redact',
  SECRET: 'block',
  CUSTOM: 'redact',
};

export interface Replacement {
  span: Span;
  original: string;
  alias: string;
}

export interface RedactResult {
  text: string;
  replacements: Replacement[];
  /** True if any span's policy is "block" (the original must not be sent). */
  hasBlocked: boolean;
}

/**
 * Replaces the given spans with placeholders. `spans` must be non-overlapping (see mergeSpans).
 * Spans whose policy is "allow" are left untouched. Mutates `map` with any new aliases.
 */
export function redact(text: string, spans: Span[], map: AliasMap, policy: Policy = DEFAULT_POLICY, style: ReplaceStyle = 'tag'): RedactResult {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const replacements: Replacement[] = [];
  let hasBlocked = false;
  let out = '';
  let cursor = 0;
  for (const span of sorted) {
    const action = span.action ?? policy[span.type];
    if (action === 'allow' || span.start < cursor) continue;
    if (action === 'block') hasBlocked = true;
    const original = text.slice(span.start, span.end);
    const alias = aliasFor(map, span.type, original, span.tag, style);
    out += text.slice(cursor, span.start) + placeholder(alias, map);
    cursor = span.end;
    replacements.push({ span, original, alias });
  }
  out += text.slice(cursor);
  return { text: out, replacements, hasBlocked };
}
