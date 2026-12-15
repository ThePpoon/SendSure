/**
 * Timing instrumentation that cannot log content. An entry is a stage name, a duration and NUMBERS (character
 * counts, chunk counts...): the types and the runtime filter below accept nothing else, so a prompt, a file name
 * or a detected value has no way in. Entries are kept in memory (last 200) and, only if the `perfDebug` flag is set in
 * chrome.storage.local, also written to the console as `[sendsure:perf] stage 123ms {"chars":800}`.
 */
export type PerfMeta = Record<string, number>;
export interface PerfEntry {
  at: number;
  stage: string;
  ms: number;
  meta: PerfMeta;
}

const MAX = 200;
const ring: PerfEntry[] = [];
let debug = false;

/** Keeps finite numbers only, whatever the caller passed. */
export function numbersOnly(meta: Record<string, unknown> | undefined): PerfMeta {
  const out: PerfMeta = {};
  for (const [k, v] of Object.entries(meta ?? {})) if (typeof v === 'number' && Number.isFinite(v)) out[k.slice(0, 24)] = Math.round(v * 10) / 10;
  return out;
}

export function perf(stage: string, ms: number, meta?: PerfMeta): void {
  const entry: PerfEntry = { at: Date.now(), stage: stage.slice(0, 40), ms: Math.round(ms * 10) / 10, meta: numbersOnly(meta) };
  ring.push(entry);
  if (ring.length > MAX) ring.shift();
  if (debug) console.debug(`[sendsure:perf] ${entry.stage} ${Math.round(entry.ms)}ms ${JSON.stringify(entry.meta)}`);
}

/** Times an async step: `const r = await timed('rules', () => ..., { chars })`. */
export async function timed<T>(stage: string, fn: () => Promise<T> | T, meta?: PerfMeta): Promise<T> {
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    perf(stage, performance.now() - t0, meta);
  }
}

export const perfEntries = (): PerfEntry[] => ring.slice();
export const clearPerf = (): void => void (ring.length = 0);

/** Reads the `perfDebug` flag (and follows changes). A no-op where chrome.storage is missing (unit tests). */
export function initPerfDebug(): void {
  try {
    const area = chrome.storage?.local;
    if (!area) return;
    void area.get('perfDebug').then((got) => void (debug = got.perfDebug === true));
    chrome.storage.onChanged.addListener((c, a) => {
      if (a === 'local' && c.perfDebug) debug = c.perfDebug.newValue === true;
    });
  } catch {
    /* not in an extension */
  }
}
