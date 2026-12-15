import type { Span } from '../core/types';
import type { RawMatch } from '../detectors/util';
import { tr } from '../i18n';

/**
 * Organisation rules: data that only the organisation knows is sensitive (project code names, client
 * names, staff/case/contract number formats), plus an allow-list of values that must never be flagged
 * (the company's own hotline, its public name).
 *
 * Rules come from two places, merged: the admin (Chrome enterprise policy, read-only in the UI) and the
 * user (options page). Everything runs locally, like the rest of ThaiGuard.
 */
export type RuleKind = 'words' | 'pattern' | 'regex';

export interface CustomRule {
  id: string;
  /** Shown in the review panel, e.g. "ชื่อโครงการลับ". */
  name: string;
  /** Placeholder family: PROJECT → [PROJECT_1]. A–Z and _ only. */
  tag: string;
  kind: RuleKind;
  /** words: one term per entry · pattern: templates like EMP-##### · regex: JavaScript regular expressions. */
  terms: string[];
  /** The original can never be sent (the item cannot be unticked, like an API key). */
  block: boolean;
  enabled: boolean;
}

export interface OrgConfig {
  rules: CustomRule[];
  /** Values that are never flagged, by any layer. */
  allow: string[];
}

export const EMPTY_ORG: OrgConfig = { rules: [], allow: [] };

export interface CompiledOrg {
  matchers: Array<{ rule: CustomRule; re: RegExp }>;
  allow: RegExp[];
}

