import { matchAll, type RawMatch } from '../util';

interface SecretRule {
  id: string;
  re: RegExp;
  score: number;
  /** Capture group holding the secret value; 0 = whole match. */
  group?: number;
}

// Provider formats in the spirit of gitleaks. Keep them specific: a false "secret" blocks sending.
const RULES: SecretRule[] = [
  { id: 'private-key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/g, score: 1 },
  { id: 'aws-access-key', re: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g, score: 0.99 },
  { id: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g, score: 0.99 },
  { id: 'github-pat', re: /\bgithub_pat_[A-Za-z0-9_]{22,255}\b/g, score: 0.99 },
  { id: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, score: 0.99 },
  { id: 'openai-key', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, score: 0.95 },
  { id: 'stripe-key', re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g, score: 0.99 },
  { id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, score: 0.99 },
  { id: 'slack-token', re: /\bxox[baprse]-[A-Za-z0-9-]{10,}\b/g, score: 0.99 },
  { id: 'line-token', re: /\b(?:Bearer\s+)[A-Za-z0-9._~+/=-]{30,}/g, score: 0.85 },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, score: 0.95 },
  { id: 'connection-string', re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql|sqlserver):\/\/[^\s:@/]+:[^\s@/]+@[^\s'"`]+/g, score: 0.99 },
  { id: 'url-basic-auth', re: /\bhttps?:\/\/[^\s:@/]+:[^\s@/]{3,}@[^\s'"`]+/g, score: 0.95 },
  {
    id: 'assignment',
    re: /(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|รหัสผ่าน|พาสเวิร์ด)["']?\s*[:=]\s*["']?([^\s"',;]{6,})/gi,
    score: 0.85,
    group: 1,
  },
];

/** Shannon entropy in bits per character. */
export function shannonEntropy(s: string): number {
  const freq = new Map<string, number>();
  for (const c of s) freq.set(c, (freq.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const TOKEN = /(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_=-]{24,}(?![A-Za-z0-9+/_=-])/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Random-looking tokens: must mix upper, lower and digits (rules out hex hashes and UUIDs) and be high-entropy. */
function detectHighEntropy(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(TOKEN, text)) {
    const t = m[0];
    if (UUID.test(t)) continue;
    if (!/[a-z]/.test(t) || !/[A-Z]/.test(t) || !/\d/.test(t)) continue;
    if (shannonEntropy(t) < 4.0) continue;
    out.push({ start: m.index, end: m.index + t.length, type: 'SECRET', score: 0.7, detector: 'secret:entropy' });
  }
  return out;
}

export function detectSecrets(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const rule of RULES) {
    for (const m of matchAll(rule.re, text)) {
      let start = m.index;
      let end = m.index + m[0].length;
      if (rule.group) {
        const value = m[rule.group];
        if (!value) continue;
        start = m.index + m[0].lastIndexOf(value);
        end = start + value.length;
      }
      out.push({ start, end, type: 'SECRET', score: rule.score, detector: `secret:${rule.id}` });
    }
  }
  out.push(...detectHighEntropy(text));
  return out;
}

// A key split into string pieces joined with +: "sk-proj-abc" + "DEF123…". Rejoin, then test the rules.
const CONCAT = /(["'`])[^"'`\n]{1,200}\1(?:\s*\+\s*(["'`])[^"'`\n]{1,200}\2){1,5}/g;
const PIECE = /(["'`])([^"'`\n]*)\1/g;

export function detectConcatenatedSecrets(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(CONCAT, text)) {
    const joined = [...m[0].matchAll(PIECE)].map((p) => p[2]).join('');
    const hit = RULES.find((r) => r.id !== 'assignment' && new RegExp(r.re.source, r.re.flags.replace('g', '')).test(joined));
    const entropic = !hit && detectHighEntropy(joined).length > 0;
    if (hit || entropic) {
      out.push({ start: m.index, end: m.index + m[0].length, type: 'SECRET', score: 0.9, detector: `secret:concat:${hit?.id ?? 'entropy'}` });
    }
  }
  return out;
}
