/**
 * Normalises text for the rule detectors while keeping a map back to original offsets.
 *
 * - Thai ๐-๙, full-width ０-９, Arabic-Indic ٠-٩ and Persian ۰-۹ digits become ASCII 0-9.
 * - Zero-width characters, variation selectors and the keycap mark are dropped, so "0️⃣8️⃣1️⃣" reads 081.
 * - NBSP and other exotic spaces become a plain space.
 * - Inside numbers, look-alike letters become digits: "O81-555-0142" -> 081-555-0142, "l23" -> 123.
 * Every output char maps to exactly one original char, so offsets survive.
 */
export interface Normalized {
  text: string;
  /** map[i] = index in the original string of normalized char i; map[text.length] = original length. */
  map: number[];
  /** The original text, so ranges can take in dropped marks that trail a match (keycap "⃣"). */
  source: string;
}

const DROP = /[​-‍⁠﻿­︎️⃣]/;
const EXOTIC_SPACE = /[   -   　]/;
const LOOKALIKE: Record<string, string> = { O: '0', o: '0', l: '1', I: '1' };
const SEP = /[ .\-]/;
const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

function digitOf(code: number): string | null {
  if (code >= 0x0e50 && code <= 0x0e59) return String(code - 0x0e50); // Thai
  if (code >= 0xff10 && code <= 0xff19) return String(code - 0xff10); // full-width
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660); // Arabic-Indic
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0); // Persian / Urdu
  return null;
}

export function normalize(original: string): Normalized {
  const chars: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < original.length; i++) {
    const ch = original[i]!;
    if (DROP.test(ch)) continue;
    const d = digitOf(ch.charCodeAt(0));
    chars.push(d ?? (EXOTIC_SPACE.test(ch) ? ' ' : ch));
    map.push(i);
  }
  // Look-alike letters only when they sit inside a number: a digit right next to them, or one separator away.
  for (let i = 0; i < chars.length; i++) {
    const sub = LOOKALIKE[chars[i]!];
    if (!sub) continue;
    const near =
      isDigit(chars[i - 1]) || isDigit(chars[i + 1]) ||
      (SEP.test(chars[i - 1] ?? '') && isDigit(chars[i - 2])) ||
      (SEP.test(chars[i + 1] ?? '') && isDigit(chars[i + 2]));
    // Never inside a word: "Room", "file1" keep their letters.
    const inWord = /[A-Za-z]/.test(chars[i - 1] ?? '') || /[A-Za-z]/.test(chars[i + 1] ?? '');
    if (near && !inWord) chars[i] = sub;
  }
  map.push(original.length);
  return { text: chars.join(''), map, source: original };
}

/** Converts a [start, end) range in normalized text back to the original text. */
export function toOriginalRange(n: Normalized, start: number, end: number): [number, number] {
  const s = n.map[start]!;
  let e = end > start ? n.map[end - 1]! + 1 : s;
  while (e < n.source.length && DROP.test(n.source[e]!)) e++; // "1️⃣" ends after its keycap marks
  return [s, e];
}

/** Keeps only digits; used for checksums and alias de-duplication. */
export function digitsOnly(s: string): string {
  return normalize(s).text.replace(/\D/g, '');
}