const LATIN_OR_DIGIT = /[A-Za-z0-9]/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Placeholder family from what the user typed: "project x" → "PROJECT_X". Falls back to CUSTOM. */
export function sanitizeTag(s: string): string {
  const t = s
    .toUpperCase()
    .replace(/[^A-Z_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return t.length >= 2 ? t : 'CUSTOM';
}

/** A word or phrase: case-insensitive, flexible spacing, and whole words where the edge is Latin/digit. */
function wordSource(term: string): string {
  const t = term.trim();
  const body = t.split(/\s+/).map(escape).join('\\s+');
  const pre = LATIN_OR_DIGIT.test(t[0]!) ? '(?<![A-Za-z0-9])' : '';
  const post = LATIN_OR_DIGIT.test(t[t.length - 1]!) ? '(?![A-Za-z0-9])' : '';
  return pre + body + post;
}

/**
 * Template for admins who don't write regular expressions:
 *   #  one digit (Thai digits count too)      @  one letter (Thai or Latin)      *  one letter or digit
 *   anything else is literal; a space or dash also matches a space, dash or nothing.
 * "EMP-#####" matches EMP-00123, emp 00123 and EMP00123.
 */
export function patternSource(template: string): string {
  let out = '';
  for (const ch of template.trim()) {
    if (ch === '#') out += '\\d';
    else if (ch === '@') out += '[A-Za-z\\u0E01-\\u0E2E]';
    else if (ch === '*') out += '[A-Za-z0-9\\u0E01-\\u0E2E]';
    else if (ch === ' ' || ch === '-') out += '[ \\-]?';
    else out += escape(ch);
  }
  return `(?<![A-Za-z0-9\\u0E01-\\u0E4E])${out}(?![A-Za-z0-9\\u0E01-\\u0E4E])`;
}

/** Why a term can't be used, or null. Used by the options page before saving. */
export function termError(kind: RuleKind, term: string): string | null {
  const t = term.trim();
  if (!t) return null;
  if (kind === 'words' && t.length < 2) return tr('สั้นเกินไป (อย่างน้อย 2 ตัวอักษร)', 'Too short (at least 2 characters)');
  if (kind === 'pattern') {
    if (!/[#@*]/.test(t)) return tr('รูปแบบต้องมี # (ตัวเลข) @ (ตัวอักษร) หรือ * อย่างน้อยหนึ่งตัว — ถ้าเป็นคำตายตัว ให้ใช้แบบ "คำ"', 'A pattern needs at least one # (digit), @ (letter) or *. For a fixed word use the "Words" type');
    if (t.replace(/[^#@*]/g, '').length < 3) return tr('กว้างเกินไป: ต้องมีตัวแปรอย่างน้อย 3 ตัว', 'Too broad: it needs at least 3 variable characters');
  }
  if (kind === 'regex') {
    let re: RegExp;
    try {
      re = new RegExp(t, 'giu');
    } catch (e) {
      return tr(`regex ไม่ถูกต้อง: ${(e as Error).message}`, `Invalid regex: ${(e as Error).message}`);
    }
    if (re.test('')) return tr('regex นี้จับข้อความว่างได้ — จะจับทุกอย่าง', 'This regex matches empty text, so it would match everything');
  }
  return null;
}

function compileTerm(kind: RuleKind, term: string): RegExp | null {
  if (termError(kind, term) !== null || !term.trim()) return null;
  const src = kind === 'words' ? wordSource(term) : kind === 'pattern' ? patternSource(term) : term.trim();
  try {
    return new RegExp(src, 'giu');
  } catch {
    return null;
  }
}

export function compileOrg(cfg: OrgConfig): CompiledOrg {
  const matchers: CompiledOrg['matchers'] = [];
  for (const rule of cfg.rules) {
    if (!rule.enabled) continue;
    for (const term of rule.terms) {
      const re = compileTerm(rule.kind, term);
      if (re) matchers.push({ rule, re });
    }
  }
  const allow = cfg.allow.map((a) => compileTerm('words', a)).filter((r): r is RegExp => !!r);
  return { matchers, allow };
}

/** Organisation rules over (normalized) text. */
export function detectCustom(text: string, org: CompiledOrg): RawMatch[] {
  const out: RawMatch[] = [];
  for (const { rule, re } of org.matchers) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      if (!m[0]) continue;
      out.push({
        start: m.index!,
        end: m.index! + m[0].length,
        type: 'CUSTOM',
        score: 1,
        detector: `custom:${rule.id}`,
        label: rule.name || tr('ข้อมูลขององค์กร', 'Organisation data'),
        tag: sanitizeTag(rule.tag),
        action: rule.block ? 'block' : 'redact',
      });
    }
  }
  return out;
}

/** Drops spans that sit inside an allow-listed value. Applies to every layer, the ML model included. */
export function applyAllow(text: string, spans: Span[], org: CompiledOrg | undefined): Span[] {
  if (!org?.allow.length) return spans;
  const zones: Array<[number, number]> = [];
  for (const re of org.allow) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) zones.push([m.index!, m.index! + m[0].length]);
  }
  if (!zones.length) return spans;
  return spans.filter((s) => s.type === 'CUSTOM' || !zones.some(([a, b]) => a <= s.start && s.end <= b));
}

/** Merges admin rules (first, read-only) with the user's own. */
export function mergeOrg(admin: OrgConfig, user: OrgConfig): OrgConfig {
  return { rules: [...admin.rules, ...user.rules], allow: [...admin.allow, ...user.allow] };
}

/**
 * Accepts anything (imported JSON, enterprise policy) and returns a clean config; bad entries are dropped.
 * `keepEmpty` keeps rules with no terms yet (a rule the user is still filling in on the options page).
 */
export function parseOrg(raw: unknown, keepEmpty = false): OrgConfig {
  const o = (raw ?? {}) as Partial<Record<keyof OrgConfig, unknown>>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const rules: CustomRule[] = (Array.isArray(o.rules) ? o.rules : []).flatMap((r: unknown, i: number) => {
    const x = (r ?? {}) as Record<string, unknown>;
    const kind: RuleKind = x.kind === 'pattern' || x.kind === 'regex' ? x.kind : 'words';
    const terms = (Array.isArray(x.terms) ? x.terms : []).map(str).map((t) => t.trim()).filter(Boolean);
    if (!terms.length && !keepEmpty) return [];
    return [
      {
        id: str(x.id) || `r${i}-${Math.abs(hash(JSON.stringify(terms)))}`,
        name: str(x.name).slice(0, 60) || 'ข้อมูลขององค์กร',
        tag: sanitizeTag(str(x.tag)),
        kind,
        terms,
        block: x.block === true,
        enabled: x.enabled !== false,
      },
    ];
  });
  const allow = (Array.isArray(o.allow) ? o.allow : []).map(str).map((t) => t.trim()).filter((t) => t.length >= 2);
  return { rules, allow };
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
