import { useMemo } from 'react';
import { compileOrg, parseOrg } from '../src/org/rules';
import { detect } from '../src/pipeline/detect';
import { TEMPLATES, templateConfig, type RuleTemplate } from '../src/org/templates';
import { useLang, useT } from './i18n';

/** A rule template's rules, as a plain list. */
export function RuleList({ tpl }: { tpl: RuleTemplate }) {
  const t = useT();
  const { lang } = useLang();
  const kind = { words: t('คำ', 'Words'), pattern: t('รูปแบบเลข', 'Number pattern'), regex: 'Regex' };
  return (
    <ul className="tpl-rules">
      {tpl.rules.map((r) => (
        <li key={r.tag}>
          <b>{r.name[lang]}</b> <span className="dim">· {kind[r.kind]}{r.block ? t(' · กันไม่ให้ส่ง', ' · blocks sending') : ''}</span>
          <br />
          <code>{r.terms.join('  ·  ')}</code>
        </li>
      ))}
      {tpl.allow.length > 0 && (
        <li>
          <b>{t('ไม่ถือว่าเป็นความลับ', 'Never flagged')}</b>: <code>{tpl.allow.join('  ·  ')}</code>
        </li>
      )}
    </ul>
  );
}

/** The sample text with what the template's rules catch marked: runs the real detector, in the browser. */
export function Preview({ tpl }: { tpl: RuleTemplate }) {
  const { lang } = useLang();
  const parts = useMemo(() => {
    const text = tpl.sample[lang];
    const spans = detect(text, { org: compileOrg(parseOrg(templateConfig(tpl, lang))) }).filter((s) => s.detector.startsWith('custom'));
    const out: Array<{ text: string; hit?: string }> = [];
    let at = 0;
    for (const s of spans.sort((a, b) => a.start - b.start)) {
      if (s.start < at) continue;
      if (s.start > at) out.push({ text: text.slice(at, s.start) });
      out.push({ text: text.slice(s.start, s.end), hit: s.label });
      at = s.end;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }, [tpl, lang]);
  return (
    <p className="tpl-sample">
      {parts.map((p, i) => (p.hit ? <mark key={i} title={p.hit}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </p>
  );
}

export { TEMPLATES };
