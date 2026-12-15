import { digitsOnly } from '../core/normalize';
import type { EntityType } from '../core/types';
import { fakeFor } from './fake';

/** How a value is written into the prompt: a tag like [PERSON_1], or a realistic made-up value (src/pipeline/fake.ts). */
export type ReplaceStyle = 'tag' | 'realistic';

/**
 * Per-conversation mapping between placeholders and original values.
 * The same value always gets the same placeholder ("081-234-5678" and "0812345678" are one phone),
 * so the AI can still reason about "who is who" without ever seeing the real value.
 */
export interface AliasMap {
  /** "PERSON_1" -> "สมชาย ใจดี" */
  byAlias: Record<string, string>;
  /** `${type}:${key}` -> "PERSON_1" */
  byKey: Record<string, string>;
  /** Realistic style only: "PERSON_1" -> the made-up value written into the prompt instead of [PERSON_1]. */
  fake?: Record<string, string>;
  /** The reverse of `fake`: made-up value -> "PERSON_1" (so it can be recognised, and mapped back on hover). */
  byFake?: Record<string, string>;
}

export const emptyAliasMap = (): AliasMap => ({ byAlias: {}, byKey: {} });

const DIGIT_TYPES: EntityType[] = ['THAI_ID', 'PHONE', 'BANK_ACCOUNT', 'CARD'];

/** Codes where spacing and dashes are cosmetic: "กข 1234" == "กข-1234", "HN 65-0123" == "HN650123". */
const CODE_TYPES: EntityType[] = ['PLATE', 'MEDICAL_ID', 'GOV_ID', 'SOCIAL'];

export function aliasKey(type: EntityType | string, value: string): string {
  const v = DIGIT_TYPES.includes(type as EntityType)
    ? digitsOnly(value).replace(/^66(?=[2-9]\d{7,8}$)/, '0') // +66 81... == 081...
    : CODE_TYPES.includes(type as EntityType)
      ? value.replace(/[\s\-./@]/g, '').toLowerCase()
      : value.trim().replace(/\s+/g, ' ').toLowerCase();
  return `${type}:${v}`;
}

/**
 * Returns the existing alias for a value or allocates the next free number for its type. Mutates `map`.
 * With style 'realistic' a NEW value of a type that has a realistic form also gets a made-up value; a value that
 * already has an alias keeps whatever it had (so a chat that started with tags stays consistent).
 */
export function aliasFor(map: AliasMap, type: EntityType, value: string, family: string = type, style: ReplaceStyle = 'tag'): string {
  const key = aliasKey(family, value);
  const existing = map.byKey[key];
  if (existing) return existing;
  let n = 1;
  while (map.byAlias[`${family}_${n}`] !== undefined) n++;
  const alias = `${family}_${n}`;
  map.byAlias[alias] = value.trim();
  map.byKey[key] = alias;
  // Only built-in types: an organisation rule's tag (family !== type) is the user's own label and stays a tag.
  if (style === 'realistic' && family === type) {
    const real = new Set(Object.values(map.byAlias));
    const fake = fakeFor(type, n, value, (s) => real.has(s) || map.byFake?.[s] !== undefined);
    if (fake) {
      (map.fake ??= {})[alias] = fake;
      (map.byFake ??= {})[fake] = alias;
    }
  }
  return alias;
}

/**
 * What is written into the prompt for this alias: its made-up value if it has one, else the tag. Brackets make a tag
 * obvious to the AI as a token.
 */
export const placeholder = (alias: string, map?: Pick<AliasMap, 'fake'>) => map?.fake?.[alias] ?? `[${alias}]`;

// Any family, organisation tags included; only aliases present in the map count, so ordinary words never match.
const ALIAS_TOKEN = /\[?\b([A-Z][A-Z_]*_\d{1,4})\b\]?/g;

export interface AliasOccurrence {
  start: number;
  end: number;
  alias: string;
  original: string;
}

/**
 * Finds placeholders (with or without brackets) and made-up values that belong to this map, e.g. in an AI response or
 * in the text the user is about to send (so a value we already replaced is not asked about a second time). Made-up
 * values are matched exactly, as written.
 */
export function findAliases(text: string, map: AliasMap): AliasOccurrence[] {
  const out: AliasOccurrence[] = [];
  for (const m of text.matchAll(ALIAS_TOKEN)) {
    const alias = m[1]!;
    const original = map.byAlias[alias];
    if (original === undefined) continue;
    out.push({ start: m.index!, end: m.index! + m[0].length, alias, original });
  }
  if (map.byFake) {
    for (const [fake, alias] of Object.entries(map.byFake)) {
      const original = map.byAlias[alias];
      if (original === undefined || !fake) continue;
      for (let i = text.indexOf(fake); i >= 0; i = text.indexOf(fake, i + fake.length)) out.push({ start: i, end: i + fake.length, alias, original });
    }
    out.sort((a, b) => a.start - b.start || b.end - a.end);
    // Where two matches overlap (a longer made-up value containing a shorter one), keep the first and longest.
    return out.filter((o, i) => i === 0 || o.start >= out[i - 1]!.end);
  }
  return out;
}

/** Replaces placeholders with the original values (local display only). */
export function rehydrate(text: string, map: AliasMap): string {
  const occ = findAliases(text, map);
  let out = text;
  for (let i = occ.length - 1; i >= 0; i--) {
    const o = occ[i]!;
    out = out.slice(0, o.start) + o.original + out.slice(o.end);
  }
  return out;
}
