/**
 * Scores ThaiGuard on a dataset and writes a report.
 *   --data golden (default) -> eval/report.md · --data thai-depth -> eval/report-thai-depth.md
 *
 *   npx tsx eval/score.ts --mode rules        # L1 rules + L2 Thai heuristics (no model, instant)
 *   npx tsx eval/score.ts --mode all          # + ml-only, hybrid-raw, hybrid (downloads ~0.9 GB model once)
 *
 * ML output is cached per (threshold, text) in eval/.cache/ml-spans-<threshold>.json, so changing rules or
 * the ML filter re-scores in a second. Delete the file after changing the model, dtype or chunking.
 *
 * Metrics are privacy-centric and type-agnostic: what matters is whether the sensitive characters were hidden,
 * not whether we called a phone number "PHONE" or "ACCOUNT".
 *   - Leak-free recall: share of gold spans whose every non-space character is covered by some prediction.
 *   - Partial recall: share of gold spans with ≥50% of characters covered.
 *   - Precision: share of predicted spans that overlap some gold span.
 *   - Clean negatives: share of hard-negative samples with zero predictions.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Span } from '../src/core/types';
import { combine, detectLocal } from '../src/pipeline/detect';
import { mergeSpans } from '../src/pipeline/merge';
import { rejectReason } from '../src/detectors/mlFilter';
import { generate, type GoldSpan, type Sample } from './gen-dataset';
import { generateThaiDepth } from './gen-thai-depth';
import { EVERYDAY, EVERYDAY_HOLDOUT } from './everyday';

type Mode = 'rules-only' | 'local' | 'ml-only' | 'hybrid-raw' | 'hybrid';
const args = process.argv.slice(2);
const modeArg = args[args.indexOf('--mode') + 1] ?? 'rules';
const modes: Mode[] =
  modeArg === 'all'
    ? ['rules-only', 'local', 'ml-only', 'hybrid-raw', 'hybrid']
    : modeArg === 'ml'
      ? ['ml-only', 'hybrid-raw', 'hybrid']
      : ['rules-only', 'local'];
const threshold = Number(args.includes('--threshold') ? args[args.indexOf('--threshold') + 1] : 0.5);

const dataArg = args.includes('--data') ? args[args.indexOf('--data') + 1]! : 'golden';
const reportName = dataArg === 'golden' ? 'report.md' : `report-${dataArg}.md`;

function loadSamples(): Sample[] {
  if (dataArg === 'everyday' || dataArg === 'everyday-holdout')
    return (dataArg === 'everyday' ? EVERYDAY : EVERYDAY_HOLDOUT).map((p, i) => ({ id: `${p.template}-${i}`, template: p.template, lang: p.lang, kind: 'negative', text: p.text, spans: [] }));
  const file = new URL(`./data/${dataArg}.jsonl`, import.meta.url);
  if (!existsSync(file)) return dataArg === 'thai-depth' ? generateThaiDepth() : generate();
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Sample);
}

function coverage(text: string, gold: GoldSpan, preds: Span[]): number {
  let total = 0;
  let covered = 0;
  for (let i = gold.start; i < gold.end; i++) {
    if (/\s|​/.test(text[i]!)) continue;
    total++;
    if (preds.some((p) => p.start <= i && i < p.end)) covered++;
  }
  return total === 0 ? 1 : covered / total;
}

interface Tally {
  gold: number;
  full: number;
  partial: number;
}
const pct = (a: number, b: number) => (b === 0 ? '—' : `${((100 * a) / b).toFixed(1)}%`);
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0;
};

async function main() {
  const samples = loadSamples();
  const useMl = modes.some((m) => m.startsWith('ml') || m.startsWith('hybrid'));
  // ML results cached on disk: { [text]: { spans, ms } }. The model loads only on a cache miss.
  const cacheFile = new URL(`./.cache/ml-spans-${threshold}.json`, import.meta.url);
  const mlCache: Record<string, { spans: Span[]; ms: number }> =
    useMl && existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
  let model: ((t: string) => Promise<Span[]>) | null = null;
  let misses0 = 0;
  const mlDetect = async (text: string) => {
    let hit = mlCache[text];
    if (!hit) {
      if (!model) {
        const { loadNodeMl } = await import('./ml-node');
        model = await loadNodeMl(threshold);
      }
      const t0 = performance.now();
      const spans = await model(text);
      hit = mlCache[text] = { spans, ms: performance.now() - t0 };
      misses0++;
    }
    return hit;
  };
  const rejected = new Map<string, { total: number; onGold: number }>();
  // template -> mode -> leak-free spans / gold spans, and clean negatives / negatives
  const perTemplate = new Map<string, Map<Mode, { gold: number; full: number; neg: number; clean: number }>>();
  const cell = (tpl: string, mode: Mode) => {
    const row = perTemplate.get(tpl) ?? new Map();
    perTemplate.set(tpl, row);
    const c = row.get(mode) ?? { gold: 0, full: 0, neg: 0, clean: 0 };
    row.set(mode, c);
    return c;
  };

  const sections: string[] = [];
  const summary: string[] = [
    '| Mode | Leak-free recall | Partial recall | Precision | Clean hard-negatives | Fully clean samples | Latency p50 / p95 |',
    '|---|---|---|---|---|---|---|',
  ];
  const misses: string[] = [];

  for (const mode of modes) {
    const byType = new Map<string, Tally>();
    const byLang = new Map<string, Tally>();
    let tp = 0;
    let fp = 0;
    let negClean = 0;
    let negTotal = 0;
    let samplesClean = 0;
    const lat: number[] = [];

    for (const s of samples) {
      const t0 = performance.now();
      let preds: Span[];
      let mlAdjust = 0; // replace the wall time of the (maybe cached) ML call with the model's measured time
      if (mode === 'rules-only') preds = mergeSpans(detectLocal(s.text, { rulesOnly: true }));
      else if (mode === 'local') preds = mergeSpans(detectLocal(s.text));
      else {
        const tMl = performance.now();
        const ml = await mlDetect(s.text);
        mlAdjust = ml.ms - (performance.now() - tMl);
        if (mode === 'ml-only') preds = mergeSpans(ml.spans);
        else preds = combine(detectLocal(s.text), ml.spans, s.text, { raw: mode === 'hybrid-raw' });
        if (mode === 'hybrid') {
          const local = detectLocal(s.text);
          for (const p of ml.spans) {
            const why = rejectReason(s.text, p, local);
            if (!why) continue;
            const r = rejected.get(why) ?? { total: 0, onGold: 0 };
            r.total++;
            if (s.spans.some((g) => p.start < g.end && g.start < p.end)) r.onGold++;
            rejected.set(why, r);
          }
        }
      }
      // Latency = local layers as measured now + model time as measured when it ran (cache-independent).
      lat.push(performance.now() - t0 + mlAdjust);

      let sampleOk = true;
      const tc = cell(s.template, mode);
      if (s.kind === 'negative') {
        tc.neg++;
        if (preds.length === 0) tc.clean++;
      }
      for (const g of s.spans) {
        tc.gold++;
        if (coverage(s.text, g, preds) >= 0.999) tc.full++;
      }
      for (const g of s.spans) {
        const c = coverage(s.text, g, preds);
        for (const [map, key] of [[byType, g.type], [byLang, s.lang]] as const) {
          const t = map.get(key) ?? { gold: 0, full: 0, partial: 0 };
          t.gold++;
          if (c >= 0.999) t.full++;
          if (c >= 0.5) t.partial++;
          map.set(key, t);
        }
        if (c < 0.999) {
          sampleOk = false;
          if (mode === 'local' || mode === 'hybrid')
            misses.push(`| ${mode} | ${g.type} | ${(c * 100).toFixed(0)}% | \`${s.text.slice(g.start, g.end).replace(/\n/g, ' ')}\` | ${s.template} |`);
        }
      }
      for (const p of preds) {
        const hit = s.spans.some((g) => p.start < g.end && g.start < p.end);
        if (hit) tp++;
        else {
          fp++;
          sampleOk = false;
          if (mode === 'local' || mode === 'hybrid')
            misses.push(`| ${mode} | FP:${p.type} (${p.detector}) | — | \`${s.text.slice(p.start, p.end).replace(/\n/g, ' ')}\` | ${s.template} |`);
        }
      }
      if (s.kind === 'negative') {
        negTotal++;
        if (preds.length === 0) negClean++;
      }
      if (sampleOk) samplesClean++;
    }

    const all = [...byType.values()].reduce((a, t) => ({ gold: a.gold + t.gold, full: a.full + t.full, partial: a.partial + t.partial }), { gold: 0, full: 0, partial: 0 });
    summary.push(
      `| **${mode}** | ${pct(all.full, all.gold)} | ${pct(all.partial, all.gold)} | ${pct(tp, tp + fp)} | ${pct(negClean, negTotal)} | ${pct(samplesClean, samples.length)} | ${quantile(lat, 0.5).toFixed(2)} / ${quantile(lat, 0.95).toFixed(2)} ms |`,
    );
    const rows = [...byType.entries()]
      .sort((a, b) => b[1].gold - a[1].gold)
      .map(([k, t]) => `| ${k} | ${t.gold} | ${pct(t.full, t.gold)} | ${pct(t.partial, t.gold)} |`);
    const langRows = [...byLang.entries()].map(([k, t]) => `| ${k} | ${t.gold} | ${pct(t.full, t.gold)} | ${pct(t.partial, t.gold)} |`);
    sections.push(
      `### ${mode}\n\n| Gold type | Count | Leak-free recall | Partial recall |\n|---|---|---|---|\n${rows.join('\n')}\n\n| Language | Count | Leak-free recall | Partial recall |\n|---|---|---|---|\n${langRows.join('\n')}\n`,
    );
  }

  const report = [
    '# ThaiGuard evaluation report',
    '',
    `Generated ${new Date().toISOString()} · ${samples.length} synthetic samples (${samples.reduce((n, s) => n + s.spans.length, 0)} PII spans, ${samples.filter((s) => s.kind === 'negative').length} hard negatives)` +
      (useMl ? ` · ML threshold ${threshold} (q4, CPU)` : ''),
    '',
    'Modes: **rules-only** = L1 regex/checksum · **local** = L1 + L2 Thai heuristics · **ml-only** = openai/privacy-filter alone (what LogosGuard ships) · **hybrid-raw** = local + ML as-is · **hybrid** = local + ML after the sanity checks in src/detectors/mlFilter.ts (what ThaiGuard ships).',
    '',
    '> Caveat: synthetic data from our own templates. Treat these numbers as regression tests and a direction, not as real-world accuracy.',
    '',
    '## Summary',
    '',
    ...summary,
    '',
    '## By template',
    '',
    'Positive templates: leak-free share of their PII spans. Negative templates: share of samples with no detection at all.',
    '',
    `| Template | ${modes.join(' | ')} |`,
    `|---|${modes.map(() => '---').join('|')}|`,
    ...[...perTemplate.entries()].map(
      ([tpl, row]) =>
        `| ${tpl} | ${modes
          .map((m) => {
            const c = row.get(m);
            if (!c) return '—';
            return c.gold > 0 ? pct(c.full, c.gold) : `${pct(c.clean, c.neg)} clean`;
          })
          .join(' | ')} |`,
    ),
    '',
    '## Breakdown',
    '',
    ...sections,
    ...(rejected.size
      ? [
          '## ML spans dropped by the sanity checks (hybrid)',
          '',
          '"On real PII" = the dropped span overlapped a gold span (the filter removed something real; the local layers may still have covered it).',
          '',
          '| Reason | Dropped | On real PII |',
          '|---|---|---|',
          ...[...rejected.entries()].sort((a, b) => b[1].total - a[1].total).map(([k, r]) => `| ${k} | ${r.total} | ${r.onGold} |`),
          '',
        ]
      : []),
    '## Misses and false positives (local / hybrid, first 80)',
    '',
    '| Mode | Kind | Covered | Text | Template |',
    '|---|---|---|---|---|',
    ...misses.slice(0, 80),
    '',
  ].join('\n');
  writeFileSync(new URL(`./${reportName}`, import.meta.url), report);
  if (useMl && misses0 > 0) {
    mkdirSync(new URL('./.cache/', import.meta.url), { recursive: true });
    writeFileSync(cacheFile, JSON.stringify(mlCache));
    console.log(`[ml] cached ${misses0} new results`);
  }
  console.log(summary.join('\n'));
  console.log(`\nfull report: eval/${reportName} (${misses.length} misses/FPs listed)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
