import type { MlScanResponse } from '../messaging/protocol';
import { perf } from '../perf';

/**
 * The content script's side of the AI scan. Three things the old fixed 3 s wait got wrong:
 *
 *  1. Time grows with the text (about 2.5 ms per character on four WASM threads, 3.5 on one), so a flat 3 s fails
 *     every long paste. The wait is now estimated from the text length and from the speed this device measured.
 *  2. The scan is started before Enter: when typing pauses, or at paste, the text is scanned in the background and
 *     the answer is cached, so Enter finds it ready. The same text asked twice (pre-scan, then Enter) shares one scan.
 *  3. A scan nobody waits for is cancelled in the offscreen page (it checks between chunks), instead of running to the
 *     end and making the next scan, PDF read or status check wait behind it.
 *
 * Rules never wait for any of this: they are computed first, synchronously, by the caller.
 */

export const MIN_WAIT_MS = 3000;
export const MAX_WAIT_MS = 40_000;
/** Longest text pre-scanned while typing (about 8 s of work); longer texts are scanned at send, with the pill showing. */
export const PREFETCH_MAX_CHARS = 6000;
/** Fixed cost of one scan (message hops, tokenizer start, one forward pass of a short text), measured at ~0.5-0.7 s. */
const BASE_MS = 600;
const INITIAL_MS_PER_CHAR = 3.5; // the slow case (one thread); replaced by what this device actually measures

export interface MlClientDeps {
  send: (msg: { type: 'ML_SCAN'; text: string; threshold: number; scanId: number }) => Promise<MlScanResponse>;
  cancel: (scanId: number) => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
  now: () => number;
}

interface Entry {
  key: string;
  id: number;
  promise: Promise<MlScanResponse>;
  waiters: number;
  settled: boolean;
}

export class MlClient {
  private perChar = INITIAL_MS_PER_CHAR;
  private seq = 0;
  private entry: Entry | null = null;
  private readonly salt = Math.floor(Math.random() * 1e6) * 1000;

  constructor(private d: MlClientDeps) {}

  /** What this device is expected to need for `chars` characters. */
  estimateMs(chars: number): number {
    return BASE_MS + chars * this.perChar;
  }

  /** How long to wait for an answer before carrying on with rules only. */
  timeoutMs(chars: number): number {
    return Math.min(MAX_WAIT_MS, Math.max(MIN_WAIT_MS, Math.round(1500 + 2 * this.estimateMs(chars))));
  }

  /** True when the answer is expected to take long enough that the user should see "checking…". */
  isSlow(chars: number): boolean {
    return this.estimateMs(chars) > 1200;
  }

  /** Starts scanning in the background if this text is not already scanned or being scanned. */
  prefetch(text: string, threshold: number): void {
    if (!text.trim() || text.length > PREFETCH_MAX_CHARS) return;
    void this.start(text, threshold).promise.catch(() => {});
  }

  /** The answer for `text`: from the pre-scan if there is one, else a new scan. Gives up after timeoutMs. */
  async scan(text: string, threshold: number): Promise<MlScanResponse> {
    const e = this.start(text, threshold);
    e.waiters++;
    const t0 = this.d.now();
    let timer: unknown;
    const timeout = new Promise<MlScanResponse>((resolve) => {
      timer = this.d.setTimer(() => resolve({ ok: false, error: 'timeout' }), this.timeoutMs(text.length));
    });
    try {
      const res = await Promise.race([e.promise, timeout]);
      if (!res.ok && res.error === 'timeout') {
        // Nobody is waiting any more: stop the scan so it does not hold up the next one.
        e.waiters--;
        if (e.waiters <= 0 && !e.settled) {
          this.d.cancel(e.id);
          if (this.entry === e) this.entry = null;
        }
        perf('content.ml.giveup', this.d.now() - t0, { chars: text.length, waitedFor: this.timeoutMs(text.length) });
      }
      return res;
    } finally {
      this.d.clearTimer(timer);
    }
  }

  private start(text: string, threshold: number): Entry {
    const key = `${threshold}|${text}`;
    if (this.entry && this.entry.key === key) return this.entry; // same text: share the scan or its cached answer
    if (this.entry && !this.entry.settled) this.d.cancel(this.entry.id); // superseded: free the offscreen page
    const id = this.salt + ++this.seq;
    const t0 = this.d.now();
    const entry: Entry = { key, id, waiters: 0, settled: false, promise: Promise.resolve({ ok: false, error: 'init' }) };
    entry.promise = this.d
      .send({ type: 'ML_SCAN', text, threshold, scanId: id })
      .catch((e: unknown): MlScanResponse => ({ ok: false, error: String(e) }))
      .then((res) => {
        entry.settled = true;
        if (res.ok && text.length >= 200) {
          // Learn this device's speed (and keep it between a fast and a slow estimate so one odd run cannot swing it).
          const sample = Math.max(0.3, (res.ms - BASE_MS) / text.length);
          this.perChar = Math.min(6, Math.max(0.5, 0.6 * this.perChar + 0.4 * sample));
        }
        if (!res.ok && this.entry === entry) this.entry = null; // errors and cancels are not cached
        perf('content.ml', this.d.now() - t0, { chars: text.length, ok: res.ok ? 1 : 0, infer: res.ok ? res.ms : 0 });
        return res;
      });
    this.entry = entry;
    return entry;
  }
}
