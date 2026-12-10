/**
 * Runs openai/privacy-filter in Node (onnxruntime-node, CPU) for the eval.
 * First run downloads the q4 weights (~0.9 GB) into eval/.cache; later runs are offline.
 */
import { fileURLToPath } from 'node:url';
import type { Span } from '../src/core/types';
import { detectMl, ML_MODEL_ID, ML_MODEL_REVISION, type RawEntity } from '../src/detectors/ml';

export async function loadNodeMl(threshold = 0.5): Promise<(text: string) => Promise<Span[]>> {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = fileURLToPath(new URL('./.cache/', import.meta.url));
  const dtype = (process.env.ML_DTYPE ?? 'q4') as 'q4';
  console.log(`[ml] loading ${ML_MODEL_ID} (${dtype}, cpu) — first run downloads ~0.9 GB…`);
  const t0 = performance.now();
  let lastPct = -10;
  const classifier = await pipeline('token-classification', ML_MODEL_ID, {
    revision: ML_MODEL_REVISION,
    device: 'cpu',
    dtype,
    progress_callback: (p: { status?: string; file?: string; progress?: number }) => {
      if (p.status === 'progress' && typeof p.progress === 'number' && p.progress - lastPct >= 10) {
        lastPct = p.progress;
        console.log(`[ml]   ${p.file} ${p.progress.toFixed(0)}%`);
      }
    },
  });
  console.log(`[ml] ready in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  const classify = async (text: string) =>
    (await classifier(text, { aggregation_strategy: 'simple' } as never)) as unknown as RawEntity[];
  return (text: string) => detectMl(classify, text, threshold);
}
