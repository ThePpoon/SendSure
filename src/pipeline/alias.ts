import { digitsOnly } from '../core/normalize';
import type { EntityType } from '../core/types';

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

/** Returns the existing alias for a value or allocates the next free number for its type. Mutates `map`. */
export function aliasFor(map: AliasMap, type: EntityType, value: string, family: string = type): string {
  const key = aliasKey(family, value);
  const existing = map.byKey[key];
  if (existing) return existing;
  let n = 1;
  while (map.byAlias[`${family}_${n}`] !== undefined) n++;
  const alias = `${family}_${n}`;
  map.byAlias[alias] = value.trim();
  map.byKey[key] = alias;
  return alias;
}

/** Placeholder text as it is written into the prompt. Brackets make it obvious to the AI that it's a token. */
export const placeholder = (alias: string) => `[${alias}]`;

// Any family, organisation tags included; only aliases present in the map count, so ordinary words never match.
const ALIAS_TOKEN = /\[?\b([A-Z][A-Z_]*_\d{1,4})\b\]?/g;

export interface AliasOccurrence {
  start: number;
  end: number;
  alias: string;
  original: string;
}

/** Finds placeholders (with or without brackets) that belong to this map, e.g. in an AI response. */
export function findAliases(text: string, map: AliasMap): AliasOccurrence[] {
  const out: AliasOccurrence[] = [];
  for (const m of text.matchAll(ALIAS_TOKEN)) {
    const alias = m[1]!;
    const original = map.byAlias[alias];
    if (original === undefined) continue;
    out.push({ start: m.index!, end: m.index! + m[0].length, alias, original });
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
