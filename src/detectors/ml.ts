import type { EntityType, Span } from '../core/types';

/**
 * Shared post-processing for openai/privacy-filter (token classification, 8 labels).
 * Runtime-agnostic: the extension's offscreen document and the Node eval both feed raw pipeline output here.
 */
export const ML_MODEL_ID = 'openai/privacy-filter';
/**
 * Pinned model commit (Hugging Face commits are immutable): an upstream change to the repo cannot silently
 * change what runs in users' browsers. Bump deliberately, then re-run `npm run eval:ml`.
 */
export const ML_MODEL_REVISION = '7ffa9a043d54d1be65afb281eddf0ffbe629385b';

export const ML_LABEL_TO_TYPE: Record<string, EntityType> = {
  private_person: 'PERSON',
  private_email: 'EMAIL',
  private_phone: 'PHONE',
  private_address: 'ADDRESS',
  private_url: 'URL',
  private_date: 'DATE',
  account_number: 'ACCOUNT',
  secret: 'SECRET',
};

/** One entity as returned by Transformers.js `token-classification` with aggregation. */
export interface RawEntity {
  entity_group?: string;
  entity?: string;
  score?: number;
  word?: string;
  start?: number | null;
  end?: number | null;
}

export type Classifier = (text: string) => Promise<RawEntity[]>;

/** Splits long text at line/space boundaries so each chunk stays well inside the model's comfort zone. */
export function chunkText(text: string, size = 8000): Array<{ text: string; offset: number }> {
  if (text.length <= size) return [{ text, offset: 0 }];
  const chunks: Array<{ text: string; offset: number }> = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(cursor + size, text.length);
    if (end < text.length) {
      const cut = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf(' ', end));
      if (cut > cursor + size / 2) end = cut + 1;
    }
    chunks.push({ text: text.slice(cursor, end), offset: cursor });
    cursor = end;
  }
  return chunks;
}

const stripLabel = (l: string) => l.replace(/^[BIES]-/, '');

/**
 * Converts raw entities to spans. When the runtime gives no character offsets we search for the word
 * moving forward through the text, so a repeated name maps to each occurrence, not always the first one.
 */
export function rawToSpans(raw: RawEntity[], text: string, offset = 0, threshold = 0): Span[] {
  const spans: Span[] = [];
  let cursor = 0;
  for (const e of raw) {
    const label = stripLabel(e.entity_group ?? e.entity ?? '');
    const type = ML_LABEL_TO_TYPE[label];
    if (!type) continue;
    const score = typeof e.score === 'number' ? e.score : 0.5;
    if (score < threshold) continue;
    let start = typeof e.start === 'number' ? e.start : -1;
    let end = typeof e.end === 'number' ? e.end : -1;
    if (start < 0 || end <= start) {
      const word = (e.word ?? '').replace(/^##/, '').trim();
      if (!word) continue;
      const idx = text.indexOf(word, cursor);
      if (idx === -1) continue;
      start = idx;
      end = idx + word.length;
    }
    // Trim whitespace the tokenizer may have attached.
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    if (end <= start) continue;
    cursor = end;
    spans.push({ start: start + offset, end: end + offset, type, source: 'ml', score, detector: `ml:${label}` });
  }
  return spans;
}

/** Joins same-type spans separated by ≤3 spaces/tabs (first name + surname), never across a newline. */
export function mergeAdjacent(spans: Span[], text: string): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    if (prev && prev.type === s.type) {
      const gap = s.start > prev.end ? text.slice(prev.end, s.start) : '';
      if (s.start <= prev.end || /^[^\S\n]{1,3}$/.test(gap)) {
        prev.end = Math.max(prev.end, s.end);
        prev.score = Math.max(prev.score, s.score);
        continue;
      }
    }
    out.push({ ...s });
  }
  return out;
}

/** Runs the classifier over (chunked) text and returns ML spans in original offsets. */
export interface DetectMlOptions {
  /** Called after each chunk with its length and the time the model took. Numbers only. */
  onChunk?: (chars: number, ms: number) => void;
  /** Checked before each chunk: true stops the scan (nobody is waiting for it any more). */
  shouldStop?: () => boolean;
  /** Awaited between chunks so the page can answer other messages (status, PDF reads). */
  yieldToEventLoop?: () => Promise<void>;
  chunkSize?: number;
}

/** Chunks are short so a scan can be cancelled, and the page stays responsive, within about a second or two. */
export const ML_CHUNK_CHARS = 1500;

export class MlStopped extends Error {
  constructor() {
    super('cancelled');
  }
}

/** Runs the classifier over (chunked) text and returns ML spans in original offsets. Throws MlStopped if cancelled. */
export async function detectMl(classify: Classifier, text: string, threshold = 0.5, opts: DetectMlOptions = {}): Promise<Span[]> {
  const all: Span[] = [];
  for (const chunk of chunkText(text, opts.chunkSize ?? ML_CHUNK_CHARS)) {
    if (opts.shouldStop?.()) throw new MlStopped();
    const t0 = performance.now();
    const raw = await classify(chunk.text);
    opts.onChunk?.(chunk.text.length, performance.now() - t0);
    all.push(...rawToSpans(raw, chunk.text, chunk.offset, threshold));
    await opts.yieldToEventLoop?.();
  }
  return mergeAdjacent(all, text);
}
